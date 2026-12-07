import assert from "node:assert/strict";
import test from "node:test";
import { sendAiJsonRequest } from "../src/services/aiJsonApi";
import { effortForModel, modelEffortLevels } from "../src/services/modelEffort";
import { parseModelEfforts } from "../src/services/agentTask/keys";

test("每家模型给出自己认的推理强度档位，认不出的不给", () => {
  assert.deepEqual(modelEffortLevels("claude-opus-5-5"), ["low", "medium", "high", "xhigh", "max"]);
  assert.deepEqual(modelEffortLevels("claude-sonnet-4-6"), ["low", "medium", "high", "max"]);
  assert.deepEqual(modelEffortLevels("anthropic/claude-haiku-5-5"), ["low", "medium", "high", "xhigh", "max"]);
  assert.equal(modelEffortLevels("claude-haiku-4-5"), null);
  assert.equal(modelEffortLevels("claude-opus-4-20250514"), null);
  assert.deepEqual(modelEffortLevels("gpt-5"), ["minimal", "low", "medium", "high"]);
  assert.deepEqual(modelEffortLevels("gpt-5-mini"), ["minimal", "low", "medium", "high"]);
  assert.deepEqual(modelEffortLevels("gpt-5.1"), ["none", "low", "medium", "high"]);
  assert.deepEqual(modelEffortLevels("gpt-5.2"), ["none", "low", "medium", "high", "xhigh"]);
  assert.deepEqual(modelEffortLevels("gpt-6-luna"), ["none", "low", "medium", "high", "xhigh", "max"]);
  // 木瓜上的 GPT：按 OpenAI 各模型页
  assert.deepEqual(modelEffortLevels("gpt-5.6-sol"), ["none", "low", "medium", "high", "xhigh", "max"]);
  assert.deepEqual(modelEffortLevels("gpt-5.6-terra"), ["none", "low", "medium", "high", "xhigh", "max"]);
  assert.deepEqual(modelEffortLevels("gpt-6-sol"), ["none", "low", "medium", "high", "xhigh", "max"]);
  assert.deepEqual(modelEffortLevels("gpt-6-astra"), ["low", "medium", "high", "xhigh", "max"]);
  assert.deepEqual(modelEffortLevels("gpt-6.1-sol"), ["low", "medium", "high", "xhigh", "max"]);
  assert.deepEqual(modelEffortLevels("gpt-6.1-terra"), ["none", "low", "medium", "high", "xhigh", "max"]);
  assert.deepEqual(modelEffortLevels("gpt-6.2-sol"), ["low", "medium", "high", "xhigh", "max"]);
  assert.deepEqual(modelEffortLevels("gpt-6.2-astra"), ["low", "medium", "high", "xhigh", "max"]);
  assert.equal(modelEffortLevels("gpt-image-2.6"), null);
  // 其他家
  assert.deepEqual(modelEffortLevels("deepseek-v4.1-flash"), ["none", "low", "high", "max"]);
  assert.deepEqual(modelEffortLevels("deepseek-v4-flash-0731"), ["none", "low", "high", "max"]);
  assert.deepEqual(modelEffortLevels("deepseek-v4-pro"), ["none", "high", "max"]);
  assert.deepEqual(modelEffortLevels("deepseek-v4-pro-0813"), ["none", "low", "high", "max"]);
  assert.deepEqual(modelEffortLevels("gemini-4-carbon"), ["low", "medium", "high"]);
  assert.deepEqual(modelEffortLevels("gemini-4-neon"), ["low", "medium", "high", "xhigh"]);
  assert.deepEqual(modelEffortLevels("gemini-4-hydrogen"), ["low", "medium", "high", "xhigh"]);
  assert.deepEqual(modelEffortLevels("gemini-3.8-flash"), ["low", "medium", "high"]);
  assert.deepEqual(modelEffortLevels("grok-4.7"), ["low", "medium", "high", "xhigh"]);
  assert.deepEqual(modelEffortLevels("grok-4.5"), ["low", "medium", "high"]);
  assert.equal(modelEffortLevels("grok-imagine-image"), null);
  assert.deepEqual(modelEffortLevels("kimi-k3.1-pro"), ["low", "high", "max"]);
  assert.deepEqual(modelEffortLevels("glm-5.4"), ["low", "high", "max"]);
  assert.deepEqual(modelEffortLevels("mugua/glm-5.3-flash"), ["low", "high", "max"]);
  assert.deepEqual(modelEffortLevels("qwen3.8-max"), ["none"]);
  assert.equal(modelEffortLevels("minimax-m4"), null);
  assert.deepEqual(modelEffortLevels("gpt-5.1-codex"), ["low", "medium", "high"]);
  assert.deepEqual(modelEffortLevels("gpt-5.1-codex-max"), ["low", "medium", "high", "xhigh"]);
  assert.equal(modelEffortLevels("gpt-5-chat-latest"), null);
  assert.equal(modelEffortLevels("gpt-4o"), null);
  assert.deepEqual(modelEffortLevels("o3"), ["low", "medium", "high"]);
  assert.deepEqual(modelEffortLevels("o4-mini"), ["low", "medium", "high"]);
  assert.deepEqual(modelEffortLevels("gemini-2.5-pro"), ["low", "medium", "high"]);
  assert.deepEqual(modelEffortLevels("gemini-2.5-flash"), ["none", "low", "medium", "high"]);
  assert.deepEqual(modelEffortLevels("gemini-3-pro-preview"), ["low", "high"]);
  assert.deepEqual(modelEffortLevels("grok-3-mini"), ["low", "high"]);
  assert.equal(modelEffortLevels("deepseek-v3.2"), null);
  assert.equal(modelEffortLevels("grok-4"), null);
  assert.equal(modelEffortLevels("qwen3-max"), null);
  assert.equal(modelEffortLevels(""), null);
});

test("选的档位这个模型不认就不发", () => {
  assert.equal(effortForModel("gpt-5", "minimal"), "minimal");
  assert.equal(effortForModel("gpt-5.1", "minimal"), undefined);
  assert.equal(effortForModel("claude-opus-5-5", "none"), undefined);
  assert.equal(effortForModel("deepseek-chat", "high"), undefined);
  assert.equal(effortForModel("gpt-5", "bogus"), undefined);
  assert.deepEqual(parseModelEfforts('{"gpt-5":"minimal","gpt-5.1":"minimal","claude-opus-5-5":"max","x":1}'), { "gpt-5": "minimal", "claude-opus-5-5": "max" });
  assert.deepEqual(parseModelEfforts("not json"), {});
});

async function capture(endpoint: string, model: string, respond: (count: number) => Response) {
  const originalFetch = globalThis.fetch;
  const bodies: Array<Record<string, any>> = [];
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    return respond(bodies.length);
  }) as typeof fetch;
  try {
    const result = await sendAiJsonRequest({
      endpoint,
      apiKey: "sk",
      model,
      maxTransientRetries: 0,
      reasoningEffort: "high",
      messages: [{ role: "user", content: "测试" }],
    });
    return { result, bodies };
  } finally {
    globalThis.fetch = originalFetch;
  }
}

const okJson = (payload: unknown) => new Response(JSON.stringify(payload), { headers: { "Content-Type": "application/json" } });

test("推理强度按接口换写法", async () => {
  const chat = await capture("https://r1.example.com/v1/chat/completions", "gpt-5.2", () => okJson({ choices: [{ message: { content: "{}" } }] }));
  assert.equal(chat.bodies[0].reasoning_effort, "high");
  const responses = await capture("https://r2.example.com/v1/responses", "gpt-5.2", () => okJson({ output_text: "{}" }));
  assert.deepEqual(responses.bodies[0].reasoning, { effort: "high" });
  const messages = await capture("https://r3.example.com/v1/messages", "claude-opus-5-5", () => okJson({ content: [{ type: "text", text: "{}" }] }));
  assert.deepEqual(messages.bodies[0].output_config, { effort: "high" });
});

test("Claude 格式里选“关”就是关掉思考", async () => {
  const originalFetch = globalThis.fetch;
  const bodies: Array<Record<string, any>> = [];
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    return bodies.length === 1
      ? new Response(JSON.stringify({ error: { message: "thinking: unsupported parameter" } }), { status: 400 })
      : okJson({ content: [{ type: "text", text: "{}" }] });
  }) as typeof fetch;
  try {
    await sendAiJsonRequest({
      endpoint: "https://r9.example.com/v1/messages",
      apiKey: "sk",
      model: "deepseek-v4.1-flash",
      maxTransientRetries: 0,
      reasoningEffort: "none",
      messages: [{ role: "user", content: "测试" }],
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.deepEqual(bodies[0].thinking, { type: "disabled" });
  assert.equal(bodies[0].output_config, undefined);
  // 上游不认就去掉重发
  assert.equal(bodies[1].thinking, undefined);
});

test("上游不认推理强度时去掉重发，之后不再带", async () => {
  const rejecting = (count: number) => count === 1
    ? new Response(JSON.stringify({ error: { message: "Unrecognized request argument supplied: reasoning_effort" } }), { status: 400 })
    : okJson({ choices: [{ message: { content: "{}" } }] });
  const first = await capture("https://r4.example.com/v1/chat/completions", "gpt-5.2", rejecting);
  assert.equal(first.result.response.ok, true);
  assert.equal(first.bodies.length, 2);
  assert.equal("reasoning_effort" in first.bodies[1], false);
  const second = await capture("https://r4.example.com/v1/chat/completions", "gpt-5.2", () => okJson({ choices: [{ message: { content: "{}" } }] }));
  assert.equal("reasoning_effort" in second.bodies[0], false);
});
