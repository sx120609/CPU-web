import assert from "node:assert/strict";
import test from "node:test";
import { sendAiJsonRequestWithProviderFallback } from "../src/services/aiJsonApi";
import { assistantModelOf, OWN_ROUTE_SERVICE_ID, runWithAiRouteOverride, type AiRouteOverride } from "../src/services/aiRouteOverride";
import { ownChatFailure, ownChatProblemMessage, ownChatUsage } from "../src/services/agentTask/chatRoute";
import { createAiMeter } from "../src/services/aiCost";
import { resolveAiServiceCandidatesForScene } from "../src/services/siteSettings";

const RELAY = "https://relay.example.com";

function ownOverride(kind: "responses" | "chat", extra: Partial<AiRouteOverride> = {}): AiRouteOverride {
  return {
    providers: [{ serviceId: OWN_ROUTE_SERVICE_ID, name: "测试中转站", provider: "openai", apiUrl: `${RELAY}/v1/${kind === "responses" ? "responses" : "chat/completions"}`, apiKey: "sk-user", model: "gpt-6.2-sol", scene: "assistant-own" }],
    model: "gpt-6.2-sol",
    effort: "high",
    failures: [],
    ...extra,
  };
}

const siteConfig = {
  aiServices: [{ id: "site", name: "站内", provider: "openai", apiUrl: "https://site.example.com/v1/chat/completions", apiKey: "sk-site" }],
  assistantServiceId: "site",
  assistantModel: "site-model",
} as never;

test("对话用自己的密钥时，“拾间 AI”场景换成用户的线路，其它场景和后台路由不变", async () => {
  const override = ownOverride("chat");
  await runWithAiRouteOverride(override, async () => {
    const assistant = resolveAiServiceCandidatesForScene(siteConfig, "assistant");
    assert.equal(assistant.length, 1);
    assert.equal(assistant[0].serviceId, OWN_ROUTE_SERVICE_ID);
    assert.equal(assistant[0].apiKey, "sk-user");
    assert.equal(assistantModelOf({ assistantModel: "site-model" }), "gpt-6.2-sol");
    const review = resolveAiServiceCandidatesForScene(siteConfig, "text-review");
    assert.notEqual(review[0].serviceId, OWN_ROUTE_SERVICE_ID);
  });
  // 出了这次回答就恢复
  assert.equal(resolveAiServiceCandidatesForScene(siteConfig, "assistant")[0].apiKey, "sk-site");
  assert.equal(assistantModelOf({ assistantModel: "site-model" }), "site-model");
});

test("自己的线路带上用户选的推理强度；上游报错记下来，能说清是余额的问题", async () => {
  const originalFetch = globalThis.fetch;
  const bodies: Array<{ url: string; body: Record<string, unknown> }> = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    bodies.push({ url: String(url), body: JSON.parse(String(init?.body || "{}")) });
    return new Response(JSON.stringify({ error: { message: "insufficient quota: 余额不足" } }), { status: 402, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  try {
    const override = ownOverride("chat");
    const result = await runWithAiRouteOverride(override, () => sendAiJsonRequestWithProviderFallback({
      providers: override.providers,
      fallbackEndpoint: `${RELAY}/v1/chat/completions`,
      model: "site-model",
      messages: [{ role: "user", content: "你好" }],
      maxTransientRetries: 0,
    }));
    assert.equal(result.response.ok, false);
    assert.equal(bodies[0].body.model, "gpt-6.2-sol");
    assert.equal(bodies[0].body.reasoning_effort, "high");
    assert.equal(override.failures.length, 1);
    assert.equal(ownChatFailure(override), "balance");
    assert.match(ownChatProblemMessage("balance", "测试中转站", "gpt-6.2-sol"), /余额不够了.*改用站内模型/u);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("原生接口不认这个模型时换 Chat Completions 再试一次，成了后面都走它", async () => {
  const originalFetch = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = (async (url: string | URL | Request) => {
    urls.push(String(url));
    if (String(url).endsWith("/v1/responses")) {
      return new Response(JSON.stringify({ error: { message: "model gpt-6.2-sol not supported on this endpoint" } }), { status: 404, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({ choices: [{ message: { content: "{\"answer\":\"好\"}" } }] }), { headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  try {
    const chat = ownOverride("chat").providers[0];
    const override = ownOverride("responses", { retryWith: () => chat });
    const result = await runWithAiRouteOverride(override, () => sendAiJsonRequestWithProviderFallback({
      providers: override.providers,
      fallbackEndpoint: `${RELAY}/v1/chat/completions`,
      model: "site-model",
      messages: [{ role: "user", content: "你好" }],
      maxTransientRetries: 0,
    }));
    assert.equal(result.response.ok, true);
    assert.deepEqual(urls, [`${RELAY}/v1/responses`, `${RELAY}/v1/chat/completions`]);
    assert.equal(override.providers[0].apiUrl, chat.apiUrl);
    assert.equal(override.retryWith, undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("回答下面的用量：把这次所有调用加起来，按标价估花费", () => {
  const meter = createAiMeter(false, true);
  meter.tokens = { input: 1_300, cached: 500, output: 300 };
  const usage = ownChatUsage(meter, { model: "deepseek-v4.1-flash-1017", price: { input: 1, output: 4, cacheRead: 0.1, perRequest: null, varies: false } });
  assert.deepEqual({ input: usage.input, cached: usage.cached, output: usage.output }, { input: 1_300, cached: 500, output: 300 });
  assert.ok(Math.abs(usage.listCostUsd - (1_300 * 1 + 500 * 0.1 + 300 * 4) / 1_000_000) < 1e-12);
});
