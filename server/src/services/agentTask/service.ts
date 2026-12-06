import { randomUUID } from "node:crypto";
import type { AgentTask, AgentTaskStep } from "@prisma/client";
import { prisma } from "../../prisma";
import { Errors } from "../../utils/response";
import { getSchool } from "../../schools/registry";
import {
  beginMeteredLog,
  createAiMeter,
  getAiCostConfig,
  priceFor,
  runWithAiMeter,
  type AiCostConfig,
} from "../aiCost";
import {
  buildAiPromptCacheKey,
  readAiJsonTextStream,
  sendAiJsonRequestWithProviderFallback,
  type AiProviderCandidate,
} from "../aiJsonApi";
import { isCampusAssistantPublicTopicRestricted } from "../campusAssistant";
import { getCampusAssistantQuotaStatus } from "../campusAssistantQuota";
import { resolveForumAccess } from "../forumAccess";
import {
  MEMORY_CATEGORY_LABELS,
  PERSONAL_AGENT_SCOPE_KEYS,
  PERSONAL_AGENT_SCOPE_LABELS,
  personalAgentActive,
  personalAgentStore,
  type PersonalAgentScopeKey,
} from "../personalAgent/store";
import { shanghaiNowParts } from "../personalAgent/types";
import {
  closeAllPersonalNodes,
  getPersonalNodeState,
  onPersonalNodeChange,
  waitForPersonalNode,
} from "../personalNode/hub";
import { scheduleWidgetSessions } from "../scheduleWidgetSession";
import { getSiteConfig, isAiProviderReady, resolveAiServiceCandidatesForScene } from "../siteSettings";
import {
  chargeTaskUnits,
  estimateStepsForBudget,
  refundTaskUnits,
  resolveTokensPerUnit,
  settledTaskUnits,
  taskUsedUnits,
} from "./billing";
import { agentTaskAllowedFor, getAgentTaskConfig, type AgentTaskConfig } from "./config";
import {
  AGENT_TASK_STOP_REASON,
  parseAgentTaskContext,
  runAgentTask,
  type AgentTaskDeps,
  type AgentTaskModelReply,
  type AgentTaskRecord,
  type AgentTaskStatus,
  type AgentTaskStepRecord,
} from "./engine";

/**
 * 任务的排队、接管、续跑和对外的增删查。同一个进程里同一个人同时只跑一个任务，全站同时跑的有上限。
 * 进程要退出时把在跑的放回队列；进程被直接杀掉的，过两分钟由下一个进程接手。
 */

const DEFAULT_API_URL = "https://api.deepseek.com/chat/completions";
const SCENE = "agent-task";
const PUMP_INTERVAL_MS = 5_000;
const LEASE_HEARTBEAT_MS = 30_000;
const STALE_RUNNING_MS = 2 * 60_000;
const KEEP_DAYS = 180;
const MAX_OPEN_TASKS_PER_USER = 3;
const MODEL_TIMEOUT_MS = 180_000;
const MAX_OUTPUT_TOKENS = 8_000;

export interface AgentTaskView {
  id: string;
  goal: string;
  title: string;
  status: AgentTaskStatus;
  pauseReason: string;
  message: string;
  budgetUnits: number;
  chargedUnits: number;
  /** 到目前为止实际花的次数，保留一位小数。 */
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

export interface AgentTaskStepView {
  seq: number;
  kind: string;
  tool: string;
  label: string;
  status: string;
  detail: string;
  at: string;
}

export type AgentTaskEvent = { type: "task"; task: AgentTaskView } | { type: "step"; step: AgentTaskStepView } | { type: "end" };

// ---------- 事件 ----------

const listeners = new Map<string, Set<(event: AgentTaskEvent) => void>>();

export function subscribeAgentTask(taskId: string, listener: (event: AgentTaskEvent) => void) {
  const set = listeners.get(taskId) ?? new Set();
  set.add(listener);
  listeners.set(taskId, set);
  return () => {
    set.delete(listener);
    if (!set.size) listeners.delete(taskId);
  };
}

function emit(taskId: string, event: AgentTaskEvent) {
  for (const listener of listeners.get(taskId) ?? []) {
    try { listener(event); } catch { /* 一个页面的连接出错不影响任务 */ }
  }
}

// ---------- 读写 ----------

function parseArtifacts(raw: string) {
  try {
    const value = JSON.parse(raw || "[]");
    return Array.isArray(value)
      ? value.filter((item) => item && typeof item.name === "string").map((item) => ({ name: String(item.name), bytes: Number(item.bytes) || 0 }))
      : [];
  } catch {
    return [];
  }
}

function usedUnitsOf(row: Pick<AgentTask, "model" | "costMicros" | "modelCalls" | "context">, config: AgentTaskConfig, cost: AiCostConfig, endpoint?: string) {
  return taskUsedUnits({ config, cost, model: row.model, endpoint, costMicros: row.costMicros, modelCalls: row.modelCalls });
}

/** 列表用：不解析上下文，单价按模型名取（带域名的单价行只在详情里生效，差别只在小数位）。 */
function toView(row: AgentTask, config: AgentTaskConfig, cost: AiCostConfig, endpoint?: string): AgentTaskView {
  return {
    id: row.id,
    goal: row.goal,
    title: row.title,
    status: row.status as AgentTaskStatus,
    pauseReason: row.pauseReason,
    message: row.error,
    budgetUnits: row.budgetUnits,
    chargedUnits: row.chargedUnits,
    // 最后一轮可能略微超出上限，超出的部分不向用户收，也就不显示
    usedUnits: Math.min(row.budgetUnits, Math.round(usedUnitsOf(row, config, cost, endpoint) * 10) / 10),
    stepCount: row.stepCount,
    usesNode: row.usesNode,
    result: row.result,
    artifacts: parseArtifacts(row.artifacts),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    startedAt: row.startedAt?.toISOString() ?? null,
    finishedAt: row.finishedAt?.toISOString() ?? null,
  };
}

function toStepView(step: Pick<AgentTaskStep, "seq" | "kind" | "tool" | "label" | "status" | "detail" | "updatedAt">): AgentTaskStepView {
  return { seq: step.seq, kind: step.kind, tool: step.tool, label: step.label, status: step.status, detail: step.detail, at: step.updatedAt.toISOString() };
}

async function viewOf(row: AgentTask) {
  const [config, cost] = await Promise.all([getAgentTaskConfig(), getAiCostConfig()]);
  return toView(row, config, cost, parseAgentTaskContext(row.context).endpoint);
}

function toRecord(row: AgentTask): AgentTaskRecord {
  return {
    id: row.id,
    userId: row.userId,
    schoolId: row.schoolId,
    goal: row.goal,
    status: row.status as AgentTaskStatus,
    pauseReason: row.pauseReason as AgentTaskRecord["pauseReason"],
    model: row.model,
    budgetUnits: row.budgetUnits,
    chargedUnits: row.chargedUnits,
    chargedPoints: row.chargedPoints,
    costMicros: row.costMicros,
    inputTokens: row.inputTokens,
    cachedTokens: row.cachedTokens,
    outputTokens: row.outputTokens,
    modelCalls: row.modelCalls,
    stepCount: row.stepCount,
    usesNode: row.usesNode,
    title: row.title,
    result: row.result,
    artifacts: row.artifacts,
    context: row.context,
    error: row.error,
  };
}

const TERMINAL: AgentTaskStatus[] = ["done", "failed", "stopped"];

async function updateTask(id: string, patch: Partial<AgentTaskRecord>) {
  const data: Record<string, unknown> = { ...patch };
  if (patch.status === "running") {
    const current = await prisma.agentTask.findUnique({ where: { id }, select: { startedAt: true } });
    if (current && !current.startedAt) data.startedAt = new Date();
    data.finishedAt = null;
  }
  if (patch.status && (TERMINAL.includes(patch.status) || patch.status === "paused")) data.finishedAt = new Date();
  const row = await prisma.agentTask.update({ where: { id }, data });
  emit(id, { type: "task", task: await viewOf(row) });
  if (patch.status && patch.status !== "running") emit(id, { type: "end" });
}

async function saveStep(taskId: string, step: AgentTaskStepRecord) {
  const row = await prisma.agentTaskStep.upsert({
    where: { taskId_seq: { taskId, seq: step.seq } },
    create: { taskId, ...step },
    update: { label: step.label, status: step.status, detail: step.detail },
  });
  emit(taskId, { type: "step", step: toStepView(row) });
}

// ---------- 模型 ----------

export interface AgentTaskRoute { model: string; providers: AiProviderCandidate[] }

/** 任务走哪条线路：后台单独指定了服务（比如中转站）就先走它，拾间AI 的线路接在后面兜底。 */
export function resolveAgentTaskRoute(config: Pick<AgentTaskConfig, "serviceId" | "model">): AgentTaskRoute | null {
  const site = getSiteConfig();
  if (!site.aiReviewEnabled) return null;
  let providers: AiProviderCandidate[] = resolveAiServiceCandidatesForScene(site, "assistant");
  const model = config.model || site.assistantModel;
  const own = config.serviceId ? site.aiServices.find((service) => service.id === config.serviceId && service.disabled !== true) : null;
  if (own) {
    providers = [
      { serviceId: own.id, name: own.name, provider: own.provider, apiUrl: own.apiUrl, apiKey: own.apiKey },
      // 兜底线路上保持各自原来的模型，免得把中转站的模型名发给不认得它的上游
      ...providers.filter((item) => item.serviceId !== own.id).map((item) => ({ ...item, model: item.model || site.assistantModel })),
    ];
  }
  providers = providers.map((item) => ({ ...item, scene: SCENE }));
  const ready = providers.some((item) => isAiProviderReady({ provider: item.provider, apiUrl: item.apiUrl, apiKey: item.apiKey, model }));
  return ready ? { model, providers } : null;
}

/** 有的上游不认 stream_options：碰到一次就记住，之后不再带。 */
const usageOptionRejected = new Set<string>();

async function callTaskModel(route: AgentTaskRoute, input: Parameters<AgentTaskDeps["callModel"]>[0], paid: boolean): Promise<AgentTaskModelReply> {
  const meter = createAiMeter(paid);
  return runWithAiMeter(meter, async () => {
    beginMeteredLog(null);
    const send = (includeUsage: boolean) => sendAiJsonRequestWithProviderFallback({
      providers: route.providers,
      fallbackEndpoint: DEFAULT_API_URL,
      model: input.model || route.model,
      temperature: 0.2,
      maxTokens: MAX_OUTPUT_TOKENS,
      messages: [{ role: "system", content: input.systemPrompt }, ...input.messages],
      // 同一个任务的每一轮用同一个键，上游才会把它们路由到同一份前缀缓存
      promptCacheKey: buildAiPromptCacheKey("agent-task-v1", [input.model, input.taskId]),
      enablePromptCacheRetention: true,
      stream: true,
      signal: input.signal,
      timeoutMs: MODEL_TIMEOUT_MS,
      cacheConversation: true,
      includeUsage,
    });
    const primaryHost = hostOf(route.providers[0]?.apiUrl || "");
    let upstream = await send(!usageOptionRejected.has(primaryHost));
    if (!upstream.response.ok && upstream.response.status === 400 && !usageOptionRejected.has(hostOf(upstream.endpoint))) {
      const text = upstream.errorText || await upstream.response.clone().text().catch(() => "");
      if (/stream_options|include_usage/iu.test(text)) {
        usageOptionRejected.add(hostOf(upstream.endpoint));
        usageOptionRejected.add(primaryHost);
        upstream = await send(false);
      }
    }
    if (!upstream.response.ok) {
      const text = upstream.errorText || await upstream.response.text().catch(() => "");
      throw new Error(`AI 请求失败：${upstream.response.status}${text ? ` ${text.slice(0, 160)}` : ""}`);
    }
    const content = await readAiJsonTextStream(upstream.response, upstream.mode, () => undefined);
    const log = meter.logs[0];
    return {
      content,
      costMicros: meter.costMicros,
      input: log?.input ?? 0,
      cached: log?.cached ?? 0,
      output: log?.output ?? 0,
      endpoint: upstream.endpoint,
    };
  });
}

function hostOf(url: string) {
  try { return new URL(url).hostname.toLowerCase(); } catch { return ""; }
}

// ---------- 现场 ----------

async function describeSituation(task: AgentTaskRecord) {
  const [user, permissions] = await Promise.all([
    prisma.user.findUnique({ where: { id: task.userId }, select: { nickname: true, studentSso: true } }),
    personalAgentStore.getPermissions(task.userId),
  ]);
  const active = personalAgentActive(permissions);
  const memories = active && permissions.memory ? await personalAgentStore.listMemories(task.userId) : [];
  const now = shanghaiNowParts(new Date());
  const node = getPersonalNodeState(task.userId);
  const scopes = PERSONAL_AGENT_SCOPE_KEYS
    .map((key) => `${key}(${PERSONAL_AGENT_SCOPE_LABELS[key].title})=${active && permissions[key] ? "已授权" : "未授权"}`)
    .join("，");
  return [
    `【用户】昵称：${user?.nickname || "同学"}；${user?.studentSso ? "已绑定学号" : "站内账号，未绑定学号"}。站内数据授权：${scopes}。`,
    `【现在】北京时间 ${now.date} ${now.time}（${now.weekday}）。`,
    node.online
      ? `【电脑】在线（${node.platform || "桌面端"}），网页和文件工具可以用。`
      : "【电脑】不在线：网页和文件工具现在用不了，只能用站内工具。",
    memories.length
      ? `【用户让记住的事】\n${memories.slice(0, 30).map((item) => `- [${MEMORY_CATEGORY_LABELS[item.category]}] ${item.content}`).join("\n")}`
      : "",
  ].filter(Boolean).join("\n");
}

async function buildToolContext(task: AgentTaskRecord, signal: AbortSignal, addArtifact: (file: { name: string; bytes: number }) => void) {
  const [user, permissions, session] = await Promise.all([
    prisma.user.findUnique({ where: { id: task.userId }, select: { username: true, nickname: true, studentSso: true, role: true, schoolId: true } }),
    personalAgentStore.getPermissions(task.userId),
    scheduleWidgetSessions.latest(task.userId).catch(() => null),
  ]);
  if (!user) throw new Error("账号不存在或已注销");
  const active = personalAgentActive(permissions);
  // 没开个人模式的，站内数据一项都不读
  const effective = active
    ? permissions
    : { ...permissions, ...Object.fromEntries(PERSONAL_AGENT_SCOPE_KEYS.map((key) => [key, false])), memory: false };
  const schoolId = user.schoolId || task.schoolId;
  return {
    userId: task.userId,
    signal,
    addArtifact,
    personal: {
      userId: task.userId,
      username: user.username,
      nickname: user.nickname,
      studentSso: user.studentSso,
      role: user.role,
      schoolId,
      forumAccessEnabled: await resolveForumAccess(task.userId, user.role),
      permissions: effective as typeof permissions,
      jwxtToken: session?.token || null,
      // 后台任务没法弹窗恢复教务登录，当作已经重试过
      retriedAfterRecover: true,
      blockedScopes: new Set<PersonalAgentScopeKey>(),
      needsManualJwxtReauth: false,
      signal,
      now: new Date(),
    },
  };
}

async function buildDeps(route: AgentTaskRoute): Promise<AgentTaskDeps> {
  const [config, cost] = await Promise.all([getAgentTaskConfig(), getAiCostConfig()]);
  let paid = false;
  return {
    config,
    cost,
    load: async (id) => {
      const row = await prisma.agentTask.findUnique({ where: { id } });
      return row ? toRecord(row) : null;
    },
    update: updateTask,
    lastStepSeq: async (id) => (await prisma.agentTaskStep.aggregate({ where: { taskId: id }, _max: { seq: true } }))._max.seq ?? 0,
    saveStep,
    callModel: (input) => callTaskModel(route, input, paid),
    describeSituation,
    buildToolContext,
    charge: async (userId, units, charges) => {
      const result = await chargeTaskUnits(userId, units, charges);
      if (result.pointsSpent > 0) paid = true;
      return result;
    },
    refund: refundTaskUnits,
    nodeOnline: (userId) => getPersonalNodeState(userId).online,
    waitForNode: waitForPersonalNode,
    brandName: (schoolId) => getSchool(schoolId).brandName,
  };
}

// ---------- 调度 ----------

const running = new Map<string, { controller: AbortController; userId: number }>();
let runnerStarted = false;
let shuttingDown = false;
let pumping = false;
let pumpAgain = false;

async function pump() {
  if (!runnerStarted || shuttingDown) return;
  if (pumping) {
    pumpAgain = true;
    return;
  }
  pumping = true;
  try {
    const config = await getAgentTaskConfig();
    const route = resolveAgentTaskRoute(config);
    if (!route) return;
    while (running.size < config.maxConcurrent && !shuttingDown) {
      const next = await prisma.agentTask.findFirst({
        where: {
          OR: [{ status: "queued" }, { status: "running", updatedAt: { lt: new Date(Date.now() - STALE_RUNNING_MS) } }],
          id: { notIn: [...running.keys()] },
          userId: { notIn: [...new Set([...running.values()].map((item) => item.userId))] },
        },
        orderBy: { createdAt: "asc" },
        select: { id: true, userId: true, status: true, updatedAt: true },
      });
      if (!next) break;
      // 按读到的状态和时间认领，被别的进程抢先了就看下一个
      const claimed = await prisma.agentTask.updateMany({
        where: { id: next.id, status: next.status, updatedAt: next.updatedAt },
        data: { status: "running" },
      });
      if (claimed.count !== 1) continue;
      launch(next.id, next.userId, route);
    }
  } catch (error) {
    console.warn("[agent-task] pump failed", error instanceof Error ? error.message : error);
  } finally {
    pumping = false;
    if (pumpAgain) {
      pumpAgain = false;
      void pump();
    }
  }
}

function launch(taskId: string, userId: number, route: AgentTaskRoute) {
  const controller = new AbortController();
  running.set(taskId, { controller, userId });
  const lease = setInterval(() => {
    void prisma.agentTask.updateMany({ where: { id: taskId, status: "running" }, data: { updatedAt: new Date() } }).catch(() => undefined);
  }, LEASE_HEARTBEAT_MS);
  lease.unref?.();
  void buildDeps(route)
    .then((deps) => runAgentTask(taskId, controller.signal, deps))
    .catch((error) => console.error("[agent-task] run failed", taskId, error))
    .finally(() => {
      clearInterval(lease);
      running.delete(taskId);
      void pump();
    });
}

/** 在拥有后台任务的那个进程里调用一次。 */
export function startAgentTaskRunner() {
  if (runnerStarted) return;
  runnerStarted = true;
  const timer = setInterval(() => void pump(), PUMP_INTERVAL_MS);
  timer.unref?.();
  const cleanup = setInterval(() => void cleanupOldAgentTasks(), 6 * 60 * 60_000);
  cleanup.unref?.();
  // 电脑重新连上：把因为它掉线而停下的任务接着跑
  onPersonalNodeChange((userId, online) => {
    if (!online) return;
    void prisma.agentTask.updateMany({ where: { userId, status: "paused", pauseReason: "node" }, data: { status: "queued", pauseReason: "", error: "" } })
      .then((result) => { if (result.count) void pump(); })
      .catch(() => undefined);
  });
  const onExit = () => shutdownAgentTaskRunner();
  process.once("SIGTERM", onExit);
  process.once("SIGINT", onExit);
  void pump();
}

/** 进程要退出：在跑的放回队列，节点和页面的长连接都断开，免得拖住退出。 */
export function shutdownAgentTaskRunner() {
  shuttingDown = true;
  for (const { controller } of running.values()) controller.abort(AGENT_TASK_STOP_REASON.shutdown);
  for (const taskId of [...listeners.keys()]) emit(taskId, { type: "end" });
  closeAllPersonalNodes("restart");
}

async function cleanupOldAgentTasks() {
  await prisma.agentTask.deleteMany({
    where: { status: { in: TERMINAL }, updatedAt: { lt: new Date(Date.now() - KEEP_DAYS * 86_400_000) } },
  }).catch(() => undefined);
}

// ---------- 对外 ----------

export interface AgentTaskActor { userId: number; schoolId: string; isAdmin: boolean }

async function requireEnabled(actor: AgentTaskActor) {
  const config = await getAgentTaskConfig();
  if (!agentTaskAllowedFor(config, actor.isAdmin)) throw Errors.forbidden("拾间AI 任务暂未开放");
  return config;
}

async function ownTask(userId: number, id: string) {
  const row = await prisma.agentTask.findFirst({ where: { id, userId } });
  if (!row) throw Errors.notFound("任务不存在");
  return row;
}

/** 新建任务前给页面看的：开没开、能选几档、电脑在不在线、额度还剩多少。 */
export async function getAgentTaskOptions(actor: AgentTaskActor) {
  const config = await getAgentTaskConfig();
  const enabled = agentTaskAllowedFor(config, actor.isAdmin) && Boolean(resolveAgentTaskRoute(config));
  const [quota, open] = await Promise.all([
    getCampusAssistantQuotaStatus(actor.userId),
    prisma.agentTask.count({ where: { userId: actor.userId, status: { in: ["queued", "running"] } } }),
  ]);
  return {
    enabled,
    budgetChoices: config.budgetChoices.map((units) => ({ units, steps: estimateStepsForBudget(units, config.reserveUnits) })),
    maxBudgetUnits: config.maxBudgetUnits,
    node: getPersonalNodeState(actor.userId),
    quota: { remaining: quota.remaining, points: quota.points, totalRemaining: quota.totalRemaining, freePaused: Boolean(quota.freePaused) },
    openTasks: open,
    maxOpenTasks: MAX_OPEN_TASKS_PER_USER,
  };
}

export async function createAgentTask(actor: AgentTaskActor, input: { goal: string; budgetUnits: number }) {
  const config = await requireEnabled(actor);
  const route = resolveAgentTaskRoute(config);
  if (!route) throw Errors.forbidden("拾间AI 暂未启用");
  const goal = input.goal.trim();
  if (isCampusAssistantPublicTopicRestricted(goal, [])) throw Errors.badRequest("这个话题拾间AI 不能处理，换一个任务吧");
  const budgetUnits = Math.floor(input.budgetUnits);
  if (budgetUnits < 2 || budgetUnits > config.maxBudgetUnits) throw Errors.badRequest(`上限要在 2 到 ${config.maxBudgetUnits} 次之间`);
  const dayStart = new Date(`${shanghaiNowParts(new Date()).date}T00:00:00+08:00`);
  const [open, today, quota] = await Promise.all([
    prisma.agentTask.count({ where: { userId: actor.userId, status: { in: ["queued", "running"] } } }),
    config.dailyTasksPerUser > 0 ? prisma.agentTask.count({ where: { userId: actor.userId, createdAt: { gte: dayStart } } }) : Promise.resolve(0),
    getCampusAssistantQuotaStatus(actor.userId),
  ]);
  if (open >= MAX_OPEN_TASKS_PER_USER) throw Errors.conflict(`已经有 ${open} 个任务在排队或进行，等一个做完再开`);
  if (config.dailyTasksPerUser > 0 && today >= config.dailyTasksPerUser) throw Errors.forbidden("今天开的任务已经到上限，明天再来");
  if (quota.totalRemaining < 1) {
    throw Errors.forbidden(quota.freePaused ? "今天的免费额度已经发完，有 AI 点数才能开任务" : "今天的拾间AI 额度和点数都用完了，明天 00:00 恢复");
  }
  const row = await prisma.agentTask.create({
    data: {
      id: randomUUID(),
      userId: actor.userId,
      schoolId: actor.schoolId,
      goal,
      title: goal.replace(/\s+/gu, " ").slice(0, 24),
      status: "queued",
      model: route.model,
      budgetUnits,
    },
  });
  void pump();
  return viewOf(row);
}

export async function listAgentTasks(userId: number) {
  const [rows, config, cost] = await Promise.all([
    prisma.agentTask.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 40 }),
    getAgentTaskConfig(),
    getAiCostConfig(),
  ]);
  // 列表里不带成果正文
  return rows.map((row) => ({ ...toView(row, config, cost), result: "" }));
}

export async function getAgentTask(userId: number, id: string) {
  const row = await ownTask(userId, id);
  const steps = await prisma.agentTaskStep.findMany({ where: { taskId: id }, orderBy: { seq: "asc" }, take: 600 });
  return { task: await viewOf(row), steps: steps.map(toStepView) };
}

/** 把没在跑的任务按实际花的结算：多扣的退回。 */
async function settleIdleTask(row: AgentTask) {
  const [config, cost] = await Promise.all([getAgentTaskConfig(), getAiCostConfig()]);
  const context = parseAgentTaskContext(row.context);
  const target = settledTaskUnits({ usedUnits: usedUnitsOf(row, config, cost, context.endpoint), budgetUnits: row.budgetUnits, modelCalls: row.modelCalls });
  if (row.chargedUnits <= target) return { chargedUnits: row.chargedUnits, chargedPoints: row.chargedPoints, context: row.context };
  const { refunded, pointsReturned } = await refundTaskUnits(row.userId, row.chargedUnits - target, context.charges);
  return {
    chargedUnits: row.chargedUnits - refunded,
    chargedPoints: Math.max(0, row.chargedPoints - pointsReturned),
    context: JSON.stringify(context),
  };
}

export async function stopAgentTask(userId: number, id: string) {
  const row = await ownTask(userId, id);
  const live = running.get(id);
  if (live) {
    live.controller.abort(AGENT_TASK_STOP_REASON.user);
    return { ok: true };
  }
  if (row.status === "queued" || row.status === "paused" || row.status === "running") {
    // running 但不在这个进程里：上一个进程留下的，直接标成已停止
    const claimed = await prisma.agentTask.updateMany({ where: { id, status: row.status }, data: { status: "stopped" } });
    if (claimed.count === 1) await updateTask(id, { status: "stopped", pauseReason: "", error: "", ...(await settleIdleTask(row)) });
  }
  return { ok: true };
}

/** 接着做：可以追加次数，也可以补一句新的要求。 */
export async function continueAgentTask(actor: AgentTaskActor, id: string, input: { addUnits: number; message: string }) {
  const config = await requireEnabled(actor);
  const row = await ownTask(actor.userId, id);
  if (!["paused", "done", "stopped"].includes(row.status)) throw Errors.conflict("这个任务现在不能接着做");
  const context = parseAgentTaskContext(row.context);
  if (!context.messages.length) throw Errors.conflict("这个任务还没开始过，重新开一个吧");
  const message = input.message.trim();
  if (message && isCampusAssistantPublicTopicRestricted(message, [])) throw Errors.badRequest("这个话题拾间AI 不能处理");
  const addUnits = Math.max(0, Math.floor(input.addUnits));
  const budgetUnits = row.budgetUnits + addUnits;
  if (budgetUnits > config.maxBudgetUnits) throw Errors.badRequest(`一个任务最多 ${config.maxBudgetUnits} 次`);
  if (row.status !== "paused" && !message && !addUnits) throw Errors.badRequest("写一句还要它做什么");
  const quota = await getCampusAssistantQuotaStatus(actor.userId);
  if (quota.totalRemaining < 1) throw Errors.forbidden("拾间AI 额度和点数都用完了");
  const now = shanghaiNowParts(new Date());
  const node = getPersonalNodeState(actor.userId);
  context.messages.push({
    role: "user",
    kind: "follow",
    content: [
      message ? `【用户补充】${message}` : "【用户】接着做。",
      `【系统提示】现在是北京时间 ${now.date} ${now.time}；电脑${node.online ? "在线" : "不在线"}。${addUnits ? "用户追加了额度，" : ""}可以继续调用工具，做完在 final 里交一份完整的新成果。`,
    ].join("\n"),
  });
  const open = await prisma.agentTask.count({ where: { userId: actor.userId, status: { in: ["queued", "running"] } } });
  if (open >= MAX_OPEN_TASKS_PER_USER) throw Errors.conflict(`已经有 ${open} 个任务在排队或进行，等一个做完再接着做`);
  const claimed = await prisma.agentTask.updateMany({ where: { id, status: row.status }, data: { status: "queued" } });
  if (claimed.count !== 1) throw Errors.conflict("任务状态刚刚变了，刷新后再试");
  await updateTask(id, { status: "queued", pauseReason: "", error: "", budgetUnits, context: JSON.stringify(context) });
  void pump();
  return getAgentTask(actor.userId, id);
}

export async function deleteAgentTask(userId: number, id: string) {
  const row = await ownTask(userId, id);
  if (running.has(id) || row.status === "queued" || row.status === "running") throw Errors.conflict("任务还在进行，先停止再删除");
  if (row.status === "paused") await settleIdleTask(row);
  await prisma.agentTask.delete({ where: { id } });
  return { ok: true };
}

/** 后台看的：现在任务实际走哪条线路、哪个模型，一次约合多少钱。 */
export async function describeAgentTaskPricing() {
  const [config, cost] = await Promise.all([getAgentTaskConfig(), getAiCostConfig()]);
  const route = resolveAgentTaskRoute(config);
  const first = route?.providers[0];
  const model = first?.model || route?.model || "";
  const tokensPerUnit = resolveTokensPerUnit(config, cost);
  const price = priceFor(cost, model, first?.apiUrl || "");
  return {
    ready: Boolean(route),
    model,
    serviceName: first?.name || "",
    tokensPerUnit,
    /** 用户被扣一次，对应上游账单上的多少钱。 */
    unitYuan: Math.round(((price.input * tokensPerUnit) / 1e6 / config.markup) * 10_000) / 10_000,
    price: { match: price.match, input: price.input, cached: price.cached, output: price.output },
  };
}

/** 后台看的：最近的任务和花费。 */
export async function listAgentTasksForAdmin(limit = 50) {
  const [rows, config, cost] = await Promise.all([
    prisma.agentTask.findMany({
      orderBy: { createdAt: "desc" },
      take: Math.max(1, Math.min(200, limit)),
      include: { user: { select: { id: true, nickname: true, username: true } } },
    }),
    getAgentTaskConfig(),
    getAiCostConfig(),
  ]);
  return rows.map((row) => ({
    id: row.id,
    user: { id: row.user.id, nickname: row.user.nickname },
    title: row.title,
    status: row.status,
    pauseReason: row.pauseReason,
    model: row.model,
    budgetUnits: row.budgetUnits,
    chargedUnits: row.chargedUnits,
    chargedPoints: row.chargedPoints,
    usedUnits: Math.round(usedUnitsOf(row, config, cost, parseAgentTaskContext(row.context).endpoint) * 10) / 10,
    costYuan: Math.round(row.costMicros / 1e4) / 100,
    inputTokens: Math.round(row.inputTokens),
    cachedTokens: Math.round(row.cachedTokens),
    outputTokens: Math.round(row.outputTokens),
    modelCalls: row.modelCalls,
    stepCount: row.stepCount,
    usesNode: row.usesNode,
    createdAt: row.createdAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  }));
}

export function agentTaskRunnerStateForTests() {
  return { running: running.size, started: runnerStarted };
}
