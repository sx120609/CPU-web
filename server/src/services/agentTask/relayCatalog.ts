import { isDeepSeekOnlyEnabled } from "../deepSeek";
import { classifyUpstreamError } from "./billing";
import type { AgentTaskRelay } from "./config";

/**
 * 中转站公开的模型目录：每个模型能走哪些接口、标价多少、在哪些分组里。
 *
 * new-api 站点有两个不用登录就能读的接口：/api/pricing（模型、接口类型、计价）和 /api/status（额度换算比例）。
 * 读得到就照它声明的来选接口、算价钱；读不到（老的 one-api、站点一时连不上）就退回按模型名判断，
 * 任何一步失败都不影响保存密钥和开任务。
 */

export type RelayEndpointKind = "messages" | "responses" | "chat";

/** 标价，美元每百万 token（分组倍率为 1 时）。按次计价的模型只有 perRequest。 */
export interface RelayModelPrice {
  input: number | null;
  output: number | null;
  cacheRead: number | null;
  perRequest: number | null;
  /** 分时段或长上下文另有价格，这里给的是基础档。 */
  varies: boolean;
}

export interface RelayModelInfo {
  /** 中转站声明的接口类型：openai、openai-response、anthropic、gemini、image-generation…… */
  endpoints: string[];
  groups: string[];
  price: RelayModelPrice | null;
  /** 中转站标的厂商名（OpenAI、Anthropic……），没标是空的。 */
  vendor: string;
}

export interface RelayCatalog {
  models: Map<string, RelayModelInfo>;
  groupRatio: Map<string, number>;
  /** “自动”分组依次尝试的分组；站点没开自动分组时是空的。 */
  autoGroups: string[];
  /** 多少额度等于 1 美元。 */
  quotaPerUnit: number;
}

export const DEFAULT_QUOTA_PER_UNIT = 500_000;
const CATALOG_TTL_MS = 10 * 60_000;
const CATALOG_RETRY_MS = 60_000;
const CATALOG_TIMEOUT_MS = 6_000;
const CATALOG_MAX_BYTES = 4 * 1024 * 1024;

const baseOf = (relay: Pick<AgentTaskRelay, "baseUrl">) => relay.baseUrl.replace(/\/+$/u, "");

// ---------- 选接口 ----------

/** 模型名里最后一段（去掉 "vendor/" 这样的前缀）。 */
function bareModelName(model: string) {
  return model.trim().toLowerCase().split("/").pop() ?? "";
}

export function isClaudeModel(model: string) {
  return /^claude/u.test(bareModelName(model));
}

/** OpenAI 自家的对话模型：这类模型的原生接口是 Responses。 */
export function isOpenAiFamilyModel(model: string) {
  return /^(?:gpt-|chatgpt-|codex|o[1-9]\d*(?:-|$)|ft:gpt-)/u.test(bareModelName(model));
}

/**
 * 这个模型走哪个接口。优先各家的原生接口：Claude 走 Messages（缓存才生效），OpenAI 走 Responses；
 * 其它模型看中转站的声明，声明了 Messages 或 Responses 就用，都没有才走 Chat Completions。
 *
 * OpenAI 系不看声明：new-api 对 OpenAI 渠道默认只标 "openai"，但 /v1/responses 一样能用；
 * 真用不了时调用方会退回 Chat Completions。
 */
export function relayEndpointKind(model: string, declared?: readonly string[] | null): RelayEndpointKind {
  if (isClaudeModel(model)) return "messages";
  if (isOpenAiFamilyModel(model)) return "responses";
  if (declared?.includes("anthropic")) return "messages";
  if (declared?.includes("openai-response")) return "responses";
  return "chat";
}

export function relayEndpointUrl(relay: Pick<AgentTaskRelay, "baseUrl">, kind: RelayEndpointKind) {
  const base = baseOf(relay);
  if (kind === "messages") return `${base}/v1/messages`;
  if (kind === "responses") return `${base}/v1/responses`;
  return `${base}/v1/chat/completions`;
}

/**
 * 上游是不是在说“这个接口（或这个模型在这个接口上）用不了”。
 * 只在已经排除了密钥失效、余额不足之后用；限流和上游繁忙不算。
 */
export function isEndpointUnsupportedError(status: number, text: string) {
  if (status === 404 || status === 405 || status === 501) return true;
  if (status === 401 || status === 402 || status === 429) return false;
  const body = text.slice(0, 2_000);
  return /invalid url|unknown (?:url|endpoint|request url)|unsupported (?:endpoint|api|request)|(?:endpoint|api|接口)[^,.，。]{0,30}(?:not supported|unsupported|not available|not enabled|不支持|未开放)|(?:not supported|unsupported|does(?:n't| not) support|不支持)[^,.，。]{0,40}(?:endpoint|responses|messages|\/v1\/|接口|该请求|此请求)|responses api[^,.，。]{0,30}not|not implemented|convert_request_failed|bad response status code 40[45]/iu.test(body);
}

/**
 * 原生接口（Messages / Responses）没成，要不要改走 Chat Completions 再试一次。
 * confirmed：上游明说这个接口或这个模型在这个接口上用不了，值得记住；
 * 其它 4xx 也试一次但不记到模型上。密钥失效、余额不足、限流、上游繁忙都不试，换接口也没用。
 */
export function relayFallbackDecision(status: number, text: string): { retry: boolean; confirmed: boolean } {
  const problem = classifyUpstreamError(status, text);
  if (problem === "auth" || problem === "balance") return { retry: false, confirmed: false };
  if (problem === "model" || isEndpointUnsupportedError(status, text)) return { retry: true, confirmed: true };
  return { retry: status >= 400 && status < 500 && status !== 408 && status !== 429, confirmed: false };
}

// ---------- 价钱 ----------

function toPrice(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

/** 取 tier("名字", 式子) 里的式子；没有 tier 就返回整个表达式。 */
function firstTierBody(expr: string) {
  const start = expr.search(/\btier\s*\(/u);
  if (start < 0) return expr;
  const open = expr.indexOf("(", start);
  let depth = 0;
  for (let index = open; index < expr.length; index += 1) {
    const char = expr[index];
    if (char === "(") depth += 1;
    else if (char === ")") {
      depth -= 1;
      if (depth === 0) {
        const inner = expr.slice(open + 1, index);
        const comma = inner.indexOf(",");
        return comma >= 0 ? inner.slice(comma + 1) : inner;
      }
    }
  }
  return expr.slice(open + 1);
}

function coefficientOf(body: string, name: string) {
  const number = "(\\d+(?:\\.\\d+)?)";
  const after = new RegExp(`(?<![\\w.])${name}\\s*\\*\\s*${number}`, "u").exec(body);
  if (after) return toPrice(after[1]);
  const before = new RegExp(`${number}\\s*\\*\\s*${name}(?![\\w(])`, "u").exec(body);
  return before ? toPrice(before[1]) : null;
}

/**
 * 读 new-api 的计价表达式。系数就是“美元每百万 token”：p 输入、c 输出、cr 命中缓存，fixed(x) 是每次请求 x 美元。
 * 分档的只读第一档（标准档）。读不懂就回 null，页面上不显示价钱。
 */
export function parseBillingExpr(raw: string): RelayModelPrice | null {
  const expr = String(raw ?? "").trim().replace(/^v\d+:/u, "");
  if (!expr) return null;
  const body = firstTierBody(expr);
  const input = coefficientOf(body, "p");
  const output = coefficientOf(body, "c");
  const fixed = /\bfixed\s*\(\s*(\d+(?:\.\d+)?)\s*\)/u.exec(body);
  const perRequest = fixed ? toPrice(fixed[1]) : null;
  if (input === null && output === null && perRequest === null) return null;
  const tiers = expr.match(/\btier\s*\(/gu)?.length ?? 0;
  return {
    input,
    output,
    cacheRead: coefficientOf(body, "cr"),
    perRequest,
    varies: tiers > 1 || /\b(?:hour|weekday|month|minute|day)\s*\(/u.test(expr),
  };
}

/** 旧的倍率计价：倍率 1 等于每 1000 token 0.002 美元（按额度换算比例折算）。 */
function priceFromRatio(item: Record<string, unknown>, quotaPerUnit: number): RelayModelPrice | null {
  if (Number(item.quota_type) === 1) {
    const perRequest = toPrice(item.model_price);
    return perRequest === null ? null : { input: null, output: null, cacheRead: null, perRequest, varies: false };
  }
  const ratio = toPrice(item.model_ratio);
  if (ratio === null) return null;
  const input = ratio * 1_000_000 / quotaPerUnit;
  const completion = toPrice(item.completion_ratio) ?? 1;
  const cache = toPrice(item.cache_ratio);
  return { input, output: input * completion, cacheRead: cache === null ? null : input * cache, perRequest: null, varies: false };
}

function round(value: number) {
  return Math.round(value * 1e6) / 1e6;
}

function tidyPrice(price: RelayModelPrice | null): RelayModelPrice | null {
  if (!price) return null;
  const tidy = (value: number | null) => (value === null ? null : round(value));
  return { input: tidy(price.input), output: tidy(price.output), cacheRead: tidy(price.cacheRead), perRequest: tidy(price.perRequest), varies: price.varies };
}

/** 把 /api/pricing 和 /api/status 的返回整理成目录。两个都可能缺字段，缺的就留空。 */
export function parseRelayCatalog(pricing: unknown, status: unknown): RelayCatalog | null {
  const root = pricing && typeof pricing === "object" ? pricing as Record<string, unknown> : null;
  const list = Array.isArray(root?.data) ? root!.data as unknown[] : null;
  if (!list) return null;
  const statusData = status && typeof status === "object" ? (status as Record<string, any>).data : null;
  const perUnit = Number(statusData?.quota_per_unit);
  const quotaPerUnit = Number.isFinite(perUnit) && perUnit > 0 ? perUnit : DEFAULT_QUOTA_PER_UNIT;
  const groupRatio = new Map<string, number>();
  const ratios = root?.group_ratio && typeof root.group_ratio === "object" ? root.group_ratio as Record<string, unknown> : {};
  for (const [name, value] of Object.entries(ratios)) {
    const ratio = toPrice(value);
    if (ratio !== null) groupRatio.set(name, ratio);
  }
  const vendors = new Map<string, string>();
  for (const entry of Array.isArray(root?.vendors) ? root!.vendors as unknown[] : []) {
    if (!entry || typeof entry !== "object") continue;
    const vendor = entry as Record<string, unknown>;
    const name = String(vendor.name ?? "").trim().slice(0, 24);
    if (name && vendor.id !== undefined && vendor.id !== null) vendors.set(String(vendor.id), name);
  }
  const models = new Map<string, RelayModelInfo>();
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const name = String(item.model_name ?? "").trim();
    if (!name) continue;
    const strings = (value: unknown) => (Array.isArray(value) ? value.map((part) => String(part)).filter(Boolean) : []);
    const expr = item.billing_mode === "tiered_expr" || (typeof item.billing_expr === "string" && item.billing_expr) ? String(item.billing_expr ?? "") : "";
    models.set(name, {
      endpoints: strings(item.supported_endpoint_types),
      groups: strings(item.enable_groups),
      price: tidyPrice(expr ? parseBillingExpr(expr) : priceFromRatio(item, quotaPerUnit)),
      vendor: item.vendor_id === undefined || item.vendor_id === null ? "" : vendors.get(String(item.vendor_id)) ?? "",
    });
  }
  const autoGroups = Array.isArray(root?.auto_groups) ? (root!.auto_groups as unknown[]).map((name) => String(name)).filter(Boolean) : [];
  return models.size ? { models, groupRatio, autoGroups, quotaPerUnit } : null;
}

// ---------- 密钥在哪个分组 ----------

/**
 * 密钥所在的分组。中转站不直接告诉我们，但 /v1/models 只列这个分组开放的模型，
 * 和公开目录里各分组的模型一对就知道了；“自动”分组的密钥能用好几个分组的模型，
 * groups 是它依次尝试的分组（密钥可以只选其中几个，模型没全列出来的分组不算）。
 */
export type RelayKeyGroup = { kind: "group"; group: string } | { kind: "auto"; groups: string[] };

export function inferRelayKeyGroup(catalog: Pick<RelayCatalog, "models" | "autoGroups"> | null, keyModels: readonly string[]): RelayKeyGroup | null {
  if (!catalog) return null;
  const byGroup = new Map<string, Set<string>>();
  for (const [model, info] of catalog.models) {
    for (const group of info.groups) {
      if (!byGroup.has(group)) byGroup.set(group, new Set());
      byGroup.get(group)!.add(model);
    }
  }
  const own = [...new Set(keyModels)].filter((model) => catalog.models.has(model));
  if (!own.length) return null;
  const holders = [...byGroup].filter(([, models]) => own.every((model) => models.has(model)));
  // 正好是某个分组的全部模型：就是它。密钥另外限制了模型时列表会少，只有一个分组装得下也算
  const exact = holders.filter(([, models]) => models.size === own.length);
  if (exact.length === 1) return { kind: "group", group: exact[0][0] };
  if (holders.length === 1) return { kind: "group", group: holders[0][0] };
  if (holders.length) return null;
  const auto = catalog.autoGroups.filter((group) => byGroup.has(group));
  if (auto.length < 2 || !own.every((model) => auto.some((group) => byGroup.get(group)!.has(model)))) return null;
  const listed = new Set(own);
  const whole = auto.filter((group) => [...byGroup.get(group)!].every((model) => listed.has(model)));
  // 密钥另外限制了模型时没有哪个分组是列全的：退回到“有模型在列表里”的那些分组
  const groups = whole.length ? whole : auto.filter((group) => own.some((model) => byGroup.get(group)!.has(model)));
  return { kind: "auto", groups };
}

/** 这把密钥用这个模型时按哪个分组、几倍计费。source 说明是怎么知道的。 */
export interface RelayAppliedGroup {
  group: string;
  ratio: number;
  /** key：密钥固定在这个分组；auto：自动分组先走这个，不通会换；recent：这把密钥最近一次用这个模型时扣的。 */
  source: "key" | "auto" | "recent";
}

export function relayAppliedGroup(
  catalog: Pick<RelayCatalog, "models" | "groupRatio"> | null,
  model: string,
  keyGroup: RelayKeyGroup | null,
  recent?: ReadonlyMap<string, { group: string; ratio: number | null }> | null,
): RelayAppliedGroup | null {
  const groups = catalog?.models.get(model)?.groups ?? [];
  const ratioOf = (group: string) => catalog?.groupRatio.get(group) ?? null;
  if (keyGroup?.kind === "group") {
    const ratio = ratioOf(keyGroup.group);
    return ratio !== null && groups.includes(keyGroup.group) ? { group: keyGroup.group, ratio, source: "key" } : null;
  }
  // 最近的扣费记录最准：里面的倍率已经算上了给这个账号单独定的折扣
  const seen = recent?.get(model);
  if (seen) {
    const ratio = seen.ratio ?? ratioOf(seen.group);
    if (ratio !== null) return { group: seen.group, ratio, source: "recent" };
  }
  if (keyGroup?.kind === "auto" && catalog) {
    const first = keyGroup.groups.find((group) => groups.includes(group) && catalog.groupRatio.has(group));
    if (first) return { group: first, ratio: catalog.groupRatio.get(first)!, source: "auto" };
  }
  return null;
}

/** 这个模型在各个分组里的倍率，从便宜到贵。 */
export function relayGroupRatios(catalog: RelayCatalog | null, model: string): Array<{ group: string; ratio: number }> {
  const info = catalog?.models.get(model);
  if (!catalog || !info) return [];
  return info.groups
    .filter((group) => catalog.groupRatio.has(group))
    .map((group) => ({ group, ratio: catalog.groupRatio.get(group)! }))
    .sort((left, right) => left.ratio - right.ratio);
}

/** 按标价（分组倍率 1）估这一次调用的美元数。input 不含命中缓存的部分。 */
export function estimateListCostUsd(price: RelayModelPrice | null | undefined, usage: { input: number; cached: number; output: number }) {
  if (!price) return 0;
  const perToken = (value: number | null) => (value ?? 0) / 1_000_000;
  const tokens = usage.input * perToken(price.input)
    + usage.cached * perToken(price.cacheRead ?? price.input)
    + usage.output * perToken(price.output);
  const total = tokens + (price.perRequest ?? 0);
  return Number.isFinite(total) && total > 0 ? total : 0;
}

// ---------- 读取与缓存 ----------

async function fetchPublicJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CATALOG_TIMEOUT_MS);
  try {
    const response = await fetch(url, { headers: { accept: "application/json" }, signal: controller.signal, redirect: "error" });
    if (!response.ok) return null;
    const text = await response.text();
    if (text.length > CATALOG_MAX_BYTES) return null;
    return JSON.parse(text);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const catalogCache = new Map<string, { until: number; value: RelayCatalog | null; pending?: Promise<RelayCatalog | null> }>();

/** 读中转站的模型目录，十分钟内用缓存；读不到回 null（一分钟后再试）。从不抛错。 */
export async function getRelayCatalog(relay: Pick<AgentTaskRelay, "baseUrl">): Promise<RelayCatalog | null> {
  if (isDeepSeekOnlyEnabled()) return null;
  const base = baseOf(relay);
  const cached = catalogCache.get(base);
  if (cached?.pending) return cached.pending;
  if (cached && Date.now() < cached.until) return cached.value;
  const pending = (async () => {
    const [pricing, status] = await Promise.all([fetchPublicJson(`${base}/api/pricing`), fetchPublicJson(`${base}/api/status`)]);
    let value: RelayCatalog | null = null;
    try { value = parseRelayCatalog(pricing, status); } catch { value = null; }
    // 这次没读到、之前读到过：先接着用旧的，过一分钟再试
    const keep = value ?? cached?.value ?? null;
    catalogCache.set(base, { until: Date.now() + (value ? CATALOG_TTL_MS : CATALOG_RETRY_MS), value: keep });
    return keep;
  })();
  catalogCache.set(base, { until: 0, value: cached?.value ?? null, pending });
  return pending;
}

export function forgetRelayCatalog() {
  catalogCache.clear();
}

// ---------- 退路 ----------

const FALLBACK_TTL_MS = 10 * 60_000;
const MAX_TASK_FALLBACKS = 2_000;
/** 这个中转站上、这个模型的原生接口确认用不了：十分钟内直接走 Chat Completions。 */
const modelFallback = new Map<string, number>();
/** 这个任务已经退到 Chat Completions 了，后面的步骤不再试原生接口。 */
const taskFallback = new Set<string>();

const modelKey = (relay: Pick<AgentTaskRelay, "baseUrl">, model: string) => `${baseOf(relay)}|${model}`;

export function relayFallbackActive(relay: Pick<AgentTaskRelay, "baseUrl">, model: string, taskId: string) {
  if (taskFallback.has(taskId)) return true;
  const at = modelFallback.get(modelKey(relay, model));
  if (at === undefined) return false;
  if (Date.now() - at < FALLBACK_TTL_MS) return true;
  modelFallback.delete(modelKey(relay, model));
  return false;
}

export function rememberRelayFallback(relay: Pick<AgentTaskRelay, "baseUrl">, model: string, taskId: string, confirmed: boolean) {
  if (taskFallback.size >= MAX_TASK_FALLBACKS) taskFallback.clear();
  taskFallback.add(taskId);
  if (confirmed) modelFallback.set(modelKey(relay, model), Date.now());
}

export function forgetRelayFallbacks() {
  modelFallback.clear();
  taskFallback.clear();
}

// ---------- 花了多少 ----------

/** 某一刻密钥的额度读数。 */
export interface RelaySpendMark { hint: string; available: number; used: number; quotaPerUnit: number }

/**
 * 两次读数之间这把密钥花了多少美元。剩余额度少了多少、已用额度多了多少，取大的那个：
 * 中转站的缓存里这两个数不一定同时更新，中途充值会让剩余额度变多。中途换了密钥就不算。
 */
export function relaySpendBetween(before: RelaySpendMark, after: RelaySpendMark) {
  if (before.hint !== after.hint || !(after.quotaPerUnit > 0)) return 0;
  const spent = Math.max(before.available - after.available, after.used - before.used, 0);
  return Number.isFinite(spent) ? spent / after.quotaPerUnit : 0;
}
