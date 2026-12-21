import { isDeepSeekOnlyEnabled } from "../deepSeek";
import { effortForModel, resolveDefaultEffort, resolveModelEffort, runtimeModelEffort, type ModelEffortSource, type ReasoningEffort } from "../modelEffort";
import { ensureModelEffortRegistry } from "../modelEffortRegistry";
import { prisma } from "../../prisma";
import { Errors } from "../../utils/response";
import { decryptJwxtSensitiveJson, encryptJwxtSensitiveJson } from "../jwxtSessionCrypto";
import { AgentTaskModelError, classifyUpstreamError } from "./billing";
import { getAgentTaskConfig, type AgentTaskRelay } from "./config";
import {
  DEFAULT_QUOTA_PER_UNIT,
  getRelayCatalog,
  inferRelayKeyGroup,
  relayAppliedGroup,
  relayEndpointKind,
  relayEndpointUrl,
  relayGroupRatios,
  type RelayAppliedGroup,
  type RelayCatalog,
  type RelayEndpointKind,
  type RelayModelPrice,
} from "./relayCatalog";

/**
 * 用户自己的中转站密钥。
 *
 * 用户在中转站（默认木瓜API，一个 new-api 站点）注册、充值、建一个密钥，贴到这里。任务用这个密钥调用模型，
 * 钱由中转站按 token 直接向用户结算。密钥加密后入库，接口只回首尾几位；请求只发往后台配置的那一个中转站地址。
 */

const PURPOSE = "agent-task-relay-key";
const REQUEST_TIMEOUT_MS = 15_000;
const MODELS_TTL_MS = 5 * 60_000;
/** 密钥最近的扣费记录多久读一次。中转站对这个接口按来源地址限次，全站共用一个地址，所以读得很省。 */
const RECENT_GROUPS_TTL_MS = 30 * 60_000;
const RECENT_GROUPS_RETRY_MS = 5 * 60_000;

const contextOf = (userId: number) => `user:${userId}`;

export function normalizeRelayKey(raw: string) {
  const key = String(raw ?? "").trim().replace(/^Bearer\s+/iu, "");
  if (!/^[\x21-\x7e]{16,256}$/u.test(key)) throw Errors.badRequest("密钥格式不对：把中转站里“sk-”开头的那一整串贴进来");
  return key;
}

export function relayKeyHint(key: string) {
  return key.length > 12 ? `${key.slice(0, 5)}…${key.slice(-4)}` : "已保存";
}

/**
 * 这个模型的请求发到哪个地址：Claude 走 Messages，OpenAI 系走 Responses，其它看中转站声明的接口类型，
 * 都没有才走 Chat Completions。declared 是 /api/pricing 里这个模型的 supported_endpoint_types。
 */
export function relayEndpointFor(relay: Pick<AgentTaskRelay, "baseUrl">, model: string, declared?: readonly string[] | null) {
  return relayEndpointUrl(relay, relayEndpointKind(model, declared));
}

/** 模型列表里不是对话模型的（生图、向量、语音之类）不给任务用。 */
export function isChatModelId(id: string) {
  return !/image|imagine|embed|bge-|m3e|tts|whisper|rerank|moderation|dall-?e|sora|veo|kling|vidu|video|audio|speech|music|midjourney|^mj[_-]|suno|flux|cogview|wanx|seedream|seedance|jimeng|ideogram|recraft|stable-?diffusion|alpha-search|realtime|transcri|davinci-00|babbage/iu.test(id);
}

/** 中转站声明这个模型只做生图、视频、重排这类事的，也不给任务用。没有声明的不拦。 */
function declaredAsChat(endpoints: readonly string[] | undefined) {
  if (!endpoints?.length) return true;
  if (endpoints.some((type) => /image|video|rerank|embedding|audio/iu.test(type))) return false;
  return endpoints.some((type) => type === "openai" || type === "openai-response" || type === "anthropic" || type === "gemini");
}

/**
 * 把中转站回的模型和后台推荐的合起来排：推荐的在前，其余按名字。
 * limits 是这把密钥的模型限制（没设就是 null），catalog 是中转站公开的模型目录，两个都可以不给。
 */
export function arrangeRelayModels(
  available: string[],
  relay: Pick<AgentTaskRelay, "models" | "restrictModels">,
  extra: { limits?: readonly string[] | null; catalog?: Pick<RelayCatalog, "models"> | null } = {},
) {
  const limits = extra.limits?.length ? new Set(extra.limits) : null;
  const chat = [...new Set(available.filter((id) => id
    && isChatModelId(id)
    && (!limits || limits.has(id))
    && declaredAsChat(extra.catalog?.models.get(id)?.endpoints)))];
  const preferred = relay.models.filter((id) => chat.includes(id));
  if (relay.restrictModels) return preferred;
  const rest = chat.filter((id) => !preferred.includes(id)).sort((a, b) => a.localeCompare(b));
  return [...preferred, ...rest];
}

async function relayGet(relay: Pick<AgentTaskRelay, "baseUrl" | "name">, path: string, key: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${relay.baseUrl.replace(/\/+$/u, "")}${path}`, {
      headers: { authorization: `Bearer ${key}`, accept: "application/json" },
      signal: controller.signal,
      redirect: "error",
    });
    const text = await response.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* 不是 JSON */ }
    return { status: response.status, ok: response.ok, text, json };
  } catch {
    throw new AgentTaskModelError("other", `暂时连不上${relay.name}，稍后再试`);
  } finally {
    clearTimeout(timer);
  }
}

/** 用这个密钥能调用哪些模型。密钥不对时抛 auth。 */
export async function fetchRelayModels(relay: AgentTaskRelay, key: string): Promise<string[]> {
  if (isDeepSeekOnlyEnabled()) throw new AgentTaskModelError("other", "全站 DeepSeek 模式下暂停个人密钥调用");
  const result = await relayGet(relay, "/v1/models", key);
  if (!result.ok) {
    const problem = classifyUpstreamError(result.status, result.text);
    if (problem === "auth") throw new AgentTaskModelError("auth", `${relay.name}不认这个密钥：检查有没有贴全，或者密钥是不是被删了、过期了`, result.status);
    if (problem === "balance") throw new AgentTaskModelError("balance", `${relay.name}说这个密钥的额度用完了，充值后再试`, result.status);
    throw new AgentTaskModelError("other", `${relay.name}暂时没有回应（${result.status}），稍后再试`, result.status);
  }
  const list = Array.isArray(result.json?.data) ? result.json.data : [];
  return list.map((item: any) => String(item?.id ?? "")).filter(Boolean);
}

/** 这把密钥在中转站那边的情况。数字都是“额度”，除以换算比例才是美元。 */
export interface RelayTokenUsage {
  name: string;
  available: number;
  used: number;
  unlimited: boolean;
  /** 到期时间，Unix 秒；0 是永不过期。 */
  expiresAt: number;
  /** 只许用这些模型；没设限制是 null。 */
  modelLimits: string[] | null;
  /** 账户自己的额度；密钥没开“允许查询账户额度”就没有。 */
  account: { available: number; used: number } | null;
}

/** new-api 的 /api/usage/token 返回的样子。字段对不上就回 null。 */
export function parseRelayTokenUsage(json: any): RelayTokenUsage | null {
  const data = json?.data;
  if (!data || typeof data !== "object" || (json.code !== true && json.success !== true)) return null;
  const available = Number(data.total_available);
  const used = Number(data.total_used);
  if (!Number.isFinite(available) || !Number.isFinite(used)) return null;
  const limitsMap = data.model_limits && typeof data.model_limits === "object" ? data.model_limits as Record<string, unknown> : {};
  const limits = Array.isArray(data.model_limits)
    ? data.model_limits.map((item: unknown) => String(item)).filter(Boolean)
    : Object.keys(limitsMap).filter((name) => limitsMap[name] !== false);
  const account = data.user_quota && typeof data.user_quota === "object" ? data.user_quota as Record<string, unknown> : null;
  const accountAvailable = Number(account?.total_available);
  const expires = Number(data.expires_at);
  return {
    name: String(data.name ?? "").slice(0, 60),
    available,
    used,
    unlimited: data.unlimited_quota === true,
    expiresAt: Number.isFinite(expires) && expires > 0 ? Math.floor(expires) : 0,
    modelLimits: data.model_limits_enabled === true && limits.length ? limits : null,
    account: account && Number.isFinite(accountAvailable)
      ? { available: accountAvailable, used: Number.isFinite(Number(account.total_used)) ? Number(account.total_used) : 0 }
      : null,
  };
}

/**
 * 问中转站这把密钥自己的额度、到期时间和模型限制（new-api 的 /api/usage/token）。
 * 老的 one-api 没有这个接口，连不上、认不出都回 null，调用方退回账单接口。
 */
export async function fetchRelayTokenUsage(relay: Pick<AgentTaskRelay, "baseUrl" | "name">, key: string): Promise<RelayTokenUsage | null> {
  // 路由带不带末尾的斜杠各版本不一样，另一种写法会被重定向；带着密钥不跟重定向，两种各试一次
  for (const path of ["/api/usage/token/", "/api/usage/token"]) {
    try {
      const result = await relayGet(relay, path, key);
      if (result.status === 401 || result.status === 403) return null;
      if (!result.ok) continue;
      const usage = parseRelayTokenUsage(result.json);
      if (usage) return usage;
    } catch {
      // 重定向或连不上：试下一种写法
    }
  }
  return null;
}

/** 这把密钥最近用各个模型时，中转站按哪个分组、几倍扣的费。 */
export type RelayRecentGroups = Map<string, { group: string; ratio: number | null }>;

/** new-api 的 /api/log/token 返回的样子：最近的记录在前，只看扣费记录（type 2），每个模型取最近一条。 */
export function parseRelayRecentGroups(json: any): RelayRecentGroups | null {
  if (!json || json.success !== true || !Array.isArray(json.data)) return null;
  const recent: RelayRecentGroups = new Map();
  for (const item of json.data) {
    if (!item || typeof item !== "object" || Number(item.type) !== 2) continue;
    const model = String(item.model_name ?? "").trim();
    const group = String(item.group ?? "").trim();
    if (!model || !group || recent.has(model)) continue;
    let ratio: number | null = null;
    try {
      const other = typeof item.other === "string" ? JSON.parse(item.other) : item.other;
      const value = Number(other?.group_ratio);
      if (Number.isFinite(value) && value >= 0) ratio = value;
    } catch {
      // 明细读不懂：只留分组名，倍率按公开目录里的算
    }
    recent.set(model, { group, ratio });
  }
  return recent;
}

/** 读这把密钥最近的扣费记录。老的 one-api 没有这个接口，读不到回 null。 */
export async function fetchRelayRecentGroups(relay: Pick<AgentTaskRelay, "baseUrl" | "name">, key: string): Promise<RelayRecentGroups | null> {
  try {
    const result = await relayGet(relay, "/api/log/token", key);
    return result.ok ? parseRelayRecentGroups(result.json) : null;
  } catch {
    return null;
  }
}

/**
 * 密钥还剩多少额度。走 OpenAI 兼容的账单接口（new-api、one-api 都有）；
 * 密钥设成“无限额度”时查不到真实余额，回 null，页面上就不显示。
 */
export async function fetchRelayBalance(relay: AgentTaskRelay, key: string): Promise<{ remainingUsd: number } | null> {
  try {
    const [subscription, usage] = await Promise.all([
      relayGet(relay, "/v1/dashboard/billing/subscription", key),
      relayGet(relay, "/v1/dashboard/billing/usage", key),
    ]);
    const limit = Number(subscription.json?.hard_limit_usd);
    const used = Number(usage.json?.total_usage) / 100;
    if (!subscription.ok || !usage.ok || !Number.isFinite(limit) || !Number.isFinite(used) || limit >= 10_000_000) return null;
    return { remainingUsd: Math.max(0, Math.round((limit - used) * 100) / 100) };
  } catch {
    return null;
  }
}

/** 给页面看的密钥情况，钱都折成美元。查不到的项是 null。 */
export interface RelayKeyStatus {
  /** 现在还能花多少：密钥额度和账户余额里小的那个。 */
  remainingUsd: number | null;
  /** 这把密钥自己的剩余额度；不限额的密钥是 null。 */
  keyRemainingUsd: number | null;
  accountRemainingUsd: number | null;
  unlimited: boolean;
  usedUsd: number | null;
  name: string;
  /** 到期时间，ISO；永不过期是 null。 */
  expiresAt: string | null;
  modelLimits: string[] | null;
}

const usd = (quota: number, perUnit: number) => Math.round((quota / perUnit) * 10_000) / 10_000;

export function describeRelayKeyStatus(
  usage: RelayTokenUsage | null,
  billing: { remainingUsd: number } | null,
  quotaPerUnit = DEFAULT_QUOTA_PER_UNIT,
): RelayKeyStatus {
  if (!usage) {
    return {
      remainingUsd: billing?.remainingUsd ?? null,
      keyRemainingUsd: null,
      accountRemainingUsd: null,
      unlimited: false,
      usedUsd: null,
      name: "",
      expiresAt: null,
      modelLimits: null,
    };
  }
  const keyRemainingUsd = usage.unlimited ? null : Math.max(0, usd(usage.available, quotaPerUnit));
  const accountRemainingUsd = usage.account
    ? Math.max(0, usd(usage.account.available, quotaPerUnit))
    : usage.unlimited ? billing?.remainingUsd ?? null : null;
  const spendable = [keyRemainingUsd, accountRemainingUsd].filter((value): value is number => value !== null);
  return {
    remainingUsd: spendable.length ? Math.min(...spendable) : null,
    keyRemainingUsd,
    accountRemainingUsd,
    unlimited: usage.unlimited,
    usedUsd: Math.max(0, usd(usage.used, quotaPerUnit)),
    name: usage.name,
    expiresAt: usage.expiresAt ? new Date(usage.expiresAt * 1000).toISOString() : null,
    modelLimits: usage.modelLimits,
  };
}

/** 密钥的额度、到期和模型限制。先问 new-api 的令牌接口，没有再退回账单接口。 */
export async function fetchRelayKeyStatus(relay: AgentTaskRelay, key: string): Promise<RelayKeyStatus> {
  const [usage, catalog] = await Promise.all([
    fetchRelayTokenUsage(relay, key).catch(() => null),
    getRelayCatalog(relay),
  ]);
  // 令牌接口已经给出了账户额度就不用再问账单接口
  const needBilling = !usage || (usage.unlimited && !usage.account);
  const billing = needBilling ? await fetchRelayBalance(relay, key) : null;
  return describeRelayKeyStatus(usage, billing, catalog?.quotaPerUnit ?? DEFAULT_QUOTA_PER_UNIT);
}

export interface UserRelayKey {
  key: string;
  model: string;
  /** 模型是用户自己选的（true）、系统给的默认（false），还是分不清的老记录（null）。 */
  modelPicked: boolean | null;
  hint: string;
  updatedAt: Date;
  efforts: Record<string, ReasoningEffort>;
}

/** 存着的每个模型的推理强度；坏数据和这个模型不认的档位都丢掉。 */
export function parseModelEfforts(raw: string | null | undefined): Record<string, ReasoningEffort> {
  const result: Record<string, ReasoningEffort> = {};
  try {
    const value = JSON.parse(raw || "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return result;
    for (const [model, effort] of Object.entries(value as Record<string, unknown>)) {
      const usable = effortForModel(model, effort);
      if (usable) result[model] = usable;
    }
  } catch {
    // 读不出来就当没设
  }
  return result;
}

export async function getUserRelayKey(userId: number): Promise<UserRelayKey | null> {
  // 存着的档位要按模型现在认哪几档筛：先把实测结果和管理员覆盖读进来
  await ensureModelEffortRegistry();
  const row = await prisma.userAiKey.findUnique({ where: { userId } });
  if (!row) return null;
  try {
    const { value } = decryptJwxtSensitiveJson<{ key: string }>(PURPOSE, contextOf(userId), row.keyCipher);
    return value?.key ? { key: value.key, model: row.model, modelPicked: row.modelPicked, hint: row.hint, updatedAt: row.updatedAt, efforts: parseModelEfforts(row.efforts) } : null;
  } catch {
    // 加密密钥轮换过、解不开：当作没存，让用户重新贴一次
    return null;
  }
}

const modelCache = new Map<number, { at: number; models: string[]; limits: string[] | null }>();
const recentGroupsCache = new Map<number, { until: number; value: RelayRecentGroups | null }>();

export function forgetRelayModels(userId: number) {
  modelCache.delete(userId);
  recentGroupsCache.delete(userId);
}

/** 这个用户现在能选的模型（按后台的推荐排好）。密钥设了模型限制的只列允许的那些。 */
export async function listUserRelayModels(userId: number, options: { fresh?: boolean } = {}): Promise<string[]> {
  const config = await getAgentTaskConfig();
  const saved = await getUserRelayKey(userId);
  if (!saved) return [];
  const catalog = await getRelayCatalog(config.relay);
  const cached = modelCache.get(userId);
  if (cached && !options.fresh && Date.now() - cached.at < MODELS_TTL_MS) {
    return arrangeRelayModels(cached.models, config.relay, { limits: cached.limits, catalog });
  }
  const [models, usage] = await Promise.all([
    fetchRelayModels(config.relay, saved.key),
    fetchRelayTokenUsage(config.relay, saved.key).catch(() => null),
  ]);
  const limits = usage?.modelLimits ?? null;
  modelCache.set(userId, { at: Date.now(), models, limits });
  return arrangeRelayModels(models, config.relay, { limits, catalog });
}

/** 这把密钥在哪个分组：从它能用的模型推出来的，加上最近的扣费记录。两样都可能没有。 */
export interface RelayKeyGroupHint {
  keyGroup: ReturnType<typeof inferRelayKeyGroup>;
  recent: RelayRecentGroups | null;
}

/**
 * 认出这个用户的密钥在哪个分组。先用刚取到的模型列表和公开目录比；比不出唯一的分组
 * （自动分组，或者密钥限制了模型）才去读最近的扣费记录。任何一步失败都只是认不出，不抛错。
 */
export async function getUserRelayKeyGroup(userId: number): Promise<RelayKeyGroupHint> {
  const none: RelayKeyGroupHint = { keyGroup: null, recent: null };
  try {
    const config = await getAgentTaskConfig();
    const cached = modelCache.get(userId);
    const catalog = await getRelayCatalog(config.relay);
    if (!cached || !catalog) return none;
    const keyGroup = inferRelayKeyGroup(catalog, cached.models);
    if (keyGroup?.kind === "group") return { keyGroup, recent: null };
    const seen = recentGroupsCache.get(userId);
    if (seen && Date.now() < seen.until) return { keyGroup, recent: seen.value };
    const saved = await getUserRelayKey(userId);
    if (!saved) return { keyGroup, recent: null };
    const recent = await fetchRelayRecentGroups(config.relay, saved.key);
    recentGroupsCache.set(userId, { until: Date.now() + (recent ? RECENT_GROUPS_TTL_MS : RECENT_GROUPS_RETRY_MS), value: recent });
    return { keyGroup, recent };
  } catch {
    return none;
  }
}

/** 选模型时给人看的：走哪个接口、标价多少、在哪些分组里各是几倍，这把密钥实际按哪个分组算。 */
export interface RelayModelDetail {
  endpoint: RelayEndpointKind;
  price: RelayModelPrice | null;
  groups: Array<{ group: string; ratio: number }>;
  /** 认不出密钥在哪个分组时是 null，页面上就只说倍率的范围。 */
  applied: RelayAppliedGroup | null;
  /** 中转站标的厂商名，选模型时按它分组；没标是空的。 */
  vendor: string;
  /** 中转站把它标成出图模型：做不了任务，选模型时不列。 */
  image: boolean;
  /** 这个模型认的推理强度档位；不能调的是 null。 */
  effortLevels: ReasoningEffort[] | null;
  /** 档位的来历：管理员定的、实测的、按官方文档的默认表，或者都没有。 */
  effortSource: ModelEffortSource;
  /** 最近一次实测的时间；没测过是 null。 */
  effortCheckedAt: string | null;
  /** 用户没选档位时用哪档；null 是不发（用模型自己的默认）。 */
  effortDefault: ReasoningEffort | null;
}

export function describeModelEffort(model: string) {
  const { levels, source } = resolveModelEffort(model);
  const probedAt = runtimeModelEffort(model)?.probedAt;
  return { effortLevels: levels, effortSource: source, effortCheckedAt: probedAt ? probedAt.toISOString() : null, effortDefault: resolveDefaultEffort(model).effort };
}

export function describeRelayModels(models: string[], catalog: RelayCatalog | null, hint?: RelayKeyGroupHint | null): Record<string, RelayModelDetail> {
  const details: Record<string, RelayModelDetail> = {};
  for (const id of models) {
    const info = catalog?.models.get(id);
    details[id] = {
      endpoint: relayEndpointKind(id, info?.endpoints),
      price: info?.price ?? null,
      groups: relayGroupRatios(catalog, id),
      applied: relayAppliedGroup(catalog, id, hint?.keyGroup ?? null, hint?.recent ?? null),
      vendor: info?.vendor ?? "",
      image: Boolean(info?.endpoints.includes("image-generation")),
      ...describeModelEffort(id),
    };
  }
  return details;
}

/**
 * 没选过模型的用户默认用 GPT：版本号最高的那一代；同一代有几个档位时取标价最低的那个
 * （贵的档位留给用户自己选），不知道标价就按名字。密钥用不了 GPT 时返回空。
 */
export function preferredGptModel(models: readonly string[], catalog?: Pick<RelayCatalog, "models"> | null) {
  let best: { id: string; version: number; price: number } | null = null;
  for (const id of models) {
    const match = /^gpt-(\d+(?:\.\d+)?)(?:-|$)/iu.exec(id);
    if (!match) continue;
    const version = Number(match[1]);
    const price = catalog?.models.get(id)?.price?.input ?? Number.POSITIVE_INFINITY;
    if (!best
      || version > best.version
      || (version === best.version && (price < best.price || (price === best.price && id.localeCompare(best.id) < 0)))) {
      best = { id, version, price };
    }
  }
  return best?.id ?? "";
}

/** 没选过模型的默认用这个（2026-12-07 起，用户要求）。 */
export const DEFAULT_RELAY_MODEL = "deepseek-v4.1-flash-1017";

/**
 * 密钥里没有 DEFAULT_RELAY_MODEL 时的替补：版本号最高的 DeepSeek Flash，同一版本优先不带日期后缀的。
 * 中转站以后上了更新的 Flash、下了旧的，都不用改代码。
 */
export function preferredDeepSeekFlash(models: readonly string[]) {
  if (models.includes(DEFAULT_RELAY_MODEL)) return DEFAULT_RELAY_MODEL;
  let best: { id: string; version: number; dated: boolean } | null = null;
  for (const id of models) {
    const match = /^deepseek-v(\d+(?:\.\d+)?)-flash(-\d+)?$/iu.exec(id);
    if (!match) continue;
    const version = Number(match[1]);
    const dated = Boolean(match[2]);
    if (!best
      || version > best.version
      || (version === best.version && best.dated && !dated)
      || (version === best.version && best.dated === dated && id.localeCompare(best.id) > 0)) {
      best = { id, version, dated };
    }
  }
  return best?.id ?? "";
}

/** 用哪个模型：用户选过的 → 后台指定的默认 → DeepSeek Flash → GPT → 列表里的第一个。 */
export function pickDefaultRelayModel(
  models: string[],
  relay: Pick<AgentTaskRelay, "defaultModel">,
  preferred = "",
  catalog?: Pick<RelayCatalog, "models"> | null,
) {
  if (preferred && models.includes(preferred)) return preferred;
  if (relay.defaultModel && models.includes(relay.defaultModel)) return relay.defaultModel;
  return preferredDeepSeekFlash(models) || preferredGptModel(models, catalog) || (models[0] ?? "");
}

/**
 * 2026-12-07 之前存密钥时，会把当时的默认（列表里的第一个）直接记成“用户选的模型”，
 * 分不出是不是真选过。那批记录里还停在旧默认上的，当作没选过。
 */
const LEGACY_DEFAULT_BEFORE = Date.parse("2026-12-07T00:00:00+08:00");

export function isLegacyDefaultModel(saved: Pick<UserRelayKey, "model" | "updatedAt">, models: readonly string[]) {
  return Boolean(saved.model) && saved.updatedAt.getTime() < LEGACY_DEFAULT_BEFORE && saved.model === models[0];
}

/**
 * 存着的模型是不是系统给的默认（默认改了要跟着换）。新记录看 modelPicked；
 * 分不清的老记录：停在更早的默认（列表第一个）或 GPT 默认上的，当作没选过。
 */
export function isAutoPickedModel(
  saved: Pick<UserRelayKey, "model" | "updatedAt" | "modelPicked">,
  models: readonly string[],
  catalog?: Pick<RelayCatalog, "models"> | null,
) {
  if (saved.modelPicked === true) return false;
  if (saved.modelPicked === false) return true;
  if (!saved.model) return true;
  return isLegacyDefaultModel(saved, models) || saved.model === preferredGptModel(models, catalog);
}

/** 这个用户现在该用的模型。用户自己选的不动；系统给的默认跟着现在的默认走，顺手写回去。 */
export async function settleUserRelayModel(
  userId: number,
  saved: Pick<UserRelayKey, "model" | "updatedAt" | "modelPicked">,
  models: string[],
  relay: Pick<AgentTaskRelay, "defaultModel">,
  catalog?: Pick<RelayCatalog, "models"> | null,
) {
  if (!models.length) return saved.model;
  if (!isAutoPickedModel(saved, models, catalog)) {
    if (saved.modelPicked === null) {
      await prisma.userAiKey.update({ where: { userId }, data: { modelPicked: true } }).catch(() => undefined);
      saved.modelPicked = true;
    }
    return pickDefaultRelayModel(models, relay, saved.model, catalog);
  }
  const next = pickDefaultRelayModel(models, relay, "", catalog);
  if (next && (next !== saved.model || saved.modelPicked !== false)) {
    await prisma.userAiKey.update({ where: { userId }, data: { model: next, modelPicked: false } }).catch(() => undefined);
    saved.model = next;
    saved.modelPicked = false;
  }
  return next || saved.model;
}

/** 存密钥：先拿它向中转站要一次模型列表，通了才存。 */
export async function saveUserRelayKey(userId: number, rawKey: string, model = "") {
  const config = await getAgentTaskConfig();
  const key = normalizeRelayKey(rawKey);
  let available: string[];
  try {
    available = await fetchRelayModels(config.relay, key);
  } catch (error) {
    throw Errors.badRequest(error instanceof Error ? error.message : "密钥没有通过检查");
  }
  const [usage, catalog] = await Promise.all([
    fetchRelayTokenUsage(config.relay, key).catch(() => null),
    getRelayCatalog(config.relay),
  ]);
  const limits = usage?.modelLimits ?? null;
  const models = arrangeRelayModels(available, config.relay, { limits, catalog });
  if (!models.length) throw Errors.badRequest(`这个密钥在${config.relay.name}里没有可用的对话模型：到那边看看密钥的分组和模型限制`);
  const chosen = pickDefaultRelayModel(models, config.relay, model.trim(), catalog);
  const modelPicked = Boolean(model.trim()) && chosen === model.trim();
  const keyCipher = encryptJwxtSensitiveJson(PURPOSE, contextOf(userId), { key });
  const hint = relayKeyHint(key);
  await prisma.userAiKey.upsert({
    where: { userId },
    create: { userId, keyCipher, hint, model: chosen, modelPicked },
    update: { keyCipher, hint, model: chosen, modelPicked },
  });
  modelCache.set(userId, { at: Date.now(), models: available, limits });
  recentGroupsCache.delete(userId);
  return { hint, model: chosen, models };
}

export async function setUserRelayModel(userId: number, model: string) {
  const models = await listUserRelayModels(userId);
  const wanted = model.trim();
  if (!models.includes(wanted)) throw Errors.badRequest("这个密钥用不了这个模型，换一个");
  await prisma.userAiKey.update({ where: { userId }, data: { model: wanted, modelPicked: true } });
  return { model: wanted };
}

/** 记下某个模型用哪档推理强度；空字符串表示回到模型默认。 */
export async function setUserRelayEffort(userId: number, model: string, effort: string) {
  await ensureModelEffortRegistry();
  const row = await prisma.userAiKey.findUnique({ where: { userId }, select: { efforts: true } });
  if (!row) throw Errors.badRequest("先保存密钥");
  const wanted = model.trim();
  const efforts = parseModelEfforts(row.efforts);
  if (effort) {
    const usable = effortForModel(wanted, effort);
    if (!usable) throw Errors.badRequest("这个模型没有这一档推理强度");
    efforts[wanted] = usable;
  } else {
    delete efforts[wanted];
  }
  await prisma.userAiKey.update({ where: { userId }, data: { efforts: JSON.stringify(efforts) } });
  return { model: wanted, effort: efforts[wanted] ?? "", efforts };
}

export async function deleteUserRelayKey(userId: number) {
  await prisma.userAiKey.deleteMany({ where: { userId } });
  forgetRelayModels(userId);
  return { ok: true };
}
