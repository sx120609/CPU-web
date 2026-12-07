import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_AI_COST_CONFIG,
  aiCostConfigSchema,
  aiCostDateKey,
  createAiMeter,
  estimateTokens,
  meterAiResponse,
  pendingAiCostForTests,
  priceFor,
  readTokenUsage,
  recordGeneratedImage,
  resetAiCostForTests,
  resolveUsageUnits,
  runWithAiMeter,
  tokenCostMicros,
} from "../src/services/aiCost";

delete process.env.DATABASE_URL;
const config = { ...DEFAULT_AI_COST_CONFIG, prices: [{ match: "sonnet", input: 10, cached: 1, output: 50 }, { match: "", input: 20, cached: 2, output: 100 }] };
const context = (extra = {}) => ({ scene: "assistant", model: "claude-sonnet-5-5", provider: "anthropic", requestText: () => "问题".repeat(50), webSearch: false, ...extra });
const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });
const sse = (events: unknown[]) => new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("") + "data: [DONE]\n\n", { headers: { "content-type": "text/event-stream" } });
const sum = () => pendingAiCostForTests().reduce((total, row) => total + row.costMicros, 0);

test("三种协议的用量都拆成未缓存、缓存和输出", () => {
  assert.deepEqual(readTokenUsage({ usage: { prompt_tokens: 1000, completion_tokens: 50, prompt_tokens_details: { cached_tokens: 800 } } }), { input: 200, cached: 800, output: 50, estimated: false });
  assert.deepEqual(readTokenUsage({ response: { usage: { input_tokens: 300, output_tokens: 20, input_tokens_details: { cached_tokens: 100 } } } }), { input: 200, cached: 100, output: 20, estimated: false });
  assert.deepEqual(readTokenUsage({ usage: { input_tokens: 100, cache_read_input_tokens: 900, cache_creation_input_tokens: 80, output_tokens: 10 } }), { input: 200, cached: 900, output: 10, estimated: false });
  assert.equal(readTokenUsage({ choices: [] }), null);
  assert.equal(readTokenUsage({ usage: {} }), null);
});

test("单价按最长的匹配取，元每百万 token 等于微元每 token", () => {
  assert.equal(priceFor(config, "Claude-Sonnet-5-5").input, 10);
  assert.equal(priceFor(config, "别的模型").input, 20);
  assert.equal(tokenCostMicros(config, "sonnet", { input: 200, cached: 800, output: 50, estimated: false }), 200 * 10 + 800 + 50 * 50);
});

test("JSON 响应读完用量后原样交还", async () => {
  resetAiCostForTests(config);
  const body = { choices: [{ message: { content: "好" } }], usage: { prompt_tokens: 100, completion_tokens: 10 } };
  const res = await meterAiResponse(json(body), context());
  assert.deepEqual(await res.json(), body);
  assert.equal(sum(), 100 * 10 + 10 * 50);
});

test("流式响应边过边看：内容不变，Anthropic 两段用量合起来", async () => {
  resetAiCostForTests(config);
  const events = [
    { type: "message_start", message: { usage: { input_tokens: 100, cache_read_input_tokens: 400, output_tokens: 1 } } },
    { type: "content_block_delta", delta: { text: "你好" } },
    { type: "message_delta", usage: { output_tokens: 30 } },
  ];
  const source = await sse(events).text();
  const res = await meterAiResponse(sse(events), context());
  assert.equal(await res.text(), source);
  assert.equal(sum(), 100 * 10 + 400 * 1 + 30 * 50);
});

test("上游没报用量就按字数估，中途取消也记账", async () => {
  resetAiCostForTests(config);
  const res = await meterAiResponse(sse([{ choices: [{ delta: { content: "回答".repeat(20) } }] }]), context());
  await res.text();
  assert.equal(sum(), 100 * 10 + 40 * 50);
  resetAiCostForTests(config);
  const endless = new Response(new ReadableStream({ pull(controller) { controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: "字" } }] })}\n\n`)); } }), { headers: { "content-type": "text/event-stream" } });
  const cut = await meterAiResponse(endless, context());
  const reader = cut.body!.getReader();
  await reader.read();
  await reader.cancel();
  assert.ok(sum() >= 100 * 10);
  assert.equal(pendingAiCostForTests().reduce((total, row) => total + row.calls, 0), 1);
  assert.equal(estimateTokens("药学院abcdefg"), 5);
});

test("失败的响应不记账，自己的 Ollama 不算钱", async () => {
  resetAiCostForTests(config);
  await meterAiResponse(new Response("bad", { status: 500 }), context());
  assert.equal(pendingAiCostForTests().length, 0);
  await (await meterAiResponse(json({ usage: { prompt_tokens: 100, completion_tokens: 10 } }), context({ provider: "ollama" }))).text();
  assert.equal(sum(), 0);
});

test("一次提问的成本归到自己的账上，联网和生图另加收", async () => {
  resetAiCostForTests(config);
  const meter = createAiMeter(true);
  await runWithAiMeter(meter, async () => {
    await (await meterAiResponse(json({ usage: { prompt_tokens: 100, completion_tokens: 10 } }), context({ webSearch: true }))).text();
    await (await meterAiResponse(sse([{ usage: { prompt_tokens: 10, completion_tokens: 1 } }]), context())).text();
    await recordGeneratedImage("gpt-image-2");
  });
  assert.equal(meter.webSearches, 1);
  assert.equal(meter.images, 1);
  assert.equal(Math.round(meter.costMicros), 1500 + 150 + Math.round(config.webSearchYuan * 1e6) + config.imageYuan * 1e6);
  assert.ok(pendingAiCostForTests().every((row) => row.paid));
});

test("一次提问扣几次：按花费折算回输入 token，缓存便宜、输出贵，有上限", () => {
  const prices = [{ match: "opus", input: 30, cached: 1.5, output: 150 }, { match: "", input: 10, cached: 1, output: 50 }];
  const cfg = { prices, tokensPerQuota: 12_000, maxUnitsPerQuestion: 10 };
  const units = (input: number, cached: number, output: number, model = "claude-opus-5-5") => resolveUsageUnits(cfg, model, { costMicros: tokenCostMicros(cfg, model, { input, cached, output, estimated: false }) });
  assert.deepEqual(units(4_500, 4_900, 600), { tokens: 7_745, units: 1 });
  assert.equal(units(0, 0, 0).units, 1);
  assert.equal(units(1_300, 0, 3_400).units, 2);
  assert.equal(units(1_300, 0, 8_000).units, 4);
  assert.equal(units(500_000, 0, 0).units, 10);
  // 换成便宜模型，同样的 token 扣同样的次数
  assert.equal(units(4_500, 9_000, 600, "x").units, 1);
  assert.equal(resolveUsageUnits({ ...cfg, prices: [{ match: "", input: 0, cached: 0, output: 0 }] }, "m", { costMicros: 9e9 }).units, 1);
  // 以前存的配置带着 units，照样认
  const old = aiCostConfigSchema.parse({ prices, imageYuan: 0.3, webSearchYuan: 0.07, freeDailyYuan: 0, hardDailyYuan: 0, units: { base: 1, chem: 2 } });
  assert.deepEqual([old.tokensPerQuota, old.maxUnitsPerQuestion, old.freeDailyYuan, "units" in old], [12_000, 10, 0, false]);
  assert.equal(aiCostConfigSchema.safeParse(DEFAULT_AI_COST_CONFIG).success, true);
  assert.equal(aiCostConfigSchema.safeParse({ ...DEFAULT_AI_COST_CONFIG, freeDailyYuan: -1 }).success, false);
  assert.equal(aiCostDateKey(new Date("2026-11-30T16:30:00Z")), "2026-12-01");
});
