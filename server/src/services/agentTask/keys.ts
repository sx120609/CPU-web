import { prisma } from "../../prisma";
import { Errors } from "../../utils/response";
import { decryptJwxtSensitiveJson, encryptJwxtSensitiveJson } from "../jwxtSessionCrypto";
import { AgentTaskModelError, classifyUpstreamError } from "./billing";
import { getAgentTaskConfig, type AgentTaskRelay } from "./config";

/**
 * 用户自己的中转站密钥。
 *
 * 用户在中转站（默认木瓜API，一个 new-api 站点）注册、充值、建一个密钥，贴到这里。任务用这个密钥调用模型，
 * 钱由中转站按 token 直接向用户结算。密钥加密后入库，接口只回首尾几位；请求只发往后台配置的那一个中转站地址。
 */

const PURPOSE = "agent-task-relay-key";
const REQUEST_TIMEOUT_MS = 15_000;
const MODELS_TTL_MS = 5 * 60_000;

const contextOf = (userId: number) => `user:${userId}`;

export function normalizeRelayKey(raw: string) {
  const key = String(raw ?? "").trim().replace(/^Bearer\s+/iu, "");
  if (!/^[\x21-\x7e]{16,256}$/u.test(key)) throw Errors.badRequest("密钥格式不对：把中转站里“sk-”开头的那一整串贴进来");
  return key;
}

export function relayKeyHint(key: string) {
  return key.length > 12 ? `${key.slice(0, 5)}…${key.slice(-4)}` : "已保存";
}

/** Claude 系列走 Messages 接口（中转站要求这样才有缓存），其它走 Chat Completions。 */
export function relayEndpointFor(relay: Pick<AgentTaskRelay, "baseUrl">, model: string) {
  const base = relay.baseUrl.replace(/\/+$/u, "");
  return /^claude/iu.test(model.trim()) ? `${base}/v1/messages` : `${base}/v1/chat/completions`;
}

/** 模型列表里不是对话模型的（生图、向量、语音之类）不给任务用。 */
export function isChatModelId(id: string) {
  return !/image|embed|tts|whisper|rerank|moderation|dall-?e|sora|video|audio|speech|midjourney|^mj[_-]|suno|flux|stable-?diffusion|alpha-search|realtime|transcri/iu.test(id);
}

/** 把中转站回的模型和后台推荐的合起来排：推荐的在前，其余按名字。 */
export function arrangeRelayModels(available: string[], relay: Pick<AgentTaskRelay, "models" | "restrictModels">) {
  const chat = [...new Set(available.filter((id) => id && isChatModelId(id)))];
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

export interface UserRelayKey { key: string; model: string; hint: string }

export async function getUserRelayKey(userId: number): Promise<UserRelayKey | null> {
  const row = await prisma.userAiKey.findUnique({ where: { userId } });
  if (!row) return null;
  try {
    const { value } = decryptJwxtSensitiveJson<{ key: string }>(PURPOSE, contextOf(userId), row.keyCipher);
    return value?.key ? { key: value.key, model: row.model, hint: row.hint } : null;
  } catch {
    // 加密密钥轮换过、解不开：当作没存，让用户重新贴一次
    return null;
  }
}

const modelCache = new Map<number, { at: number; models: string[] }>();

export function forgetRelayModels(userId: number) {
  modelCache.delete(userId);
}

/** 这个用户现在能选的模型（按后台的推荐排好）。 */
export async function listUserRelayModels(userId: number, options: { fresh?: boolean } = {}): Promise<string[]> {
  const config = await getAgentTaskConfig();
  const saved = await getUserRelayKey(userId);
  if (!saved) return [];
  const cached = modelCache.get(userId);
  if (cached && !options.fresh && Date.now() - cached.at < MODELS_TTL_MS) return arrangeRelayModels(cached.models, config.relay);
  const models = await fetchRelayModels(config.relay, saved.key);
  modelCache.set(userId, { at: Date.now(), models });
  return arrangeRelayModels(models, config.relay);
}

export function pickDefaultRelayModel(models: string[], relay: Pick<AgentTaskRelay, "defaultModel">, preferred = "") {
  if (preferred && models.includes(preferred)) return preferred;
  if (relay.defaultModel && models.includes(relay.defaultModel)) return relay.defaultModel;
  return models[0] ?? "";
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
  const models = arrangeRelayModels(available, config.relay);
  if (!models.length) throw Errors.badRequest(`这个密钥在${config.relay.name}里没有可用的对话模型：到那边看看密钥的分组和模型限制`);
  const chosen = pickDefaultRelayModel(models, config.relay, model.trim());
  const keyCipher = encryptJwxtSensitiveJson(PURPOSE, contextOf(userId), { key });
  const hint = relayKeyHint(key);
  await prisma.userAiKey.upsert({
    where: { userId },
    create: { userId, keyCipher, hint, model: chosen },
    update: { keyCipher, hint, model: chosen },
  });
  modelCache.set(userId, { at: Date.now(), models: available });
  return { hint, model: chosen, models };
}

export async function setUserRelayModel(userId: number, model: string) {
  const models = await listUserRelayModels(userId);
  const wanted = model.trim();
  if (!models.includes(wanted)) throw Errors.badRequest("这个密钥用不了这个模型，换一个");
  await prisma.userAiKey.update({ where: { userId }, data: { model: wanted } });
  return { model: wanted };
}

export async function deleteUserRelayKey(userId: number) {
  await prisma.userAiKey.deleteMany({ where: { userId } });
  modelCache.delete(userId);
  return { ok: true };
}
