import { AsyncLocalStorage } from "node:async_hooks";
import { z } from "zod";
import { prisma } from "../prisma";

/**
 * AI 成本：每次上游调用按实际 token 数和后台填的单价算钱，按天、场景、模型、是否用点数累计；
 * 平台自担的部分到了当天预算就停掉免费额度（有点数的照常用），总额到了上限就全部停。
 * 内容审核不受预算影响。
 */

const CONFIG_KEY = "ai.cost.config";
const CONFIG_TTL_MS = 30_000;
const SPEND_TTL_MS = 15_000;
const FLUSH_DELAY_MS = 2_000;
const CHINA_TIME_OFFSET_MS = 8 * 60 * 60 * 1000;

const yuan = z.number().finite().min(0).max(100_000);
const priceSchema = z.object({
  /**
   * 模型名里包含这段文字就用这一行；空串是默认价。
   * 同一个模型在不同上游价钱不同（比如中转站）时写成“模型@域名”，如 opus-5-5@relay.example.com，
   * 只对发往那个域名的请求生效，比不带域名的行优先。
   */
  match: z.string().trim().max(80),
  /** 元 / 百万 token。 */
  input: yuan,
  cached: yuan,
  output: yuan,
}).strict();

export const aiCostConfigSchema = z.object({
  prices: z.array(priceSchema).min(1).max(30),
  imageYuan: yuan,
  webSearchYuan: yuan,
  /** 平台每天自担的上限（元），0 不限。 */
  freeDailyYuan: yuan,
  /** 当天总花费上限（元），含点数支付的部分，0 不限。 */
  hardDailyYuan: yuan,
  /** 多少折算 token 算一次额度；折算见 resolveUsageUnits。 */
  tokensPerQuota: z.number().int().min(256).max(1_000_000).default(12_000),
  /** 一次提问最多扣几次。 */
  maxUnitsPerQuestion: z.number().int().min(1).max(100).default(10),
});

export type AiCostConfig = z.infer<typeof aiCostConfigSchema>;

/** Claude 按官方价折人民币取整；其余模型按偏高的估计，都以中转站账单为准，在后台改。 */
export const DEFAULT_AI_COST_CONFIG: AiCostConfig = {
  prices: [
    { match: "opus-5-5", input: 30, cached: 1.5, output: 150 },
    { match: "opus", input: 36, cached: 3.6, output: 180 },
    { match: "sonnet", input: 15, cached: 0.75, output: 75 },
    { match: "haiku", input: 8, cached: 0.8, output: 36 },
    { match: "fable", input: 72, cached: 7.2, output: 360 },
    { match: "", input: 22, cached: 2.2, output: 110 },
  ],
  imageYuan: 0.3,
  webSearchYuan: 0.07,
  freeDailyYuan: 100,
  hardDailyYuan: 200,
  tokensPerQuota: 12_000,
  maxUnitsPerQuestion: 10,
};

let configCache: { value: AiCostConfig; at: number } | null = null;

export async function getAiCostConfig(): Promise<AiCostConfig> {
  if (!process.env.DATABASE_URL) return configCache?.value ?? DEFAULT_AI_COST_CONFIG;
  if (configCache && Date.now() - configCache.at < CONFIG_TTL_MS) return configCache.value;
  let value = DEFAULT_AI_COST_CONFIG;
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: CONFIG_KEY } });
    const parsed = row ? aiCostConfigSchema.safeParse(JSON.parse(row.value)) : null;
    if (parsed?.success) value = parsed.data;
  } catch {
    value = configCache?.value ?? DEFAULT_AI_COST_CONFIG;
  }
  configCache = { value, at: Date.now() };
  return value;
}

export async function saveAiCostConfig(input: AiCostConfig) {
  const value = aiCostConfigSchema.parse(input);
  if (!value.prices.some((item) => item.match === "")) throw new Error("要留一行默认单价");
  const json = JSON.stringify(value);
  await prisma.siteSetting.upsert({ where: { key: CONFIG_KEY }, create: { key: CONFIG_KEY, value: json }, update: { value: json } });
  configCache = { value, at: Date.now() };
  return value;
}

export interface AiTokenUsage { input: number; cached: number; output: number; estimated: boolean }

/** 更具体（更长）的匹配优先；没有命中的用默认行。 */
export function priceFor(config: Pick<AiCostConfig, "prices">, model: string, endpoint = "") {
  const name = String(model || "").toLowerCase();
  const host = endpointHost(endpoint);
  const matches = (match: string) => {
    if (!match) return true;
    const at = match.lastIndexOf("@");
    if (at < 0) return name.includes(match.toLowerCase());
    const hostPart = match.slice(at + 1).trim().toLowerCase();
    return Boolean(host && hostPart) && host.includes(hostPart) && name.includes(match.slice(0, at).trim().toLowerCase());
  };
  // 带域名的行先于不带的；同类里更具体（更长）的优先
  const rank = (match: string) => (match.includes("@") ? 1_000 : 0) + match.length;
  return [...config.prices]
    .sort((a, b) => rank(b.match) - rank(a.match))
    .find((item) => matches(item.match)) ?? DEFAULT_AI_COST_CONFIG.prices.at(-1)!;
}

function endpointHost(endpoint: string) {
  if (!endpoint) return "";
  try { return new URL(endpoint).hostname.toLowerCase(); } catch { return ""; }
}

/** 元 / 百万 token 正好等于微元 / token。 */
export function tokenCostMicros(config: Pick<AiCostConfig, "prices">, model: string, usage: AiTokenUsage, endpoint = "") {
  const price = priceFor(config, model, endpoint);
  return usage.input * price.input + usage.cached * price.cached + usage.output * price.output;
}

/** 上游没报用量时按字数估：一个汉字约一个 token，其余约三个半字符一个。 */
export function estimateTokens(text: string) {
  const source = String(text || "");
  const cjk = (source.match(/[　-鿿豈-﫿＀-￯]/gu) ?? []).length;
  return Math.ceil(cjk + (source.length - cjk) / 3.5);
}

const count = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
};

/** 三种协议的用量字段都认；拆成未命中缓存的输入、命中缓存的输入和输出。 */
export function readTokenUsage(payload: any): AiTokenUsage | null {
  const usage = payload?.usage ?? payload?.response?.usage ?? payload?.message?.usage;
  if (!usage || typeof usage !== "object") return null;
  const output = count(usage.output_tokens ?? usage.completion_tokens);
  if ("cache_read_input_tokens" in usage || "cache_creation_input_tokens" in usage) {
    // Anthropic：input_tokens 不含缓存，写缓存按 1.25 倍计
    const cached = count(usage.cache_read_input_tokens);
    const input = count(usage.input_tokens) + Math.round(count(usage.cache_creation_input_tokens) * 1.25);
    return input || cached || output ? { input, cached, output, estimated: false } : null;
  }
  const total = count(usage.input_tokens ?? usage.prompt_tokens);
  const cached = Math.min(total, count(usage.prompt_tokens_details?.cached_tokens ?? usage.input_tokens_details?.cached_tokens));
  return total || output ? { input: total - cached, cached, output, estimated: false } : null;
}

// ---------- 一次请求里的累计 ----------

export interface AiMeter {
  /** 用点数付的；累计时记进“点数支付”。 */
  paid: boolean;
  /** 正在进行的日志，里层的先结束（例如回答过程中另跑一次部门检索）。 */
  logs: Array<{ id: number | null; input: number; cached: number; output: number; costMicros: number }>;
  /** 整个请求的合计。 */
  costMicros: number;
  webSearches: number;
  images: number;
  /** 上游没报用量、按字数估出来的调用次数。 */
  estimatedCalls?: number;
  /** 用的是用户自己的密钥：钱由用户和中转站结算，本站只记 token，不记成本。 */
  external?: boolean;
  /** 整个请求累计的 token（日志结束时会从 logs 里取走，这里不会）。 */
  tokens?: { input: number; cached: number; output: number };
}

const meters = new AsyncLocalStorage<AiMeter>();

export function createAiMeter(paid = false, external = false): AiMeter {
  return { paid, logs: [], costMicros: 0, webSearches: 0, images: 0, ...(external ? { external: true } : {}) };
}

export function runWithAiMeter<T>(meter: AiMeter, run: () => Promise<T>): Promise<T> {
  return meters.run(meter, run);
}

/** 写日志时带上这次调用的用量。 */
export function beginMeteredLog(logId: number | null | undefined) {
  meters.getStore()?.logs.push({ id: logId ?? null, input: 0, cached: 0, output: 0, costMicros: 0 });
}

export function takeMeteredLog(logId: number) {
  const meter = meters.getStore();
  const index = meter ? meter.logs.findIndex((item) => item.id === logId) : -1;
  if (index < 0) return null;
  const [{ input, cached, output, costMicros }] = meter!.logs.splice(index, 1);
  return costMicros || input || output
    ? { inputTokens: input + cached, cachedTokens: cached, outputTokens: output, costMicros: Math.round(costMicros) }
    : null;
}

// ---------- 按天累计 ----------

interface CostRow { dateKey: string; scene: string; model: string; paid: boolean; calls: number; inputTokens: number; cachedTokens: number; outputTokens: number; costMicros: number }
const pending = new Map<string, CostRow>();
let flushTimer: NodeJS.Timeout | null = null;
let spendCache: { dateKey: string; free: number; total: number; at: number } | null = null;

export function aiCostDateKey(date = new Date()) {
  return new Date(date.getTime() + CHINA_TIME_OFFSET_MS).toISOString().slice(0, 10);
}

function addPending(row: Omit<CostRow, "dateKey" | "calls"> & { calls?: number }) {
  const dateKey = aiCostDateKey();
  const key = [dateKey, row.scene, row.model, row.paid].join("|");
  const current = pending.get(key) ?? { dateKey, scene: row.scene, model: row.model, paid: row.paid, calls: 0, inputTokens: 0, cachedTokens: 0, outputTokens: 0, costMicros: 0 };
  current.calls += row.calls ?? 1;
  current.inputTokens += row.inputTokens;
  current.cachedTokens += row.cachedTokens;
  current.outputTokens += row.outputTokens;
  current.costMicros += row.costMicros;
  pending.set(key, current);
  if (spendCache?.dateKey === dateKey) {
    spendCache.total += row.costMicros;
    if (!row.paid) spendCache.free += row.costMicros;
  }
  if (!flushTimer && process.env.DATABASE_URL) {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      void flushAiCost();
    }, FLUSH_DELAY_MS);
    flushTimer.unref?.();
  }
}

export async function flushAiCost() {
  const rows = [...pending.entries()];
  pending.clear();
  for (const [key, row] of rows) {
    const { dateKey, scene, model, paid, ...amounts } = row;
    const increments = Object.fromEntries(Object.entries(amounts).map(([name, value]) => [name, { increment: value }]));
    await prisma.aiDailyCost.upsert({
      where: { dateKey_scene_model_paid: { dateKey, scene, model, paid } },
      create: row,
      update: increments,
    }).catch((error: unknown) => {
      // 写不进去就留着下次再写，不丢账
      const left = pending.get(key);
      if (left) {
        for (const name of ["calls", "inputTokens", "cachedTokens", "outputTokens", "costMicros"] as const) left[name] += row[name];
      } else pending.set(key, row);
      console.warn("[ai-cost] flush failed", error instanceof Error ? error.message : error);
    });
  }
}

async function recordTokens(input: { scene: string; model: string; provider: string; endpoint?: string; usage: AiTokenUsage; webSearch: boolean }) {
  const config = await getAiCostConfig();
  const meter = meters.getStore();
  // 自己机器上的 Ollama、用户自带密钥的调用都不花本站的钱，只记次数和 token
  const local = input.provider.toLowerCase() === "ollama" || meter?.external === true;
  const costMicros = local ? 0 : tokenCostMicros(config, input.model, input.usage, input.endpoint) + (input.webSearch ? config.webSearchYuan * 1e6 : 0);
  if (meter) {
    meter.costMicros += costMicros;
    if (input.usage.estimated) meter.estimatedCalls = (meter.estimatedCalls ?? 0) + 1;
    const tokens = meter.tokens ?? (meter.tokens = { input: 0, cached: 0, output: 0 });
    tokens.input += input.usage.input;
    tokens.cached += input.usage.cached;
    tokens.output += input.usage.output;
    const log = meter.logs.at(-1);
    if (log) {
      log.input += input.usage.input;
      log.cached += input.usage.cached;
      log.output += input.usage.output;
      log.costMicros += costMicros;
    }
    if (input.webSearch) meter.webSearches += 1;
  }
  addPending({
    scene: input.scene,
    model: input.model.slice(0, 120),
    paid: meter?.paid ?? false,
    inputTokens: input.usage.input + input.usage.cached,
    cachedTokens: input.usage.cached,
    outputTokens: input.usage.output,
    costMicros,
  });
}

export async function recordGeneratedImage(model: string, scene = "assistant") {
  const config = await getAiCostConfig();
  const meter = meters.getStore();
  const costMicros = config.imageYuan * 1e6;
  if (meter) {
    meter.images += 1;
    meter.costMicros += costMicros;
    const log = meter.logs.at(-1);
    if (log) log.costMicros += costMicros;
  }
  addPending({ scene, model, paid: meter?.paid ?? false, inputTokens: 0, cachedTokens: 0, outputTokens: 0, costMicros });
}

/**
 * 接在上游响应外面读用量：JSON 响应整段读完再原样交出去，流式响应边过边看。
 * 调用方中途取消时按已经收到的内容估。
 */
export async function meterAiResponse(response: Response, context: { scene: string; model: string; provider: string; endpoint?: string; requestText: () => string; webSearch: boolean }): Promise<Response> {
  if (!response.ok || !response.body) return response;
  const settle = async (usage: AiTokenUsage | null, outputText: string) => {
    const final = usage ?? { input: estimateTokens(context.requestText()), cached: 0, output: estimateTokens(outputText), estimated: true };
    await recordTokens({ ...context, usage: final }).catch((error) => {
      console.warn("[ai-cost] record failed", error instanceof Error ? error.message : error);
    });
  };
  const headers = new Headers(response.headers);
  headers.delete("content-encoding");
  headers.delete("content-length");
  const type = String(response.headers.get("content-type") || "").toLowerCase();
  if (!type.includes("event-stream")) {
    const text = await response.text();
    let payload: unknown = null;
    try { payload = JSON.parse(text); } catch { /* 不是 JSON 就按字数估 */ }
    await settle(readTokenUsage(payload), text);
    return new Response(text, { status: response.status, statusText: response.statusText, headers });
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let line = "";
  let usage: AiTokenUsage | null = null;
  let outputText = "";
  let settled = false;
  const finish = async () => {
    if (settled) return;
    settled = true;
    await settle(usage, outputText);
  };
  const scan = (chunk: string) => {
    line += chunk;
    const lines = line.split("\n");
    line = lines.pop() ?? "";
    for (const item of lines) {
      if (!item.startsWith("data:")) continue;
      let payload: any;
      try { payload = JSON.parse(item.slice(5)); } catch { continue; }
      const found = readTokenUsage(payload);
      // Anthropic 的用量分两次给：开头是输入，结尾是输出
      if (found) {
        usage = usage
          ? { input: Math.max(usage.input, found.input), cached: Math.max(usage.cached, found.cached), output: Math.max(usage.output, found.output), estimated: false }
          : found;
      }
      const delta = payload?.choices?.[0]?.delta?.content ?? payload?.delta?.text ?? (typeof payload?.delta === "string" ? payload.delta : "");
      if (typeof delta === "string") outputText += delta;
    }
  };
  // ALS 在流的回调里会丢，先绑住当前请求
  const bound = AsyncLocalStorage.bind(finish);
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      let result: { done: boolean; value?: Uint8Array };
      try {
        result = await reader.read();
      } catch (error) {
        await bound();
        controller.error(error);
        return;
      }
      const { done, value } = result;
      if (done) {
        scan(`${decoder.decode()}\n`);
        await bound();
        controller.close();
        return;
      }
      scan(decoder.decode(value, { stream: true }));
      if (value) controller.enqueue(value);
    },
    async cancel(reason) {
      await reader.cancel(reason).catch(() => undefined);
      await bound();
    },
  });
  return new Response(stream, { status: response.status, statusText: response.statusText, headers });
}

// ---------- 预算 ----------

async function todaySpend() {
  const dateKey = aiCostDateKey();
  if (spendCache && spendCache.dateKey === dateKey && Date.now() - spendCache.at < SPEND_TTL_MS) return spendCache;
  const rows = await prisma.aiDailyCost.groupBy({ by: ["paid"], where: { dateKey }, _sum: { costMicros: true } });
  const sum = (paid: boolean) => rows.find((item) => item.paid === paid)?._sum.costMicros ?? 0;
  let free = sum(false);
  let total = free + sum(true);
  for (const row of pending.values()) {
    if (row.dateKey !== dateKey) continue;
    total += row.costMicros;
    if (!row.paid) free += row.costMicros;
  }
  spendCache = { dateKey, free, total, at: Date.now() };
  return spendCache;
}

export interface AiBudgetState { freePaused: boolean; stopped: boolean; freeYuan: number; totalYuan: number }

/** 查不到花费（数据库故障）时不拦，免得一次抖动停掉全部 AI。 */
export async function getAiBudgetState(): Promise<AiBudgetState> {
  try {
    if (!process.env.DATABASE_URL) return { freePaused: false, stopped: false, freeYuan: 0, totalYuan: 0 };
    const [config, spend] = await Promise.all([getAiCostConfig(), todaySpend()]);
    const freeYuan = spend.free / 1e6;
    const totalYuan = spend.total / 1e6;
    const stopped = config.hardDailyYuan > 0 && totalYuan >= config.hardDailyYuan;
    return { freeYuan, totalYuan, stopped, freePaused: stopped || (config.freeDailyYuan > 0 && freeYuan >= config.freeDailyYuan) };
  } catch {
    return { freePaused: false, stopped: false, freeYuan: 0, totalYuan: 0 };
  }
}

export const AI_FREE_PAUSED_MESSAGE = "今天的免费额度已经全部发完，明天 00:00 恢复；有 AI 点数的可以继续用";
export const AI_STOPPED_MESSAGE = "今天的 AI 用量已到上限，明天 00:00 恢复";

/** 没有账号额度可扣的入口（QQ、微信、免登录答题）：免费预算用完就不再答。 */
export async function freeAiUnavailableMessage(): Promise<string | null> {
  const state = await getAiBudgetState();
  return state.freePaused ? "今天的免费 AI 额度已经发完，明天 00:00 恢复。" : null;
}

/**
 * 一次提问扣几次：和智慧发帖一样，先扣一次，跑完按实际用量补。
 * 折算 token = 这次的花费按拾间AI 模型的输入单价换算回来，于是命中缓存的输入、输出、联网、生图
 * 和便宜模型的调用都按各自的价钱算进去，换模型也不用重调。
 */
export function resolveUsageUnits(config: Pick<AiCostConfig, "prices" | "tokensPerQuota" | "maxUnitsPerQuestion">, model: string, meter: Pick<AiMeter, "costMicros">) {
  const inputPrice = priceFor(config, model).input;
  const tokens = inputPrice > 0 ? Math.round(meter.costMicros / inputPrice) : 0;
  return { tokens, units: Math.max(1, Math.min(config.maxUnitsPerQuestion, Math.ceil(tokens / config.tokensPerQuota))) };
}

// ---------- 后台 ----------

export async function getAiCostOverview(days = 14) {
  await flushAiCost();
  const since = aiCostDateKey(new Date(Date.now() - (days - 1) * 86_400_000));
  const [config, rows, state] = await Promise.all([
    getAiCostConfig(),
    prisma.aiDailyCost.findMany({ where: { dateKey: { gte: since } }, orderBy: [{ dateKey: "asc" }] }),
    getAiBudgetState(),
  ]);
  // 点数从有成本记录的那天算起，不然头两周的“每点成本”会偏低
  const meteredFrom = rows[0]?.dateKey ?? aiCostDateKey();
  const points = await prisma.campusAssistantPointLedger.aggregate({
    where: { source: { in: ["ai_usage", "ai_refund"] }, createdAt: { gte: new Date(`${meteredFrom}T00:00:00+08:00`) } },
    _sum: { delta: true },
  });
  const paidYuan = rows.filter((row) => row.paid).reduce((sum, row) => sum + row.costMicros, 0) / 1e6;
  return { config, rows: rows.map(({ id: _id, updatedAt: _updatedAt, ...row }) => row), state, today: aiCostDateKey(), days, paidYuan, pointsSpent: Math.max(0, -(points._sum.delta ?? 0)) };
}

/** 测试用：清掉内存里的缓存和没写库的累计。 */
export function resetAiCostForTests(config?: AiCostConfig) {
  pending.clear();
  spendCache = null;
  configCache = config ? { value: config, at: Date.now() + 86_400_000 } : null;
}
export function pendingAiCostForTests() {
  return [...pending.values()];
}
