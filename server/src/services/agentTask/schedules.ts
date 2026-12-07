import { randomUUID } from "node:crypto";
import type { AgentTaskSchedule } from "@prisma/client";
import { prisma } from "../../prisma";
import { Errors } from "../../utils/response";
import { isCampusAssistantPublicTopicRestricted } from "../campusAssistant";
import { getAgentTaskConfig } from "./config";
import { describeSchedule, isScheduleTime, nextScheduleRun, parseScheduleWeekdays, type ScheduleKind } from "./scheduleTime";

/**
 * 定时任务：到点自动开一个任务。每天或每周几的固定时间（北京时间）。
 * 到点时电脑不在线的，任务会等电脑上线后自动开始；上一次还没做完的，这一次跳过。
 */

/** 错过这么久就不补跑了（比如服务停了半天）。 */
const MAX_LATE_MS = 6 * 60 * 60_000;
const DUE_BATCH = 20;

/** “主动找我”那条定时任务在列表里显示的目标；实际要做什么写在任务开头的现场信息里。 */
export const PROACTIVE_GOAL = "主动找我：看一眼我接下来的课、考试、成绩、电费、借阅和消息，有要紧的才告诉我";
export const PROACTIVE_DEFAULT_TIME = "21:30";

export interface AgentTaskScheduleView {
  id: string;
  goal: string;
  kind: ScheduleKind;
  timeOfDay: string;
  weekdays: number[];
  /** “每天 08:00”这样的一句话。 */
  when: string;
  tokenLimit: number;
  model: string;
  keySource: string;
  enabled: boolean;
  nextRunAt: string;
  lastRunAt: string | null;
  lastTaskId: string;
  lastError: string;
  /** “主动找我”那一条。 */
  proactive: boolean;
}

export interface AgentTaskScheduleInput {
  goal: string;
  kind: ScheduleKind;
  timeOfDay: string;
  weekdays: number[];
  tokenLimit: number;
  model: string;
  keySource: string;
  proactive?: boolean;
}

function ruleOf(row: Pick<AgentTaskSchedule, "kind" | "timeOfDay" | "weekdays">) {
  return { kind: (row.kind === "weekly" ? "weekly" : "daily") as ScheduleKind, timeOfDay: row.timeOfDay, weekdays: parseScheduleWeekdays(row.weekdays) };
}

function toView(row: AgentTaskSchedule): AgentTaskScheduleView {
  const rule = ruleOf(row);
  return {
    id: row.id,
    goal: row.goal,
    kind: rule.kind,
    timeOfDay: rule.timeOfDay,
    weekdays: rule.weekdays,
    when: describeSchedule(rule),
    tokenLimit: row.tokenLimit,
    model: row.model,
    keySource: row.keySource,
    enabled: row.enabled,
    nextRunAt: row.nextRunAt.toISOString(),
    lastRunAt: row.lastRunAt?.toISOString() ?? null,
    lastTaskId: row.lastTaskId,
    lastError: row.lastError,
    proactive: row.proactive,
  };
}

function checkRule(input: Pick<AgentTaskScheduleInput, "kind" | "timeOfDay" | "weekdays">) {
  if (!isScheduleTime(input.timeOfDay)) throw Errors.badRequest("时间写成 08:00 这样");
  const weekdays = parseScheduleWeekdays(input.weekdays);
  if (input.kind === "weekly" && !weekdays.length) throw Errors.badRequest("选一下每周哪几天");
  return { kind: input.kind, timeOfDay: input.timeOfDay, weekdays: input.kind === "weekly" ? weekdays : [] };
}

export async function listAgentTaskSchedules(userId: number) {
  // 旧版“主动找我”那条（每天固定时间）已经不用了，不列出来
  const rows = await prisma.agentTaskSchedule.findMany({ where: { userId, proactive: false }, orderBy: { createdAt: "asc" } });
  return rows.map(toView);
}

export async function createAgentTaskSchedule(owner: { userId: number; schoolId: string }, input: AgentTaskScheduleInput) {
  const config = await getAgentTaskConfig();
  const goal = input.goal.trim();
  if (isCampusAssistantPublicTopicRestricted(goal, [])) throw Errors.badRequest("这个话题拾间AI 不能处理，换一个任务吧");
  const rule = checkRule(input);
  // “主动找我”不占定时任务的名额，每人只有一条
  if (input.proactive && await prisma.agentTaskSchedule.findFirst({ where: { userId: owner.userId, proactive: true }, select: { id: true } })) {
    throw Errors.conflict("已经打开过“主动找我”了");
  }
  const count = input.proactive ? 0 : await prisma.agentTaskSchedule.count({ where: { userId: owner.userId, proactive: false } });
  if (count >= config.maxSchedulesPerUser) throw Errors.conflict(`定时任务最多 ${config.maxSchedulesPerUser} 个，先删掉不用的`);
  const row = await prisma.agentTaskSchedule.create({
    data: {
      id: randomUUID(),
      userId: owner.userId,
      schoolId: owner.schoolId,
      goal,
      model: input.model,
      keySource: input.keySource,
      tokenLimit: 0,
      kind: rule.kind,
      timeOfDay: rule.timeOfDay,
      weekdays: rule.weekdays.join(","),
      nextRunAt: nextScheduleRun(rule, new Date()),
      proactive: Boolean(input.proactive),
    },
  });
  return toView(row);
}

export async function updateAgentTaskSchedule(userId: number, id: string, patch: Partial<Pick<AgentTaskScheduleInput, "goal" | "kind" | "timeOfDay" | "weekdays" | "tokenLimit">> & { enabled?: boolean }) {
  const row = await prisma.agentTaskSchedule.findFirst({ where: { id, userId } });
  if (!row) throw Errors.notFound("定时任务不存在");
  const data: Record<string, unknown> = {};
  if (patch.goal !== undefined) {
    const goal = patch.goal.trim();
    if (isCampusAssistantPublicTopicRestricted(goal, [])) throw Errors.badRequest("这个话题拾间AI 不能处理");
    data.goal = goal;
  }
  if (patch.tokenLimit !== undefined) data.tokenLimit = 0;
  if (patch.enabled !== undefined) data.enabled = patch.enabled;
  const current = ruleOf(row);
  const rule = checkRule({
    kind: patch.kind ?? current.kind,
    timeOfDay: patch.timeOfDay ?? current.timeOfDay,
    weekdays: patch.weekdays ?? current.weekdays,
  });
  const ruleChanged = patch.kind !== undefined || patch.timeOfDay !== undefined || patch.weekdays !== undefined;
  if (ruleChanged) Object.assign(data, { kind: rule.kind, timeOfDay: rule.timeOfDay, weekdays: rule.weekdays.join(",") });
  // 改了时间、或者重新打开：从现在起重新算下一次，不补跑停用期间错过的
  if (ruleChanged || (patch.enabled === true && !row.enabled)) data.nextRunAt = nextScheduleRun(rule, new Date());
  if (patch.enabled === true) data.lastError = "";
  return toView(await prisma.agentTaskSchedule.update({ where: { id }, data }));
}

export async function findProactiveSchedule(userId: number) {
  const row = await prisma.agentTaskSchedule.findFirst({ where: { userId, proactive: true } });
  return row ? toView(row) : null;
}

export async function deleteAgentTaskSchedule(userId: number, id: string) {
  await prisma.agentTaskSchedule.deleteMany({ where: { id, userId } });
  return { ok: true };
}

/**
 * 把到点的定时任务各开一个任务。create 抛出的错（没有密钥、功能关了、任务太多）记在这条定时任务上，
 * 用户在列表里看得到。
 */
export async function runDueAgentTaskSchedules(
  create: (schedule: AgentTaskSchedule) => Promise<{ id: string }>,
  now = new Date(),
) {
  const due = await prisma.agentTaskSchedule.findMany({
    // 旧版“主动找我”那条不再触发：现在由模型自己决定什么时候找用户（watch.ts）
    where: { enabled: true, proactive: false, nextRunAt: { lte: now } },
    orderBy: { nextRunAt: "asc" },
    take: DUE_BATCH,
  });
  let started = 0;
  for (const row of due) {
    // 先把下一次的时间写进去再干活：别的进程同时扫到这一条时只有一个能改成功
    const claimed = await prisma.agentTaskSchedule.updateMany({
      where: { id: row.id, enabled: true, nextRunAt: row.nextRunAt },
      data: { nextRunAt: nextScheduleRun(ruleOf(row), now) },
    });
    if (claimed.count !== 1) continue;
    let lastError = "";
    let lastTaskId = row.lastTaskId;
    let ran = false;
    try {
      if (now.getTime() - row.nextRunAt.getTime() > MAX_LATE_MS) {
        lastError = "这一次错过了时间，没有补跑";
      } else {
        const previous = row.lastTaskId
          ? await prisma.agentTask.findUnique({ where: { id: row.lastTaskId }, select: { status: true, pauseReason: true } })
          : null;
        if (previous && (previous.status === "queued" || previous.status === "running" || (previous.status === "paused" && previous.pauseReason === "node"))) {
          lastError = "上一次还没做完，这一次跳过了";
        } else {
          lastTaskId = (await create(row)).id;
          ran = true;
          started += 1;
        }
      }
    } catch (error) {
      lastError = (error instanceof Error ? error.message : "没能开始").slice(0, 200);
    }
    await prisma.agentTaskSchedule.update({
      where: { id: row.id },
      data: { lastError, lastTaskId, ...(ran ? { lastRunAt: now } : {}) },
    }).catch(() => undefined);
  }
  return started;
}
