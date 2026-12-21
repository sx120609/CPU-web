import { isDeepSeekOnlyEnabled } from "../deepSeek";
import { effectiveEffort, effortForModel, modelEffortLevels, type ReasoningEffort } from "../modelEffort";
import { randomUUID } from "node:crypto";
import type { AgentFollowUp, AgentTask, AgentTaskSchedule, AgentTaskStep } from "@prisma/client";
import { prisma } from "../../prisma";
import { Errors } from "../../utils/response";
import { getSchool } from "../../schools/registry";
import { isPlatformAdmin } from "../../schools/store";
import { beginMeteredLog, createAiMeter, runWithAiMeter } from "../aiCost";
import {
  buildAiPromptCacheKey,
  extractAiJsonTextResponse,
  readAiJsonTextStream,
  sendAiJsonRequestWithProviderFallback,
  type AiProviderCandidate,
} from "../aiJsonApi";
import { isCampusAssistantPublicTopicRestricted } from "../campusAssistant";
import { resolveForumAccess } from "../forumAccess";
import {
  MEMORY_CATEGORY_LABELS,
  PERSONAL_AGENT_SCOPE_KEYS,
  PERSONAL_AGENT_SCOPE_LABELS,
  personalAgentStore,
  type PersonalAgentScopeKey,
} from "../personalAgent/store";
import { shanghaiNowParts } from "../personalAgent/types";
import {
  closeAllPersonalNodes,
  getPersonalNodeState,
  onPersonalNodeChange,
  waitForPersonalNode,
  countOnlinePersonalNodes,
} from "../personalNode/hub";
import { getSiteConfig, isAiProviderReady, resolveAiServiceCandidatesForScene } from "../siteSettings";
import { AGENT_TASK_NOTICE_SOURCE, wechatReachable } from "./assistantTools";
import { describeSkillsForPrompt } from "./skills";
import { PERSONAL_NODE_EXTRAS_VERSION } from "../personalNode/protocol";
import { TOOL_NOTIFICATION_CATEGORY } from "../toolReminders";
import { dispatchRecentWechatNotifications } from "../wechatService";
import { buildAgentPersonalContext } from "./personalContext";
import { getAgentWatchSettings, setAgentWatch, setWakeRunner, startProactiveWatch, type AgentWatchSettings, type WakeDecision, type WakeInput, type WatchLevel } from "./watch";
import { buildWakePrompt, parseWakeDecision } from "./wake";
import { effortProbeDue, probeAndStoreModelEffort } from "./effortProbe";
import { AgentTaskModelError, classifyUpstreamError, taskTokensUsed } from "./billing";
import { agentTaskAllowedFor, getAgentTaskConfig, type AgentTaskConfig, type AgentTaskRelay } from "./config";
import {
  agentTaskVoiceHints,
  AGENT_TASK_STOP_REASON,
  agentTaskFollowContent,
  parseAgentTaskContext,
  completionNeedsNotice,
  runAgentTask,
  type AgentTaskDeps,
  type AgentTaskModelReply,
  type AgentTaskRecord,
  type AgentTaskStatus,
  type AgentTaskStepRecord,
} from "./engine";
import {
  describeRelayModels,
  fetchRelayKeyStatus,
  fetchRelayTokenUsage,
  getUserRelayKey,
  getUserRelayKeyGroup,
  listUserRelayModels,
  describeModelEffort,
  settleUserRelayModel,
  type RelayModelDetail,
} from "./keys";
import {
  DEFAULT_QUOTA_PER_UNIT,
  estimateListCostUsd,
  getRelayCatalog,
  relayEndpointKind,
  relayEndpointUrl,
  relayFallbackActive,
  relayFallbackDecision,
  relaySpendBetween,
  rememberRelayFallback,
  type RelayCatalog,
  type RelayEndpointKind,
  type RelaySpendMark,
} from "./relayCatalog";
import {
  createAgentTaskSchedule,
  runDueAgentTaskSchedules,
  type AgentTaskScheduleInput,
} from "./schedules";
import {
  agentTaskSource,
  claimPendingApproval,
  createAgentApproval,
  finishApproval,
  recordAgentAction,
  toApprovalView,
} from "./approvals";
import { FOLLOW_UP_CHANNEL, FOLLOW_UP_SCHEDULE_PREFIX, followUpGoal, isFollowUpScheduleId, listAgentFollowUps, runDueAgentFollowUps } from "./followUps";
import { describeAgentPermissionsForPrompt, getAgentPermissionLevels } from "./permissions";
import { campusPlacesFor } from "./campusRoute";
import { describeProfileForPrompt, getAgentProfile, markProfileAsked } from "./profile";
import { describeProactiveKinds, getProactivePrefs } from "./proactive";
import { AGENT_TASK_TOOL_MAP, nodeErrorResult } from "./tools";

/**
 * 任务的排队、接管、续跑和对外的增删查。同一个进程里同一个人同时只跑一个任务，全站同时跑的有上限。
 * 进程要退出时把在跑的放回队列；进程被直接杀掉的，过两分钟由下一个进程接手。
 *
 * 模型费用：用户用自己在中转站的密钥（own），钱由中转站按 token 向用户结算，本站只数 token；
 * 管理员可以走站内线路（platform），成本记在站里。
 */

const DEFAULT_API_URL = "https://api.deepseek.com/chat/completions";
const SCENE_PLATFORM = "agent-task";
const SCENE_OWN = "agent-task-own";
const PUMP_INTERVAL_MS = 5_000;
const SCHEDULE_INTERVAL_MS = 30_000;
const LEASE_HEARTBEAT_MS = 30_000;
const STALE_RUNNING_MS = 2 * 60_000;
const KEEP_DAYS = 180;
const MAX_OPEN_TASKS_PER_USER = 10;
const MODEL_TIMEOUT_MS = 180_000;
const MAX_OUTPUT_TOKENS = 8_000;
/** 任务停下后过这么久再对一次账：中转站的扣费是攒着批量记的，马上查可能还没记上。 */
const RELAY_SPEND_RECHECK_MS = 10_000;
const RELAY_SPEND_MARK_WAIT_MS = 2_500;

export type AgentTaskKeySource = "own" | "platform";

export interface AgentTaskView {
  id: string;
  goal: string;
  title: string;
  status: AgentTaskStatus;
  pauseReason: string;
  message: string;
  keySource: AgentTaskKeySource;
  model: string;
  /** 这次任务最多用多少 token，0 不设上限。 */
  tokenLimit: number;
  /** 到目前为止用的 token：输入（含命中缓存的）加输出。 */
  usedTokens: number;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  /** 用自己的密钥时，这次任务前后密钥额度的差（美元）；查不到是 null。 */
  costUsd: number | null;
  /** 按中转站标价、分组倍率 1 估的美元；实际要乘密钥所在分组的倍率。估不了是 null。 */
  listCostUsd: number | null;
  stepCount: number;
  usesNode: boolean;
  /** 由定时任务开的。 */
  scheduled: boolean;
  /** 由哪个定时任务开的；手动开的为空。 */
  scheduleId: string;
  /** 空是拾间AI 的任务；xiaojian 是在拾小间里说的话。 */
  channel: string;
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

function keySourceOf(value: string): AgentTaskKeySource {
  return value === "platform" ? "platform" : "own";
}

const roundUsd = (value: number) => Math.round(value * 10_000) / 10_000;

function toView(row: AgentTask): AgentTaskView {
  const own = keySourceOf(row.keySource) === "own";
  return {
    id: row.id,
    goal: row.goal,
    title: row.title,
    status: row.status as AgentTaskStatus,
    pauseReason: row.pauseReason,
    message: row.error,
    keySource: keySourceOf(row.keySource),
    model: row.model,
    tokenLimit: row.tokenLimit,
    usedTokens: taskTokensUsed(row),
    inputTokens: Math.round(row.inputTokens),
    cachedTokens: Math.round(row.cachedTokens),
    outputTokens: Math.round(row.outputTokens),
    costUsd: own && row.relayCostUsd > 0 ? roundUsd(row.relayCostUsd) : null,
    listCostUsd: own && row.relayListCostUsd > 0 ? roundUsd(row.relayListCostUsd) : null,
    stepCount: row.stepCount,
    usesNode: row.usesNode,
    scheduled: Boolean(row.scheduleId),
    scheduleId: row.scheduleId,
    channel: row.channel,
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

function toRecord(row: AgentTask): AgentTaskRecord {
  return {
    id: row.id,
    userId: row.userId,
    schoolId: row.schoolId,
    goal: row.goal,
    status: row.status as AgentTaskStatus,
    pauseReason: row.pauseReason as AgentTaskRecord["pauseReason"],
    model: row.model,
    keySource: row.keySource,
    tokenLimit: row.tokenLimit,
    scheduleId: row.scheduleId,
    channel: row.channel,
    costMicros: row.costMicros,
    relayListCostUsd: row.relayListCostUsd,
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
/** 停在这些原因上要用户来处理，值得发一条站内通知。 */
const NOTIFY_PAUSE_REASONS = ["limit", "key", "balance", "model"];

/** 任务停下来时页面没开着：发一条站内通知，点进去就是这个任务。 */
async function notifyTaskStopped(row: AgentTask) {
  const done = row.status === "done";
  const failed = row.status === "failed";
  const waiting = row.status === "paused" && NOTIFY_PAUSE_REASONS.includes(row.pauseReason);
  if (!done && !failed && !waiting) return;
  if (listeners.has(row.id)) return;
  if (row.channel === XIAOJIAN_CHANNEL) {
    // 在拾小间里说的话：回复就是一条消息，点开回到拾小间
    const reply = row.result.replace(/[#*`>|]/gu, "").replace(/\s+/gu, " ").trim();
    await prisma.notification.create({
      data: {
        userId: row.userId,
        category: "system",
        level: "normal",
        title: done ? `拾小间：${reply.slice(0, 40) || "回你了"}` : failed ? "拾小间没能办完你说的事" : "拾小间停下了，等你处理",
        content: done ? reply.slice(0, 200) : row.error.slice(0, 200),
        source: "拾间AI",
        link: "/xiaojian",
        payload: JSON.stringify({ type: "xiaojian-reply", taskId: row.id, status: row.status, pauseReason: row.pauseReason }),
      },
    }).catch(() => undefined);
    return;
  }
  if (row.channel === FOLLOW_UP_CHANNEL) {
    // 跟进检查：有事它自己用 notify_me 说了；只有卡住了（密钥、余额、模型）才告诉用户一声
    if (done) return;
    await prisma.notification.create({
      data: {
        userId: row.userId,
        category: "system",
        level: "normal",
        title: failed ? "拾小间这次没能看成跟进的事" : "拾小间的跟进停下了，等你处理",
        content: row.error.slice(0, 200),
        source: "拾间AI",
        link: "/xiaojian",
        payload: JSON.stringify({ type: "agent-followup", taskId: row.id, status: row.status, pauseReason: row.pauseReason }),
      },
    }).catch(() => undefined);
    return;
  }
  // 定时任务（“主动找我”也是）做完了：要说的已经用 notify_me 说了，没说就是这次没什么要说的，不再发“任务做完了”
  if (done && !completionNeedsNotice(row, false)) return;
  // 做完了而且任务自己已经用 notify_me 把结果发给用户了：不再多发一条“任务做完了”
  if (done && !completionNeedsNotice(row, Boolean(await prisma.notification.findFirst({
    where: {
      userId: row.userId,
      source: AGENT_TASK_NOTICE_SOURCE,
      AND: [{ payload: { contains: '"type":"agent-task-notice"' } }, { payload: { contains: `"taskId":"${row.id}"` } }],
    },
    select: { id: true },
  }).catch(() => null)))) return;
  const name = row.title || row.goal.replace(/\s+/gu, " ").slice(0, 24);
  await prisma.notification.create({
    data: {
      userId: row.userId,
      category: "system",
      level: "normal",
      title: done ? `任务做完了：${name}` : failed ? `任务没能做完：${name}` : `任务停下了，等你处理：${name}`,
      content: done
        ? row.result.replace(/[#*`>\-|]/gu, "").replace(/\s+/gu, " ").trim().slice(0, 120)
        : row.error.slice(0, 200),
      source: "拾间AI",
      link: `/search?task=${row.id}`,
      payload: JSON.stringify({ type: "agent-task", taskId: row.id, status: row.status, pauseReason: row.pauseReason }),
    },
  }).catch(() => undefined);
}

async function updateTask(id: string, patch: Partial<AgentTaskRecord>) {
  const data: Record<string, unknown> = { ...patch };
  if (patch.status === "running") {
    const current = await prisma.agentTask.findUnique({ where: { id }, select: { startedAt: true } });
    if (current && !current.startedAt) data.startedAt = new Date();
    data.finishedAt = null;
  }
  if (patch.status && (TERMINAL.includes(patch.status) || patch.status === "paused")) data.finishedAt = new Date();
  const row = await prisma.agentTask.update({ where: { id }, data });
  if (patch.status && patch.status !== "running" && patch.status !== "queued") await notifyTaskStopped(row);
  emit(id, { type: "task", task: toView(row) });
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

const MAX_QUEUED_MESSAGES = 5;

/**
 * 加一步，序号由库来排：任务跑着的时候引擎和用户（发消息）都会往里写，
 * 撞了序号就取新的再来，谁也不会盖掉谁。
 */
async function appendStep(taskId: string, step: Omit<AgentTaskStepRecord, "seq">) {
  for (let attempt = 0; ; attempt += 1) {
    const last = (await prisma.agentTaskStep.aggregate({ where: { taskId }, _max: { seq: true } }))._max.seq ?? 0;
    try {
      const row = await prisma.agentTaskStep.create({ data: { taskId, seq: last + 1, ...step } });
      emit(taskId, { type: "step", step: toStepView(row) });
      return row.seq;
    } catch (error) {
      if (String((error as { code?: unknown })?.code ?? "") !== "P2002" || attempt >= 5) throw error;
    }
  }
}

/** 取走用户在任务进行中发来、还在排队的话，标成已经交给模型。 */
async function takeUserMessages(taskId: string) {
  const rows = await prisma.agentTaskStep.findMany({ where: { taskId, kind: "user", status: "running" }, orderBy: { seq: "asc" } });
  for (const row of rows) {
    const updated = await prisma.agentTaskStep.update({ where: { id: row.id }, data: { status: "done" } });
    emit(taskId, { type: "step", step: toStepView(updated) });
  }
  return rows.map((row) => row.label);
}

// ---------- 模型 ----------

export interface AgentTaskRoute { model: string; providers: AiProviderCandidate[] }

/** 站内线路（只给管理员）：后台单独指定了服务就先走它，拾间AI 的线路接在后面兜底。 */
export function resolveAgentTaskRoute(config: Pick<AgentTaskConfig, "serviceId" | "model">): AgentTaskRoute | null {
  const site = getSiteConfig();
  if (!site.aiReviewEnabled) return null;
  let providers: AiProviderCandidate[] = resolveAiServiceCandidatesForScene(site, "assistant");
  const model = isDeepSeekOnlyEnabled() ? site.assistantModel : config.model || site.assistantModel;
  const own = !isDeepSeekOnlyEnabled() && config.serviceId ? site.aiServices.find((service) => service.id === config.serviceId && service.disabled !== true) : null;
  if (own) {
    providers = [
      { serviceId: own.id, name: own.name, provider: own.provider, apiUrl: own.apiUrl, apiKey: own.apiKey },
      // 兜底线路上保持各自原来的模型，免得把指定服务的模型名发给不认得它的上游
      ...providers.filter((item) => item.serviceId !== own.id).map((item) => ({ ...item, model: item.model || site.assistantModel })),
    ];
  }
  providers = providers.map((item) => ({ ...item, scene: SCENE_PLATFORM }));
  const ready = providers.some((item) => isAiProviderReady({ provider: item.provider, apiUrl: item.apiUrl, apiKey: item.apiKey, model }));
  return ready ? { model, providers } : null;
}

/**
 * 用用户自己的密钥走中转站：只有这一条线路，不回退到站内线路（不替用户垫钱）。
 * kind 是走哪个接口，不给就按模型名定：Claude 走 Messages，OpenAI 系走 Responses，其它走 Chat Completions。
 */
export function buildRelayRoute(relay: AgentTaskRelay, key: string, model: string, kind: RelayEndpointKind = relayEndpointKind(model)): AgentTaskRoute {
  return {
    model,
    providers: [{ serviceId: "user-relay", name: relay.name, provider: "openai", apiUrl: relayEndpointUrl(relay, kind), apiKey: key, model, scene: SCENE_OWN }],
  };
}

interface ResolvedTaskRoute {
  route: AgentTaskRoute;
  own: boolean;
  relayName: string;
  /** 用户自己的密钥时才有：换接口重发要用。 */
  relay?: AgentTaskRelay;
  key?: string;
  catalog?: RelayCatalog | null;
  /** 用户给这个模型选的推理强度；没选是 undefined，用模型默认。 */
  effort?: ReasoningEffort;
}

async function resolveTaskRoute(task: { userId: number; keySource: string; model: string }): Promise<ResolvedTaskRoute> {
  const config = await getAgentTaskConfig();
  if (keySourceOf(task.keySource) === "platform") {
    const route = resolveAgentTaskRoute(config);
    if (!route) throw new AgentTaskModelError("other", "站内线路现在不可用");
    return { route: isDeepSeekOnlyEnabled() ? route : { ...route, model: task.model || route.model }, own: false, relayName: "" };
  }
  if (isDeepSeekOnlyEnabled()) throw new AgentTaskModelError("other", "全站 DeepSeek 模式下暂停个人密钥任务");
  const saved = await getUserRelayKey(task.userId);
  if (!saved) throw new AgentTaskModelError("auth", `还没有保存${config.relay.name}的密钥，或者保存的密钥读不出来了，重新贴一次。`);
  const model = task.model || saved.model;
  if (!model) throw new AgentTaskModelError("model", "还没有选模型。");
  const catalog = await getRelayCatalog(config.relay);
  const kind = relayEndpointKind(model, catalog?.models.get(model)?.endpoints);
  return {
    route: buildRelayRoute(config.relay, saved.key, model, kind),
    own: true,
    relayName: config.relay.name,
    relay: config.relay,
    key: saved.key,
    catalog,
    effort: effectiveEffort(model, saved.efforts[model]),
  };
}

/** 上游用户那边的问题，说成用户看得懂、知道去哪处理的话。句末带句号，后面还要接一句。 */
export function relayProblemMessage(problem: "auth" | "balance" | "model", relayName: string, model: string) {
  if (problem === "auth") return `${relayName}不认保存的密钥了（可能被删除、禁用或过期）。到${relayName}重新建一个密钥贴进来。`;
  if (problem === "balance") return `${relayName}那边的余额不够了，充值之后就能接着做。`;
  return `这个密钥在${relayName}用不了模型 ${model}（没有这个模型，或者密钥所在的分组不包含它），换一个模型。`;
}

/** 有的上游不认 stream_options：碰到一次就记住，之后不再带。 */
const usageOptionRejected = new Set<string>();

async function callTaskModel(resolved: ResolvedTaskRoute, input: Parameters<AgentTaskDeps["callModel"]>[0]): Promise<AgentTaskModelReply> {
  const meter = createAiMeter(false, resolved.own);
  return runWithAiMeter(meter, async () => {
    beginMeteredLog(null);
    const send = (route: AgentTaskRoute, includeUsage: boolean) => sendAiJsonRequestWithProviderFallback({
      providers: route.providers,
      fallbackEndpoint: DEFAULT_API_URL,
      model: route.model,
      temperature: 0.2,
      maxTokens: MAX_OUTPUT_TOKENS,
      messages: [{ role: "system", content: input.systemPrompt }, ...input.messages],
      // 同一个任务的每一轮用同一个键，上游才会把它们路由到同一份前缀缓存
      promptCacheKey: buildAiPromptCacheKey("agent-task-v1", [route.model, input.taskId]),
      enablePromptCacheRetention: true,
      stream: true,
      signal: input.signal,
      timeoutMs: MODEL_TIMEOUT_MS,
      cacheConversation: true,
      includeUsage,
      // 用户自己的密钥走 Responses 时按原生写法发；站内线路保持原样
      responsesNative: resolved.own,
      // 换了接口重发时模型没变，档位照旧；上游不认会自动去掉
      reasoningEffort: route.model === resolved.route.model ? resolved.effort : effortForModel(route.model, resolved.effort),
      thinkWithEffort: resolved.own,
    });
    const attempt = async (route: AgentTaskRoute) => {
      const primaryHost = hostOf(route.providers[0]?.apiUrl || "");
      let upstream = await send(route, !usageOptionRejected.has(primaryHost));
      if (!upstream.response.ok && upstream.response.status === 400 && !usageOptionRejected.has(hostOf(upstream.endpoint))) {
        const text = upstream.errorText || await upstream.response.clone().text().catch(() => "");
        if (/stream_options|include_usage/iu.test(text)) {
          usageOptionRejected.add(hostOf(upstream.endpoint));
          usageOptionRejected.add(primaryHost);
          upstream = await send(route, false);
        }
      }
      if (upstream.response.ok) return { upstream, failure: null };
      const text = upstream.errorText || await upstream.response.text().catch(() => "");
      return { upstream, failure: { status: upstream.response.status, text } };
    };

    const relay = resolved.own ? resolved.relay : undefined;
    const key = resolved.own ? resolved.key : undefined;
    const model = resolved.route.model;
    let route = resolved.route;
    let kind: RelayEndpointKind | "" = "";
    if (relay && key) {
      kind = relayFallbackActive(relay, model, input.taskId)
        ? "chat"
        : relayEndpointKind(model, resolved.catalog?.models.get(model)?.endpoints);
      route = buildRelayRoute(relay, key, model, kind);
    }
    let result = await attempt(route);
    if (result.failure && relay && key && kind && kind !== "chat") {
      const decision = relayFallbackDecision(result.failure.status, result.failure.text);
      if (decision.retry && !input.signal.aborted) {
        const chat = await attempt(buildRelayRoute(relay, key, model, "chat"));
        if (!chat.failure) {
          // 这个任务后面的步骤直接走 Chat Completions，不再每一轮先碰一次壁
          rememberRelayFallback(relay, model, input.taskId, decision.confirmed);
          console.warn("[agent-task] relay endpoint fallback", model, kind, result.failure.status, result.failure.text.slice(0, 120));
          kind = "chat";
          result = chat;
        } else if (classifyUpstreamError(result.failure.status, result.failure.text) === "other") {
          // 两个接口都不通：原来那个没说出原因，就按 Chat Completions 的报错来归类
          result = chat;
        }
      }
    }
    if (result.failure) {
      const { status, text } = result.failure;
      if (resolved.own) {
        const problem = classifyUpstreamError(status, text);
        if (problem !== "other") throw new AgentTaskModelError(problem, relayProblemMessage(problem, resolved.relayName, model), status);
      }
      throw new Error(`AI 请求失败：${status}${text ? ` ${text.slice(0, 160)}` : ""}`);
    }
    const content = await readAiJsonTextStream(result.upstream.response, result.upstream.mode, () => undefined);
    // 换过接口的话前面那次失败不计量，取最后一条
    const log = meter.logs[meter.logs.length - 1];
    const usage = { input: log?.input ?? 0, cached: log?.cached ?? 0, output: log?.output ?? 0 };
    return {
      content,
      costMicros: meter.costMicros,
      ...usage,
      ...(kind ? { endpoint: kind } : {}),
      listCostUsd: resolved.own ? estimateListCostUsd(resolved.catalog?.models.get(model)?.price, usage) : 0,
    };
  });
}

// ---------- 花了多少 ----------

async function readRelaySpendMark(userId: number): Promise<RelaySpendMark | null> {
  try {
    const config = await getAgentTaskConfig();
    const saved = await getUserRelayKey(userId);
    if (!saved) return null;
    const [usage, catalog] = await Promise.all([
      fetchRelayTokenUsage(config.relay, saved.key),
      getRelayCatalog(config.relay),
    ]);
    if (!usage) return null;
    return { hint: saved.hint, available: usage.available, used: usage.used, quotaPerUnit: catalog?.quotaPerUnit ?? DEFAULT_QUOTA_PER_UNIT };
  } catch {
    return null;
  }
}

/**
 * 任务这一段跑完后，把密钥额度的变化记到任务上。同一个人同时只跑一个任务，所以这段时间里的变化基本就是它花的；
 * 用户同时在别处用这把密钥的话会多算，页面上标的是“约”。
 */
async function settleRelaySpend(taskId: string, userId: number, before: RelaySpendMark, turn: number) {
  let recorded = 0;
  for (const delayMs of [0, RELAY_SPEND_RECHECK_MS]) {
    if (delayMs) {
      await new Promise<void>((resolve) => { setTimeout(resolve, delayMs).unref?.(); });
      // 这个人的下一个任务已经在跑、或者在这几秒里跑过了：再查就会把它花的也算进来
      if (shuttingDown || relaySpendTurns.get(userId) !== turn || [...running.values()].some((item) => item.userId === userId)) return;
    }
    const after = await readRelaySpendMark(userId);
    if (!after) return;
    const spent = relaySpendBetween(before, after);
    if (spent <= recorded) continue;
    const row = await prisma.agentTask.update({ where: { id: taskId }, data: { relayCostUsd: { increment: spent - recorded } } }).catch(() => null);
    recorded = spent;
    if (row) emit(taskId, { type: "task", task: toView(row) });
  }
}

/** 每个人用自己的密钥开跑过几段，用来认出“等复查的这几秒里又跑了别的”。 */
const relaySpendTurns = new Map<number, number>();

async function runWithRelaySpend(taskId: string, userId: number, keySource: string, run: () => Promise<void>) {
  if (keySourceOf(keySource) !== "own") return run();
  const turn = (relaySpendTurns.get(userId) ?? 0) + 1;
  relaySpendTurns.set(userId, turn);
  const reading = readRelaySpendMark(userId);
  // 开跑前的读数最多等一小会儿：中转站慢的话不拖着任务
  await Promise.race([reading, new Promise<void>((resolve) => { setTimeout(resolve, RELAY_SPEND_MARK_WAIT_MS).unref?.(); })]);
  try {
    await run();
  } finally {
    void reading.then((before) => (before ? settleRelaySpend(taskId, userId, before, turn) : undefined)).catch(() => undefined);
  }
}

function hostOf(url: string) {
  try { return new URL(url).hostname.toLowerCase(); } catch { return ""; }
}

// ---------- 现场 ----------

function describeNode(userId: number) {
  const node = getPersonalNodeState(userId);
  if (!node.online) return "【电脑】不在线：查网页、读公开文档由服务器代办（读不到要登录的内容）；点网页、存取文件、运行命令要等电脑上线。";
  const features = node.features ?? [];
  const extras = [
    features.includes("browser.act") ? "可以点击和填写网页" : "只能读网页，不能点击和填写（用户没有允许，或桌面端版本旧）",
    features.includes("files.binary") ? "可以读 PDF、Word 等文档" : "",
    features.includes("files.download") ? "可以下载文件" : "",
    features.includes("system")
      ? "已打开完全权限：可以运行命令、读写任意位置的文件（computer_* 工具）"
      : "没有打开完全权限：computer_* 工具用不了，文件只能放在工作文件夹里",
    features.includes("files.patch")
      ? "改文件用 file_patch 只改要改的几行"
      : `桌面端版本旧（${node.appVersion || "未知"}），file_patch、后台命令、MCP 用不了；要用时告诉用户更新到 ${PERSONAL_NODE_EXTRAS_VERSION}`,
    features.includes("system.bg") ? "长时间跑的命令用 computer_start 放后台" : "",
    features.includes("mcp") ? "配置了 MCP 服务器，先用 mcp_tools 看有什么工具" : "",
  ].filter(Boolean).join("，");
  return `【电脑】在线（${node.platform || "桌面端"}），网页和文件工具可以用；${extras}。`;
}

async function describeSituation(task: AgentTaskRecord) {
  const [user, memories] = await Promise.all([
    prisma.user.findUnique({ where: { id: task.userId }, select: { nickname: true, studentSso: true } }),
    personalAgentStore.listMemories(task.userId),
  ]);
  const now = shanghaiNowParts(new Date());
  const scopes = PERSONAL_AGENT_SCOPE_KEYS.map((key) => PERSONAL_AGENT_SCOPE_LABELS[key].title).join("、");
  const [watch, levels, followUps, profile, proactive, school, skills] = await Promise.all([
    getAgentWatchSettings(task.userId),
    getAgentPermissionLevels(task.userId),
    listAgentFollowUps(task.userId, false).catch(() => []),
    getAgentProfile(task.userId),
    getProactivePrefs(task.userId),
    prisma.user.findUnique({ where: { id: task.userId }, select: { schoolId: true } }),
    describeSkillsForPrompt(task.userId),
  ]);
  const campus = campusPlacesFor(school?.schoolId || task.schoolId);
  const profileLines = describeProfileForPrompt(profile, campus);
  const kinds = describeProactiveKinds(proactive.prefs, proactive.level);
  const kindsOff = kinds.kinds.filter((item) => !item.on || item.pausedUntil).map((item) => item.title);
  const xiaojian = task.channel === XIAOJIAN_CHANNEL ? await describeXiaojianTalk(task, user?.nickname || "同学", watch) : "";
  return [
    xiaojian,
    `【用户】昵称：${user?.nickname || "同学"}；${user?.studentSso ? "已绑定学号" : "站内账号，未绑定学号"}。任务是用户本人发起的，${scopes}这些站内数据都可以直接读。`,
    `【现在】北京时间 ${now.date} ${now.time}（${now.weekday}）。`,
    describeNode(task.userId),
    task.scheduleId ? "【来由】这是用户设的定时任务，到点自动开始的，用户这会儿不一定在看；成果要写得不看过程也能读懂。" : "",
    watch.enabled
      ? `【主动找我】已开启（主动程度：${WATCH_LEVEL_NAMES[watch.level]}，不紧急的每天最多 ${kinds.cap} 条${kindsOff.length ? `；关掉了：${kindsOff.join("、")}` : ""}）：全天候留意课表、考试成绩、学校公告、论坛、出门换楼和饭点，什么时候找用户由你自己醒来判断。用户想改勤一点、少一点或者关掉时用 proactive_set；只想关掉某一类（比如“别给我推公告了”“别老说吃饭”）或者改每天几条，用 proactive_kinds_set。`
      : "【主动找我】没有开启。用户想让你“有事主动告诉我”“帮我盯着”时，用 proactive_set 打开。",
    profileLines.length
      ? `【你记得的关于用户的事】（用户在设置“它记住的关于我”里能看能改）\n${profileLines.join("\n")}\n听到新的（住哪、怎么去上课、提前几分钟到、口味忌口、作息），用 profile_update 记下；用户纠正你估的路上用时，用 route_correct。`
      : "【你记得的关于用户的事】还没有。听到用户住哪、怎么去上课、提前几分钟到、口味忌口这类，用 profile_update 记下，以后估出门时间、推荐吃什么都用得上。",
    campus ? `【校园地图】知道 ${campus.campus} 各楼的位置：问从哪到哪要多久、几点出门，用 campus_route；问吃什么，用 canteen_suggest（用户说吃了哪家，用 meal_log 记一下，下次避开）。` : "",
    describeAgentPermissionsForPrompt(levels),
    skills,
    followUps.length
      ? `【正在跟进】\n${followUps.slice(0, 10).map((item) => `- ${item.topic}（每 ${item.intervalHours} 小时看一次，盯到 ${item.until.slice(0, 10)}；id ${item.id}）`).join("\n")}`
      : "",
    memories.length
      ? `【用户让记住的事】\n${memories.slice(0, 30).map((item) => `- [${MEMORY_CATEGORY_LABELS[item.category]}] ${item.content}（id ${item.id}）`).join("\n")}`
      : "",
  ].filter(Boolean).join("\n");
}

export const XIAOJIAN_CHANNEL = "xiaojian";

/** 在拾小间里跟它说话时：它就是拾小间，像发消息一样回，并且记得前面聊过什么、主动说过什么。 */
async function describeXiaojianTalk(task: AgentTaskRecord, nickname: string, watch: AgentWatchSettings) {
  const thread = await recentXiaojianThread(task.userId, task.id);
  return [
    `【拾小间】用户是在“拾小间”里跟你说话。你就是拾小间：${nickname}的全天候私人助理，${watch.enabled ? `一直替他留意着（主动程度：${WATCH_LEVEL_NAMES[watch.level]}）` : "现在还没开始主动留意（用户可以让你用 proactive_set 打开）"}。`,
    "- 像发消息聊天一样回：final.answer 写一两句到一小段大白话，不写标题、不分章节、不写成报告；要办的事先用工具办完，再告诉用户办好了什么。",
    "- 用户问的是你前面主动说过的事，就接着那件事说；用户交代以后要提醒的，加日程、设定时或记住，不要只口头答应；要你盯着一件要等几天的事，用 follow_up_create 跟进。",
    "- 用户在拾小间里点了同意或者没同意你请示的事，会以“我同意了…”这样的话告诉你：简单回一句办好了没有就行。",
    "- title 随便写几个字；next 一般留空，除非真有用户多半想接着让你做的事。",
    thread.length ? `【最近在拾小间里的对话】（从早到晚）\n${thread.join("\n")}` : "",
  ].filter(Boolean).join("\n");
}

/** 拾小间里最近几天的来往：它主动发的消息、用户说的话和它的回复，按时间排好，给模型当上下文。 */
async function recentXiaojianThread(userId: number, excludeTaskId = "") {
  const since = new Date(Date.now() - 3 * 86_400_000);
  const [notices, tasks] = await Promise.all([
    prisma.notification.findMany({
      where: { userId, source: AGENT_TASK_NOTICE_SOURCE, createdAt: { gte: since }, payload: { contains: '"proactive":true' } },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { title: true, content: true, createdAt: true },
    }).catch(() => []),
    prisma.agentTask.findMany({
      where: { userId, channel: XIAOJIAN_CHANNEL, createdAt: { gte: since }, id: { not: excludeTaskId } },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { goal: true, result: true, createdAt: true },
    }).catch(() => []),
  ]);
  const clip = (text: string, max: number) => text.replace(/\s+/gu, " ").trim().slice(0, max);
  const lines: Array<{ at: number; text: string }> = [];
  for (const row of notices) lines.push({ at: row.createdAt.getTime(), text: `你主动发的「${clip(row.title, 40)}」${clip(row.content, 140)}` });
  for (const row of tasks) {
    lines.push({ at: row.createdAt.getTime(), text: `用户说：${clip(row.goal, 160)}` });
    if (row.result) lines.push({ at: row.createdAt.getTime() + 1, text: `你回：${clip(row.result, 160)}` });
  }
  return lines.sort((a, b) => a.at - b.at).slice(-12).map((line) => {
    const at = shanghaiNowParts(new Date(line.at));
    return `- ${at.date.slice(5)} ${at.time.slice(0, 5)} ${line.text}`;
  });
}

export type XiaojianItem =
  | { type: "notice"; key: string; at: string; title: string; content: string; link: string | null; read: boolean }
  | { type: "user"; key: string; at: string; text: string; taskId: string; queued: boolean }
  | { type: "reply"; key: string; at: string; text: string; taskId: string };

/** 拾小间页面：它主动发的消息和跟它的对话排成一条时间线；还没做完的那句单独给出状态。 */
export async function getXiaojianThread(actor: AgentTaskActor) {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [notices, tasks, watch, options] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: actor.userId, source: AGENT_TASK_NOTICE_SOURCE, createdAt: { gte: since }, payload: { contains: '"proactive":true' } },
      orderBy: { createdAt: "desc" },
      take: 60,
      select: { id: true, title: true, content: true, link: true, createdAt: true, readAt: true },
    }),
    prisma.agentTask.findMany({
      where: { userId: actor.userId, channel: XIAOJIAN_CHANNEL, createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      take: 40,
    }),
    getAgentWatchSettings(actor.userId),
    getAgentTaskOptions(actor).catch(() => null),
  ]);
  const steps = tasks.length
    ? await prisma.agentTaskStep.findMany({
      where: { taskId: { in: tasks.map((task) => task.id) }, kind: { in: ["user", "answer"] } },
      orderBy: [{ taskId: "asc" }, { seq: "asc" }],
      select: { taskId: true, seq: true, kind: true, label: true, detail: true, status: true, updatedAt: true },
    })
    : [];
  const items: XiaojianItem[] = notices.map((row) => ({
    type: "notice",
    key: `n${row.id}`,
    at: row.createdAt.toISOString(),
    title: row.title,
    content: row.content,
    link: row.link,
    read: Boolean(row.readAt),
  }));
  for (const task of tasks) {
    const own = steps.filter((step) => step.taskId === task.id);
    if (!own.some((step) => step.kind === "user" && step.label.trim() === task.goal.trim())) {
      items.push({ type: "user", key: `g${task.id}`, at: task.createdAt.toISOString(), text: task.goal, taskId: task.id, queued: false });
    }
    let answered = false;
    for (const step of own) {
      if (step.kind === "user") {
        items.push({ type: "user", key: `u${task.id}-${step.seq}`, at: step.updatedAt.toISOString(), text: step.label, taskId: task.id, queued: step.status === "running" });
      } else {
        answered = true;
        items.push({ type: "reply", key: `a${task.id}-${step.seq}`, at: step.updatedAt.toISOString(), text: step.detail, taskId: task.id });
      }
    }
    if (!answered && task.result) {
      items.push({ type: "reply", key: `r${task.id}`, at: (task.finishedAt ?? task.updatedAt).toISOString(), text: task.result, taskId: task.id });
    }
  }
  items.sort((a, b) => a.at.localeCompare(b.at));
  const latest = tasks[0];
  return {
    watch,
    items: items.slice(-120),
    /** 最近一句还没回完、或者停下等用户处理的：页面据此显示“正在…”或者处理卡片。 */
    pending: latest && latest.status !== "done" ? toView(latest) : null,
    key: options ? { enabled: options.enabled, hasKey: Boolean(options.key), platform: Boolean(options.platform), relayName: options.relay.name } : null,
  };
}

async function isProactiveSchedule(userId: number, scheduleId: string) {
  if (!scheduleId) return false;
  if (isFollowUpScheduleId(scheduleId)) return true;
  const row = await prisma.agentTaskSchedule.findFirst({ where: { id: scheduleId, userId }, select: { proactive: true } }).catch(() => null);
  return Boolean(row?.proactive);
}

/** 最近几天“主动找我”发过的消息，免得天天重复说同一件事。 */
async function recentProactiveNotices(userId: number) {
  const rows = await prisma.notification.findMany({
    where: {
      userId,
      source: AGENT_TASK_NOTICE_SOURCE,
      createdAt: { gte: new Date(Date.now() - 4 * 86_400_000) },
      payload: { contains: '"proactive":true' },
    },
    orderBy: { createdAt: "desc" },
    take: 6,
    select: { title: true, content: true, createdAt: true },
  }).catch(() => []);
  return rows.map((row) => {
    const at = shanghaiNowParts(row.createdAt);
    return `- ${at.date} ${at.time}「${row.title}」${row.content.replace(/\s+/gu, " ").slice(0, 160)}`;
  });
}

const WATCH_LEVEL_NAMES: Record<WatchLevel, string> = { low: "少", normal: "适中", high: "多" };

/** 最近两天用户在拾小间里跟它说过的话：醒来时好接着用户交代的事。 */
async function recentXiaojianChats(userId: number) {
  const rows = await prisma.agentTask.findMany({
    where: { userId, channel: XIAOJIAN_CHANNEL, createdAt: { gte: new Date(Date.now() - 2 * 86_400_000) } },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { goal: true, result: true, createdAt: true },
  }).catch(() => []);
  return rows.reverse().map((row) => {
    const at = shanghaiNowParts(row.createdAt);
    const reply = row.result.replace(/\s+/gu, " ").trim().slice(0, 120);
    return `- ${at.date.slice(5)} ${at.time.slice(0, 5)} 用户说：${row.goal.replace(/\s+/gu, " ").slice(0, 120)}${reply ? `；你回：${reply}` : ""}`;
  });
}


/**
 * 打开、关掉“主动找我”，或者改主动程度、要不要交给模型判断。
 * 旧版那条“每天固定时间”的定时任务一并停掉：现在什么时候找用户由模型自己定。
 */
export async function setAgentTaskProactive(actor: AgentTaskActor, input: { enabled: boolean; level?: WatchLevel; useModel?: boolean }): Promise<AgentWatchSettings> {
  await prisma.agentTaskSchedule.updateMany({ where: { userId: actor.userId, proactive: true, enabled: true }, data: { enabled: false } });
  return setAgentWatch(actor.userId, input.enabled, { level: input.level, useModel: input.useModel });
}

/**
 * “主动找我”醒来一次：让用户自己的模型看看现在要不要找用户、下次什么时候再看。
 * 用户没有密钥、没选模型、功能没对他开放时返回 null，由 watch.ts 改用固定格式的提醒。
 */
async function runAssistantWake(userId: number, input: WakeInput): Promise<WakeDecision | null> {
  const config = await getAgentTaskConfig();
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { nickname: true, role: true, schoolId: true } });
  if (!user || !agentTaskAllowedFor(config, isPlatformAdmin(user))) return null;
  const saved = await getUserRelayKey(userId);
  if (!saved) return null;
  const models = await listUserRelayModels(userId).catch(() => null);
  if (models) saved.model = await settleUserRelayModel(userId, saved, models, config.relay, await getRelayCatalog(config.relay));
  if (!saved.model) return null;
  const resolved = await resolveTaskRoute({ userId, keySource: "own", model: saved.model });
  // 自己醒来看一眼是小事：用户没给这个模型选过档位时用它最低的一档，省时间也省钱
  const effort = effortForModel(saved.model, saved.efforts[saved.model]) ?? modelEffortLevels(saved.model)?.[0];
  const [memories, recent, chats, profile] = await Promise.all([
    personalAgentStore.listMemories(userId).catch(() => []),
    recentProactiveNotices(userId),
    recentXiaojianChats(userId),
    getAgentProfile(userId),
  ]);
  const dorm = profile.fields?.dorm;
  // 宿舍是从电费查询看出来的、还没确认：问一次就够了
  const ask = dorm && !dorm.confirmed && !profile.asked?.dorm
    ? `你从电费查询看出用户可能住在「${dorm.value}」，还没跟用户确认过。如果这次正好要发消息，可以在末尾顺口问一句对不对、平时走路还是骑车去上课（只问这一次）；用户回答后会在拾小间里跟你说。`
    : "";
  const prompt = buildWakePrompt({
    ...input,
    brandName: getSchool(user.schoolId).brandName,
    nickname: user.nickname,
    memories: memories.slice(0, 20).map((item) => `- [${MEMORY_CATEGORY_LABELS[item.category]}] ${item.content}`),
    recent,
    chats,
    voice: agentTaskVoiceHints(saved.model),
    profile: describeProfileForPrompt(profile, campusPlacesFor(user.schoolId)),
    ask,
  });
  if (ask) await markProfileAsked(userId, "dorm").catch(() => undefined);
  return runWithAiMeter(createAiMeter(false, true), async () => {
    beginMeteredLog(null);
    const result = await sendAiJsonRequestWithProviderFallback({
      providers: resolved.route.providers,
      fallbackEndpoint: DEFAULT_API_URL,
      model: resolved.route.model,
      temperature: 0.3,
      maxTokens: 2_000,
      messages: [{ role: "system", content: prompt.system }, { role: "user", content: prompt.user }],
      timeoutMs: 90_000,
      responsesNative: true,
      reasoningEffort: effort,
    });
    if (!result.response.ok) throw new Error(`模型没有回应（${result.response.status}）`);
    const decision = parseWakeDecision(extractAiJsonTextResponse(await result.response.json(), result.mode));
    if (!decision) throw new Error("模型回的不是要的格式");
    return decision;
  });
}

async function buildToolContext(task: AgentTaskRecord, signal: AbortSignal, addArtifact: (file: { name: string; bytes: number }) => void) {
  const built = await buildAgentPersonalContext(task.userId, task.schoolId, signal);
  if (!built) throw new Error("账号不存在或已注销");
  const { user, schoolId, personal } = built;
  const actor: AgentTaskActor = { userId: task.userId, schoolId, isAdmin: task.keySource === "platform" || isPlatformAdmin(user) };
  return {
    userId: task.userId,
    signal,
    addArtifact,
    task: { id: task.id, scheduleId: task.scheduleId, model: task.model, keySource: task.keySource, schoolId },
    createSchedule: (input: { goal: string; kind: "daily" | "weekly"; timeOfDay: string; weekdays: number[] }) => createAgentTaskScheduleFor(actor, {
      ...input,
      tokenLimit: 0,
      keySource: task.keySource,
      ...(task.keySource === "own" && task.model ? { model: task.model } : {}),
    }),
    setProactive: (input: { enabled: boolean; level?: WatchLevel }) => setAgentTaskProactive(actor, input),
    proactiveRun: await isProactiveSchedule(task.userId, task.scheduleId),
    personal,
  };
}

async function buildDeps(task: { userId: number; keySource: string }): Promise<AgentTaskDeps> {
  const config = await getAgentTaskConfig();
  return {
    config,
    load: async (id) => {
      const row = await prisma.agentTask.findUnique({ where: { id } });
      return row ? toRecord(row) : null;
    },
    update: updateTask,
    lastStepSeq: async (id) => (await prisma.agentTaskStep.aggregate({ where: { taskId: id }, _max: { seq: true } }))._max.seq ?? 0,
    saveStep,
    appendStep,
    takeUserMessages,
    // 每一轮都重新取线路：用户中途换了密钥，下一轮就用新的
    callModel: async (input) => callTaskModel(await resolveTaskRoute({ userId: task.userId, keySource: task.keySource, model: input.model }), input),
    describeSituation,
    buildToolContext,
    nodeOnline: (userId) => getPersonalNodeState(userId).online,
    waitForNode: waitForPersonalNode,
    brandName: (schoolId) => getSchool(schoolId).brandName,
    permissions: (record) => getAgentPermissionLevels(record.userId),
    requestApproval: async (record, input) => {
      const { approval, duplicate } = await createAgentApproval({
        userId: record.userId,
        taskId: record.id,
        source: agentTaskSource(record),
        ...input,
        // 没人守着的（定时、跟进）发通知请用户来确认；当面交代的页面上就看得到
        notify: Boolean(record.scheduleId),
      });
      return { id: approval.id, duplicate };
    },
    recordAction: (record, input) => recordAgentAction({ userId: record.userId, taskId: record.id, source: agentTaskSource(record), ...input }),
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
    while (running.size < config.maxConcurrent && !shuttingDown) {
      const next = await prisma.agentTask.findFirst({
        where: {
          OR: [{ status: "queued" }, { status: "running", updatedAt: { lt: new Date(Date.now() - STALE_RUNNING_MS) } }],
          id: { notIn: [...running.keys()] },
          userId: { notIn: [...new Set([...running.values()].map((item) => item.userId))] },
        },
        orderBy: { createdAt: "asc" },
        select: { id: true, userId: true, status: true, updatedAt: true, keySource: true },
      });
      if (!next) break;
      // 按读到的状态和时间认领，被别的进程抢先了就看下一个
      const claimed = await prisma.agentTask.updateMany({
        where: { id: next.id, status: next.status, updatedAt: next.updatedAt },
        data: { status: "running" },
      });
      if (claimed.count !== 1) continue;
      launch(next.id, next.userId, next.keySource);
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

function launch(taskId: string, userId: number, keySource: string) {
  const controller = new AbortController();
  running.set(taskId, { controller, userId });
  const lease = setInterval(() => {
    void prisma.agentTask.updateMany({ where: { id: taskId, status: "running" }, data: { updatedAt: new Date() } }).catch(() => undefined);
  }, LEASE_HEARTBEAT_MS);
  lease.unref?.();
  void buildDeps({ userId, keySource })
    .then((deps) => runWithRelaySpend(taskId, userId, keySource, () => runAgentTask(taskId, controller.signal, deps)))
    .catch((error) => console.error("[agent-task] run failed", taskId, error))
    .finally(() => {
      clearInterval(lease);
      running.delete(taskId);
      void pump();
    });
}

let scheduling = false;

/** 到点的定时任务各开一个任务。 */
async function runSchedules() {
  if (!runnerStarted || shuttingDown || scheduling) return;
  scheduling = true;
  try {
    const started = await runDueAgentTaskSchedules(createTaskFromSchedule);
    const checks = await runDueAgentFollowUps(createTaskFromFollowUp);
    if (started || checks) void pump();
  } catch (error) {
    console.warn("[agent-task] schedules failed", error instanceof Error ? error.message : error);
  } finally {
    scheduling = false;
  }
}

/** 在拥有后台任务的那个进程里调用一次。 */
export function startAgentTaskRunner() {
  if (runnerStarted) return;
  runnerStarted = true;
  const timer = setInterval(() => void pump(), PUMP_INTERVAL_MS);
  timer.unref?.();
  const schedules = setInterval(() => void runSchedules(), SCHEDULE_INTERVAL_MS);
  schedules.unref?.();
  const cleanup = setInterval(() => void cleanupOldAgentTasks(), 6 * 60 * 60_000);
  cleanup.unref?.();
  // “主动找我”：代码定时比对成绩、考试、电费、借阅和课表；什么时候找用户由用户自己的模型醒来判断
  setWakeRunner(runAssistantWake);
  startProactiveWatch(() => shuttingDown);
  // 电脑连上了：把等着它的任务接着跑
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
  void runSchedules();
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
  // 操作记录、请示和收了手的跟进和任务一样只留 180 天。
  const before = new Date(Date.now() - KEEP_DAYS * 86_400_000);
  await prisma.agentActionLog.deleteMany({ where: { createdAt: { lt: before } } }).catch(() => undefined);
  await prisma.agentApproval.deleteMany({ where: { status: { not: "pending" }, createdAt: { lt: before } } }).catch(() => undefined);
  await prisma.agentFollowUp.deleteMany({ where: { status: { not: "active" }, updatedAt: { lt: before } } }).catch(() => undefined);
}

// ---------- 对外 ----------

export interface AgentTaskActor { userId: number; schoolId: string; isAdmin: boolean }

export async function requireAgentTaskEnabled(actor: AgentTaskActor) {
  const config = await getAgentTaskConfig();
  if (!agentTaskAllowedFor(config, actor.isAdmin)) throw Errors.forbidden("拾间AI 任务暂未开放");
  return config;
}

async function ownTask(userId: number, id: string) {
  const row = await prisma.agentTask.findFirst({ where: { id, userId } });
  if (!row) throw Errors.notFound("任务不存在");
  return row;
}

function platformAvailable(config: AgentTaskConfig, actor: Pick<AgentTaskActor, "isAdmin">) {
  if (!actor.isAdmin || !config.platformForAdmins) return null;
  return resolveAgentTaskRoute(config);
}

/**
 * 任务不再设 token 上限（2026-12-06 取消）：还没更新的页面和老的定时任务会带着数过来，
 * 一律当成不设。花多少由用户自己的密钥额度管，步数和时长的限度还在。
 */
export function normalizeTokenLimit(_value?: number) {
  return 0;
}

/** 新建任务前给页面看的：开没开、中转站在哪注册充值、密钥存没存、电脑在不在线。 */
export async function getAgentTaskOptions(actor: AgentTaskActor) {
  const config = await getAgentTaskConfig();
  const enabled = agentTaskAllowedFor(config, actor.isAdmin);
  const [saved, open, watch] = await Promise.all([
    enabled ? getUserRelayKey(actor.userId) : Promise.resolve(null),
    prisma.agentTask.count({ where: { userId: actor.userId, status: { in: ["queued", "running"] } } }),
    getAgentWatchSettings(actor.userId),
  ]);
  const platform = platformAvailable(config, actor);
  return {
    enabled,
    relay: { name: config.relay.name, signupUrl: config.relay.signupUrl, keyUrl: config.relay.keyUrl, topupUrl: config.relay.topupUrl },
    key: saved ? { hint: saved.hint, model: saved.model, efforts: saved.efforts } : null,
    /** 站内线路：只有管理员看得到。 */
    platform: platform ? { model: platform.model } : null,
    tokenLimitChoices: config.tokenLimitChoices,
    node: getPersonalNodeState(actor.userId),
    /** 桌面端到这一版才有补丁、后台命令和 MCP；节点版本比它旧时页面提示更新。 */
    desktopExtrasVersion: PERSONAL_NODE_EXTRAS_VERSION,
    openTasks: open,
    maxOpenTasks: MAX_OPEN_TASKS_PER_USER,
    maxSchedules: config.maxSchedulesPerUser,
    /** “主动找我”的设置：开没开、主动程度、交不交给模型判断。 */
    watch,
  };
}

/**
 * “发到我的电脑”：给用户自己发一条站内通知（绑了微信服务号的同时推到微信），
 * 里面是桌面客户端的下载页和用户想交给任务做的那句话，在电脑上打开就能接着做。
 * 只写一行通知，不在服务器上跑任何东西。
 */
export async function sendAgentTaskToComputer(actor: AgentTaskActor, input: { goal?: string }) {
  await requireAgentTaskEnabled(actor);
  const goal = (input.goal || "").trim().slice(0, 500);
  const lines = [
    "在电脑上打开这条消息，按下载页装好拾间桌面版，用同一个账号登录，它会自动连上，不用配对。",
    "装好后回到拾间AI 的“任务”，就能让它在你的电脑上读网页、下载文件、整理表格。",
  ];
  if (goal) lines.push(`你想交给它的事：${goal}`);
  await prisma.notification.create({
    data: {
      userId: actor.userId,
      category: TOOL_NOTIFICATION_CATEGORY,
      level: "normal",
      title: "在电脑上装拾间桌面版",
      content: lines.join("\n"),
      link: "/download",
      source: AGENT_TASK_NOTICE_SOURCE,
      payload: JSON.stringify({ type: "agent-task-to-computer" }),
    },
  });
  void dispatchRecentWechatNotifications().catch((error) => console.warn("[agent-task] wechat dispatch failed", error instanceof Error ? error.message : error));
  return { ok: true, wechat: await wechatReachable(actor.userId) };
}

/** 这个密钥现在能用哪些模型。中转站连不上或密钥失效时把原因带回去，页面照样能打开。 */
export async function getAgentTaskModels(actor: AgentTaskActor, fresh = false) {
  const config = await requireAgentTaskEnabled(actor);
  const saved = await getUserRelayKey(actor.userId);
  const details: Record<string, RelayModelDetail> = {};
  if (!saved) return { models: [] as string[], model: "", details, problem: "", message: "" };
  try {
    const models = await listUserRelayModels(actor.userId, { fresh });
    const catalog = await getRelayCatalog(config.relay);
    return {
      models,
      model: await settleUserRelayModel(actor.userId, saved, models, config.relay, catalog),
      /** 每个模型走哪个接口、标价多少、这把密钥按哪个分组几倍算；中转站没有公开价目时价钱是 null。 */
      details: describeRelayModels(models, catalog, await getUserRelayKeyGroup(actor.userId)),
      problem: "",
      message: "",
    };
  } catch (error) {
    const problem = error instanceof AgentTaskModelError ? error.problem : "other";
    return { models: [] as string[], model: saved.model, details, problem, message: error instanceof Error ? error.message : "模型列表暂时取不到" };
  }
}

/**
 * 测这个模型认哪几档推理强度（拿用户自己的密钥发几次极小的请求），结果全站共用。
 * 没测过、测过超过 30 天、或者用户点了“重新读取”（force）时才真的测。
 */
export async function detectAgentTaskModelEffort(actor: AgentTaskActor, model: string, force = false) {
  const config = await requireAgentTaskEnabled(actor);
  const saved = await getUserRelayKey(actor.userId);
  if (!saved) throw Errors.badRequest(`先保存${config.relay.name}的密钥`);
  const wanted = model.trim();
  const models = await listUserRelayModels(actor.userId);
  if (!models.includes(wanted)) throw Errors.badRequest("这个密钥用不了这个模型");
  if (!force && !effortProbeDue(wanted)) return { model: wanted, checked: false, problem: "", ...describeModelEffort(wanted) };
  const catalog = await getRelayCatalog(config.relay);
  const { outcome } = await probeAndStoreModelEffort({ relay: config.relay, key: saved.key, model: wanted, catalog });
  return {
    model: wanted,
    checked: outcome.status !== "failed",
    problem: outcome.status === "failed" ? outcome.reason : "",
    ...describeModelEffort(wanted),
  };
}

export async function getAgentTaskBalance(actor: AgentTaskActor) {
  const config = await requireAgentTaskEnabled(actor);
  const saved = await getUserRelayKey(actor.userId);
  if (!saved) return describeRelayKeyStatusEmpty();
  return fetchRelayKeyStatus(config.relay, saved.key);
}

function describeRelayKeyStatusEmpty() {
  return {
    remainingUsd: null as number | null,
    keyRemainingUsd: null as number | null,
    accountRemainingUsd: null as number | null,
    unlimited: false,
    usedUsd: null as number | null,
    name: "",
    expiresAt: null as string | null,
    modelLimits: null as string[] | null,
  };
}

interface TaskSource { keySource: AgentTaskKeySource; model: string }

/** 这次任务用谁的密钥、哪个模型。 */
async function resolveTaskSource(actor: AgentTaskActor, config: AgentTaskConfig, input: { keySource?: string; model?: string }): Promise<TaskSource> {
  const platform = platformAvailable(config, actor);
  const saved = await getUserRelayKey(actor.userId);
  const wantsPlatform = input.keySource === "platform" || (!input.keySource && !saved && Boolean(platform));
  if (wantsPlatform) {
    if (!platform) throw Errors.forbidden("站内线路只对管理员开放");
    return { keySource: "platform", model: platform.model };
  }
  if (isDeepSeekOnlyEnabled()) throw Errors.badRequest("全站 DeepSeek 模式下暂停个人密钥任务");
  if (!saved) throw Errors.badRequest(`先填上你在${config.relay.name}的密钥，任务用它来调用模型`);
  // 模型列表取得到就核对一下；中转站一时连不上不拦着，真用不了任务会停下来说明
  const models = await listUserRelayModels(actor.userId).catch(() => null);
  // 没指定模型（拾小间、定时任务）：系统给的默认跟着现在的默认走
  const fallback = !input.model?.trim() && models
    ? await settleUserRelayModel(actor.userId, saved, models, config.relay, await getRelayCatalog(config.relay))
    : saved.model;
  const model = (input.model || fallback || "").trim();
  if (!model) throw Errors.badRequest("先选一个模型");
  if (models && !models.includes(model)) throw Errors.badRequest("这个密钥用不了这个模型，换一个");
  return { keySource: "own", model };
}

export async function createAgentTask(
  actor: AgentTaskActor,
  input: { goal: string; tokenLimit: number; model?: string; keySource?: string; scheduleId?: string; channel?: string },
) {
  const config = await requireAgentTaskEnabled(actor);
  const goal = input.goal.trim();
  if (input.channel !== XIAOJIAN_CHANNEL && goal.length < 4) throw Errors.badRequest("把要做的事写具体一点");
  if (isCampusAssistantPublicTopicRestricted(goal, [])) throw Errors.badRequest("这个话题拾间AI 不能处理，换一个任务吧");
  const tokenLimit = normalizeTokenLimit(input.tokenLimit);
  const source = await resolveTaskSource(actor, config, input);
  const dayStart = new Date(`${shanghaiNowParts(new Date()).date}T00:00:00+08:00`);
  const [open, today] = await Promise.all([
    prisma.agentTask.count({ where: { userId: actor.userId, status: { in: ["queued", "running"] } } }),
    config.dailyTasksPerUser > 0 ? prisma.agentTask.count({ where: { userId: actor.userId, createdAt: { gte: dayStart } } }) : Promise.resolve(0),
  ]);
  if (open >= MAX_OPEN_TASKS_PER_USER) throw Errors.conflict(`已经有 ${open} 个任务在排队或进行，等一个做完再开`);
  if (config.dailyTasksPerUser > 0 && today >= config.dailyTasksPerUser) throw Errors.forbidden("今天开的任务已经到上限，明天再来");
  const row = await prisma.agentTask.create({
    data: {
      id: randomUUID(),
      userId: actor.userId,
      schoolId: actor.schoolId,
      goal,
      title: goal.replace(/\s+/gu, " ").slice(0, 24),
      status: "queued",
      model: source.model,
      keySource: source.keySource,
      tokenLimit,
      scheduleId: input.scheduleId ?? "",
      channel: input.channel === XIAOJIAN_CHANNEL || input.channel === FOLLOW_UP_CHANNEL ? input.channel : "",
    },
  });
  void pump();
  return toView(row);
}

async function createTaskFromSchedule(schedule: AgentTaskSchedule) {
  const user = await prisma.user.findUnique({ where: { id: schedule.userId }, select: { role: true, schoolId: true } });
  if (!user) throw new Error("账号不存在");
  return createAgentTask(
    { userId: schedule.userId, schoolId: schedule.schoolId || user.schoolId || "", isAdmin: isPlatformAdmin(user) },
    { goal: schedule.goal, tokenLimit: schedule.tokenLimit, model: schedule.model, keySource: schedule.keySource, scheduleId: schedule.id },
  );
}

/** 跟进到点：用用户自己的密钥开一个看不见的任务，看一眼、比一比、有事才说。 */
async function createTaskFromFollowUp(row: AgentFollowUp) {
  const user = await prisma.user.findUnique({ where: { id: row.userId }, select: { role: true, schoolId: true } });
  if (!user) throw new Error("账号不存在");
  return createAgentTask(
    { userId: row.userId, schoolId: row.schoolId || user.schoolId || "", isAdmin: false },
    { goal: followUpGoal(row), tokenLimit: 0, model: row.model, keySource: "own", scheduleId: `${FOLLOW_UP_SCHEDULE_PREFIX}${row.id}`, channel: FOLLOW_UP_CHANNEL },
  );
}

/** 建一个定时任务：先按现在的密钥和模型核对一遍，免得到点了才发现开不了。 */
export async function createAgentTaskScheduleFor(
  actor: AgentTaskActor,
  input: Omit<AgentTaskScheduleInput, "model" | "keySource"> & { model?: string; keySource?: string },
) {
  const config = await requireAgentTaskEnabled(actor);
  const tokenLimit = normalizeTokenLimit(input.tokenLimit);
  const source = await resolveTaskSource(actor, config, input);
  return createAgentTaskSchedule(actor, {
    ...input,
    tokenLimit,
    keySource: source.keySource,
    // 没特意选模型的不写死：以后换了默认模型，定时任务跟着换
    model: source.keySource === "own" && !input.model ? "" : source.model,
  });
}

export async function listAgentTasks(userId: number) {
  // 在拾小间里说的话按聊天显示在拾小间，不进任务列表
  const rows = await prisma.agentTask.findMany({ where: { userId, channel: "" }, orderBy: { createdAt: "desc" }, take: 40 });
  // 列表里不带成果正文
  return rows.map((row) => ({ ...toView(row), result: "" }));
}

export async function getAgentTask(userId: number, id: string) {
  const row = await ownTask(userId, id);
  const steps = await prisma.agentTaskStep.findMany({ where: { taskId: id }, orderBy: { seq: "asc" }, take: 800 });
  return { task: toView(row), steps: steps.map(toStepView) };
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
    if (claimed.count === 1) await updateTask(id, { status: "stopped", pauseReason: "", error: "" });
  }
  return { ok: true };
}

/** 任务还在跑的时候调 token 上限：下一轮就按新的算。 */
export async function setAgentTaskTokenLimit(userId: number, id: string, value: number) {
  const row = await ownTask(userId, id);
  if (TERMINAL.includes(row.status as AgentTaskStatus) && row.status !== "done") throw Errors.conflict("这个任务已经结束了");
  const tokenLimit = normalizeTokenLimit(value);
  const updated = await prisma.agentTask.update({ where: { id }, data: { tokenLimit } });
  emit(id, { type: "task", task: toView(updated) });
  return { task: toView(updated) };
}

/**
 * 任务还在做的时候再说一句：先排着，这一步做完就交给模型。
 * 任务已经停下的走 continueAgentTask。
 */
export async function sendAgentTaskMessage(actor: AgentTaskActor, id: string, input: { message: string }) {
  await requireAgentTaskEnabled(actor);
  const row = await ownTask(actor.userId, id);
  const message = input.message.trim();
  if (isCampusAssistantPublicTopicRestricted(message, [])) throw Errors.badRequest("这个话题拾间AI 不能处理");
  if (row.status !== "queued" && row.status !== "running") throw Errors.conflict("任务已经停下了");
  const queued = await prisma.agentTaskStep.count({ where: { taskId: id, kind: "user", status: "running" } });
  if (queued >= MAX_QUEUED_MESSAGES) throw Errors.conflict("排着的话有点多，等它处理完再说");
  const seq = await appendStep(id, { kind: "user", tool: "", label: message, status: "running", detail: "" });
  return { ok: true, seq };
}

/** 接着做：可以换模型，也可以补一句新的要求。早先带着上限的任务，接着做时上限一并去掉。 */
export async function continueAgentTask(
  actor: AgentTaskActor,
  id: string,
  input: { message: string; tokenLimit?: number; model?: string },
) {
  const config = await requireAgentTaskEnabled(actor);
  const row = await ownTask(actor.userId, id);
  if (!["paused", "done", "stopped"].includes(row.status)) throw Errors.conflict("这个任务现在不能接着做");
  const context = parseAgentTaskContext(row.context);
  if (!context.messages.length) throw Errors.conflict("这个任务还没开始过，重新开一个吧");
  const message = input.message.trim();
  if (message && isCampusAssistantPublicTopicRestricted(message, [])) throw Errors.badRequest("这个话题拾间AI 不能处理");
  const queued = await prisma.agentTaskStep.count({ where: { taskId: id, kind: "user", status: "running" } });
  if (row.status !== "paused" && !message && !queued) throw Errors.badRequest("写一句还要它做什么");
  const tokenLimit = normalizeTokenLimit(input.tokenLimit);
  let model = row.model;
  if (input.model && input.model !== row.model) {
    if (keySourceOf(row.keySource) !== "own") throw Errors.badRequest("站内线路的模型在后台改");
    model = (await resolveTaskSource(actor, config, { keySource: "own", model: input.model })).model;
  }
  const now = shanghaiNowParts(new Date());
  const node = getPersonalNodeState(actor.userId);
  const open = await prisma.agentTask.count({ where: { userId: actor.userId, status: { in: ["queued", "running"] } } });
  if (open >= MAX_OPEN_TASKS_PER_USER) throw Errors.conflict(`已经有 ${open} 个任务在排队或进行，等一个做完再接着做`);
  const claimed = await prisma.agentTask.updateMany({ where: { id, status: row.status }, data: { status: "queued" } });
  if (claimed.count !== 1) throw Errors.conflict("任务状态刚刚变了，刷新后再试");
  // 停下之前排着没来得及交出去的话，这次一起带上
  const said = [...await takeUserMessages(id), ...(message ? [message] : [])];
  if (message) await appendStep(id, { kind: "user", tool: "", label: message, status: "done", detail: "" });
  const situation = `现在是北京时间 ${now.date} ${now.time}；电脑${node.online ? "在线" : "不在线"}。可以继续调用工具，做完在 final 里交一份完整的新成果。`;
  context.messages.push({
    role: "user",
    kind: "follow",
    content: said.length ? agentTaskFollowContent(said, situation) : `【用户】接着做。\n【系统提示】${situation}`,
  });
  await updateTask(id, { status: "queued", pauseReason: "", error: "", tokenLimit, model, context: JSON.stringify(context) });
  void pump();
  return getAgentTask(actor.userId, id);
}

export async function deleteAgentTask(userId: number, id: string) {
  const row = await ownTask(userId, id);
  if (running.has(id) || row.status === "queued" || row.status === "running") throw Errors.conflict("任务还在进行，先停止再删除");
  await prisma.agentTask.delete({ where: { id } });
  return { ok: true };
}

/** 后台看的：线路是否就绪、有多少人存了密钥、有多少定时任务。 */
export async function describeAgentTaskSetup() {
  const config = await getAgentTaskConfig();
  const route = resolveAgentTaskRoute(config);
  const first = route?.providers[0];
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [keys, schedules, taskUsers] = await Promise.all([
    prisma.userAiKey.count(),
    prisma.agentTaskSchedule.count({ where: { enabled: true } }),
    prisma.agentTask.groupBy({ by: ["userId"], where: { createdAt: { gte: since } } }),
  ]);
  return {
    relay: config.relay,
    platform: { ready: Boolean(route), model: first?.model || route?.model || "", serviceName: first?.name || "" },
    savedKeys: keys,
    activeSchedules: schedules,
    /** 这会儿连着的拾间节点（桌面客户端）数。 */
    onlineNodes: countOnlinePersonalNodes(),
    /** 最近 30 天建过任务的人数。 */
    taskUsers30d: taskUsers.length,
  };
}

/** 后台看的：最近的任务和用量。站内线路的任务才有成本，用户自带密钥的只有 token。 */
export async function listAgentTasksForAdmin(limit = 50) {
  const rows = await prisma.agentTask.findMany({
    orderBy: { createdAt: "desc" },
    take: Math.max(1, Math.min(200, limit)),
    include: { user: { select: { id: true, nickname: true, username: true } } },
  });
  return rows.map((row) => ({
    id: row.id,
    user: { id: row.user.id, nickname: row.user.nickname },
    title: row.title,
    status: row.status,
    pauseReason: row.pauseReason,
    keySource: keySourceOf(row.keySource),
    model: row.model,
    tokenLimit: row.tokenLimit,
    usedTokens: taskTokensUsed(row),
    costYuan: Math.round(row.costMicros / 1e4) / 100,
    inputTokens: Math.round(row.inputTokens),
    cachedTokens: Math.round(row.cachedTokens),
    outputTokens: Math.round(row.outputTokens),
    modelCalls: row.modelCalls,
    stepCount: row.stepCount,
    usesNode: row.usesNode,
    scheduled: Boolean(row.scheduleId),
    createdAt: row.createdAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  }));
}

export function agentTaskRunnerStateForTests() {
  return { running: running.size, started: runnerStarted };
}

// ---------- 等用户确认的动作 ----------

/** 把用户的决定告诉那个任务：还在做就排进去，停了就接着做一轮（拾小间里就是它回一句）。 */
async function tellTaskAboutApproval(actor: AgentTaskActor, taskId: string, message: string) {
  if (!taskId) return;
  const row = await prisma.agentTask.findFirst({ where: { id: taskId, userId: actor.userId }, select: { status: true, context: true } });
  if (!row) return;
  try {
    if (row.status === "queued" || row.status === "running") await sendAgentTaskMessage(actor, taskId, { message });
    else if (row.context) await continueAgentTask(actor, taskId, { message });
  } catch (error) {
    // 任务那边接不上（比如已有太多任务在跑）：至少在过程里留一笔
    await appendStep(taskId, { kind: "system", tool: "", label: message.slice(0, 160), status: "done", detail: "" }).catch(() => undefined);
    console.warn("[agent-approval] tell task failed", error instanceof Error ? error.message : error);
  }
}

function summarizeToolOutput(output: unknown) {
  const record = output && typeof output === "object" ? output as Record<string, unknown> : {};
  if (record.ok === false) return { ok: false, text: String(record.message || "没能做成").slice(0, 200) };
  const brief = JSON.stringify(output ?? {}).slice(0, 400);
  return { ok: true, text: brief };
}

/** 同意一件工具类的事：按当初的参数由服务器去做。 */
export async function approveAgentApproval(actor: AgentTaskActor, id: string) {
  await requireAgentTaskEnabled(actor);
  const approval = await claimPendingApproval(actor.userId, id, "done");
  if (approval.proposal) {
    // 卡片类的要在用户自己的浏览器里发：放回去
    await prisma.agentApproval.update({ where: { id }, data: { status: "pending", decidedAt: null } });
    throw Errors.badRequest("这件事要在卡片里确认后发出");
  }
  const def = AGENT_TASK_TOOL_MAP.get(approval.tool);
  let result = { ok: false, text: "这个动作现在做不了了" };
  if (def) {
    const taskRow = approval.taskId ? await prisma.agentTask.findFirst({ where: { id: approval.taskId, userId: actor.userId } }) : null;
    const record: AgentTaskRecord = taskRow ? toRecord(taskRow) : {
      id: "", userId: actor.userId, schoolId: actor.schoolId, goal: "", channel: "", status: "done", pauseReason: "",
      model: "", keySource: "own", tokenLimit: 0, scheduleId: "", costMicros: 0, relayListCostUsd: 0,
      inputTokens: 0, cachedTokens: 0, outputTokens: 0, modelCalls: 0, stepCount: 0, usesNode: false,
      title: "", result: "", artifacts: "[]", context: "", error: "",
    };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120_000);
    try {
      const parsed = def.schema.safeParse(JSON.parse(approval.args || "{}"));
      if (!parsed.success) throw new Error("参数不对");
      const ctx = await buildToolContext(record, controller.signal, () => undefined);
      result = summarizeToolOutput(await def.execute(parsed.data, ctx));
    } catch (error) {
      const nodeError = nodeErrorResult(error);
      result = { ok: false, text: nodeError ? String((nodeError.result as { message: string }).message) : (error instanceof Error ? error.message : "没能做成").slice(0, 200) };
    } finally {
      clearTimeout(timer);
    }
  }
  await finishApproval(id, result.ok ? "done" : "failed", result.text);
  await recordAgentAction({ userId: actor.userId, taskId: approval.taskId, source: "approval", tool: approval.tool, category: approval.category, label: approval.label, status: result.ok ? "approved" : "failed", detail: result.ok ? "做好了" : result.text });
  await tellTaskAboutApproval(actor, approval.taskId, result.ok
    ? `我同意了「${approval.label}」，系统已经替你做好了。结果：${result.text}`
    : `我同意了「${approval.label}」，但没做成：${result.text}`);
  const updated = await prisma.agentApproval.findUniqueOrThrow({ where: { id } });
  return { approval: toApprovalView(updated), ok: result.ok, message: result.ok ? "做好了" : result.text };
}

/** 不同意。 */
export async function denyAgentApproval(actor: AgentTaskActor, id: string) {
  const approval = await claimPendingApproval(actor.userId, id, "denied");
  await recordAgentAction({ userId: actor.userId, taskId: approval.taskId, source: "approval", tool: approval.tool, category: approval.category, label: approval.label, status: "denied", detail: "你没同意" });
  if (approval.taskId) {
    await appendStep(approval.taskId, { kind: "system", tool: "", label: `你没同意：${approval.label}`, status: "done", detail: "" }).catch(() => undefined);
  }
  const updated = await prisma.agentApproval.findUniqueOrThrow({ where: { id } });
  return { approval: toApprovalView(updated) };
}

/** 卡片类的（发帖、私信…）用户在浏览器里发完了，回报一声。 */
export async function completeAgentApproval(actor: AgentTaskActor, id: string, input: { ok: boolean; summary: string }) {
  const approval = await claimPendingApproval(actor.userId, id, input.ok ? "done" : "failed");
  await finishApproval(id, input.ok ? "done" : "failed", input.summary);
  await recordAgentAction({ userId: actor.userId, taskId: approval.taskId, source: "approval", tool: approval.tool, category: approval.category, label: approval.label, status: input.ok ? "approved" : "failed", detail: input.summary || (input.ok ? "你确认后发出了" : "没发出去") });
  if (input.ok) await tellTaskAboutApproval(actor, approval.taskId, `我确认了「${approval.label}」，已经发出去了。${input.summary}`.trim());
  const updated = await prisma.agentApproval.findUniqueOrThrow({ where: { id } });
  return { approval: toApprovalView(updated) };
}

