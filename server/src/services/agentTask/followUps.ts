import { randomUUID } from "node:crypto";
import type { AgentFollowUp } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../prisma";
import { Errors } from "../../utils/response";
import { isCampusAssistantPublicTopicRestricted } from "../campusAssistant";
import type { AgentTaskTool } from "./tools";

/**
 * 跨天跟进：用户让拾小间“盯着”某件事（成绩出没出、某个通知有没有更新、快递到了没、报名开没开），
 * 每隔几小时用用户自己的模型开一个看不见的小任务去看一眼，和上次比；有变化再发消息，事情有了结果就收手。
 * 23:00 到 07:00 不去看，免得半夜打扰。
 */

export const FOLLOW_UP_CHANNEL = "followup";
export const FOLLOW_UP_SCHEDULE_PREFIX = "fu:";
const MAX_ACTIVE = 10;
const DUE_BATCH = 20;
const QUIET_START = 23;
const QUIET_END = 7;
const BEIJING_OFFSET_MS = 8 * 3_600_000;

export function isFollowUpScheduleId(scheduleId: string) {
  return scheduleId.startsWith(FOLLOW_UP_SCHEDULE_PREFIX);
}

export function toFollowUpView(row: AgentFollowUp) {
  return {
    id: row.id,
    topic: row.topic,
    how: row.how,
    intervalHours: row.intervalHours,
    until: row.until.toISOString(),
    nextRunAt: row.nextRunAt.toISOString(),
    lastRunAt: row.lastRunAt?.toISOString() ?? null,
    lastSeen: row.lastSeen,
    lastError: row.lastError,
    runs: row.runs,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  };
}

export type AgentFollowUpView = ReturnType<typeof toFollowUpView>;

/** 夜里的时刻推到早上 7 点。 */
export function skipQuietHours(at: Date) {
  const local = new Date(at.getTime() + BEIJING_OFFSET_MS);
  const hour = local.getUTCHours();
  if (hour >= QUIET_END && hour < QUIET_START) return at;
  const dayOffset = hour >= QUIET_START ? 1 : 0;
  const morning = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + dayOffset, QUIET_END) - BEIJING_OFFSET_MS;
  return new Date(morning);
}

export async function listAgentFollowUps(userId: number, includeEnded = true) {
  const rows = await prisma.agentFollowUp.findMany({
    where: includeEnded
      ? { userId, OR: [{ status: "active" }, { updatedAt: { gte: new Date(Date.now() - 14 * 86_400_000) } }] }
      : { userId, status: "active" },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  return rows.map(toFollowUpView);
}

export async function updateAgentFollowUp(userId: number, id: string, patch: { status?: string; lastSeen?: string; intervalHours?: number; days?: number }) {
  const row = await prisma.agentFollowUp.findFirst({ where: { id, userId } });
  if (!row) throw Errors.notFound("没有这条跟进");
  const now = new Date();
  const reopening = patch.status === "active" && row.status !== "active";
  const data: Partial<AgentFollowUp> = {};
  if (patch.status) data.status = patch.status;
  if (patch.lastSeen !== undefined) data.lastSeen = patch.lastSeen.slice(0, 1_000);
  if (patch.intervalHours) {
    data.intervalHours = patch.intervalHours;
    data.nextRunAt = skipQuietHours(new Date(now.getTime() + patch.intervalHours * 3_600_000));
  }
  if (patch.days) data.until = new Date(now.getTime() + patch.days * 86_400_000);
  if (reopening) {
    if (await prisma.agentFollowUp.count({ where: { userId, status: "active" } }) >= MAX_ACTIVE) throw Errors.conflict(`最多同时跟进 ${MAX_ACTIVE} 件事`);
    if (!patch.days && row.until.getTime() < now.getTime()) data.until = new Date(now.getTime() + 7 * 86_400_000);
    data.nextRunAt ??= skipQuietHours(new Date(now.getTime() + row.intervalHours * 3_600_000));
  }
  const updated = await prisma.agentFollowUp.update({ where: { id }, data });
  return toFollowUpView(updated);
}

/** 到点的跟进各开一个看不见的任务；夜里的、上一次还没做完的往后挪。 */
export async function runDueAgentFollowUps(create: (row: AgentFollowUp) => Promise<{ id: string }>, now = new Date()) {
  const due = await prisma.agentFollowUp.findMany({ where: { status: "active", nextRunAt: { lte: now } }, orderBy: { nextRunAt: "asc" }, take: DUE_BATCH });
  let started = 0;
  for (const row of due) {
    if (row.until.getTime() <= now.getTime()) {
      await prisma.agentFollowUp.updateMany({ where: { id: row.id, status: "active" }, data: { status: "expired" } });
      continue;
    }
    const next = skipQuietHours(new Date(now.getTime() + row.intervalHours * 3_600_000));
    const quiet = skipQuietHours(now);
    // 先占住这一次，别的进程同时扫到时只有一个能改成功
    const claimed = await prisma.agentFollowUp.updateMany({
      where: { id: row.id, status: "active", nextRunAt: row.nextRunAt },
      data: { nextRunAt: quiet.getTime() > now.getTime() ? quiet : next },
    });
    if (claimed.count !== 1 || quiet.getTime() > now.getTime()) continue;
    let lastError = "";
    let lastTaskId = row.lastTaskId;
    let ran = false;
    try {
      const previous = row.lastTaskId ? await prisma.agentTask.findUnique({ where: { id: row.lastTaskId }, select: { status: true } }) : null;
      if (previous && (previous.status === "queued" || previous.status === "running" || previous.status === "paused")) {
        lastError = "上一次还没看完，这一次跳过了";
      } else {
        lastTaskId = (await create(row)).id;
        ran = true;
        started += 1;
      }
    } catch (error) {
      lastError = (error instanceof Error ? error.message : "没能开始").slice(0, 200);
    }
    await prisma.agentFollowUp.update({
      where: { id: row.id },
      data: { lastError, lastTaskId, ...(ran ? { lastRunAt: now, runs: { increment: 1 } } : {}) },
    }).catch(() => undefined);
  }
  return started;
}

/** 到点时交给模型的目标：它没有当初那次对话的上下文，所以要写全。 */
export function followUpGoal(row: Pick<AgentFollowUp, "id" | "topic" | "how" | "lastSeen" | "lastRunAt" | "until">) {
  const last = row.lastRunAt ? `${new Date(row.lastRunAt.getTime() + BEIJING_OFFSET_MS).toISOString().slice(5, 16).replace("T", " ")}` : "";
  return [
    `【跟进】${row.topic}`,
    row.how ? `怎么查：${row.how}` : "",
    `上次看到${last ? `（${last}）` : ""}：${row.lastSeen || "还没有记录，这是第一次看"}`,
    "这是跨天跟进的例行检查，用户这会儿不在旁边。按上面的办法查一遍，和上次看到的比：",
    "- 有变化，或者出现了用户在等的情况：用 notify_me 简短告诉用户（标题写清是哪件事）；没变化就不发消息。",
    `- 最后一定用 follow_up_update（id ${row.id}）把这次看到的情况写进 lastSeen，下次拿来比。`,
    "- 事情已经有了结果、不用再盯了：follow_up_update 把 status 设成 done，并在消息里告诉用户不再跟进了。",
    "成果写一两句就行。",
  ].filter(Boolean).join("\n");
}

// ---------- 工具 ----------

const createSchema = z.object({
  topic: z.string().trim().min(2).max(120).describe("盯着什么，一句话，比如“药物化学期末成绩出没出”“图书馆预约的书到没到馆”"),
  how: z.string().trim().max(600).optional().describe("每次怎么查：用哪个站内工具、看哪个网址、看到什么算有结果。到点时没有这次对话的上下文，要写得能照着做"),
  everyHours: z.number().int().min(1).max(72).optional().describe("每隔几小时看一次，默认 6；夜里 23 点到 7 点不看"),
  days: z.number().int().min(1).max(60).optional().describe("最多盯几天，默认 14；事情有结果会提前结束"),
}).strict();

const createTool: AgentTaskTool<typeof createSchema> = {
  name: "follow_up_create",
  description: "跨天跟进一件事：每隔几小时去看一眼，有变化才发消息告诉用户，有了结果就收手。用户说“帮我盯着…”“…出了告诉我”“有消息了叫我”这类要等好几天才有结果的事就用它（固定时间每天做的事用 task_schedule_create）。建好后当场先查一遍，用 follow_up_update 把现在的情况记进 lastSeen 当基线。用的是用户自己的模型额度。",
  schema: createSchema,
  usesNode: false,
  label: (args) => `开始跟进「${args?.topic || ""}」`,
  async execute(args, ctx) {
    if (ctx.task?.scheduleId && isFollowUpScheduleId(ctx.task.scheduleId)) return { ok: false, errorCode: "NOT_HERE", message: "这本身就是一次跟进检查，不能再开新的跟进" };
    if (isCampusAssistantPublicTopicRestricted(`${args.topic} ${args.how ?? ""}`, [])) return { ok: false, errorCode: "REJECTED", message: "这件事拾间AI 不能跟进" };
    const active = await prisma.agentFollowUp.findMany({ where: { userId: ctx.userId, status: "active" }, select: { id: true, topic: true } });
    const same = active.find((item) => item.topic === args.topic);
    if (same) return { ok: true, alreadyExists: true, id: same.id };
    if (active.length >= MAX_ACTIVE) return { ok: false, errorCode: "LIMIT", message: `已经在跟进 ${MAX_ACTIVE} 件事了，先用 follow_up_update 结束一件` };
    const now = new Date();
    const everyHours = args.everyHours ?? 6;
    const row = await prisma.agentFollowUp.create({
      data: {
        id: randomUUID(),
        userId: ctx.userId,
        schoolId: ctx.task?.schoolId ?? ctx.personal.schoolId ?? "",
        topic: args.topic,
        how: args.how ?? "",
        model: ctx.task?.keySource === "own" ? ctx.task.model : "",
        intervalHours: everyHours,
        until: new Date(now.getTime() + (args.days ?? 14) * 86_400_000),
        nextRunAt: skipQuietHours(new Date(now.getTime() + everyHours * 3_600_000)),
      },
    });
    return {
      ok: true,
      id: row.id,
      nextCheck: row.nextRunAt.toISOString(),
      until: row.until.toISOString(),
      hint: "已经开始跟进。现在先查一遍，用 follow_up_update 记下 lastSeen 当基线；成果里说清每隔多久看一次、盯到哪天、在拾小间的设置里能停掉",
    };
  },
};

const listSchema = z.object({}).strict();

const listTool: AgentTaskTool<typeof listSchema> = {
  name: "follow_up_list",
  description: "看正在跟进的事：盯着什么、多久看一次、上次看到什么、盯到哪天。",
  schema: listSchema,
  usesNode: false,
  label: () => "看正在跟进的事",
  async execute(_args, ctx) {
    const rows = await listAgentFollowUps(ctx.userId, false);
    return { ok: true, followUps: rows.map((item) => ({ id: item.id, topic: item.topic, how: item.how, everyHours: item.intervalHours, until: item.until, lastSeen: item.lastSeen, lastRunAt: item.lastRunAt })) };
  },
};

const updateSchema = z.object({
  id: z.string().trim().min(6).max(60).describe("follow_up_list 或 follow_up_create 给出的 id"),
  lastSeen: z.string().trim().max(1_000).optional().describe("这次看到的情况，写成下次能拿来比的样子（数字、状态、标题）"),
  status: z.enum(["active", "done", "stopped"]).optional().describe("done：有结果了不用再盯；stopped：用户说不用盯了；active：重新开始"),
  everyHours: z.number().int().min(1).max(72).optional().describe("改成每隔几小时看一次"),
  days: z.number().int().min(1).max(60).optional().describe("从现在起再盯几天"),
}).strict();

const updateTool: AgentTaskTool<typeof updateSchema> = {
  name: "follow_up_update",
  description: "记下这次跟进看到的情况，或者结束、暂停、调整一件跟进。",
  schema: updateSchema,
  usesNode: false,
  label: (args) => (args?.status === "done" ? "这件事有结果了，不再跟进" : args?.status === "stopped" ? "停掉一件跟进" : "记下跟进看到的情况"),
  async execute(args, ctx) {
    const row = await prisma.agentFollowUp.findFirst({ where: { id: args.id, userId: ctx.userId }, select: { id: true } });
    if (!row) return { ok: false, errorCode: "NOT_FOUND", message: "没有这条跟进，先用 follow_up_list 看一下" };
    try {
      const view = await updateAgentFollowUp(ctx.userId, args.id, { status: args.status, lastSeen: args.lastSeen, intervalHours: args.everyHours, days: args.days });
      return { ok: true, status: view.status, nextCheck: view.status === "active" ? view.nextRunAt : null };
    } catch (error) {
      const status = (error as { status?: number })?.status;
      if (typeof status === "number" && status < 500 && error instanceof Error) return { ok: false, errorCode: "REJECTED", message: error.message };
      throw error;
    }
  },
};

export const FOLLOW_UP_TOOLS: AgentTaskTool<any>[] = [createTool, listTool, updateTool];
