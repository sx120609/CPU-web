import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "../../prisma";
import { AGENDA_COLLECTION, normalizeAgendaItem, type AgendaItem } from "../../shared/agenda";
import { isBoardTypeOpen } from "../../schools/modules";
import { presentCampusKnowledgeForPrompt, retrieveCampusKnowledge } from "../campusKnowledge";
import { AGENDA_SETTINGS_ID, agendaSettingsSchema, applyNextSyncChanges } from "../nextSync";
import { personalAgentStore } from "../personalAgent/store";
import { TOOL_NOTIFICATION_CATEGORY } from "../toolReminders";
import { dispatchRecentWechatNotifications } from "../wechatService";
import { getProactivePrefs, kindEnabled } from "./proactive";
import { isScheduleTime } from "./scheduleTime";
import { deleteAgentTaskSchedule, listAgentTaskSchedules, updateAgentTaskSchedule } from "./schedules";
import type { AgentTaskTool, AgentTaskToolContext } from "./tools";

/**
 * 让任务像个私人助理那样把事办完，而不只是查完了写一段话：
 * 给用户发消息（站内通知，绑了微信服务号的同时推到微信）、自己设定时任务、
 * 往日程里加事和提醒、记住用户交代的事、查学校的资料库。
 * 这些都只动用户本人的东西，不替用户对别人发言。
 */

export const AGENT_TASK_NOTICE_SOURCE = "拾间AI";
/** 一个任务最多给用户发几条消息：定时任务没人守着、每天都跑，少发几条；用户当面交代的放宽。 */
const MAX_NOTICES_SCHEDULED = 3;
const MAX_NOTICES_PER_RUN = 10;
const SITE_PATH = /^\/(?!\/)[^\s\\]{0,200}$/u;

function errorMessage(error: unknown) {
  const status = (error as { status?: number })?.status;
  if (error instanceof Error && typeof status === "number" && status < 500) return error.message;
  return null;
}

/** 站内 4xx 的错（数量到上限、时间写错）原样告诉模型，别的往上抛。 */
async function friendly<T>(work: () => Promise<T>) {
  try {
    return await work();
  } catch (error) {
    const message = errorMessage(error);
    if (message) return { ok: false, errorCode: "REJECTED", message };
    throw error;
  }
}

// ---------- 发消息 ----------

const notifySchema = z.object({
  title: z.string().trim().min(1).max(40).describe("消息标题，一眼看懂是什么，比如“明天的课表（周二）”"),
  content: z.string().trim().min(1).max(2_000).describe("消息正文，纯文字，写成手机上读得舒服的几行；不用 Markdown 表格"),
  link: z.string().trim().max(200).optional().describe("点开消息去哪个站内页面，比如 /schedule；不填就是这个任务"),
}).strict();

export async function wechatReachable(userId: number) {
  const binding = await prisma.wechatBinding.findFirst({ where: { userId, enabled: true, subscribed: true }, select: { userId: true } }).catch(() => null);
  return Boolean(binding);
}

const notifyTool: AgentTaskTool<typeof notifySchema> = {
  name: "notify_me",
  description: "给用户本人发一条消息：进站内通知（手机端拾间也会收到），用户绑定了微信服务号的同时推到微信。用户说“发给我”“提醒我”“告诉我一声”，或者这是定时任务，就用它把结果送到用户手上。定时任务一次最多发 3 条，内容相同的不重复发。",
  schema: notifySchema,
  usesNode: false,
  label: (args) => `给你发消息「${args?.title || ""}」`,
  async execute(args, ctx) {
    const link = args.link && SITE_PATH.test(args.link) ? args.link : ctx.task ? `/search?task=${ctx.task.id}` : "/search";
    ctx.notices ??= [];
    const key = `${args.title}\n${args.content}`;
    if (ctx.notices.includes(key)) return { ok: false, errorCode: "DUPLICATE", message: "这条刚才已经发过了" };
    const followUp = Boolean(ctx.task?.scheduleId?.startsWith("fu:"));
    // 跟进是用户自己要盯的，不占每天的打扰额度，但用户在设置里关掉了“你让它盯着的事”就不发
    if (followUp) {
      const { prefs } = await getProactivePrefs(ctx.userId);
      if (!kindEnabled(prefs, "followup")) return { ok: false, errorCode: "TURNED_OFF", message: "用户在设置里关掉了跟进的消息，结果写进成果里就行" };
    }
    const limit = ctx.task?.scheduleId ? MAX_NOTICES_SCHEDULED : MAX_NOTICES_PER_RUN;
    if (ctx.notices.length >= limit) {
      return { ok: false, errorCode: "LIMIT", message: `这次已经发了 ${limit} 条消息，剩下的写进成果里` };
    }
    await prisma.notification.create({
      data: {
        userId: ctx.userId,
        category: TOOL_NOTIFICATION_CATEGORY,
        level: "normal",
        title: args.title,
        content: args.content,
        link,
        source: AGENT_TASK_NOTICE_SOURCE,
        payload: JSON.stringify({ type: "agent-task-notice", taskId: ctx.task?.id ?? "", ...(ctx.proactiveRun ? { proactive: true } : {}), ...(followUp ? { proactive: true, kinds: ["followup"] } : {}) }),
      },
    });
    ctx.notices.push(key);
    void dispatchRecentWechatNotifications().catch((error) => console.warn("[agent-task] wechat dispatch failed", error instanceof Error ? error.message : error));
    const wechat = await wechatReachable(ctx.userId);
    return {
      ok: true,
      sentTo: wechat ? ["站内通知", "微信服务号"] : ["站内通知"],
      ...(wechat ? {} : { hint: "用户没有绑定微信服务号，只发到了站内通知；想在微信上收到，可以在成果里提一句到“设置 → 消息通知”里绑定微信" }),
    };
  },
};

// ---------- 定时任务 ----------

const weekdaysField = z.array(z.number().int().min(1).max(7)).max(7).optional()
  .describe("每周哪几天，1 是周一、7 是周日；不填就是每天。工作日写 [1,2,3,4,5]");

const scheduleCreateSchema = z.object({
  goal: z.string().trim().min(4).max(2_000).describe("到点要做的事，写成一个完整、能独立执行的任务目标：做什么、查哪些数据、怎么交付（比如“用 notify_me 发给我”）。到点时没有这次对话的上下文"),
  time: z.string().trim().describe("北京时间几点，写成 21:30 这样"),
  weekdays: weekdaysField,
}).strict();

const scheduleCreateTool: AgentTaskTool<typeof scheduleCreateSchema> = {
  name: "task_schedule_create",
  description: "设一个定时任务：每天或每周几的固定时间自动开一个任务去做 goal。用户说“每天”“每周”“以后都”“定期”要你做什么，就用它设好，不要让用户自己去设。用的是这次任务的模型和密钥。",
  schema: scheduleCreateSchema,
  usesNode: false,
  label: (args) => `设定时任务（${args?.weekdays?.length && args.weekdays.length < 7 ? "每周" : "每天"} ${args?.time || ""}）`,
  async execute(args, ctx) {
    if (ctx.task?.scheduleId) return { ok: false, errorCode: "NOT_HERE", message: "这本身就是定时任务，不能再设定时任务" };
    if (!ctx.createSchedule) return { ok: false, errorCode: "UNAVAILABLE", message: "现在设不了定时任务" };
    if (!isScheduleTime(args.time)) return { ok: false, errorCode: "INVALID_ARGS", message: "时间写成 21:30 这样（24 小时制）" };
    const weekdays = [...new Set(args.weekdays ?? [])].sort((a, b) => a - b);
    const kind = weekdays.length && weekdays.length < 7 ? "weekly" as const : "daily" as const;
    const existing = (await listAgentTaskSchedules(ctx.userId)).find((item) => item.goal === args.goal.trim());
    if (existing) {
      return { ok: true, alreadyExists: true, schedule: { id: existing.id, when: existing.when, enabled: existing.enabled, nextRunAt: existing.nextRunAt } };
    }
    return friendly(async () => {
      const schedule = await ctx.createSchedule!({ goal: args.goal, kind, timeOfDay: args.time, weekdays: kind === "weekly" ? weekdays : [] });
      return {
        ok: true,
        schedule: { id: schedule.id, when: schedule.when, nextRunAt: schedule.nextRunAt },
        hint: "已经设好。用户在拾间AI 任务页的“定时”里能看到、改时间或停用；在成果里说清楚什么时候会做、做完怎么送到",
      };
    });
  },
};

const scheduleListSchema = z.object({}).strict();

const scheduleListTool: AgentTaskTool<typeof scheduleListSchema> = {
  name: "task_schedule_list",
  description: "看用户已经设了哪些定时任务（目标、时间、开没开、下次什么时候）。",
  schema: scheduleListSchema,
  usesNode: false,
  label: () => "看定时任务",
  async execute(_args, ctx) {
    const schedules = await listAgentTaskSchedules(ctx.userId);
    return {
      ok: true,
      schedules: schedules.map((item) => ({ id: item.id, goal: item.goal.slice(0, 300), when: item.when, enabled: item.enabled, nextRunAt: item.nextRunAt, ...(item.lastError ? { lastError: item.lastError } : {}) })),
    };
  },
};

const scheduleUpdateSchema = z.object({
  id: z.string().trim().min(1).max(60).describe("task_schedule_list 给出的 id"),
  goal: z.string().trim().min(4).max(2_000).optional().describe("新的任务目标"),
  time: z.string().trim().optional().describe("新的时间，21:30 这样"),
  weekdays: weekdaysField,
  enabled: z.boolean().optional().describe("false 停用，true 重新打开"),
}).strict();

const scheduleUpdateTool: AgentTaskTool<typeof scheduleUpdateSchema> = {
  name: "task_schedule_update",
  description: "改一个定时任务：换目标、换时间、停用或重新打开。",
  schema: scheduleUpdateSchema,
  usesNode: false,
  label: (args) => (args?.enabled === false ? "停用定时任务" : "改定时任务"),
  async execute(args, ctx) {
    if (args.time !== undefined && !isScheduleTime(args.time)) return { ok: false, errorCode: "INVALID_ARGS", message: "时间写成 21:30 这样（24 小时制）" };
    const weekdays = args.weekdays ? [...new Set(args.weekdays)].sort((a, b) => a - b) : undefined;
    return friendly(async () => {
      const schedule = await updateAgentTaskSchedule(ctx.userId, args.id, {
        ...(args.goal !== undefined ? { goal: args.goal } : {}),
        ...(args.time !== undefined ? { timeOfDay: args.time } : {}),
        ...(weekdays !== undefined ? { weekdays, kind: weekdays.length && weekdays.length < 7 ? "weekly" as const : "daily" as const } : {}),
        ...(args.enabled !== undefined ? { enabled: args.enabled } : {}),
      });
      return { ok: true, schedule: { id: schedule.id, when: schedule.when, enabled: schedule.enabled, nextRunAt: schedule.nextRunAt } };
    });
  },
};

const scheduleDeleteSchema = z.object({
  id: z.string().trim().min(1).max(60).describe("task_schedule_list 给出的 id"),
  goal: z.string().trim().max(120).optional().describe("这个定时任务做什么（简短），请用户确认时给他看"),
}).strict();

const scheduleDeleteTool: AgentTaskTool<typeof scheduleDeleteSchema> = {
  name: "task_schedule_delete",
  description: "删掉一个定时任务。只在用户明确说不要了的时候用；只是暂时不要就用 task_schedule_update 停用。",
  schema: scheduleDeleteSchema,
  usesNode: false,
  label: (args) => (args?.goal ? `删定时任务「${args.goal.slice(0, 40)}」` : "删定时任务"),
  async execute(args, ctx) {
    const exists = (await listAgentTaskSchedules(ctx.userId)).some((item) => item.id === args.id);
    if (!exists) return { ok: false, errorCode: "NOT_FOUND", message: "没有这个定时任务，先用 task_schedule_list 看一下" };
    await deleteAgentTaskSchedule(ctx.userId, args.id);
    return { ok: true };
  },
};

const proactiveSchema = z.object({
  enabled: z.boolean().describe("true 打开，false 关掉"),
  level: z.enum(["low", "normal", "high"]).optional().describe("主动程度：low 只说要紧的，normal 适中，high 勤一些；不填保持原样（第一次打开是 normal）"),
}).strict();

const LEVEL_NAMES: Record<string, string> = { low: "少", normal: "适中", high: "多" };

const proactiveTool: AgentTaskTool<typeof proactiveSchema> = {
  name: "proactive_set",
  description: "打开、关掉“主动找我”或改主动程度：打开后全天候留意用户的课、日程、考试、成绩、电费、借阅，由你自己时不时醒来判断什么时候该找用户（比如课前、前一晚、出了成绩），没事不打扰。用户说“有事主动告诉我”“帮我盯着”时打开；说“提醒勤一点／少一点”时改 level；说“别主动发了”时关掉。",
  schema: proactiveSchema,
  usesNode: false,
  label: (args) => (args?.enabled === false ? "关掉“主动找我”" : `打开“主动找我”${args?.level ? `（${LEVEL_NAMES[args.level]}）` : ""}`),
  async execute(args, ctx) {
    if (ctx.proactiveRun) return { ok: false, errorCode: "NOT_HERE", message: "这一次就是“主动找我”，不用再设" };
    if (!ctx.setProactive) return { ok: false, errorCode: "UNAVAILABLE", message: "现在设不了" };
    return friendly(async () => {
      const watch = await ctx.setProactive!({ enabled: args.enabled, ...(args.level ? { level: args.level } : {}) });
      return {
        ok: true,
        enabled: watch.enabled,
        level: LEVEL_NAMES[watch.level] ?? watch.level,
        hint: watch.enabled
          ? "已打开。不是固定时间：会时不时醒来看一眼，用用户自己的模型额度判断要不要找用户，每次花得很少；在拾间AI 的设置里能改主动程度或关掉"
          : "已关掉",
      };
    });
  },
};

// ---------- 日程 ----------

const DATE = /^\d{4}-\d{2}-\d{2}$/u;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/u;
const dateField = z.string().trim().regex(DATE, "日期写成 YYYY-MM-DD 格式");
const timeField = z.string().trim().regex(TIME, "时间写成 14:00 这样");
const repeatField = z.enum(["none", "daily", "weekdays", "weekly", "monthly"]);

const agendaFields = {
  title: z.string().trim().min(1).max(60).describe("写什么事"),
  date: dateField.describe("哪天，YYYY-MM-DD 格式"),
  start: timeField.optional().describe("几点开始；只有截止日、一整天的安排这类不占具体时段的事才不填"),
  end: timeField.optional().describe("几点结束，可以不填"),
  location: z.string().trim().max(40).optional().describe("地点"),
  note: z.string().trim().max(1_000).optional().describe("备注"),
  remind: z.number().int().min(-1).max(10_080).optional().describe("提前几分钟提醒：0 是准点，-1 不提醒；没写时间的事在当天早上 8 点提醒"),
  repeat: repeatField.optional().describe("重复：none、daily、weekdays、weekly、monthly"),
  until: dateField.optional().describe("重复到哪天为止"),
};

const agendaAddSchema = z.object({
  ...agendaFields,
  wechat: z.boolean().optional().describe("true：到点由服务器发站内通知并推到微信（用户要你“到时候提醒我”时填 true）"),
}).strict();

function newAgendaId() {
  return randomBytes(9).toString("base64url").toLowerCase().replace(/[^a-z0-9]/gu, "").padEnd(10, "0").slice(0, 12);
}

async function loadAgendaRecord(userId: number, id: string) {
  const row = await prisma.nextSyncRecord.findUnique({ where: { userId_collection_id: { userId, collection: AGENDA_COLLECTION, id } } });
  if (!row || row.deletedAt || !row.data) return null;
  try {
    const item = normalizeAgendaItem(JSON.parse(row.data));
    return item ? { item, updatedAt: row.clientUpdatedAt.getTime() } : null;
  } catch {
    return null;
  }
}

async function writeAgenda(userId: number, item: AgendaItem) {
  const result = await applyNextSyncChanges(userId, [{ collection: AGENDA_COLLECTION, id: item.id, updatedAt: item.updatedAt, deleted: false, data: item }]);
  const rejected = result.rejected[0];
  if (rejected) return rejected.reason === "limit" ? "日程已经满了（600 条），先删掉一些旧的" : "这条日程的格式不对，检查日期和时间";
  return null;
}

/** 让服务器到点代发日程提醒（站内通知 + 微信）。 */
async function turnOnAgendaRelay(userId: number) {
  const row = await prisma.nextSyncRecord.findUnique({ where: { userId_collection_id: { userId, collection: "settings", id: AGENDA_SETTINGS_ID } } });
  let current = { relay: false };
  try { if (row?.data && !row.deletedAt) current = agendaSettingsSchema.parse(JSON.parse(row.data)); } catch { /* 坏的记录当没开 */ }
  if (current.relay) return false;
  const updatedAt = Math.max(Date.now(), (row?.clientUpdatedAt.getTime() ?? 0) + 1);
  await applyNextSyncChanges(userId, [{ collection: "settings", id: AGENDA_SETTINGS_ID, updatedAt, deleted: false, data: { ...current, relay: true } }]);
  return true;
}

function agendaView(item: AgendaItem) {
  return {
    id: item.id,
    title: item.title,
    date: item.date,
    ...(item.start ? { start: item.start } : {}),
    ...(item.end ? { end: item.end } : {}),
    ...(item.location ? { location: item.location } : {}),
    remind: item.remind,
    repeat: item.repeat,
    ...(item.until ? { until: item.until } : {}),
    done: item.done,
  };
}

const agendaAddTool: AgentTaskTool<typeof agendaAddSchema> = {
  name: "agenda_add",
  description: "往用户的日程里加一件事（会出现在网页和各端课表的日程里），可以带提醒和重复。用户说“记一下”“提醒我”“帮我安排”某个时间的事就用它。"
    + "复习、自习、写作业这类要花时间做的事，先用 schedule_my_timetable_and_agenda 看那几天的课，排进没课的时段并写上开始和结束时间，这样会画在课表格子里；"
    + "只有截止日、考试日、一整天的活动这类不占具体时段的事才不写时间（全天）。",
  schema: agendaAddSchema,
  usesNode: false,
  label: (args) => `加日程「${args?.title || ""}」`,
  async execute(args, ctx) {
    if (args.end && !args.start) return { ok: false, errorCode: "INVALID_ARGS", message: "写了结束时间就要写开始时间" };
    if (args.start && args.end && args.end <= args.start) return { ok: false, errorCode: "INVALID_ARGS", message: "结束时间要晚于开始时间" };
    const now = Date.now();
    const item: AgendaItem = {
      id: newAgendaId(),
      kind: "event",
      title: args.title,
      date: args.date,
      start: args.start ?? "",
      end: args.end ?? "",
      location: args.location ?? "",
      note: args.note ?? "",
      remind: args.remind ?? -1,
      repeat: args.repeat ?? "none",
      until: args.until ?? "",
      done: false,
      doneDates: [],
      createdAt: now,
      updatedAt: now,
      origin: "assistant",
    };
    const failed = await writeAgenda(ctx.userId, item);
    if (failed) return { ok: false, errorCode: "REJECTED", message: failed };
    const relayTurnedOn = args.wechat && item.remind >= 0 ? await turnOnAgendaRelay(ctx.userId) : false;
    return {
      ok: true,
      item: agendaView(item),
      ...(relayTurnedOn ? { note: "已经替用户打开“日程提醒由服务器代发”：到点发站内通知，绑了微信的同时推到微信" } : {}),
    };
  },
};

const agendaUpdateSchema = z.object({
  id: z.string().trim().min(6).max(24).describe("日程的 id（查课表日程的工具结果里有）"),
  title: agendaFields.title.optional(),
  date: agendaFields.date.optional(),
  start: z.string().trim().optional().describe("新的开始时间，14:00 这样；空字符串改成全天"),
  end: z.string().trim().optional().describe("新的结束时间；空字符串去掉"),
  location: agendaFields.location,
  note: agendaFields.note,
  remind: agendaFields.remind,
  repeat: agendaFields.repeat,
  until: z.string().trim().optional().describe("重复到哪天为止；空字符串一直重复"),
  done: z.boolean().optional().describe("true 标记完成"),
}).strict();

const agendaUpdateTool: AgentTaskTool<typeof agendaUpdateSchema> = {
  name: "agenda_update",
  description: "改用户日程里的一件事：改时间、地点、提醒，或者标记完成。",
  schema: agendaUpdateSchema,
  usesNode: false,
  label: (args) => (args?.done ? "把日程标记完成" : "改日程"),
  async execute(args, ctx) {
    const stored = await loadAgendaRecord(ctx.userId, args.id);
    if (!stored) return { ok: false, errorCode: "NOT_FOUND", message: "没有这条日程，先查一下日程拿到 id" };
    for (const [key, value] of [["start", args.start], ["end", args.end]] as const) {
      if (value && !TIME.test(value)) return { ok: false, errorCode: "INVALID_ARGS", message: `${key === "start" ? "开始" : "结束"}时间写成 14:00 这样` };
    }
    if (args.until && !DATE.test(args.until)) return { ok: false, errorCode: "INVALID_ARGS", message: "日期写成 YYYY-MM-DD 格式" };
    const next: AgendaItem = {
      ...stored.item,
      ...(args.title !== undefined ? { title: args.title } : {}),
      ...(args.date !== undefined ? { date: args.date } : {}),
      ...(args.start !== undefined ? { start: args.start } : {}),
      ...(args.end !== undefined ? { end: args.end } : {}),
      ...(args.location !== undefined ? { location: args.location } : {}),
      ...(args.note !== undefined ? { note: args.note } : {}),
      ...(args.remind !== undefined ? { remind: args.remind } : {}),
      ...(args.repeat !== undefined ? { repeat: args.repeat } : {}),
      ...(args.until !== undefined ? { until: args.until } : {}),
      ...(args.done !== undefined ? { done: args.done } : {}),
      updatedAt: Math.max(Date.now(), stored.updatedAt + 1),
    };
    if (!next.start) next.end = "";
    if (next.start && next.end && next.end <= next.start) return { ok: false, errorCode: "INVALID_ARGS", message: "结束时间要晚于开始时间" };
    const failed = await writeAgenda(ctx.userId, next);
    if (failed) return { ok: false, errorCode: "REJECTED", message: failed };
    return { ok: true, item: agendaView(next) };
  },
};

const agendaDeleteSchema = z.object({
  id: z.string().trim().min(6).max(24).describe("日程的 id"),
  title: z.string().trim().max(60).optional().describe("这条日程的标题和日期，比如“组会（12-09）”，请用户确认时给他看"),
}).strict();

const agendaDeleteTool: AgentTaskTool<typeof agendaDeleteSchema> = {
  name: "agenda_delete",
  description: "删掉用户日程里的一件事。只删用户让删的。",
  schema: agendaDeleteSchema,
  usesNode: false,
  label: (args) => (args?.title ? `删日程「${args.title}」` : "删日程"),
  async execute(args, ctx) {
    const stored = await loadAgendaRecord(ctx.userId, args.id);
    if (!stored) return { ok: false, errorCode: "NOT_FOUND", message: "没有这条日程" };
    await applyNextSyncChanges(ctx.userId, [{ collection: AGENDA_COLLECTION, id: args.id, updatedAt: Math.max(Date.now(), stored.updatedAt + 1), deleted: true }]);
    return { ok: true, deleted: stored.item.title };
  },
};

// ---------- 记忆 ----------

const memorySaveSchema = z.object({
  content: z.string().trim().min(2).max(240).describe("要记住的一句话，写成以后看得懂的完整说法，比如“早上 8 点前的课不用提醒”"),
  category: z.enum(["academic", "goal", "campus", "schedule", "preference", "note"]).optional().describe("academic 学业、goal 目标、campus 校园生活、schedule 作息、preference 偏好、note 其他"),
}).strict();

const memorySaveTool: AgentTaskTool<typeof memorySaveSchema> = {
  name: "memory_save",
  description: "记住用户交代的一件事或一个偏好，以后的对话和任务都会看到。用户说“记住”“以后都”“我习惯”时用；不记密码、证件号这类敏感信息。",
  schema: memorySaveSchema,
  usesNode: false,
  label: () => "记下这件事",
  async execute(args, ctx) {
    const saved = await personalAgentStore.upsertMemory(ctx.userId, { content: args.content, ...(args.category ? { category: args.category } : {}), source: "agent" });
    if (!saved) return { ok: false, errorCode: "REJECTED", message: "这句记不了（太长或内容不合适）" };
    return { ok: true, id: saved.id };
  },
};

const memoryForgetSchema = z.object({
  id: z.string().trim().min(6).max(24).describe("要忘掉的那条记忆的 id（任务开头【用户让记住的事】里有）"),
  content: z.string().trim().max(120).optional().describe("那条记忆说的是什么，请用户确认时给他看"),
}).strict();

const memoryForgetTool: AgentTaskTool<typeof memoryForgetSchema> = {
  name: "memory_forget",
  description: "忘掉之前记住的一件事。",
  schema: memoryForgetSchema,
  usesNode: false,
  label: (args) => (args?.content ? `忘掉「${args.content.slice(0, 40)}」` : "忘掉一条记忆"),
  async execute(args, ctx) {
    const memories = await personalAgentStore.listMemories(ctx.userId);
    if (!memories.some((item) => item.id === args.id)) return { ok: false, errorCode: "NOT_FOUND", message: "没有这条记忆" };
    await personalAgentStore.deleteMemory(ctx.userId, args.id);
    return { ok: true };
  },
};

// ---------- 学校资料库 ----------

const knowledgeSchema = z.object({
  query: z.string().trim().min(1).max(80).describe("要查的事，写关键词或一句短问题，比如“缓考 申请 流程”"),
}).strict();

const knowledgeTool: AgentTaskTool<typeof knowledgeSchema> = {
  name: "campus_knowledge_search",
  description: "查学校的资料库：规章制度、学生手册、各部门办事指南、学校公告和站内论坛里的相关讨论。问学校规定、办事流程、去哪办什么，先查这里。",
  schema: knowledgeSchema,
  usesNode: false,
  label: (args) => `查学校资料「${args?.query || ""}」`,
  async execute(args, ctx: AgentTaskToolContext) {
    const schoolId = ctx.personal.schoolId;
    const items = await retrieveCampusKnowledge(args.query, {
      audience: { forum: ctx.personal.forumAccessEnabled, coursereview: Boolean(schoolId && isBoardTypeOpen(schoolId, "coursereview")) },
      ...(schoolId ? { schoolId } : {}),
      waitForIndex: true,
      forumReplies: 2,
    });
    if (!items.length) return { ok: true, items: [], hint: "资料库里没找到，换个说法再查，或者用 web_search 上网查" };
    return { ok: true, items: presentCampusKnowledgeForPrompt(items), hint: "用户问怎么办事时，把资料里写明的地点、时间、条件、材料、步骤、费用、电话和其他办理渠道一次写全" };
  },
};

export const ASSISTANT_TASK_TOOLS: AgentTaskTool<any>[] = [
  notifyTool,
  scheduleCreateTool, scheduleListTool, scheduleUpdateTool, scheduleDeleteTool,
  proactiveTool,
  agendaAddTool, agendaUpdateTool, agendaDeleteTool,
  memorySaveTool, memoryForgetTool,
  knowledgeTool,
];

export const ASSISTANT_TASK_TOOL_NAMES = ASSISTANT_TASK_TOOLS.map((tool) => tool.name);
