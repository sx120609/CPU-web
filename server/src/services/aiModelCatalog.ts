import { aiTransport } from "./aiTransport";
import { DEEPSEEK_MODELS_URL, isDeepSeekOnlyEnabled, isDeepSeekService } from "./deepSeek";
import { createHash } from "node:crypto";
import { buildAiUpstreamAuthHeaders, isAnthropicMessagesUrl } from "./aiUpstreamAuth";

export type AiModelCatalog = {
  endpoint: string;
  models: string[];
};

export type AiModelAvailability = {
  status: "available" | "unavailable" | "unknown";
  model: string;
  reason?: string;
};

type AiModelAvailabilityCacheEntry = AiModelAvailability & { expiresAt: number };

const aiModelAvailabilityCache = new Map<string, AiModelAvailabilityCacheEntry>();
const AI_MODEL_AVAILABILITY_SUCCESS_TTL_MS = 5 * 60 * 1000;
const AI_MODEL_AVAILABILITY_FAILURE_TTL_MS = 15 * 1000;

export function buildAiModelEndpointCandidates(apiUrl: string, provider?: string) {
  if (isDeepSeekOnlyEnabled()) {
    if (!isDeepSeekService(provider || "deepseek", apiUrl)) throw new Error("仅允许使用 DeepSeek 官方接口");
    return [DEEPSEEK_MODELS_URL];
  }
  const parsed = new URL(String(apiUrl || "").trim());
  const path = parsed.pathname.replace(/\/+$/, "");
  const basePath = path.replace(/\/(?:chat\/completions|responses|completions|messages|models?|model|api\/(?:chat|generate|tags))$/i, "");
  if (String(provider || "").trim().toLowerCase() === "ollama") {
    const serverBasePath = basePath.replace(/\/(?:v1|api)$/i, "");
    const openAiModelsPath = `${serverBasePath}/v1/models`.replace(/\/{2,}/g, "/");
    const nativeTagsPath = `${serverBasePath}/api/tags`.replace(/\/{2,}/g, "/");
    const nativeApiConfigured = /\/api(?:\/(?:chat|generate|tags))?$/i.test(path);
    return [nativeApiConfigured ? nativeTagsPath : openAiModelsPath, nativeApiConfigured ? openAiModelsPath : nativeTagsPath]
      .map((nextPath) => {
        const next = new URL(parsed.toString());
        next.pathname = nextPath;
        next.search = "";
        next.hash = "";
        return next.toString();
      })
      .filter((endpoint, index, list) => list.indexOf(endpoint) === index);
  }
  if (isAnthropicMessagesUrl(path)) {
    // Claude 的模型目录默认一页只有 20 个，一次取满。
    const next = new URL(parsed.toString());
    next.pathname = `${basePath}/models`.replace(/\/{2,}/g, "/");
    next.search = "?limit=1000";
    next.hash = "";
    return [next.toString()];
  }
  const candidates = ["model", "models"].map((suffix) => {
    const next = new URL(parsed.toString());
    next.pathname = `${basePath}/${suffix}`.replace(/\/{2,}/g, "/");
    next.search = "";
    next.hash = "";
    return next.toString();
  });
  return Array.from(new Set(candidates));
}

export function extractAiModelIds(payload: unknown) {
  const roots: unknown[] = [payload];
  if (isRecord(payload)) {
    roots.push(payload.data, payload.models, payload.result);
    if (isRecord(payload.data)) roots.push(payload.data.models, payload.data.items);
  }

  const ids: string[] = [];
  for (const root of roots) {
    if (!Array.isArray(root)) continue;
    for (const item of root) {
      if (typeof item === "string") {
        ids.push(item);
        continue;
      }
      if (!isRecord(item)) continue;
      const candidate = item.id ?? item.model ?? item.name ?? item.value;
      if (typeof candidate === "string") ids.push(candidate);
    }
  }
  return Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)))
    .sort((left, right) => left.localeCompare(right, "en", { numeric: true }));
}

export async function fetchAiModelCatalog(input: {
  apiUrl: string;
  provider?: string;
  apiKey?: string;
  timeoutMs?: number;
}): Promise<AiModelCatalog> {
  const candidates = buildAiModelEndpointCandidates(input.apiUrl, input.provider);
  const errors: string[] = [];

  for (const endpoint of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 15_000);
    try {
      const headers: Record<string, string> = {
        Accept: "application/json",
        ...buildAiUpstreamAuthHeaders(endpoint, String(input.apiKey || ""), isAnthropicMessagesUrl(input.apiUrl)),
      };
      const response = await aiTransport.fetch(endpoint, { method: "GET", headers, signal: controller.signal });
      const text = await response.text();
      if (!response.ok) {
        errors.push(`${new URL(endpoint).pathname} 返回 ${response.status}`);
        continue;
      }
      let payload: unknown;
      try {
        payload = JSON.parse(text);
      } catch {
        errors.push(`${new URL(endpoint).pathname} 未返回 JSON`);
        continue;
      }
      const models = extractAiModelIds(payload);
      if (!models.length) {
        errors.push(`${new URL(endpoint).pathname} 未返回可识别的模型`);
        continue;
      }
      return { endpoint, models };
    } catch (error) {
      const message = error instanceof Error && error.name === "AbortError"
        ? "请求超时"
        : error instanceof Error
          ? error.message
          : "请求失败";
      errors.push(`${new URL(endpoint).pathname} ${message}`);
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error(errors.join("；") || "上游模型接口不可用");
}

/**
 * Check a fallback service before sending a request to it. A missing or
 * unreachable catalog is deliberately treated as unknown instead of sending
 * a probably-invalid model to another provider.
 */
export async function checkAiModelAvailability(input: {
  provider?: string;
  apiUrl: string;
  apiKey?: string;
  model: string;
  timeoutMs?: number;
}): Promise<AiModelAvailability> {
  const model = String(input.model || "").trim();
  if (!model) return { status: "unknown", model, reason: "模型为空" };
  const cacheKey = [
    String(input.provider || "").trim().toLowerCase(),
    String(input.apiUrl || "").trim(),
    createHash("sha256").update(String(input.apiKey || "")).digest("hex").slice(0, 12),
    model.toLowerCase(),
  ].join("\n");
  const cached = aiModelAvailabilityCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { status: cached.status, model: cached.model, ...(cached.reason ? { reason: cached.reason } : {}) };
  }

  try {
    const catalog = await fetchAiModelCatalog({
      provider: input.provider,
      apiUrl: input.apiUrl,
      apiKey: input.apiKey,
      timeoutMs: input.timeoutMs ?? 3_000,
    });
    const available = catalog.models.some((candidate) => candidate.trim().toLowerCase() === model.toLowerCase());
    const result: AiModelAvailability = available
      ? { status: "available", model }
      : { status: "unavailable", model, reason: `模型目录中没有 ${model}` };
    aiModelAvailabilityCache.set(cacheKey, {
      ...result,
      expiresAt: Date.now() + AI_MODEL_AVAILABILITY_SUCCESS_TTL_MS,
    });
    return result;
  } catch (error) {
    const reason = error instanceof Error ? error.message.slice(0, 240) : "模型目录读取失败";
    const result: AiModelAvailability = { status: "unknown", model, reason };
    aiModelAvailabilityCache.set(cacheKey, {
      ...result,
      expiresAt: Date.now() + AI_MODEL_AVAILABILITY_FAILURE_TTL_MS,
    });
    return result;
  }
}

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === "object" && value !== null;
}
