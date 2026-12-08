import { request, type RequestOptions } from "./request";
import { buildSseHeaders, consumeSseResponse, type PersonalAgentProposal } from "./search";

/** 拾间AI 任务：交给它一件要做很多步的事，它在后台做，做完交一份成果。 */

export type AgentTaskStatus = "queued" | "running" | "paused" | "done" | "failed" | "stopped";
export type AgentTaskKeySource = "own" | "platform";

export interface AgentTask {
  id: string;
  goal: string;
  title: string;
  status: AgentTaskStatus;
  /** limit 到了 token 上限；key 密钥失效；balance 中转站余额不够；model 模型用不了；node 等电脑；upstream 模型没响应；restart 主站更新 */
  pauseReason: string;
  message: string;
  keySource: AgentTaskKeySource;
  model: string;
  /** 早先能给任务定 token 上限，现在一律是 0（不设）；老任务可能还带着数。 */
  tokenLimit: number;
  usedTokens: number;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  /** 用自己的密钥时：中转站实际扣掉的美元数（按密钥额度前后差算，读不到是 null）。 */
  costUsd?: number | null;
  /** 用自己的密钥时：按中转站标价（分组倍率 1）估的美元数，没有价格是 null。 */
  listCostUsd?: number | null;
  stepCount: number;
  usesNode: boolean;
  scheduled: boolean;
  result: string;
  artifacts: Array<{ name: string; bytes: number }>;
  createdAt: string;
  /** 由哪个定时任务开的；手动开的为空。 */
  scheduleId?: string;
  /** 空是拾间AI 的任务；xiaojian 是在拾小间里说的话。 */
  channel?: string;
  updatedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface AgentTaskStep {
  seq: number;
  /**
   * note 它说的话；tool 一步工具；system 开始、暂停、完成这类节点；
   * user 用户说的话（label 是原话，status 为 running 表示还排着没交给它）；
   * answer 一轮的成果（label 标题，detail 正文）；plan 计划清单（label 是 JSON：[{ text, state }]）。
   */
  kind: "note" | "tool" | "system" | "user" | "answer" | "plan" | string;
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
  features?: string[];
  appVersion?: string;
}

export interface AgentTaskOptions {
  enabled: boolean;
  /** 模型从哪家中转站走：名字，和去注册、建密钥、充值的页面。 */
  relay: { name: string; signupUrl: string; keyUrl: string; topupUrl: string };
  /** 存过的密钥，只有首尾几位。 */
  key: { hint: string; model: string; efforts?: Record<string, AgentTaskEffort> } | null;
  /** 站内线路，只有管理员有。 */
  platform: { model: string } | null;
  tokenLimitChoices: number[];
  node: AgentTaskNodeState;
  /** 桌面端到这一版才有补丁、后台命令和 MCP。 */
  desktopExtrasVersion?: string;
  openTasks: number;
  maxOpenTasks: number;
  maxSchedules: number;
  /** “主动找我”的设置。 */
  watch?: AssistantWatchSettings;
}

/** “主动找我”的主动程度：少 / 适中 / 多。 */
export type AssistantWatchLevel = "low" | "normal" | "high";
export interface AssistantWatchSettings { enabled: boolean; level: AssistantWatchLevel; useModel: boolean }

/** 推理强度。各家模型认的档位不同，每个模型认哪几档看 AgentTaskModelDetail.effortLevels。 */
export type AgentTaskEffort = "none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";
export const AGENT_TASK_EFFORT_LABELS: Record<AgentTaskEffort, string> = {
  none: "不思考",
  minimal: "最少",
  low: "低",
  medium: "中",
  high: "高",
  xhigh: "很高",
  max: "最高",
};

export interface AgentTaskModelPrice { input: number | null; output: number | null; cacheRead: number | null; perRequest: number | null; varies: boolean }
export interface AgentTaskModelDetail {
  /** 这个模型走哪种接口。 */
  endpoint: "messages" | "responses" | "chat";
  /** 中转站标价，美元／百万 token，分组倍率 1。 */
  price: AgentTaskModelPrice | null;
  groups: Array<{ group: string; ratio: number }>;
  /** 这把密钥用这个模型时按哪个分组、几倍计费；认不出是 null。key 固定分组，auto 自动分组先走的，recent 最近一次实际扣的。 */
  applied?: { group: string; ratio: number; source: "key" | "auto" | "recent" } | null;
  /** 中转站标的厂商名，没标是空的。 */
  vendor?: string;
  /** 出图模型，做不了任务。 */
  image?: boolean;
  /** 这个模型认的推理强度档位；不能调是 null。 */
  effortLevels?: AgentTaskEffort[] | null;
  /** 档位的来历：admin 管理员定的，probe 实测的，builtin 按官方文档的默认表，none 都没有。 */
  effortSource?: AgentTaskEffortSource;
  /** 最近一次实测的时间；没测过是 null。 */
  effortCheckedAt?: string | null;
  /** 没选档位时用的档（推荐表或管理员定的）；null 是不发，用模型自己的默认。 */
  effortDefault?: AgentTaskEffort | null;
}
export type AgentTaskEffortSource = "admin" | "probe" | "builtin" | "none";
export interface AgentTaskEffortCheck {
  model: string;
  /** 这次真的测了（而不是直接用的已有结果） */
  checked: boolean;
  /** 没测成的原因；测成了是空的 */
  problem: string;
  effortLevels: AgentTaskEffort[] | null;
  effortSource: AgentTaskEffortSource;
  effortCheckedAt: string | null;
  effortDefault?: AgentTaskEffort | null;
}
export interface AgentTaskModels { models: string[]; model: string; problem: string; message: string; details?: Record<string, AgentTaskModelDetail> }
export interface AgentTaskBalance {
  /** 现在还能花多少：密钥额度和账户余额里小的那个。 */
  remainingUsd: number | null;
  keyRemainingUsd?: number | null;
  accountRemainingUsd?: number | null;
  unlimited?: boolean;
  usedUsd?: number | null;
  name?: string;
  expiresAt?: string | null;
  modelLimits?: string[] | null;
}

export interface AgentTaskSchedule {
  id: string;
  goal: string;
  kind: "daily" | "weekly";
  timeOfDay: string;
  weekdays: number[];
  when: string;
  tokenLimit: number;
  model: string;
  keySource: AgentTaskKeySource;
  enabled: boolean;
  nextRunAt: string;
  lastRunAt: string | null;
  lastTaskId: string;
  lastError: string;
  /** “主动找我”那一条。 */
  proactive?: boolean;
}

export interface AgentTaskDetail { task: AgentTask; steps: AgentTaskStep[] }

export interface AgentTaskCreateInput { goal: string; tokenLimit: number; model?: string; keySource?: AgentTaskKeySource; channel?: "" | "xiaojian" }

/** 拾小间的时间线：它主动发的消息、你说的话、它的回复。 */
export type XiaojianItem =
  | { type: "notice"; key: string; at: string; title: string; content: string; link: string | null; read: boolean }
  | { type: "user"; key: string; at: string; text: string; taskId: string; queued: boolean }
  | { type: "reply"; key: string; at: string; text: string; taskId: string };

export interface XiaojianThread {
  watch: AssistantWatchSettings;
  items: XiaojianItem[];
  /** 最近一句还没回完，或者停下等你处理。 */
  pending: AgentTask | null;
  key: { enabled: boolean; hasKey: boolean; platform: boolean; relayName: string } | null;
}
/** 拾小间能做的事：每一类选直接做、先问我或不许做。 */
export type AgentPermissionLevel = "allow" | "ask" | "deny";
export interface AgentPermissionCategory {
  key: string;
  title: string;
  detail: string;
  choices: AgentPermissionLevel[];
  default: AgentPermissionLevel;
  level: AgentPermissionLevel;
}

/** 等你确认的一件事。proposal 不为空的（发帖、私信…）在卡片里确认后由你的浏览器发出。 */
export interface AgentApproval {
  id: string;
  taskId: string;
  tool: string;
  category: string;
  categoryTitle: string;
  label: string;
  args: Record<string, unknown>;
  proposal: PersonalAgentProposal | null;
  status: "pending" | "done" | "failed" | "denied" | "expired";
  result: string;
  createdAt: string;
  expiresAt: string;
}

/** 操作记录里的一条。 */
export interface AgentAction {
  id: number;
  taskId: string;
  source: string;
  sourceName: string;
  tool: string;
  category: string;
  categoryTitle: string;
  label: string;
  status: "done" | "failed" | "asked" | "approved" | "denied" | "blocked" | "expired";
  detail: string;
  at: string;
}

/** 一件跨天跟进的事。 */
export type ProactiveKindKey = "event" | "schedule" | "notice" | "forum" | "commute" | "meal" | "followup";

/** 主动找我：每一类开没开、每天最多几条 */
export interface ProactiveKindsView {
  cap: number;
  capDefault: number;
  kinds: Array<{ key: ProactiveKindKey; title: string; detail: string; default: boolean; on: boolean; pausedUntil: string | null; pausedReason: string }>;
}

/** 拾小间记住的关于用户的事 */
export interface AgentProfileView {
  campus: string | null;
  fields: Array<{ key: string; title: string; hint: string; choices: string[] | null; value: string; source: string; confirmed: boolean; at: string | null }>;
  routes: Array<{ key: string; from: string; to: string; minutes: number; mode: "walk" | "bike" | "ebike"; at: string }>;
  meals: Array<{ shop: string; at: string }>;
}

export interface AgentFollowUp {
  id: string;
  topic: string;
  how: string;
  intervalHours: number;
  until: string;
  nextRunAt: string;
  lastRunAt: string | null;
  lastSeen: string;
  lastError: string;
  runs: number;
  status: "active" | "done" | "stopped" | "expired";
  createdAt: string;
}

export interface AgentTaskScheduleInput extends AgentTaskCreateInput { kind: "daily" | "weekly"; timeOfDay: string; weekdays: number[] }

const KEY_SOURCE_STORAGE = "cpu-agent-task-key-source";

/** 任务用谁的额度（只有管理员能选站内线路）：设置面板里改，任务页读。 */
export function readAgentTaskKeySource(): AgentTaskKeySource {
  try {
    return window.localStorage.getItem(KEY_SOURCE_STORAGE) === "platform" ? "platform" : "own";
  } catch {
    return "own";
  }
}

export function saveAgentTaskKeySource(value: AgentTaskKeySource) {
  try {
    window.localStorage.setItem(KEY_SOURCE_STORAGE, value);
  } catch {
    // 存不了就只在这一页有效
  }
}

const base = "/search/assistant/tasks";
const quiet: RequestOptions = { cacheTtlMs: 0 };
const one = (id: string) => `${base}/${encodeURIComponent(id)}`;

/** 用户装的技能（SKILL.md）。 */
export interface AgentSkill {
  id: string;
  name: string;
  description: string;
  source: "upload" | "github" | "library";
  sourceUrl: string;
  enabled: boolean;
  files: string[];
  chars: number;
  updatedAt: string;
}
export interface AgentSkillLibraryItem { id: string; name: string; description: string }
export interface AgentSkillInstallInput {
  source: "upload" | "github" | "library";
  markdown?: string;
  files?: Array<{ path: string; content: string }>;
  sourceUrl?: string;
  libraryId?: string;
}

export interface AgentTaskNodeStatus {
  online: boolean;
  deviceName: string;
  appVersion: string;
  lastSeenAt: string;
}

export const agentTaskApi = {
  options: (options?: RequestOptions) => request.get<AgentTaskOptions>(`${base}/options`, undefined, { ...quiet, ...options }),
  list: (options?: RequestOptions) => request.get<{ tasks: AgentTask[] }>(base, undefined, { ...quiet, ...options }),
  /** 拾小间：刚发生的要马上看到，不走通用 GET 缓存。 */
  xiaojian: (options?: RequestOptions) => request.get<XiaojianThread>(`${base}/xiaojian`, undefined, { ...quiet, ...options, cacheTtlMs: 0 }),
  get: (id: string, options?: RequestOptions) => request.get<AgentTaskDetail>(one(id), undefined, { ...quiet, ...options }),
  create: (input: AgentTaskCreateInput, options?: RequestOptions) => request.post<{ task: AgentTask }>(base, input, options),
  stop: (id: string, options?: RequestOptions) => request.post<{ ok: boolean }>(`${one(id)}/stop`, {}, options),
  resume: (id: string, input: { message: string; tokenLimit?: number; model?: string }, options?: RequestOptions) =>
    request.post<AgentTaskDetail>(`${one(id)}/continue`, input, options),
  /** 任务还在做的时候再说一句：先排着，它做完手上这一步就会看到。 */
  sendMessage: (id: string, message: string, options?: RequestOptions) =>
    request.post<{ ok: boolean; seq: number }>(`${one(id)}/message`, { message }, options),
  remove: (id: string, options?: RequestOptions) => request.delete<{ ok: boolean }>(one(id), options),

  saveKey: (key: string, options?: RequestOptions) =>
    request.put<{ hint: string; model: string; models: string[] }>(`${base}/key`, { key }, options),
  setModel: (model: string, options?: RequestOptions) => request.put<{ model: string }>(`${base}/key/model`, { model }, options),
  /** 记下某个模型的推理强度；空字符串回到模型默认。 */
  setEffort: (model: string, effort: AgentTaskEffort | "", options?: RequestOptions) =>
    request.put<{ model: string; effort: AgentTaskEffort | ""; efforts: Record<string, AgentTaskEffort> }>(`${base}/key/effort`, { model, effort }, options),
  removeKey: (options?: RequestOptions) => request.delete<{ ok: boolean }>(`${base}/key`, options),
  /** 测这个模型认哪几档推理强度；测过且没过期的直接给结果，force 时重测。 */
  detectEffort: (model: string, force = false, options?: RequestOptions) =>
    request.post<AgentTaskEffortCheck>(`${base}/models/effort`, { model, force }, { timeout: 120_000, ...options }),
  models: (fresh = false, options?: RequestOptions) =>
    request.get<AgentTaskModels>(`${base}/models`, fresh ? { fresh: 1 } : undefined, { ...quiet, ...options }),
  balance: (options?: RequestOptions) => request.get<AgentTaskBalance>(`${base}/balance`, undefined, { ...quiet, ...options }),

  schedules: (options?: RequestOptions) => request.get<{ schedules: AgentTaskSchedule[] }>(`${base}/schedules`, undefined, { ...quiet, ...options }),
  createSchedule: (input: AgentTaskScheduleInput, options?: RequestOptions) =>
    request.post<{ schedule: AgentTaskSchedule }>(`${base}/schedules`, input, options),
  /** 打开、关掉“主动找我”，或改主动程度、要不要交给模型判断什么时候找你。 */
  setWatch: (input: { enabled: boolean; level?: AssistantWatchLevel; useModel?: boolean }, options?: RequestOptions) =>
    request.put<{ watch: AssistantWatchSettings }>("/search/assistant/watch", input, options),
  updateSchedule: (id: string, patch: Partial<Pick<AgentTaskSchedule, "enabled" | "goal" | "kind" | "timeOfDay" | "weekdays" | "tokenLimit">>, options?: RequestOptions) =>
    request.put<{ schedule: AgentTaskSchedule }>(`${base}/schedules/${encodeURIComponent(id)}`, patch, options),
  removeSchedule: (id: string, options?: RequestOptions) => request.delete<{ ok: boolean }>(`${base}/schedules/${encodeURIComponent(id)}`, options),

  permissions: (options?: RequestOptions) => request.get<{ categories: AgentPermissionCategory[] }>(`${base}/permissions`, undefined, { ...quiet, ...options }),
  setPermissions: (levels: Record<string, AgentPermissionLevel>, options?: RequestOptions) =>
    request.put<{ categories: AgentPermissionCategory[] }>(`${base}/permissions`, { levels }, options),
  approvals: (taskId = "", options?: RequestOptions) =>
    request.get<{ approvals: AgentApproval[] }>(`${base}/approvals`, taskId ? { task: taskId } : undefined, { ...quiet, ...options, cacheTtlMs: 0 }),
  approve: (id: string, options?: RequestOptions) =>
    request.post<{ approval: AgentApproval; ok: boolean; message: string }>(`${base}/approvals/${encodeURIComponent(id)}/approve`, {}, { timeout: 150_000, ...options }),
  deny: (id: string, options?: RequestOptions) => request.post<{ approval: AgentApproval }>(`${base}/approvals/${encodeURIComponent(id)}/deny`, {}, options),
  /** 卡片类的发完了（或者没发成）：回报一声，进操作记录，也告诉拾小间。 */
  approvalDone: (id: string, input: { ok: boolean; summary?: string }, options?: RequestOptions) =>
    request.post<{ approval: AgentApproval }>(`${base}/approvals/${encodeURIComponent(id)}/done`, { ok: input.ok, summary: input.summary ?? "" }, options),
  actions: (options?: RequestOptions) => request.get<{ actions: AgentAction[] }>(`${base}/actions`, undefined, { ...quiet, ...options, cacheTtlMs: 0 }),
  followUps: (options?: RequestOptions) => request.get<{ followUps: AgentFollowUp[] }>(`${base}/follow-ups`, undefined, { ...quiet, ...options, cacheTtlMs: 0 }),
  setFollowUp: (id: string, status: "active" | "stopped", options?: RequestOptions) =>
    request.put<{ followUp: AgentFollowUp }>(`${base}/follow-ups/${encodeURIComponent(id)}`, { status }, options),
  proactiveKinds: (options?: RequestOptions) => request.get<ProactiveKindsView>(`${base}/proactive`, undefined, { ...quiet, ...options, cacheTtlMs: 0 }),
  setProactiveKinds: (input: { kinds?: Partial<Record<ProactiveKindKey, boolean>>; cap?: number | null }, options?: RequestOptions) =>
    request.put<ProactiveKindsView>(`${base}/proactive`, input, options),
  profile: (options?: RequestOptions) => request.get<AgentProfileView>(`${base}/profile`, undefined, { ...quiet, ...options, cacheTtlMs: 0 }),
  setProfileField: (key: string, value: string, options?: RequestOptions) =>
    request.put<AgentProfileView>(`${base}/profile/${encodeURIComponent(key)}`, { value }, options),
  forgetRoute: (key: string, options?: RequestOptions) => request.delete<AgentProfileView>(`${base}/profile/route?key=${encodeURIComponent(key)}`, options),
  clearMeals: (options?: RequestOptions) => request.delete<AgentProfileView>(`${base}/profile/meals`, options),
  clearProfile: (options?: RequestOptions) => request.delete<AgentProfileView>(`${base}/profile`, options),
  skills: (options?: RequestOptions) =>
    request.get<{ skills: AgentSkill[]; library: AgentSkillLibraryItem[] }>(`${base}/skills`, undefined, { ...quiet, ...options, cacheTtlMs: 0 }),
  installSkill: (input: AgentSkillInstallInput, options?: RequestOptions) => request.post<{ skill: AgentSkill }>(`${base}/skills`, input, options),
  setSkill: (id: string, enabled: boolean, options?: RequestOptions) =>
    request.put<{ skill: AgentSkill }>(`${base}/skills/${encodeURIComponent(id)}`, { enabled }, options),
  removeSkill: (id: string, options?: RequestOptions) => request.delete<{ ok: boolean }>(`${base}/skills/${encodeURIComponent(id)}`, options),
  node: (options?: RequestOptions) =>
    request.get<AgentTaskNodeStatus>(`${base}/node`, undefined, { ...quiet, ...options, cacheTtlMs: 0 }),
  sendToComputer: (goal: string, options?: RequestOptions) =>
    request.post<{ ok: boolean; wechat: boolean }>(`${base}/send-to-computer`, { goal }, options),
};

/** 给人看的 token 数：8600、1.2 万、356 万。 */
export function formatTokens(tokens: number) {
  if (tokens < 10_000) return String(Math.round(tokens));
  const wan = tokens / 10_000;
  return `${wan >= 100 ? Math.round(wan) : Math.round(wan * 10) / 10} 万`;
}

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
