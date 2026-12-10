import {
  COOKIE_SESSION_MARKER,
  getCsrfToken,
  getToken,
  request,
  type RequestOptions,
} from "./request";
import { getJwxtToken, JWXT_COOKIE_SESSION_MARKER } from "./jwxt";
import { detectAnalyticsClient } from "@/utils/clientInfo";

export interface SearchResult {
  topics: any[];
  courses: any[];
  services: any[];
}

export interface CampusAssistantAction {
  id: string;
  label: string;
  description: string;
  url: string;
  icon: string;
  owner: string;
  requireLogin: boolean;
}

export interface CampusAssistantMessage {
  role: "user" | "assistant";
  content: string;
}

export interface CampusAssistantGeneratedImage {
  url: string;
  alt: string;
}

export interface CampusAssistantSource {
  title: string;
  url: string;
}

export interface CampusAssistantResponse {
  answer: string;
  actions: CampusAssistantAction[];
  suggestions: string[];
  fallback: boolean;
  images?: CampusAssistantGeneratedImage[];
  sources?: CampusAssistantSource[];
}

export type PersonalAgentScopeKey =
  | "schedule"
  | "academic"
  | "collab"
  | "campusLife"
  | "community"
  | "messages";

export interface PersonalAgentPermissions {
  enabled: boolean;
  schedule: boolean;
  academic: boolean;
  collab: boolean;
  campusLife: boolean;
  community: boolean;
  messages: boolean;
  memory: boolean;
  /** 同意过的个人模式说明版本（服务器写入）。 */
  consentVersion?: string;
  consentAt?: number;
}

/** 个人模式说明的同意状态：required 为真时个人模式不生效，要先弹说明请用户同意。 */
export interface PersonalAgentConsentState {
  version: string;
  required: boolean;
}

export type PersonalAgentConsentChoices = Partial<Pick<PersonalAgentPermissions, PersonalAgentScopeKey | "memory">>;

export type PersonalAgentMemoryCategory =
  | "academic"
  | "goal"
  | "campus"
  | "schedule"
  | "preference"
  | "note";

export interface PersonalAgentMemory {
  id: string;
  category: PersonalAgentMemoryCategory;
  content: string;
  source: "user" | "agent";
  createdAt: number;
  updatedAt: number;
}

export interface PersonalAgentStep {
  id: string;
  tool: string;
  label: string;
  status: "running" | "done" | "blocked" | "error";
  detail?: string;
}

export type PersonalAgentProposal =
  | {
      type: "agenda.create";
      item: {
        kind: "event" | "todo";
        title: string;
        date: string;
        start: string;
        end: string;
        location: string;
        note: string;
        remind: number;
        repeat: "none" | "daily" | "weekdays" | "weekly" | "monthly";
      };
      conflictHint?: string;
    }
  | {
      type: "agenda.update";
      id: string;
      title: string;
      changes: Record<string, any>;
    }
  | {
      type: "agenda.complete";
      id: string;
      title: string;
      date: string;
    }
  | {
      type: "agenda.delete";
      id: string;
      title: string;
    }
  | {
      type: "forum.post";
      board: string;
      boardName?: string;
      title: string;
      content: string;
      anonymous: boolean;
    }
  | {
      type: "forum.reply";
      topicId: number;
      topicTitle?: string;
      content: string;
      parentReplyId?: number;
      anonymous: boolean;
    }
  | {
      type: "lostfound.post";
      kind: "lost" | "found";
      itemName: string;
      description: string;
      campus: string;
      location: string;
      happenedAt: string;
      storageLocation: string;
      contact: string;
    }
  | {
      type: "dm.send";
      userId: number;
      name?: string;
      content: string;
    }
  | {
      type: "messages.readAll";
    }
  | {
      type: "permission.enable";
      scope: PersonalAgentScopeKey;
      title: string;
      hint: string;
    }
  | {
      type: "jwxt.reauth";
      reason: string;
    };

export interface PersonalAgentMemoryChange {
  op: "saved" | "deleted";
  id: string;
  memory?: PersonalAgentMemory;
}

export interface OrganicMechanism {
  id: string;
  title: string;
  subtitle?: string;
  steps: Array<{ title: string; reactants: string[]; products: string[]; why?: string; conditions?: string; step_kind?: "net"; showProtonTransfer?: true }>;
}

/** 有机机理：模型写的中间体，箭头由浏览器推出并核对；ticket 用来要求修改。 */
export interface OrganicChemPayload {
  source: "library" | "ai";
  mechanism: OrganicMechanism | null;
  ticket?: string;
}

/** 在机理播放器里点了某一步、某支箭头或某个原子再追问。 */
export interface OrganicChemContext {
  title: string;
  step?: number;
  stepTitle?: string;
  reactants?: string[];
  products?: string[];
  atom?: string;
  arrow?: string;
}

export interface PersonalAgentResponse extends CampusAssistantResponse {
  proposals: PersonalAgentProposal[];
  steps: PersonalAgentStep[];
  memoryChanges: PersonalAgentMemoryChange[];
  chem?: OrganicChemPayload;
  /** 从提问到开始写回答用了多久（毫秒）。 */
  thinkMs?: number;
  /** 这次回答的日志编号，反馈时带回去。 */
  logId?: number | null;
  /** 随问题发的图片转成的文字。 */
  imageText?: string;
  /** 这次一共扣了几次。 */
  units?: number;
  /** 用自己的密钥回答的：哪个模型、用了多少 token、按标价约多少美元（不扣拾间额度）。 */
  own?: OwnChatUsage;
}

export interface OwnChatUsage { model: string; input: number; cached: number; output: number; listCostUsd: number }

/** 用自己的密钥对话没成：密钥失效、余额不够、模型用不了等，页面上给“改用站内模型”。 */
export class OwnKeyChatError extends Error {
  constructor(message: string, readonly problem: string) {
    super(message);
    this.name = "OwnKeyChatError";
  }
}

export class JwxtSilentReauthSignal extends Error {
  constructor(message = "需要恢复教务授权") {
    super(message);
    this.name = "JwxtSilentReauthSignal";
  }
}

export interface CampusAssistantQuota {
  level: number;
  levelName: string;
  dailyQuota: number;
  used: number;
  remaining: number;
  points: number;
  totalRemaining: number;
  dateKey: string;
  nextResetAt: string;
  /** 当天的免费额度全站发完了，只能用点数。 */
  freePaused?: boolean;
}

export interface CampusAssistantStoredMessage extends CampusAssistantMessage {
  id: number;
  actions?: CampusAssistantAction[];
  suggestions?: string[];
  images?: CampusAssistantGeneratedImage[];
  sources?: CampusAssistantSource[];
  chem?: { source: "library" | "ai"; mechanism: OrganicMechanism | null };
  imageText?: string;
}

export interface CampusAssistantConversation {
  id: string;
  title: string;
  updatedAt: number;
  messages: CampusAssistantStoredMessage[];
  deletedAt?: number;
}

export interface CampusAssistantStreamOptions {
  signal?: AbortSignal;
  onDelta: (delta: string) => void;
  onHeartbeat?: (elapsedMs: number) => void;
  onDone?: (response: CampusAssistantResponse) => void;
}

/** 连接断了，回答还在服务端跑，可以接上。 */
export class AgentStreamLost extends Error {}
/** 服务端已经没有这次回答（重启过或放得太久）。 */
export class AgentRunGone extends Error {}

export interface PersonalAgentStreamOptions {
  /** 这次回答的编号；断开后凭它接上。 */
  runId?: string;
  signal?: AbortSignal;
  retriedAfterRecover?: boolean;
  /** chem：按有机机理回答；follow：上一条回答是机理，由服务端判断是不是接着问。 */
  mode?: "auto" | "chem" | "follow";
  chemContext?: OrganicChemContext;
  skipLibrary?: boolean;
  /** data:image/… */
  image?: string;
  /** own：用自己在中转站的密钥和选的模型回答。 */
  keySource?: "own";
  onStep?: (step: PersonalAgentStep) => void;
  onDelta: (delta: string) => void;
  /** 思考摘要。 */
  onThought?: (delta: string) => void;
  onHeartbeat?: (elapsedMs: number) => void;
  onDone?: (response: PersonalAgentResponse) => void;
}

/** 拾间AI 首页的“今天”。snapshot 只在打开了“主动找我”时有。 */
export interface AssistantTodaySnapshot {
  at: number;
  date: string;
  days: Array<{
    date: string;
    weekday: string;
    label: string;
    courses: Array<{ time: string; name: string; location: string }>;
    agenda: Array<{ title: string; time: string; location: string; done: boolean }>;
  }>;
  week: { courses: number; sessions: number; earlyDays: number } | null;
  todos: { total: number; items: Array<{ title: string; date: string; overdue: boolean }> };
  exams: Array<{ courseName: string; examTime: string; location: string; seat: string; daysUntil: number }>;
  electric: { balance: number | null; remainKwh: number | null; low: boolean; dorm: string } | null;
  loans: Array<{ title: string; dueDate: string; days: number; renewLeft: number | null }>;
  notes: string[];
  /** 教务数据：fresh 刚读到；stale 学校登录过期、用的是 academicAsOf 时读到的；expired 读不到；none 没连教务 */
  jwxt?: "fresh" | "stale" | "expired" | "none";
  academicAsOf?: number;
}

export interface AssistantToday {
  watch: { enabled: boolean; checkedAt: number | null; refreshing: boolean; level?: "low" | "normal" | "high"; useModel?: boolean };
  snapshot: AssistantTodaySnapshot | null;
  recent: Array<{ id: number; title: string; content: string; link: string | null; at: number; read: boolean }>;
}

export const searchApi = {
  search: (q: string, params?: { scope?: "services" }, options?: RequestOptions) =>
    request.get<SearchResult>("/search", { q, ...params }, options),
  askAssistant: (message: string, history: CampusAssistantMessage[], options?: RequestOptions) =>
    request.post<CampusAssistantResponse>("/search/assistant", { message, history }, options),
  assistantQuota: (options?: RequestOptions) =>
    request.get<CampusAssistantQuota>("/search/assistant/quota", undefined, options),
  listAssistantConversations: (options?: RequestOptions) =>
    request.get<CampusAssistantConversation[]>("/search/assistant/conversations", undefined, options),
  saveAssistantConversation: (
    conversation: CampusAssistantConversation,
    options?: RequestOptions,
  ) => request.patch<CampusAssistantConversation>(
    `/search/assistant/conversations/${encodeURIComponent(conversation.id)}`,
    {
      title: conversation.title,
      updatedAt: conversation.updatedAt,
      messages: conversation.messages,
    },
    options,
  ),
  deleteAssistantConversation: (id: string, options?: RequestOptions) =>
    request.delete<{ ok: true; deletedAt?: number }>(
      `/search/assistant/conversations/${encodeURIComponent(id)}`,
      options,
    ),
  streamAssistant: (
    message: string,
    history: CampusAssistantMessage[],
    options: CampusAssistantStreamOptions,
  ) => streamAssistant(message, history, options),
  assistantToday: (options?: RequestOptions, refresh = false) =>
    request.get<AssistantToday>("/search/assistant/today", refresh ? { refresh: "1" } : undefined, { ...options, cacheTtlMs: 0 }),
  setAssistantWatch: (enabled: boolean, options?: RequestOptions) =>
    request.put<{ watch: { enabled: boolean } }>("/search/assistant/watch", { enabled }, options),
  getPersonalAgentState: (options?: RequestOptions) =>
    // 授权和记忆刚改完就要读到新值，不走通用 GET 缓存（它先回旧值再后台刷新）。
    request.get<{ permissions: PersonalAgentPermissions; memories: PersonalAgentMemory[]; consent?: PersonalAgentConsentState }>(
      "/search/assistant/personal/state",
      undefined,
      { ...options, cacheTtlMs: 0 },
    ),
  recordPersonalAgentConsent: (
    version: string,
    choices: PersonalAgentConsentChoices,
    options?: RequestOptions,
  ) => request.post<{ permissions: PersonalAgentPermissions; consent: PersonalAgentConsentState }>(
    "/search/assistant/personal/consent",
    { ...choices, version },
    options,
  ),
  savePersonalAgentPermissions: (
    patch: Partial<PersonalAgentPermissions>,
    options?: RequestOptions,
  ) => request.put<{ permissions: PersonalAgentPermissions }>(
    "/search/assistant/personal/permissions",
    patch,
    options,
  ),
  upsertPersonalAgentMemory: (
    payload: { id?: string; category: PersonalAgentMemoryCategory; content: string },
    options?: RequestOptions,
  ) => request.post<{ memory: PersonalAgentMemory }>(
    "/search/assistant/personal/memories",
    payload,
    options,
  ),
  deletePersonalAgentMemory: (id: string, options?: RequestOptions) =>
    request.delete<{ deleted: boolean }>(
      `/search/assistant/personal/memories/${encodeURIComponent(id)}`,
      options,
    ),
  clearPersonalAgentMemories: (options?: RequestOptions) =>
    request.delete<{ cleared: number }>("/search/assistant/personal/memories", options),
  streamPersonalAgent: (
    message: string,
    history: CampusAssistantMessage[],
    options: PersonalAgentStreamOptions,
  ) => streamPersonalAgent(message, history, options),
  repairOrganicChem: (ticket: string, problems: string[], options: PersonalAgentStreamOptions) =>
    postAgentStream("/api/search/assistant/chem/repair", { ticket, problems }, options),
  /** 回到页面时接上后台那次回答。 */
  followAgentRun: (runId: string, options: PersonalAgentStreamOptions) =>
    postAgentStream(`/api/search/assistant/runs/${encodeURIComponent(runId)}/stream`, null, options),
  stopAgentRun: (runId: string, options?: RequestOptions) =>
    request.post<{ ok: boolean }>(`/search/assistant/runs/${encodeURIComponent(runId)}/stop`, {}, options),
  sendAssistantFeedback: (logId: number, rating: "up" | "down", options?: RequestOptions) =>
    request.post<{ ok: boolean }>("/search/assistant/feedback", { logId, rating }, options),
};

export function buildSseHeaders() {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "text/event-stream",
    "X-CPU-Auth-Mode": "cookie",
    "X-CPU-Client": detectAnalyticsClient(),
  };
  const token = getToken();
  if (token && token !== COOKIE_SESSION_MARKER) headers.Authorization = `Bearer ${token}`;
  const jwxtToken = getJwxtToken();
  if (jwxtToken && jwxtToken !== JWXT_COOKIE_SESSION_MARKER) {
    headers["X-Jwxt-Token"] = jwxtToken;
  }
  const csrf = getCsrfToken();
  if (csrf) headers["X-CSRF-Token"] = csrf;
  return headers;
}

export async function consumeSseResponse(
  response: Response,
  onEvent: (event: string, payload: any) => void,
) {
  const consumeBlock = (block: string) => {
    if (!block.trim() || block.trimStart().startsWith(":")) return;
    let event = "message";
    const dataLines: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
    }
    if (!dataLines.length) return;
    const payload = JSON.parse(dataLines.join("\n"));
    onEvent(event, payload);
  };

  if (!response.body) {
    for (const block of (await response.text()).split(/\r?\n\r?\n/)) consumeBlock(block);
    return;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (value) buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() || "";
    for (const block of blocks) consumeBlock(block);
    if (done) {
      buffer += decoder.decode();
      break;
    }
  }
  if (buffer.trim()) consumeBlock(buffer);
}

async function streamAssistant(
  message: string,
  history: CampusAssistantMessage[],
  options: CampusAssistantStreamOptions,
) {
  const response = await fetch("/api/search/assistant/stream", {
    method: "POST",
    credentials: "include",
    headers: buildSseHeaders(),
    body: JSON.stringify({ message, history }),
    signal: options.signal,
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { message?: string } | null;
    throw new Error(payload?.message || `请求失败（${response.status}）`);
  }

  const completed: { value: CampusAssistantResponse | null } = { value: null };
  await consumeSseResponse(response, (event, payload) => {
    if (event === "delta" && typeof payload?.delta === "string") {
      options.onDelta(payload.delta);
      return;
    }
    if (event === "status" || event === "heartbeat") {
      const elapsedMs = Number(payload?.elapsedMs);
      options.onHeartbeat?.(Number.isFinite(elapsedMs) && elapsedMs >= 0 ? elapsedMs : 0);
      return;
    }
    if (event === "done") {
      completed.value = payload as CampusAssistantResponse;
      options.onDone?.(completed.value);
      return;
    }
    if (event === "error") throw new Error(payload?.message || "拾间AI暂时不可用");
  });

  const result = completed.value;
  if (!result) throw new Error("拾间AI响应未完成，请重试");
  return result;
}

async function streamPersonalAgent(
  message: string,
  history: CampusAssistantMessage[],
  options: PersonalAgentStreamOptions,
) {
  return postAgentStream("/api/search/assistant/personal/stream", {
    message,
    history,
    retriedAfterRecover: Boolean(options.retriedAfterRecover),
    ...(options.runId ? { runId: options.runId } : {}),
    ...(options.mode && options.mode !== "auto" ? { mode: options.mode } : {}),
    ...(options.chemContext ? { chemContext: options.chemContext } : {}),
    ...(options.skipLibrary ? { skipLibrary: true } : {}),
    ...(options.image ? { image: options.image } : {}),
    ...(options.keySource === "own" ? { keySource: "own" } : {}),
  }, options);
}

async function postAgentStream(url: string, body: unknown, options: PersonalAgentStreamOptions) {
  let response: Response;
  try {
    response = await fetch(url, {
      method: body === null ? "GET" : "POST",
      credentials: "include",
      headers: buildSseHeaders(),
      ...(body === null ? {} : { body: JSON.stringify(body) }),
      signal: options.signal,
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new AgentStreamLost("网络断开");
  }
  if (response.status === 502 || response.status === 503 || response.status === 504) throw new AgentStreamLost("连接不上服务器");
  if (!response.ok) {
    if (body === null && response.status === 404) throw new AgentRunGone("这次回答已经不在了");
    const payload = await response.json().catch(() => null) as { message?: string } | null;
    throw new Error(payload?.message || `请求失败（${response.status}）`);
  }

  const completed: { value: PersonalAgentResponse | null } = { value: null };
  let failure: Error | null = null;
  const fail = (error: Error) => { failure = error; throw error; };
  try {
    await consumeSseResponse(response, (event, payload) => {
      if (event === "step" && payload && typeof payload.id === "string") {
        options.onStep?.(payload as PersonalAgentStep);
        return;
      }
      if (event === "thought" && typeof payload?.delta === "string") {
        options.onThought?.(payload.delta);
        return;
      }
      if (event === "delta" && typeof payload?.delta === "string") {
        options.onDelta(payload.delta);
        return;
      }
      if (event === "status" || event === "heartbeat") {
        const elapsedMs = Number(payload?.elapsedMs);
        options.onHeartbeat?.(Number.isFinite(elapsedMs) && elapsedMs >= 0 ? elapsedMs : 0);
        return;
      }
      if (event === "jwxt_reauth_needed") {
        fail(new JwxtSilentReauthSignal(payload?.message || "需要恢复教务授权"));
      }
      if (event === "done") {
        completed.value = payload as PersonalAgentResponse;
        options.onDone?.(completed.value);
        return;
      }
      if (event === "error") {
        const message = payload?.message || "拾间AI暂时不可用";
        fail(payload?.ownKey ? new OwnKeyChatError(message, String(payload.ownKey.problem || "other")) : new Error(message));
      }
    });
  } catch (error) {
    if (failure) throw failure;
    if (options.signal?.aborted) throw error;
    if (completed.value) return completed.value;
    throw new AgentStreamLost("连接断开");
  }

  const result = completed.value;
  if (!result) throw new AgentStreamLost("连接断开");
  return result;
}
