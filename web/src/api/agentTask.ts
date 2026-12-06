import { request, type RequestOptions } from "./request";
import { buildSseHeaders, consumeSseResponse } from "./search";

/** 拾间AI 任务：交给它一件要做很多步的事，它在后台做，做完交一份成果。 */

export type AgentTaskStatus = "queued" | "running" | "paused" | "done" | "failed" | "stopped";

export interface AgentTask {
  id: string;
  goal: string;
  title: string;
  status: AgentTaskStatus;
  /** budget 次数上限用完；quota 账号额度用完；node 电脑掉线；upstream 模型没响应；restart 主站更新 */
  pauseReason: string;
  message: string;
  budgetUnits: number;
  chargedUnits: number;
  usedUnits: number;
  stepCount: number;
  usesNode: boolean;
  result: string;
  artifacts: Array<{ name: string; bytes: number }>;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface AgentTaskStep {
  seq: number;
  kind: "note" | "tool" | "system" | string;
  tool: string;
  label: string;
  status: "running" | "done" | "error" | "blocked" | string;
  detail: string;
  at: string;
}

export interface AgentTaskNodeState {
  online: boolean;
  deviceName?: string;
  platform?: string;
  lastSeenAt?: string;
}

export interface AgentTaskOptions {
  enabled: boolean;
  budgetChoices: Array<{ units: number; steps: number }>;
  maxBudgetUnits: number;
  node: AgentTaskNodeState;
  quota: { remaining: number; points: number; totalRemaining: number; freePaused: boolean };
  openTasks: number;
  maxOpenTasks: number;
}

export interface AgentTaskDetail { task: AgentTask; steps: AgentTaskStep[] }

const base = "/search/assistant/tasks";
const quiet: RequestOptions = { cacheTtlMs: 0 };

export const agentTaskApi = {
  options: (options?: RequestOptions) => request.get<AgentTaskOptions>(`${base}/options`, undefined, { ...quiet, ...options }),
  list: (options?: RequestOptions) => request.get<{ tasks: AgentTask[] }>(base, undefined, { ...quiet, ...options }),
  get: (id: string, options?: RequestOptions) => request.get<AgentTaskDetail>(`${base}/${encodeURIComponent(id)}`, undefined, { ...quiet, ...options }),
  create: (goal: string, budgetUnits: number, options?: RequestOptions) =>
    request.post<{ task: AgentTask }>(base, { goal, budgetUnits }, options),
  stop: (id: string, options?: RequestOptions) => request.post<{ ok: boolean }>(`${base}/${encodeURIComponent(id)}/stop`, {}, options),
  resume: (id: string, input: { addUnits: number; message: string }, options?: RequestOptions) =>
    request.post<AgentTaskDetail>(`${base}/${encodeURIComponent(id)}/continue`, input, options),
  remove: (id: string, options?: RequestOptions) => request.delete<{ ok: boolean }>(`${base}/${encodeURIComponent(id)}`, options),
};

export interface AgentTaskFollowHandlers {
  onSnapshot: (detail: AgentTaskDetail) => void;
  onTask: (task: AgentTask) => void;
  onStep: (step: AgentTaskStep) => void;
}

/**
 * 跟着一个任务的进展。任务停下（做完、暂停、失败）时这条流会自己结束，Promise 随之完成；
 * 网络断了会抛错，调用方决定要不要重连。
 */
export async function followAgentTask(id: string, handlers: AgentTaskFollowHandlers, signal: AbortSignal) {
  const headers = buildSseHeaders();
  delete headers["Content-Type"];
  const response = await fetch(`/api${base}/${encodeURIComponent(id)}/stream`, {
    method: "GET",
    headers,
    credentials: "include",
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    let message = "";
    try { message = String((await response.json())?.message ?? ""); } catch { /* 不是 JSON */ }
    throw new Error(message || `任务进度读不到（${response.status}）`);
  }
  await consumeSseResponse(response, (event, payload) => {
    if (event === "snapshot") handlers.onSnapshot(payload as AgentTaskDetail);
    else if (event === "task") handlers.onTask(payload as AgentTask);
    else if (event === "step") handlers.onStep(payload as AgentTaskStep);
  });
}
