import { aiTransport } from "./aiTransport";
import { DEEPSEEK_CHAT_URL, DeepSeekRefusal, isDeepSeekOnlyEnabled, isDeepSeekRefusal } from "./deepSeek";
import { meterAiResponse } from "./aiCost";
import { splitPromptCacheBlocks, stripPromptCacheBreaksFromBody } from "./aiPromptCache";
import { createHash } from "node:crypto";
import { checkAiModelAvailability } from "./aiModelCatalog";
import { shouldFallbackToNextProvider } from "./modelFallback";
import {
  isAiProviderBusyError,
  runWithAiProviderIsolation,
} from "./aiUpstreamScheduler";
import { buildAiUpstreamAuthHeaders, isAnthropicMessagesUrl, isOfficialAnthropicUrl } from "./aiUpstreamAuth";

import { currentAiRouteOverride, OWN_ROUTE_SERVICE_ID } from "./aiRouteOverride";
export { isAiProviderBusyError } from "./aiUpstreamScheduler";

export type AiJsonApiMode = "chat_completions" | "responses" | "anthropic_messages";

/** Claude requires max_tokens; callers that leave it unset get a ceiling every current model accepts. */
const ANTHROPIC_DEFAULT_MAX_TOKENS = 16_000;
const ANTHROPIC_JSON_ONLY_INSTRUCTION = "只输出一个 JSON 对象本身：不要用 Markdown 代码块包裹，JSON 前后不要有任何其他文字；字符串里的换行写成 \\n 转义，不要直接换行。";

export type AiJsonImageDetail = "low" | "high" | "auto" | "original";

export type AiJsonMessagePart =
  | {
      type: "text";
      text: string;
    }
  | {
      type: "image_url";
      image_url: {
        url: string;
        detail?: AiJsonImageDetail;
      };
    }
  | {
      type: "file";
      file: {
        filename: string;
        mimeType: string;
        data: string;
      };
    };

export type AiJsonMessage = {
  role: "system" | "user" | "assistant" | "developer";
  content: string | AiJsonMessagePart[];
};

export type SendAiJsonRequestResult = {
  response: Response;
  mode: AiJsonApiMode;
  errorText: string;
  promptCacheKeyApplied: boolean;
  promptCacheRetentionApplied: boolean;
  /** True only when the upstream accepted a web-search request. */
  webSearchApplied?: boolean;
  /** Actual endpoint used when web search temporarily switches Chat Completions to Responses. */
  effectiveEndpoint?: string;
  /** Number of transient upstream retries made before returning the final response. */
  retryCount: number;
};

export type AiWebSearchSource = {
  title: string;
  url: string;
};

export type AiJsonCompletionMetadata = {
  finishReason: string | null;
  doneReason: string | null;
  done: boolean | null;
  promptEvalCount: number | null;
  evalCount: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  totalDurationMs: number | null;
  loadDurationMs: number | null;
  promptEvalDurationMs: number | null;
  evalDurationMs: number | null;
};

export type AiProviderCandidate = {
  serviceId?: string;
  name?: string;
  provider: string;
  apiUrl: string;
  apiKey: string;
  assistantContextMaxMessages?: number;
  assistantContextMaxCharsPerMessage?: number;
  /** Optional model override for this provider fallback route. */
  model?: string;
  /** 哪个场景的线路，成本按它归类。 */
  scene?: string;
};

export type AiJsonMessagesResolver = (
  provider: AiProviderCandidate,
  model: string,
) => AiJsonMessage[];

/** Keep the primary candidate untouched, but require every fallback to expose the model it will receive. */
export async function filterAiProviderCandidatesByModel(
  providers: AiProviderCandidate[],
  defaultModel: string,
) {
  const normalizedProviders = providers.filter((provider) => String(provider.apiUrl || "").trim());
  if (normalizedProviders.length <= 1) return normalizedProviders;
  const eligible = [normalizedProviders[0]];
  for (const provider of normalizedProviders.slice(1)) {
    const model = String(provider.model || defaultModel || "").trim();
    const availability = await checkAiModelAvailability({
      provider: provider.provider,
      apiUrl: provider.apiUrl,
      apiKey: provider.apiKey,
      model,
    });
    if (availability.status === "available") eligible.push(provider);
  }
  return eligible;
}

const promptCacheKeySupport = new Map<string, boolean>();
const promptCacheRetentionSupport = new Map<string, boolean>();
/** 上游明确拒绝过 temperature 的“地址 + 模型”，之后不再发送。 */
const temperatureSupport = new Map<string, boolean>();
/** 上游明确拒绝过推理强度的“地址 + 模型”，之后不再发送。 */
const reasoningSupport = new Map<string, boolean>();
export const AI_UPSTREAM_TIMEOUT_MS = 90_000;
const AI_RESPONSE_BODY_TIMEOUT_MS = 120_000;
const AI_RESPONSE_BODY_CLOSED = Symbol("ai-response-body-closed");

type TrackedAiResponse = Response & {
  [AI_RESPONSE_BODY_CLOSED]?: Promise<void>;
};

export function buildAiPromptCacheKey(scope: string, parts: Array<string | number | boolean | null | undefined> = []) {
  const normalizedScope = String(scope || "generic")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32) || "generic";
  const digest = createHash("sha256")
    .update(parts.map((item) => String(item ?? "")).join("\n"))
    .digest("hex")
    .slice(0, 24);
  return `cpu:${normalizedScope}:${digest}`;
}

export function detectAiJsonApiMode(endpoint: string): AiJsonApiMode {
  const normalized = String(endpoint || "").trim().replace(/[?#].*$/, "").replace(/\/+$/, "");
  if (/\/responses$/i.test(normalized)) return "responses";
  if (isAnthropicMessagesUrl(normalized)) return "anthropic_messages";
  return "chat_completions";
}

export function normalizeAiJsonApiUrl(input: string, fallbackEndpoint: string) {
  const fallback = String(fallbackEndpoint || "").trim() || "https://api.openai.com/v1/chat/completions";
  const normalizedFallback = normalizeNonEmptyAiJsonApiUrl(fallback, detectAiJsonApiMode(fallback));
  const raw = String(input || "").trim();
  if (!raw) return normalizedFallback;
  return normalizeNonEmptyAiJsonApiUrl(raw, detectAiJsonApiMode(normalizedFallback));
}

/** 只对 Claude 生效：思考强度，以及把思考摘要流出来给用户看。 */
export type ClaudeRequestOptions = { effort?: "low" | "medium" | "high" | "xhigh" | "max"; showThinking?: boolean };

export async function sendAiJsonRequest(input: {
  claude?: ClaudeRequestOptions;
  endpoint: string;
  apiKey: string;
  provider?: string;
  model: string;
  temperature?: number;
  maxTokens?: number;
  messages: AiJsonMessage[];
  promptCacheKey?: string | null;
  enablePromptCacheRetention?: boolean;
  maxTransientRetries?: number;
  stream?: boolean;
  /** Use Ollama's native JSON endpoint for text-only, non-streaming requests. */
  preferNativeOllama?: boolean;
  /** Enable Ollama's private thinking channel when the caller can afford it. */
  ollamaThink?: boolean;
  /** Ask a compatible remote upstream to use its hosted web-search capability. */
  webSearch?: boolean;
  signal?: AbortSignal;
  /** Per-request upstream deadline. Omitted callers keep the shared default. */
  timeoutMs?: number;
  /** 成本归到哪个场景。 */
  scene?: string;
  /** 长对话（任务）用：让上游把到最后一条消息为止的内容也缓存下来，下一轮只为新增的部分付全价。 */
  cacheConversation?: boolean;
  /** 流式的 Chat Completions 默认不报用量；要它在最后一帧带上，计费才按真实 token 算。 */
  includeUsage?: boolean;
  /**
   * 发往 /responses 时按它的原生写法：系统提示放 instructions，不让上游存对话（store: false），
   * 也不带 JSON 模式（有的 Responses 上游不认）。只影响 Responses 接口。
   */
  responsesNative?: boolean;
  /**
   * 推理强度：按接口换成各自的写法（Responses 的 reasoning.effort、Chat 的 reasoning_effort、
   * Claude 的 output_config.effort）。调用方负责只传这个模型认的档位；上游不认时自动去掉重发。
   */
  reasoningEffort?: string;
  /**
   * 带推理强度发给 Claude 时一并打开自适应思考（thinking adaptive）。经中转站调 Claude 时不带 thinking
   * 就不思考，只带强度没有用（12-09 用“试一下”实测）。用户自己的密钥走的对话和任务打开。
   */
  thinkWithEffort?: boolean;
}): Promise<SendAiJsonRequestResult> {
  if (input.preferNativeOllama && !input.stream && isOllamaProvider(input.provider)) {
    return retryBusyOllamaRequest(input, () => sendNativeOllamaJsonRequest(input));
  }
  const execute = async (endpoint: string, webSearch: boolean) => {
    const mode = detectAiJsonApiMode(endpoint);
    const body = buildAiJsonRequestBody({
      mode,
      model: input.model,
      temperature: input.temperature,
      maxTokens: input.maxTokens,
      messages: input.messages,
      stream: input.stream,
      webSearch,
      includeUsage: input.includeUsage,
      responsesNative: input.responsesNative,
      reasoningEffort: input.reasoningEffort,
      thinkWithEffort: input.thinkWithEffort,
    });
    if (mode === "anthropic_messages" && input.claude) Object.assign(body, claudeThinkingFields(input.model, input.claude));
    const result = await retryBusyOllamaRequest(input, () => sendAiUpstreamRequest({
      endpoint,
      apiKey: input.apiKey,
      provider: input.provider,
      body,
      promptCacheKey: input.promptCacheKey,
      enablePromptCacheRetention: input.enablePromptCacheRetention,
      maxTransientRetries: input.maxTransientRetries,
      signal: input.signal,
      timeoutMs: input.timeoutMs,
      scene: input.scene,
      webSearch,
      cacheConversation: input.cacheConversation,
    }));
    return {
      ...result,
      webSearchApplied: webSearch,
      effectiveEndpoint: endpoint,
    };
  };

  if (isDeepSeekOnlyEnabled()) return execute(input.endpoint, Boolean(input.webSearch));
  if (input.webSearch && !isOllamaEndpoint(input.provider, input.endpoint)) {
    for (const endpoint of buildAiWebSearchEndpointAttempts(input.endpoint)) {
      const result = await execute(endpoint, true);
      if (result.response.ok || !shouldRetryWithoutAiWebSearch(result.response.status, result.errorText)) {
        return result;
      }
      if (result.response.body) await result.response.body.cancel().catch(() => undefined);
    }
  }
  return execute(input.endpoint, false);
}

async function retryBusyOllamaRequest<T>(
  input: { maxTransientRetries?: number; signal?: AbortSignal },
  run: () => Promise<T>,
) {
  const configuredRetries = Number(input.maxTransientRetries);
  const maxRetries = Number.isFinite(configuredRetries)
    ? Math.max(0, Math.min(3, Math.floor(configuredRetries)))
    : 3;
  let retryCount = 0;
  while (true) {
    try {
      return await run();
    } catch (error) {
      if (
        !isAiProviderBusyError(error)
        || retryCount >= maxRetries
        || input.signal?.aborted
      ) {
        throw error;
      }
      retryCount += 1;
      await waitForTransientRetry(retryCount, input.signal);
    }
  }
}

export type SendAiJsonRequestWithFallbackResult = SendAiJsonRequestResult & {
  provider: AiProviderCandidate;
  endpoint: string;
};

/** Try the configured providers in order while preserving the final response shape. */
export async function sendAiJsonRequestWithProviderFallback(input: {
  claude?: ClaudeRequestOptions;
  providers: AiProviderCandidate[];
  fallbackEndpoint: string;
  model: string;
  temperature?: number;
  messages: AiJsonMessage[] | AiJsonMessagesResolver;
  promptCacheKey?: string | null;
  enablePromptCacheRetention?: boolean;
  maxTransientRetries?: number;
  maxTokens?: number;
  stream?: boolean;
  /** Use Ollama's native JSON endpoint for text-only, non-streaming requests. */
  preferNativeOllama?: boolean;
  /** Enable Ollama's private thinking channel when the caller can afford it. */
  ollamaThink?: boolean;
  webSearch?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Give a congested primary Ollama route a short budget before trying a configured remote fallback. */
  primaryOllamaTimeoutMs?: number;
  cacheConversation?: boolean;
  includeUsage?: boolean;
  responsesNative?: boolean;
  reasoningEffort?: string;
  thinkWithEffort?: boolean;
}): Promise<SendAiJsonRequestWithFallbackResult> {
  let lastError: unknown = null;
  let lastResponseResult: SendAiJsonRequestWithFallbackResult | null = null;
  const configuredProviders = input.providers.filter((provider) => String(provider.apiUrl || "").trim());
  const providers = input.webSearch
    ? [...configuredProviders].sort((left, right) => Number(isOllamaEndpoint(left.provider, left.apiUrl)) - Number(isOllamaEndpoint(right.provider, right.apiUrl)))
    : configuredProviders;
  // 对话用用户自己的密钥：带上他选的推理强度，按原生写法发，记下上游报错
  const own = currentAiRouteOverride();
  for (let index = 0; index < providers.length; index += 1) {
    const provider = providers[index];
    const model = String(provider.model || input.model || "").trim();
    const isOwn = Boolean(own) && provider.serviceId === OWN_ROUTE_SERVICE_ID;
    if (index > 0) {
      const eligible = await filterAiProviderCandidatesByModel([providers[0], provider], input.model);
      if (eligible.length < 2) {
        lastError = new Error(`跳过回退服务 ${provider.name || provider.provider}：未确认支持模型 ${model}`);
        continue;
      }
    }
    const endpoint = normalizeAiJsonApiUrl(provider.apiUrl, input.fallbackEndpoint);
    const messages = typeof input.messages === "function"
      ? input.messages(provider, model)
      : input.messages;
    const primaryOllamaTimeoutMs = index === 0 && isOllamaEndpoint(provider.provider, provider.apiUrl)
      ? normalizeAiUpstreamTimeoutMs(input.primaryOllamaTimeoutMs)
      : null;
    const providerDeadline = primaryOllamaTimeoutMs
      ? createAiUpstreamDeadline(input.signal, primaryOllamaTimeoutMs)
      : null;
    try {
      const call = (target: AiProviderCandidate, targetEndpoint: string) => sendAiJsonRequest({
        endpoint: targetEndpoint,
        apiKey: target.apiKey,
        provider: target.provider,
        model,
        temperature: input.temperature,
        maxTokens: input.maxTokens,
        messages,
        promptCacheKey: input.promptCacheKey,
        enablePromptCacheRetention: input.enablePromptCacheRetention,
        maxTransientRetries: input.maxTransientRetries,
        stream: input.stream,
        preferNativeOllama: input.preferNativeOllama,
        ollamaThink: input.ollamaThink,
        webSearch: input.webSearch,
        signal: providerDeadline?.signal ?? input.signal,
        timeoutMs: input.timeoutMs,
        scene: target.scene,
        claude: input.claude,
        cacheConversation: input.cacheConversation,
        includeUsage: input.includeUsage,
        responsesNative: isOwn ? true : input.responsesNative,
        reasoningEffort: input.reasoningEffort ?? (isOwn ? own?.effort : undefined),
        thinkWithEffort: isOwn || input.thinkWithEffort,
      });
      let result = await call(provider, endpoint);
      if (isOwn && own && !result.response.ok) {
        const text = result.errorText || await result.response.clone().text().catch(() => "");
        own.failures.push({ status: result.response.status, text });
        // 主接口不认这个模型：换 Chat Completions 再试一次，成了这次回答后面的请求都走它
        const alternative = own.retryWith?.(result.response.status, text);
        if (alternative && !input.signal?.aborted) {
          if (result.response.body) await result.response.body.cancel().catch(() => undefined);
          const retried = await call(alternative, normalizeAiJsonApiUrl(alternative.apiUrl, input.fallbackEndpoint));
          if (retried.response.ok) {
            own.providers = [alternative];
            own.retryWith = undefined;
          } else {
            own.failures.push({ status: retried.response.status, text: retried.errorText || await retried.response.clone().text().catch(() => "") });
          }
          result = retried;
        }
      }
      if (result.response.ok || index >= providers.length - 1) {
        return { ...result, provider, endpoint };
      }
      const text = result.errorText || await result.response.clone().text().catch(() => "");
      if (!shouldFallbackToNextProvider(result.response.status, text)) {
        return { ...result, provider, endpoint };
      }
      lastResponseResult = { ...result, provider, endpoint };
      if (result.response.body) {
        await result.response.body.cancel().catch(() => undefined);
      }
      lastError = new Error(`AI 服务 ${provider.name || provider.provider} 返回 HTTP ${result.response.status}`);
    } catch (error) {
      if (input.signal?.aborted) throw error;
      if (isOwn && own) own.failures.push({ status: 0, text: error instanceof Error ? error.message : String(error) });
      const effectiveError = providerDeadline?.didTimeout()
        ? createAiUpstreamTimeoutError(primaryOllamaTimeoutMs ?? undefined)
        : error;
      if (!isTransientAiUpstreamError(effectiveError, input.signal)) throw effectiveError;
      lastError = effectiveError;
      if (index >= providers.length - 1) throw effectiveError;
    } finally {
      providerDeadline?.dispose();
    }
  }
  if (lastResponseResult) return lastResponseResult;
  throw lastError instanceof Error ? lastError : new Error("没有可用的 AI 服务");
}

function isOllamaProvider(provider: string | undefined) {
  return String(provider || "").trim().toLowerCase() === "ollama";
}

function isOllamaEndpoint(provider: string | undefined, endpoint: string) {
  if (isOllamaProvider(provider)) return true;
  try {
    return new URL(endpoint).port === "11434";
  } catch {
    return false;
  }
}

async function sendNativeOllamaJsonRequest(input: {
  endpoint: string;
  apiKey: string;
  provider?: string;
  model: string;
  temperature?: number;
  maxTokens?: number;
  messages: AiJsonMessage[];
  maxTransientRetries?: number;
  ollamaThink?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<SendAiJsonRequestResult> {
  // Native Ollama's image payload shape is different. Keep multimodal
  // requests on the OpenAI-compatible endpoint instead of silently dropping
  // or reshaping their image parts.
  if (input.messages.some((message) => typeof message.content !== "string")) {
    return sendAiJsonRequest({ ...input, preferNativeOllama: false });
  }

  const options: Record<string, unknown> = {};
  if (input.temperature !== undefined) options.temperature = input.temperature;
  if (Number.isFinite(input.maxTokens) && Number(input.maxTokens) > 0) {
    options.num_predict = Math.floor(Number(input.maxTokens));
  }
  const upstream = await sendAiUpstreamRequest({
    endpoint: normalizeOllamaChatEndpoint(input.endpoint),
    apiKey: input.apiKey,
    provider: input.provider,
    maxTransientRetries: input.maxTransientRetries,
    signal: input.signal,
    timeoutMs: input.timeoutMs,
    body: {
      model: input.model,
      messages: input.messages.map(toNativeOllamaMessage),
      stream: false,
      // Ollama 0.32.x with Qwen's thinking channel can close a JSON object
      // early when its JSON grammar is enabled. The prompt still requires a
      // JSON object, and the caller validates/repairs it after parsing. Keep
      // the grammar for ordinary requests, but do not combine it with think.
      ...(input.ollamaThink === true ? {} : { format: "json" }),
      think: input.ollamaThink === true,
      ...(Object.keys(options).length ? { options } : {}),
    },
  });
  if (!upstream.response.ok) return upstream;

  let native: any;
  try {
    native = await upstream.response.json();
  } catch (error) {
    return {
      ...upstream,
      response: createAiJsonErrorResponse("Ollama 原生接口返回了无效 JSON", 502),
      errorText: error instanceof Error ? error.message : String(error),
    };
  }

  const content = typeof native?.message?.content === "string"
    ? native.message.content
    : "";
  if (!content.trim()) {
    return {
      ...upstream,
      response: createAiJsonErrorResponse("Ollama 原生接口没有返回 assistant 内容", 502),
      errorText: "Ollama 原生接口没有返回 assistant 内容",
    };
  }

  const wrapped = {
    id: native?.created_at ? `ollama-${native.created_at}` : "ollama-native-chat",
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: native?.model || input.model,
    choices: [{
      index: 0,
      message: { role: "assistant", content },
      finish_reason: native?.done_reason || (native?.done === false ? null : "stop"),
    }],
    ...(Number.isFinite(Number(native?.prompt_eval_count)) || Number.isFinite(Number(native?.eval_count))
      ? {
          usage: {
            prompt_tokens: toNullableInteger(native?.prompt_eval_count) ?? 0,
            completion_tokens: toNullableInteger(native?.eval_count) ?? 0,
            total_tokens: (toNullableInteger(native?.prompt_eval_count) ?? 0)
              + (toNullableInteger(native?.eval_count) ?? 0),
          },
        }
      : {}),
    x_cpu_ollama: {
      done: typeof native?.done === "boolean" ? native.done : null,
      done_reason: typeof native?.done_reason === "string" ? native.done_reason : null,
      prompt_eval_count: toNullableInteger(native?.prompt_eval_count),
      eval_count: toNullableInteger(native?.eval_count),
      total_duration: toNullableInteger(native?.total_duration),
      load_duration: toNullableInteger(native?.load_duration),
      prompt_eval_duration: toNullableInteger(native?.prompt_eval_duration),
      eval_duration: toNullableInteger(native?.eval_duration),
    },
  };
  return {
    ...upstream,
    response: new Response(JSON.stringify(wrapped), {
      status: upstream.response.status,
      statusText: upstream.response.statusText,
      headers: { "Content-Type": "application/json" },
    }),
  };
}

function normalizeOllamaChatEndpoint(endpoint: string) {
  const normalized = String(endpoint || "").trim().replace(/\/+$/, "");
  if (/\/api\/chat$/i.test(normalized)) return normalized;
  return normalized.replace(/\/v1\/(?:chat\/completions|responses)$/i, "/api/chat");
}

function toNativeOllamaMessage(message: AiJsonMessage) {
  return {
    role: message.role === "developer" ? "system" : message.role,
    content: String(message.content),
  };
}

function createAiJsonErrorResponse(message: string, status: number) {
  return new Response(JSON.stringify({
    error: {
      message,
      type: "upstream_error",
    },
  }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function sendAiUpstreamRequest(input: {
  endpoint: string;
  apiKey: string;
  provider?: string;
  body: Record<string, unknown>;
  promptCacheKey?: string | null;
  enablePromptCacheRetention?: boolean;
  /** Retries for transient provider failures. A value of 3 means at most four total attempts. */
  maxTransientRetries?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** 成本归到哪个场景。 */
  scene?: string;
  webSearch?: boolean;
  cacheConversation?: boolean;
}): Promise<SendAiJsonRequestResult> {
  // Reject malformed payloads before entering the Ollama queue. Otherwise an
  // invalid image/message request can wait behind a long model task and be
  // reported as AI_PROVIDER_BUSY instead of the actionable validation error.
  const mode = detectAiJsonApiMode(input.endpoint);
  validateAiRequestBody(input.body, mode);
  // 各调用方按 Chat Completions 或 Responses 的形状拼请求体；发往 Claude 前在这里统一换成 Messages 格式。
  const upstreamInput = mode === "anthropic_messages"
    ? {
        ...input,
        body: toAnthropicMessagesBody(input.body, {
          cacheSystemPrompt: Boolean(String(input.promptCacheKey || "").trim()),
          cacheConversation: input.cacheConversation === true,
        }),
      }
    : { ...input, body: stripPromptCacheBreaksFromBody(input.body) };
  const shouldSerializeResponse = isOllamaEndpoint(input.provider, input.endpoint);
  const result = await runWithAiProviderIsolation({
    provider: input.provider,
    endpoint: input.endpoint,
    signal: input.signal,
    run: () => sendAiUpstreamRequestUnisolated(upstreamInput),
    // Ollama starts a model task before the HTTP body is consumed. Holding only
    // streams left native/non-streaming callers free to start a second task
    // while the first response.json() was still running.
    holdActiveUntil: shouldSerializeResponse
      ? (result) => waitForAiResponseBodyClosed(result.response)
      : undefined,
  });
  // 自己机器上的 Ollama 不花钱，而且它按响应体读完才放下一个请求，这里不能先读
  if (shouldSerializeResponse) return result;
  const response = await meterAiResponse(result.response, {
    scene: input.scene || "other",
    model: String(input.body.model || ""),
    provider: input.provider || "",
    endpoint: input.endpoint,
    requestText: () => requestTextForEstimate(input.body),
    webSearch: input.webSearch === true,
  });
  return { ...result, response };
}

/** 上游没报用量时拿来估输入：去掉图片数据，一张图按一千字算。 */
function requestTextForEstimate(body: Record<string, unknown>) {
  return JSON.stringify(body.messages ?? body.input ?? body).replace(/data:image\/[^"]+/gu, "图".repeat(1_000));
}

async function sendAiUpstreamRequestUnisolated(input: {
  endpoint: string;
  apiKey: string;
  provider?: string;
  body: Record<string, unknown>;
  promptCacheKey?: string | null;
  enablePromptCacheRetention?: boolean;
  maxTransientRetries?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<SendAiJsonRequestResult> {
  const timeoutMs = normalizeCustomAiUpstreamTimeoutMs(input.timeoutMs);
  const deadline = createAiUpstreamDeadline(input.signal, timeoutMs);
  try {
    return await sendAiUpstreamRequestWithSignal({ ...input, signal: deadline.signal });
  } catch (error) {
    if (!input.signal?.aborted && deadline.didTimeout()) throw createAiUpstreamTimeoutError(timeoutMs);
    throw error;
  } finally {
    deadline.dispose();
  }
}

async function sendAiUpstreamRequestWithSignal(input: {
  endpoint: string;
  apiKey: string;
  provider?: string;
  body: Record<string, unknown>;
  promptCacheKey?: string | null;
  enablePromptCacheRetention?: boolean;
  maxTransientRetries?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<SendAiJsonRequestResult> {
  const mode = detectAiJsonApiMode(input.endpoint);
  const anthropic = mode === "anthropic_messages";
  const supportKey = `${mode}:${input.endpoint}`;
  const deepSeek = isDeepSeekOnlyEnabled() && input.endpoint === DEEPSEEK_CHAT_URL;
  const promptCacheKey = deepSeek ? "" : String(input.promptCacheKey || "").trim();
  // Claude 没有 prompt_cache_key，缓存由 sendAiUpstreamRequest 换格式时打在系统提示上的 cache_control 完成。
  let promptCacheKeyApplied = Boolean(promptCacheKey) && (anthropic || (promptCacheKeySupport.get(supportKey) ?? true));
  let promptCacheRetentionApplied = !anthropic
    && promptCacheKeyApplied
    && input.enablePromptCacheRetention !== false
    && (promptCacheRetentionSupport.get(supportKey) ?? true);
  const configuredRetries = Number(input.maxTransientRetries);
  const maxTransientRetries = Number.isFinite(configuredRetries)
    ? Math.max(0, Math.min(3, Math.floor(configuredRetries)))
    : 3;
  const temperatureKey = `${supportKey}:${String(input.body.model || "").trim().toLowerCase()}`;
  // 较新的 Claude 模型不接受非默认 temperature，经 OpenAI 兼容中转调用时也一样，所以按模型名直接不发。
  let omitTemperature = isClaudeModelName(input.body.model) || temperatureSupport.get(temperatureKey) === false;
  let omitReasoning = reasoningSupport.get(temperatureKey) === false;
  const hasReasoning = bodyHasReasoning(input.body);
  const requestBody = () => {
    const body = anthropic
      ? { ...input.body }
      : withPromptCacheOptions(input.body, promptCacheKeyApplied ? promptCacheKey : "", promptCacheRetentionApplied);
    if (omitReasoning) stripReasoning(body);
    if (anthropic) return body;
    if (omitTemperature) delete body.temperature;
    if (deepSeek) {
      // Wait for the final safety decision. Stream consumers also accept JSON.
      delete body.stream;
      delete body.stream_options;
      body.safety_check = { level: "high" };
      if (!body.reasoning_effort || body.reasoning_effort === "none") {
        delete body.reasoning_effort;
        body.thinking = { type: "disabled" };
      }
      if (body.web_search_options) {
        delete body.web_search_options;
        body.tools = [{ type: "deepseek_web_search" }, { type: "deepseek_read_url" }];
      }
    }
    return body;
  };

  const execute = () => aiTransport.fetch(input.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...buildAiUpstreamAuthHeaders(input.endpoint, input.apiKey, anthropic),
    },
    signal: input.signal,
    body: JSON.stringify(requestBody()),
  });

  const executeWithPromptCacheFallback = async () => {
    let response = await execute();
    let errorText = response.ok ? "" : await response.clone().text().catch(() => "");

    if (!response.ok && !omitReasoning && hasReasoning && shouldDisableReasoning(response.status, errorText)) {
      reasoningSupport.set(temperatureKey, false);
      omitReasoning = true;
      response = await execute();
      errorText = response.ok ? "" : await response.clone().text().catch(() => "");
    }

    if (!response.ok && !omitTemperature && "temperature" in input.body && shouldDisableTemperature(response.status, errorText)) {
      temperatureSupport.set(temperatureKey, false);
      omitTemperature = true;
      response = await execute();
      errorText = response.ok ? "" : await response.clone().text().catch(() => "");
    }

    if (!response.ok && promptCacheRetentionApplied && shouldDisablePromptCacheRetention(response.status, errorText)) {
      promptCacheRetentionSupport.set(supportKey, false);
      promptCacheRetentionApplied = false;
      response = await execute();
      errorText = response.ok ? "" : await response.clone().text().catch(() => "");
    }

    if (!response.ok && promptCacheKeyApplied && shouldDisablePromptCacheKey(response.status, errorText)) {
      promptCacheKeySupport.set(supportKey, false);
      promptCacheRetentionSupport.set(supportKey, false);
      promptCacheKeyApplied = false;
      promptCacheRetentionApplied = false;
      response = await execute();
      errorText = response.ok ? "" : await response.clone().text().catch(() => "");
    }

    return { response, errorText };
  };

  let retryCount = 0;
  let finalResult: { response: Response; errorText: string } | null = null;
  while (!finalResult) {
    try {
      const attempt = await executeWithPromptCacheFallback();
      if (
        attempt.response.ok
        || retryCount >= maxTransientRetries
        || !shouldRetryTransientUpstreamStatus(attempt.response.status)
      ) {
        finalResult = attempt;
        break;
      }
      retryCount += 1;
      if (attempt.response.body) {
        await attempt.response.body.cancel().catch(() => undefined);
      }
    } catch (error) {
      if (
        retryCount >= maxTransientRetries
        || !shouldRetryTransientUpstreamError(error, input.signal)
      ) {
        throw error;
      }
      retryCount += 1;
    }

    await waitForTransientRetry(retryCount, input.signal);
  }

  return {
    response: trackAiResponseBody(
      finalResult.response,
      isOllamaEndpoint(input.provider, input.endpoint) || input.timeoutMs !== undefined,
      input.timeoutMs,
    ),
    mode,
    errorText: finalResult.errorText,
    promptCacheKeyApplied,
    promptCacheRetentionApplied,
    retryCount,
  };
}

function trackAiResponseBody(response: Response, shouldTrack: boolean, timeoutMs?: number) {
  if (!shouldTrack || !response.body) return response;
  const source = response.body;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  let streamController: ReadableStreamDefaultController<Uint8Array> | null = null;
  let settled = false;
  let resolveClosed!: () => void;
  const closed = new Promise<void>((resolve) => {
    resolveClosed = resolve;
  });
  const settle = () => {
    if (settled) return;
    settled = true;
    resolveClosed();
  };
  const responseBodyTimeoutMs = timeoutMs === undefined
    ? AI_RESPONSE_BODY_TIMEOUT_MS
    : normalizeCustomAiUpstreamTimeoutMs(timeoutMs);
  const timeout = setTimeout(() => {
    const error = new Error(`AI 上游响应体超过 ${Math.round(responseBodyTimeoutMs / 1000)} 秒，已取消`);
    error.name = "TimeoutError";
    (error as Error & { code?: string }).code = "AI_RESPONSE_BODY_TIMEOUT";
    void reader?.cancel(error).catch(() => undefined);
    streamController?.error(error);
    settle();
  }, responseBodyTimeoutMs);
  timeout.unref?.();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      streamController = controller;
      reader = source.getReader();
    },
    async pull(controller) {
      try {
        const result = await reader!.read();
        if (result.done) {
          clearTimeout(timeout);
          settle();
          controller.close();
          return;
        }
        controller.enqueue(result.value);
      } catch (error) {
        clearTimeout(timeout);
        settle();
        controller.error(error);
      }
    },
    cancel(reason) {
      clearTimeout(timeout);
      settle();
      void reader?.cancel(reason).catch(() => undefined);
    },
  });
  const tracked = new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  }) as TrackedAiResponse;
  Object.defineProperty(tracked, AI_RESPONSE_BODY_CLOSED, {
    configurable: false,
    enumerable: false,
    value: closed,
  });
  return tracked;
}

async function waitForAiResponseBodyClosed(response: Response) {
  if (!response.body) return;
  const closed = (response as TrackedAiResponse)[AI_RESPONSE_BODY_CLOSED];
  if (closed) {
    await closed;
    return;
  }
  await response.body.cancel().catch(() => undefined);
}

export function extractAiJsonTextResponse(json: any, mode: AiJsonApiMode) {
  if (isDeepSeekOnlyEnabled() && isDeepSeekRefusal(json)) throw new DeepSeekRefusal();
  if (mode === "chat_completions") {
    return extractChatCompletionsText(json);
  }
  if (mode === "anthropic_messages") {
    return extractAnthropicMessagesText(json);
  }
  return extractResponsesText(json);
}

function normalizeNonEmptyAiJsonApiUrl(raw: string, defaultMode: AiJsonApiMode) {
  const normalized = String(raw || "").trim().replace(/\/+$/, "");
  if (/\/(?:responses|chat\/completions|messages)$/i.test(normalized)) return normalized;
  // 只填了 Claude 官方的主机名或 /v1 时，补成 Messages 接口。
  if (isOfficialAnthropicUrl(normalized) && /^https?:\/\/[^/]+(?:\/v1)?$/i.test(normalized)) {
    return `${normalized.replace(/\/v1$/i, "")}/v1/messages`;
  }
  if (/\/v1$/i.test(normalized)) {
    return `${normalized}${defaultMode === "responses" ? "/responses" : "/chat/completions"}`;
  }
  if (/^https?:\/\/[^/]+$/i.test(normalized)) {
    return `${normalized}/v1${defaultMode === "responses" ? "/responses" : "/chat/completions"}`;
  }
  return normalized;
}

export function buildAiWebSearchEndpointAttempts(endpoint: string) {
  const normalized = String(endpoint || "").trim().replace(/\/+$/, "");
  if (!normalized) return [];
  if (/\/responses$/iu.test(normalized)) return [normalized];
  if (/\/chat\/completions$/iu.test(normalized)) {
    return [
      normalized.replace(/\/chat\/completions$/iu, "/responses"),
      normalized,
    ];
  }
  return [normalized];
}

function shouldRetryWithoutAiWebSearch(status: number, responseText: string) {
  if (![400, 404, 405, 415, 422].includes(status)) return false;
  if ([404, 405].includes(status)) return true;
  const text = String(responseText || "").toLowerCase();
  if (!text) return true;
  return /(?:web[_ -]?search|web_search_options|tool_choice|tools?|unsupported|not supported|unknown (?:field|parameter)|unrecognized|extra inputs?|responses? endpoint|response_format)/iu.test(text);
}

function buildAiJsonRequestBody(input: {
  mode: AiJsonApiMode;
  model: string;
  temperature?: number;
  maxTokens?: number;
  messages: AiJsonMessage[];
  stream?: boolean;
  webSearch?: boolean;
  includeUsage?: boolean;
  responsesNative?: boolean;
  reasoningEffort?: string;
  thinkWithEffort?: boolean;
}) {
  const body: Record<string, unknown> = {
    model: input.model,
  };
  if (input.temperature !== undefined) body.temperature = input.temperature;
  const effort = String(input.reasoningEffort || "").trim();
  if (effort) {
    if (input.mode === "responses") body.reasoning = { effort };
    // Claude 格式里没有 none 这一档：DeepSeek、通义等在这里关思考用 thinking disabled
    else if (input.mode === "anthropic_messages") {
      if (effort === "none") body.thinking = { type: "disabled" };
      else {
        body.output_config = { effort };
        if (input.thinkWithEffort && isClaudeModelName(input.model)) body.thinking = { type: "adaptive" };
      }
    } else body.reasoning_effort = effort;
  }
  if (Number.isFinite(input.maxTokens) && Number(input.maxTokens) > 0) {
    body[input.mode === "responses" ? "max_output_tokens" : "max_tokens"] = Math.floor(Number(input.maxTokens));
  }
  if (input.stream) body.stream = true;
  if (input.mode === "responses" && input.responsesNative && !input.webSearch) {
    // 系统提示放 instructions：整段对话每一轮都从头带上，不依赖上游存的会话
    const system = input.messages.filter((message) => message.role === "system");
    const rest = input.messages.filter((message) => message.role !== "system");
    const instructions = system.map((message) => (typeof message.content === "string"
      ? message.content
      : message.content.map((part) => (part.type === "text" ? part.text : "")).join(""))).filter(Boolean).join("\n\n");
    if (instructions) body.instructions = instructions;
    body.input = (rest.length ? rest : input.messages).map(toResponsesInputMessage);
    body.store = false;
  } else if (input.mode === "responses") {
    body.input = input.messages.map(toResponsesInputMessage);
    if (input.webSearch) {
      // sub2api and some Responses-compatible relays reject Web Search when
      // JSON mode is enabled. The caller's system prompt still requires a
      // JSON object, and the campus-assistant parser already tolerates fenced
      // or wrapped JSON, so keep tool use available instead of silently
      // downgrading to an offline answer.
      body.tools = [{
        type: "web_search",
        search_context_size: "medium",
        user_location: {
          type: "approximate",
          country: "CN",
          region: "Jiangsu",
          city: "Nanjing",
          timezone: "Asia/Shanghai",
        },
      }];
      body.tool_choice = "required";
      body.include = ["web_search_call.action.sources"];
    } else {
      body.text = { format: { type: "json_object" } };
    }
  } else {
    body.messages = input.messages.map(toChatCompletionsMessage);
    body.response_format = { type: "json_object" };
    if (input.stream && input.includeUsage && input.mode === "chat_completions") body.stream_options = { include_usage: true };
    if (input.webSearch) {
      body.web_search_options = {
        search_context_size: "medium",
        user_location: {
          type: "approximate",
          country: "CN",
          region: "Jiangsu",
          city: "Nanjing",
          timezone: "Asia/Shanghai",
        },
      };
    }
  }
  return body;
}

/**
 * 试一次这个模型收不收某个推理强度：发一个极小的请求（最多 16 个输出 token），不自动去掉参数重发，
 * 原样返回状态码和错误内容。effort 为空就是不带强度（先确认模型本身能用）；
 * thinking 只在 Claude 格式里用，用来试上游认不认 thinking 这个字段。
 */
export async function sendAiEffortProbe(input: {
  endpoint: string;
  apiKey: string;
  model: string;
  effort?: string;
  thinking?: Record<string, unknown>;
  /** 后台“试一下”用：换成别的题、放宽输出上限、并进额外字段（thinking、output_config 等），回复全文返回 */
  prompt?: string;
  maxTokens?: number;
  extra?: Record<string, unknown>;
  fullText?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<{ status: number; text: string }> {
  const mode = detectAiJsonApiMode(input.endpoint);
  let body = buildAiJsonRequestBody({
    mode,
    model: input.model,
    maxTokens: input.maxTokens ?? 16,
    messages: [{ role: "user", content: input.prompt ?? 'Reply with the JSON object {"ok":1} and nothing else.' }],
    responsesNative: true,
    reasoningEffort: input.effort,
  });
  if (input.extra) Object.assign(body, input.extra);
  if (mode === "anthropic_messages") {
    if (input.thinking) body.thinking = input.thinking;
    body = toAnthropicMessagesBody(body);
  }
  const timeout = AbortSignal.timeout(input.timeoutMs ?? 30_000);
  if (isDeepSeekOnlyEnabled()) throw new Error("全站 DeepSeek 模式下暂停外部模型试测");
  const response = await aiTransport.fetch(input.endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...buildAiUpstreamAuthHeaders(input.endpoint, input.apiKey, mode === "anthropic_messages") },
    signal: input.signal ? AbortSignal.any([input.signal, timeout]) : timeout,
    body: JSON.stringify(body),
  });
  const text = await response.text().catch(() => "");
  return { status: response.status, text: input.fullText ? text.slice(0, 400_000) : text.slice(0, 2_000) };
}

export function extractAiJsonWebSearchSources(payload: unknown): AiWebSearchSource[] {
  const sources: AiWebSearchSource[] = [];
  const seen = new Set<string>();
  const add = (urlValue: unknown, titleValue?: unknown) => {
    const url = String(urlValue || "").trim();
    if (!/^https?:\/\/[^\s<>"']+$/iu.test(url) || seen.has(url)) return;
    seen.add(url);
    let title = String(titleValue || "").trim().replace(/\s+/gu, " ").slice(0, 120);
    if (!title) {
      try {
        title = new URL(url).hostname.replace(/^www\./iu, "");
      } catch {
        title = "网页来源";
      }
    }
    sources.push({ title, url });
  };
  const root = payload && typeof payload === "object" ? payload as Record<string, any> : {};
  for (const output of Array.isArray(root.output) ? root.output : []) {
    for (const source of Array.isArray(output?.action?.sources) ? output.action.sources : []) {
      add(source?.url, source?.title || source?.name);
    }
    for (const content of Array.isArray(output?.content) ? output.content : []) {
      for (const annotation of Array.isArray(content?.annotations) ? content.annotations : []) {
        add(annotation?.url || annotation?.url_citation?.url, annotation?.title || annotation?.url_citation?.title);
      }
    }
  }
  const message = root.choices?.[0]?.message;
  for (const annotation of Array.isArray(message?.annotations) ? message.annotations : []) {
    add(annotation?.url || annotation?.url_citation?.url, annotation?.title || annotation?.url_citation?.title);
  }
  for (const citation of Array.isArray(root.citations) ? root.citations : []) {
    add(citation?.url, citation?.title || citation?.name);
  }
  // Claude：搜索结果在 web_search_tool_result 块里，正文引用挂在 text 块的 citations 上。
  for (const block of Array.isArray(root.content) ? root.content : []) {
    if (block?.type === "web_search_tool_result" && Array.isArray(block.content)) {
      for (const result of block.content) add(result?.url, result?.title);
    }
    for (const citation of Array.isArray(block?.citations) ? block.citations : []) {
      add(citation?.url, citation?.title);
    }
  }
  return sources.slice(0, 8);
}

export function extractAiJsonCompletionMetadata(json: any, mode: AiJsonApiMode): AiJsonCompletionMetadata {
  if (mode === "anthropic_messages") return extractAnthropicCompletionMetadata(json);
  const choice = mode === "chat_completions" ? json?.choices?.[0] : null;
  const usage = json?.usage;
  const ollama = json?.x_cpu_ollama;
  const finishReason = typeof choice?.finish_reason === "string" ? choice.finish_reason : null;
  const doneReason = typeof ollama?.done_reason === "string" ? ollama.done_reason : null;
  const inputTokens = toNullableInteger(ollama?.prompt_eval_count ?? usage?.input_tokens ?? usage?.prompt_tokens);
  const outputTokens = toNullableInteger(ollama?.eval_count ?? usage?.output_tokens ?? usage?.completion_tokens);
  const reportedTotalTokens = toNullableInteger(usage?.total_tokens);
  const totalTokens = reportedTotalTokens ?? (
    inputTokens !== null || outputTokens !== null
      ? (inputTokens ?? 0) + (outputTokens ?? 0)
      : null
  );
  return {
    finishReason,
    doneReason,
    done: typeof ollama?.done === "boolean" ? ollama.done : null,
    promptEvalCount: inputTokens,
    evalCount: outputTokens,
    inputTokens,
    outputTokens,
    totalTokens,
    totalDurationMs: nanosecondsToMilliseconds(ollama?.total_duration),
    loadDurationMs: nanosecondsToMilliseconds(ollama?.load_duration),
    promptEvalDurationMs: nanosecondsToMilliseconds(ollama?.prompt_eval_duration),
    evalDurationMs: nanosecondsToMilliseconds(ollama?.eval_duration),
  };
}

function toNullableInteger(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : null;
}

function nanosecondsToMilliseconds(value: unknown) {
  const number = toNullableInteger(value);
  return number === null ? null : Math.round((number / 1_000_000) * 100) / 100;
}

function withPromptCacheOptions(
  input: Record<string, unknown>,
  promptCacheKey: string,
  promptCacheRetentionApplied: boolean,
) {
  const body = { ...input };
  delete body.prompt_cache_key;
  delete body.prompt_cache_retention;
  if (promptCacheKey) {
    body.prompt_cache_key = promptCacheKey;
    if (promptCacheRetentionApplied) body.prompt_cache_retention = "24h";
  }
  return body;
}

export async function readAiJsonTextStream(
  response: Response,
  mode: AiJsonApiMode,
  onDelta: (delta: string) => void | Promise<void>,
  onMetadata?: (metadata: AiJsonCompletionMetadata) => void | Promise<void>,
  /** 思考摘要（只有要求了 showThinking 的 Claude 会有）。 */
  onThinking?: (delta: string) => void | Promise<void>,
) {
  const contentType = String(response.headers.get("content-type") || "").toLowerCase();
  if (!response.body || contentType.includes("application/json")) {
    const json = await response.json();
    const content = extractAiJsonTextResponse(json, mode);
    if (onMetadata) await onMetadata(extractAiJsonCompletionMetadata(json, mode));
    if (content) await onDelta(content);
    return content;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";

  const consumeEvent = async (block: string) => {
    const data = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n")
      .trim();
    if (!data || data === "[DONE]") return;
    let payload: any;
    try {
      payload = JSON.parse(data);
    } catch {
      return;
    }
    const metadata = extractAiJsonCompletionMetadata(payload, mode);
    if (onMetadata && (metadata.finishReason || metadata.doneReason || metadata.done !== null)) {
      await onMetadata(metadata);
    }
    if (onThinking && mode === "anthropic_messages" && payload?.delta?.type === "thinking_delta" && typeof payload.delta.thinking === "string" && payload.delta.thinking) {
      await onThinking(payload.delta.thinking);
      return;
    }
    const delta = extractAiJsonStreamDelta(payload, mode);
    if (!delta) return;
    content += delta;
    await onDelta(delta);
  };

  while (true) {
    const { done, value } = await reader.read();
    if (value) buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() || "";
    for (const block of blocks) await consumeEvent(block);
    if (done) {
      buffer += decoder.decode();
      break;
    }
  }
  if (buffer.trim()) await consumeEvent(buffer);
  return content;
}

function extractAiJsonStreamDelta(payload: any, mode: AiJsonApiMode) {
  if (mode === "anthropic_messages") {
    if (payload?.type === "error") {
      throw new Error(`Claude 流式响应中断：${String(payload?.error?.message || payload?.error?.type || "未知错误").slice(0, 300)}`);
    }
    // 只取正文；thinking_delta 等其他增量不进回复。
    return payload?.type === "content_block_delta" && payload?.delta?.type === "text_delta" && typeof payload.delta.text === "string"
      ? payload.delta.text
      : "";
  }
  if (mode === "responses") {
    if (
      (payload?.type === "response.output_text.delta" || payload?.type === "response.refusal.delta")
      && typeof payload?.delta === "string"
    ) {
      return payload.delta;
    }
    if (typeof payload?.delta?.text === "string") return payload.delta.text;
    return "";
  }

  const choice = payload?.choices?.[0];
  const content = choice?.delta?.content ?? choice?.message?.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((item: any) => typeof item?.text === "string" ? item.text : "")
    .join("");
}

function toResponsesInputMessage(message: AiJsonMessage) {
  if (typeof message.content === "string") {
    return {
      role: message.role,
      content: message.content,
    };
  }
  return {
    role: message.role,
    content: message.content.map((part) => {
      if (part.type === "text") {
        return {
          type: "input_text",
          text: part.text,
        };
      }
      if (part.type === "file") {
        return {
          type: "input_file",
          filename: part.file.filename,
          file_data: `data:${part.file.mimeType};base64,${part.file.data}`,
        };
      }
      return {
        type: "input_image",
        image_url: part.image_url.url,
        detail: part.image_url.detail || "auto",
      };
    }),
  };
}

function toChatCompletionsMessage(message: AiJsonMessage) {
  if (typeof message.content === "string") {
    return {
      role: message.role,
      content: message.content,
    };
  }
  return {
    role: message.role,
    content: message.content.map((part) => {
      if (part.type === "text") {
        return {
          type: "text",
          text: part.text,
        };
      }
      if (part.type === "file") {
        throw new Error("AI 请求体无效：文件输入仅支持 Responses 接口");
      }
      return {
        type: "image_url",
        image_url: {
          url: part.image_url.url,
          ...(part.image_url.detail ? { detail: part.image_url.detail } : {}),
        },
      };
    }),
  };
}

function validateAiRequestBody(body: Record<string, unknown>, mode: AiJsonApiMode) {
  const model = String(body.model || "").trim();
  if (!model) throw new Error("AI 请求体无效：model 不能为空");
  // 发往 Claude 的请求体此时仍是 Chat Completions 形状，换格式在校验之后。
  if (mode !== "responses") {
    validateChatMessages(body.messages);
    return;
  }
  validateResponsesInput(body.input);
}

function validateChatMessages(value: unknown) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error("AI 请求体无效：messages 不能为空");
  }
  value.forEach((message, index) => {
    if (!message || typeof message !== "object") {
      throw new Error(`AI 请求体无效：messages[${index}] 不是对象`);
    }
    const item = message as Record<string, unknown>;
    if (!String(item.role || "").trim()) {
      throw new Error(`AI 请求体无效：messages[${index}].role 不能为空`);
    }
    validateMessageContent(item.content, `messages[${index}].content`);
  });
}

function validateResponsesInput(value: unknown) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error("AI 请求体无效：input 不能为空");
  }
  value.forEach((message, index) => {
    if (!message || typeof message !== "object") {
      throw new Error(`AI 请求体无效：input[${index}] 不是对象`);
    }
    const item = message as Record<string, unknown>;
    if (!String(item.role || "").trim()) {
      throw new Error(`AI 请求体无效：input[${index}].role 不能为空`);
    }
    validateMessageContent(item.content, `input[${index}].content`, true);
  });
}

function validateMessageContent(value: unknown, path: string, responses = false) {
  if (typeof value === "string") {
    if (!value.trim()) throw new Error(`AI 请求体无效：${path} 不能为空`);
    return;
  }
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`AI 请求体无效：${path} 不能为空`);
  }
  value.forEach((part, index) => {
    if (!part || typeof part !== "object") {
      throw new Error(`AI 请求体无效：${path}[${index}] 不是对象`);
    }
    const item = part as Record<string, unknown>;
    const type = String(item.type || "").trim();
    if (responses) {
      if (type === "input_text") {
        if (!String(item.text || "").trim()) throw new Error(`AI 请求体无效：${path}[${index}].text 不能为空`);
        return;
      }
      if (type === "input_image") {
        validateAiImageUrl(item.image_url, `${path}[${index}].image_url`);
        return;
      }
      if (type === "input_file") {
        const filename = String(item.filename || "").trim();
        const fileData = String(item.file_data || "").trim();
        if (!filename) throw new Error(`AI 请求体无效：${path}[${index}].filename 不能为空`);
        if (!/^data:(?:application\/pdf|application\/vnd\.openxmlformats-officedocument\.(?:wordprocessingml\.document|presentationml\.presentation)|text\/(?:plain|markdown));base64,[A-Za-z0-9+/]+={0,2}$/iu.test(fileData)) {
          throw new Error(`AI 请求体无效：${path}[${index}].file_data 不是受支持的 PDF/DOCX/PPTX/TXT/Markdown Data URL`);
        }
        return;
      }
    } else {
      if (type === "text") {
        if (!String(item.text || "").trim()) throw new Error(`AI 请求体无效：${path}[${index}].text 不能为空`);
        return;
      }
      if (type === "image_url") {
        const image = item.image_url;
        if (!image || typeof image !== "object") throw new Error(`AI 请求体无效：${path}[${index}].image_url 不能为空`);
        validateAiImageUrl((image as Record<string, unknown>).url, `${path}[${index}].image_url.url`);
        return;
      }
    }
    throw new Error(`AI 请求体无效：${path}[${index}].type 不受支持`);
  });
}

function validateAiImageUrl(value: unknown, path: string) {
  const url = String(value || "").trim();
  if (/^https?:\/\//i.test(url)) return;
  if (/^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/i.test(url)) return;
  throw new Error(`AI 请求体无效：${path} 不是有效的图片 Data URL 或 http(s) URL`);
}

function shouldRetryTransientUpstreamStatus(status: number) {
  return status === 408
    || status === 409
    || status === 425
    || status === 429
    || status === 529
    || status >= 500;
}

export function isTransientAiUpstreamError(error: unknown, signal?: AbortSignal) {
  if (isAiProviderBusyError(error)) return !signal?.aborted;
  if (signal?.aborted) return false;
  const name = error instanceof Error ? error.name : "";
  if (name === "AbortError") return false;
  if (name === "TimeoutError") return isAiUpstreamTimeoutError(error);
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error || "");
  return /fetch failed|network|socket|econn|etimedout|eai_again|enotfound|temporarily unavailable/i.test(message);
}

export function isAiUpstreamTimeoutError(error: unknown) {
  return error instanceof Error
    && error.name === "TimeoutError"
    && (error as Error & { code?: unknown }).code === "AI_UPSTREAM_TIMEOUT";
}

function shouldRetryTransientUpstreamError(error: unknown, signal?: AbortSignal) {
  return isTransientAiUpstreamError(error, signal);
}

function createAiUpstreamDeadline(parentSignal?: AbortSignal, timeoutMs = AI_UPSTREAM_TIMEOUT_MS) {
  const controller = new AbortController();
  let timedOut = false;
  const onParentAbort = () => controller.abort(parentSignal?.reason || createAiAbortError());
  if (parentSignal?.aborted) controller.abort(parentSignal.reason || createAiAbortError());
  else parentSignal?.addEventListener("abort", onParentAbort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(createAiUpstreamTimeoutError(timeoutMs));
  }, timeoutMs);
  timer.unref?.();
  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    dispose() {
      clearTimeout(timer);
      parentSignal?.removeEventListener("abort", onParentAbort);
    },
  };
}

function createAiUpstreamTimeoutError(timeoutMs = AI_UPSTREAM_TIMEOUT_MS) {
  const error = new Error(`AI 上游请求超过 ${Math.round(timeoutMs / 1000)} 秒，已取消`);
  error.name = "TimeoutError";
  (error as Error & { code?: string }).code = "AI_UPSTREAM_TIMEOUT";
  return error;
}

function normalizeAiUpstreamTimeoutMs(value: unknown) {
  const timeoutMs = Number(value);
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return null;
  return Math.max(250, Math.min(AI_UPSTREAM_TIMEOUT_MS, Math.floor(timeoutMs)));
}

function normalizeCustomAiUpstreamTimeoutMs(value: unknown) {
  const timeoutMs = Number(value);
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return AI_UPSTREAM_TIMEOUT_MS;
  return Math.max(1_000, Math.min(10 * 60_000, Math.floor(timeoutMs)));
}

function createAiAbortError() {
  const error = new Error("AI 请求已取消");
  error.name = "AbortError";
  return error;
}

async function waitForTransientRetry(retryCount: number, signal?: AbortSignal) {
  if (signal?.aborted) {
    const error = new Error("AI 请求已取消");
    error.name = "AbortError";
    throw error;
  }
  const delayMs = Math.min(1_200, 180 * (2 ** Math.max(0, retryCount - 1)));
  await new Promise<void>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onAbort = () => {
      if (timer) clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      const error = new Error("AI 请求已取消");
      error.name = "AbortError";
      reject(error);
    };
    timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, delayMs);
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) onAbort();
  });
}

function shouldDisablePromptCacheKey(status: number, responseText: string) {
  if (status !== 400 && status !== 422) return false;
  const text = String(responseText || "").toLowerCase();
  return text.includes("prompt_cache_key")
    && (
      text.includes("unknown")
      || text.includes("unsupported")
      || text.includes("not allowed")
      || text.includes("extra inputs")
      || text.includes("unrecognized")
      || text.includes("unexpected")
      || text.includes("invalid")
    );
}

function isClaudeModelName(model: unknown) {
  return /(?:^|[\/:._-])claude(?:[._-]|$)/i.test(String(model || "").trim());
}

function thinkingDisabled(body: Record<string, unknown>) {
  return (body.thinking as { type?: unknown } | undefined)?.type === "disabled";
}

function bodyHasReasoning(body: Record<string, unknown>) {
  const config = body.output_config as Record<string, unknown> | undefined;
  return "reasoning" in body || "reasoning_effort" in body || Boolean(config && "effort" in config) || thinkingDisabled(body);
}

function stripReasoning(body: Record<string, unknown>) {
  delete body.reasoning;
  delete body.reasoning_effort;
  const thinking = body.thinking as { type?: unknown; display?: unknown } | undefined;
  // 随推理强度一起加的自适应思考（没有 display 的那种）也一并去掉
  if (thinkingDisabled(body) || (thinking?.type === "adaptive" && thinking.display === undefined)) delete body.thinking;
  const config = body.output_config as Record<string, unknown> | undefined;
  if (config && "effort" in config) {
    const { effort: _effort, ...rest } = config;
    if (Object.keys(rest).length) body.output_config = rest;
    else delete body.output_config;
  }
}

/** 上游不认推理强度（或不认这一档）时返回的 400/422。 */
export function shouldDisableReasoning(status: number, responseText: string) {
  if (status !== 400 && status !== 422) return false;
  const text = String(responseText || "").toLowerCase();
  return /reasoning|effort|output_config|thinking/u.test(text)
    && /unsupported|not support|does not support|not allowed|unknown|unrecognized|extra inputs|invalid|unexpected|not available|must be one of/u.test(text);
}

function shouldDisableTemperature(status: number, responseText: string) {
  if (status !== 400 && status !== 422) return false;
  const text = String(responseText || "").toLowerCase();
  return text.includes("temperature")
    && /unsupported|not support|does not support|non-default|only the default|deprecated|not allowed|unknown|unrecognized|extra inputs|invalid/.test(text);
}

function shouldDisablePromptCacheRetention(status: number, responseText: string) {
  if (status !== 400 && status !== 422) return false;
  const text = String(responseText || "").toLowerCase();
  return text.includes("prompt_cache_retention")
    && (
      text.includes("unknown")
      || text.includes("unsupported")
      || text.includes("not allowed")
      || text.includes("extra inputs")
      || text.includes("unrecognized")
      || text.includes("unexpected")
      || text.includes("invalid")
    );
}

function extractChatCompletionsText(json: any) {
  const content = json?.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((item) => {
        if (typeof item?.text === "string") return item.text;
        if (typeof item?.content === "string") return item.content;
        return "";
      })
      .join("\n");
  }
  return "";
}

function extractResponsesText(json: any) {
  if (typeof json?.output_text === "string") return json.output_text;
  const output = Array.isArray(json?.output) ? json.output : [];
  const chunks: string[] = [];
  for (const item of output) {
    if (typeof item?.text === "string") {
      chunks.push(item.text);
    }
    if (!Array.isArray(item?.content)) continue;
    for (const part of item.content) {
      if (typeof part?.text === "string") {
        chunks.push(part.text);
        continue;
      }
      if (typeof part?.content === "string") {
        chunks.push(part.content);
      }
    }
  }
  return chunks.join("\n");
}

type AnthropicContentBlock = Record<string, unknown>;

/** 4.6 及以后的模型才认思考强度和自适应思考。 */
export function claudeThinkingFields(model: string, options: ClaudeRequestOptions): Record<string, unknown> {
  if (!/^claude-(?:opus|sonnet)-(?:4-[6-8]|5)|^claude-(?:haiku|fable|mythos)-5/u.test(String(model || ""))) return {};
  return {
    ...(options.effort ? { output_config: { effort: options.effort } } : {}),
    ...(options.showThinking ? { thinking: { type: "adaptive", display: "summarized" } } : {}),
  };
}

/**
 * 把 Chat Completions 或 Responses 形状的请求体换成 Claude Messages 格式：
 * 系统提示提到顶层 system，图片和 PDF 换成 Claude 的内容块，联网搜索换成 Claude 的服务端工具。
 */
export function toAnthropicMessagesBody(
  body: Record<string, unknown>,
  options: { cacheSystemPrompt?: boolean; cacheConversation?: boolean } = {},
): Record<string, unknown> {
  const source: any[] = Array.isArray(body.messages) ? body.messages : Array.isArray(body.input) ? body.input : [];
  const systemTexts: string[] = [];
  if (typeof body.instructions === "string" && body.instructions.trim()) systemTexts.push(body.instructions.trim());
  const turns: Array<{ role: "user" | "assistant"; content: AnthropicContentBlock[] }> = [];
  for (const message of source) {
    const role = String(message?.role || "");
    const blocks = toAnthropicContentBlocks(message?.content);
    if (role === "system" || role === "developer") {
      const text = blocks.map((block) => block.type === "text" ? String(block.text) : "").join("\n").trim();
      if (text) systemTexts.push(text);
      continue;
    }
    if (!blocks.length) continue;
    const nextRole = role === "assistant" ? "assistant" : "user";
    const last = turns[turns.length - 1];
    if (last?.role === nextRole) last.content.push(...blocks);
    else turns.push({ role: nextRole, content: blocks });
  }
  // Claude 要求第一条是用户消息；只有系统提示时也得给它一条用户消息。
  if (turns[0]?.role !== "user") {
    turns.unshift({ role: "user", content: [{ type: "text", text: "请按系统提示完成任务。" }] });
  }

  const responseFormat = body.response_format as { type?: unknown } | undefined;
  const textFormat = (body.text as { format?: { type?: unknown } } | undefined)?.format;
  // Claude 没有 JSON 模式；调用方要 JSON 时把要求写进系统提示，免得回复被代码块包住而解析失败。
  if (responseFormat?.type === "json_object" || textFormat?.type === "json_object") {
    systemTexts.push(ANTHROPIC_JSON_ONLY_INSTRUCTION);
  }

  const maxTokens = Number(body.max_tokens ?? body.max_output_tokens);
  const result: Record<string, unknown> = {
    model: body.model,
    max_tokens: Number.isFinite(maxTokens) && maxTokens > 0 ? Math.floor(maxTokens) : ANTHROPIC_DEFAULT_MAX_TOKENS,
    messages: turns,
  };
  if (systemTexts.length) {
    // 有分段标记时只缓存不变的前几段：整段一起缓存的话，内容每次都变，只会白付写缓存的钱
    const blocks = splitPromptCacheBlocks(systemTexts.join("\n\n"));
    result.system = blocks.map((text, index) => ({
      type: "text",
      text,
      ...(options.cacheSystemPrompt && (blocks.length === 1 || index < blocks.length - 1) ? { cache_control: { type: "ephemeral" } } : {}),
    }));
  }
  if (options.cacheConversation && turns.length > 1) {
    // 断点打在最后一条消息的末尾：这一轮写进缓存，下一轮从这里往前都按缓存价读
    const lastBlock = turns[turns.length - 1].content.at(-1);
    if (lastBlock) (lastBlock as Record<string, unknown>).cache_control = { type: "ephemeral" };
  }
  if (body.stream === true) result.stream = true;
  if (body.output_config) result.output_config = body.output_config;
  if (body.thinking) result.thinking = body.thinking;
  // temperature 和推理强度不转发：较新的 Claude 模型收到非默认的 temperature 会直接返回 400，
  // 推理强度的取值和支持范围也随模型不同，留给模型默认值。

  const webSearch = extractWebSearchLocation(body);
  if (webSearch) {
    result.tools = [{
      type: "web_search_20250305",
      name: "web_search",
      max_uses: 5,
      ...(webSearch.location ? { user_location: webSearch.location } : {}),
    }];
  }
  return result;
}

function extractWebSearchLocation(body: Record<string, unknown>) {
  const pickLocation = (value: any) => {
    if (!value || typeof value !== "object") return null;
    const location: Record<string, string> = { type: "approximate" };
    for (const key of ["city", "region", "country", "timezone"]) {
      if (typeof value[key] === "string" && value[key].trim()) location[key] = value[key].trim();
    }
    return Object.keys(location).length > 1 ? location : null;
  };
  const options = body.web_search_options as { user_location?: unknown } | undefined;
  if (options && typeof options === "object") return { location: pickLocation(options.user_location) };
  const tool = Array.isArray(body.tools) ? body.tools.find((item: any) => /^web_search/i.test(String(item?.type || ""))) : null;
  if (tool) return { location: pickLocation((tool as { user_location?: unknown }).user_location) };
  return null;
}

function toAnthropicContentBlocks(content: unknown): AnthropicContentBlock[] {
  if (typeof content === "string") return content.trim() ? [{ type: "text", text: content }] : [];
  if (!Array.isArray(content)) return [];
  const blocks: AnthropicContentBlock[] = [];
  for (const part of content) {
    const type = String(part?.type || "");
    if (type === "text" || type === "input_text") {
      if (String(part.text || "").trim()) blocks.push({ type: "text", text: String(part.text) });
      continue;
    }
    if (type === "image_url" || type === "input_image") {
      const url = String(typeof part.image_url === "string" ? part.image_url : part.image_url?.url || "").trim();
      const dataUrl = url.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/i);
      blocks.push({
        type: "image",
        source: dataUrl
          ? { type: "base64", media_type: dataUrl[1].toLowerCase(), data: dataUrl[2] }
          : { type: "url", url },
      });
      continue;
    }
    if (type === "input_file") {
      blocks.push(toAnthropicDocumentBlock(String(part.filename || ""), String(part.file_data || "")));
      continue;
    }
    throw new Error(`AI 请求体无效：Claude 接口不支持 ${type || "未知"} 类型的内容`);
  }
  return blocks;
}

function toAnthropicDocumentBlock(filename: string, fileData: string): AnthropicContentBlock {
  const match = fileData.match(/^data:([^;]+);base64,([A-Za-z0-9+/]+={0,2})$/i);
  const mimeType = String(match?.[1] || "").toLowerCase();
  if (match && mimeType === "application/pdf") {
    return { type: "document", title: filename || undefined, source: { type: "base64", media_type: "application/pdf", data: match[2] } };
  }
  if (match && /^text\/(?:plain|markdown)$/.test(mimeType)) {
    return {
      type: "document",
      title: filename || undefined,
      source: { type: "text", media_type: "text/plain", data: Buffer.from(match[2], "base64").toString("utf8") },
    };
  }
  throw new Error(`AI 请求体无效：Claude 接口只能直接读取 PDF 和纯文本文件，${filename || "附件"} 需要先转换`);
}

/** 用了联网搜索时，Claude 会先说一句“我来搜一下”；只取最后一次工具结果之后的正文。 */
function extractAnthropicMessagesText(json: any) {
  const content: any[] = Array.isArray(json?.content) ? json.content : [];
  const isText = (block: any) => block?.type === "text" && typeof block.text === "string";
  let lastToolIndex = -1;
  content.forEach((block, index) => {
    if (/(?:server_tool_use|_tool_result)$/.test(String(block?.type || ""))) lastToolIndex = index;
  });
  const answer = content.slice(lastToolIndex + 1).filter(isText);
  // 引用会把一段回答切成多个 text 块，直接首尾相接才是原文。
  return (answer.length ? answer : content.filter(isText)).map((block) => block.text).join("");
}

const ANTHROPIC_STOP_REASONS: Record<string, string> = {
  end_turn: "stop",
  stop_sequence: "stop",
  max_tokens: "length",
  model_context_window_exceeded: "length",
  refusal: "content_filter",
  tool_use: "tool_calls",
};

function extractAnthropicCompletionMetadata(json: any): AiJsonCompletionMetadata {
  // 非流式响应在顶层；流式的 message_start 把用量放在 message 里，message_delta 把结束原因放在 delta 里。
  const stopReason = json?.stop_reason ?? json?.message?.stop_reason ?? json?.delta?.stop_reason;
  const usage = json?.usage ?? json?.message?.usage;
  const inputParts = [usage?.input_tokens, usage?.cache_creation_input_tokens, usage?.cache_read_input_tokens]
    .map(toNullableInteger)
    .filter((value): value is number => value !== null);
  const inputTokens = inputParts.length ? inputParts.reduce((sum, value) => sum + value, 0) : null;
  const outputTokens = toNullableInteger(usage?.output_tokens);
  return {
    finishReason: typeof stopReason === "string" ? ANTHROPIC_STOP_REASONS[stopReason] ?? stopReason : null,
    doneReason: null,
    done: null,
    promptEvalCount: inputTokens,
    evalCount: outputTokens,
    inputTokens,
    outputTokens,
    totalTokens: inputTokens !== null || outputTokens !== null ? (inputTokens ?? 0) + (outputTokens ?? 0) : null,
    totalDurationMs: null,
    loadDurationMs: null,
    promptEvalDurationMs: null,
    evalDurationMs: null,
  };
}
