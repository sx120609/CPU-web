import { randomUUID } from "node:crypto";
import { prisma } from "../../prisma";
import { Errors } from "../../utils/response";
import { TOOL_NOTIFICATION_CATEGORY } from "../toolReminders";
import { dispatchRecentWechatNotifications } from "../wechatService";
import { agentPermissionCategory } from "./permissions";

/**
 * “先问我”的动作和操作记录。
 * 工具类的（删日程、运行命令…）用户点同意后由服务器照原参数执行；
 * 卡片类的（发帖、私信…）在用户自己的浏览器里确认、可以先改再发，发完回报一声。
 * 不管哪种，做了、问了、被拦下、被拒绝都记一笔，用户在设置里能翻到。
 */

export const APPROVAL_TTL_MS = 7 * 86_400_000;
const NOTICE_SOURCE = "拾间AI";

export type AgentActionStatus = "done" | "failed" | "asked" | "approved" | "denied" | "blocked" | "expired";

export interface AgentActionInput {
  userId: number;
  taskId?: string;
  source?: string;
  tool: string;
  category: string;
  label: string;
  status: AgentActionStatus;
  detail?: string;
}

export async function recordAgentAction(input: AgentActionInput) {
  await prisma.agentActionLog.create({
    data: {
      userId: input.userId,
      taskId: input.taskId ?? "",
      source: input.source ?? "",
      tool: input.tool.slice(0, 60),
      category: input.category.slice(0, 30),
      label: input.label.slice(0, 160),
      status: input.status,
      detail: (input.detail ?? "").slice(0, 300),
    },
  }).catch((error) => console.warn("[agent-action] log failed", error instanceof Error ? error.message : error));
}

export function agentTaskSource(task: { channel?: string; scheduleId?: string }) {
  if (task.channel === "followup") return "followup";
  if (task.channel === "xiaojian") return "xiaojian";
  if (task.scheduleId) return "schedule";
  return "task";
}

export const AGENT_SOURCE_NAMES: Record<string, string> = { task: "任务", xiaojian: "拾小间", followup: "跟进", schedule: "定时任务", approval: "请示" };

export type AgentApprovalRow = Awaited<ReturnType<typeof prisma.agentApproval.findFirstOrThrow>>;

function parseJson(text: string) {
  try { return JSON.parse(text); } catch { return null; }
}

export function toApprovalView(row: AgentApprovalRow) {
  return {
    id: row.id,
    taskId: row.taskId,
    tool: row.tool,
    category: row.category,
    categoryTitle: agentPermissionCategory(row.category)?.title ?? "",
    label: row.label,
    args: parseJson(row.args) ?? {},
    proposal: row.proposal ? parseJson(row.proposal) : null,
    status: row.status,
    result: row.result,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  };
}

export type AgentApprovalView = ReturnType<typeof toApprovalView>;

/** 过期的标掉，顺手记一笔。 */
async function expireApprovals(userId: number) {
  const stale = await prisma.agentApproval.findMany({ where: { userId, status: "pending", expiresAt: { lt: new Date() } }, take: 50 });
  for (const row of stale) {
    const claimed = await prisma.agentApproval.updateMany({ where: { id: row.id, status: "pending" }, data: { status: "expired", decidedAt: new Date() } });
    if (claimed.count) await recordAgentAction({ userId, taskId: row.taskId, source: "approval", tool: row.tool, category: row.category, label: row.label, status: "expired", detail: "七天没确认，作废了" });
  }
}

export async function createAgentApproval(input: {
  userId: number;
  taskId: string;
  source: string;
  tool: string;
  category: string;
  label: string;
  args: unknown;
  proposal?: unknown;
  /** 没人守着（定时、跟进）：发一条通知请用户来确认。 */
  notify: boolean;
}) {
  const args = JSON.stringify(input.args ?? {}).slice(0, 20_000);
  const existing = await prisma.agentApproval.findFirst({ where: { userId: input.userId, status: "pending", tool: input.tool, args } });
  if (existing) return { approval: existing, duplicate: true };
  const approval = await prisma.agentApproval.create({
    data: {
      id: randomUUID(),
      userId: input.userId,
      taskId: input.taskId,
      tool: input.tool,
      category: input.category,
      label: input.label.slice(0, 160),
      args,
      proposal: input.proposal ? JSON.stringify(input.proposal).slice(0, 20_000) : "",
      expiresAt: new Date(Date.now() + APPROVAL_TTL_MS),
    },
  });
  await recordAgentAction({ userId: input.userId, taskId: input.taskId, source: input.source, tool: input.tool, category: input.category, label: input.label, status: "asked", detail: "等你确认" });
  if (input.notify) {
    await prisma.notification.create({
      data: {
        userId: input.userId,
        category: TOOL_NOTIFICATION_CATEGORY,
        level: "normal",
        title: "拾小间想替你做一件事",
        content: `${input.label}。点开看看，同意了它才会做。`,
        link: "/xiaojian",
        source: NOTICE_SOURCE,
        payload: JSON.stringify({ type: "agent-approval", approvalId: approval.id, taskId: input.taskId }),
      },
    }).catch(() => undefined);
    void dispatchRecentWechatNotifications().catch(() => undefined);
  }
  return { approval, duplicate: false };
}

export async function listAgentApprovals(userId: number, filter: { taskId?: string } = {}) {
  await expireApprovals(userId);
  const rows = await prisma.agentApproval.findMany({
    where: { userId, status: "pending", ...(filter.taskId ? { taskId: filter.taskId } : {}) },
    orderBy: { createdAt: "asc" },
    take: 30,
  });
  return rows.map(toApprovalView);
}

export async function listAgentActions(userId: number, limit = 100) {
  const rows = await prisma.agentActionLog.findMany({ where: { userId }, orderBy: { id: "desc" }, take: Math.min(Math.max(limit, 1), 200) });
  return rows.map((row) => ({
    id: row.id,
    taskId: row.taskId,
    source: row.source,
    sourceName: AGENT_SOURCE_NAMES[row.source] ?? "",
    tool: row.tool,
    category: row.category,
    categoryTitle: agentPermissionCategory(row.category)?.title ?? "",
    label: row.label,
    status: row.status,
    detail: row.detail,
    at: row.createdAt.toISOString(),
  }));
}

/** 认领一条还在等的：只有一个人（一个请求）能把它从 pending 改走。 */
export async function claimPendingApproval(userId: number, id: string, status: "done" | "failed" | "denied") {
  const row = await prisma.agentApproval.findFirst({ where: { id, userId } });
  if (!row) throw Errors.notFound("没有这件事");
  if (row.status !== "pending") throw Errors.conflict(row.status === "expired" ? "这件事已经过期了" : "这件事已经处理过了");
  if (row.expiresAt.getTime() < Date.now()) {
    await prisma.agentApproval.updateMany({ where: { id, status: "pending" }, data: { status: "expired", decidedAt: new Date() } });
    throw Errors.conflict("这件事已经过期了");
  }
  const claimed = await prisma.agentApproval.updateMany({ where: { id, status: "pending" }, data: { status, decidedAt: new Date() } });
  if (claimed.count !== 1) throw Errors.conflict("这件事已经处理过了");
  return row;
}

export async function finishApproval(id: string, status: "done" | "failed", result: string) {
  await prisma.agentApproval.update({ where: { id }, data: { status, result: result.slice(0, 600) } });
}
