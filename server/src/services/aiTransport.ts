import {
  DEEPSEEK_ASR_URL, DEEPSEEK_CHAT_URL, DEEPSEEK_MODEL, DEEPSEEK_MODELS_URL,
  DeepSeekRefusal, isDeepSeekRefusal, isDeepSeekOnlyEnabled,
} from "./deepSeek";

/** All model traffic, including service discovery and audio, crosses this boundary. */
export const aiTransport = {
  async fetch(endpoint: string, init: RequestInit): Promise<Response> {
    if (!isDeepSeekOnlyEnabled()) return fetch(endpoint, init);
    if (endpoint === DEEPSEEK_CHAT_URL && init.method === "POST") {
      const body = JSON.parse(String(init.body));
      if (body.model !== DEEPSEEK_MODEL || body.safety_check?.level !== "high" || body.stream) {
        throw new Error("仅支持开启安全检查的 DeepSeek Flash 完整响应");
      }
    } else if (!(endpoint === DEEPSEEK_MODELS_URL && init.method === "GET")
      && !(endpoint === DEEPSEEK_ASR_URL && init.method === "POST" && init.body instanceof FormData)) {
      throw new Error("仅允许使用 DeepSeek 官方接口");
    }
    if (!/^Bearer\s+\S+$/u.test(new Headers(init.headers).get("authorization") || "")) {
      throw new Error("请先配置 DeepSeek API Key");
    }
    const response = await fetch(endpoint, { ...init, redirect: "error" });
    if (endpoint !== DEEPSEEK_CHAT_URL || (!response.ok && response.status !== 400)) return response;
    // Normalize refusals across all consumers, including media moderation and
    // the desktop API. A final refusal can arrive with HTTP 200.
    const blocked = response.ok
      ? isDeepSeekRefusal(await response.clone().json().catch(() => null))
      : /Content Exists Risk/iu.test(await response.clone().text());
    if (!blocked) return response;
    await response.body?.cancel().catch(() => undefined);
    return Response.json({
      error: { code: "content_policy_violation", message: new DeepSeekRefusal().message },
    }, { status: 400 });
  },
};
