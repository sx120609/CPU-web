import assert from "node:assert/strict";
import test from "node:test";
import { beginMeteredLog, createAiMeter, runWithAiMeter } from "../src/services/aiCost";
import { readAiJsonTextStream, sendAiJsonRequest } from "../src/services/aiJsonApi";
import { classifyUpstreamError } from "../src/services/agentTask/billing";
import {
  arrangeRelayModels,
  describeRelayKeyStatus,
  describeRelayModels,
  isChatModelId,
  parseRelayRecentGroups,
  parseRelayTokenUsage,
  relayEndpointFor,
} from "../src/services/agentTask/keys";
import {
  estimateListCostUsd,
  forgetRelayFallbacks,
  inferRelayKeyGroup,
  isEndpointUnsupportedError,
  parseBillingExpr,
  parseRelayCatalog,
  relayAppliedGroup,
  relayEndpointKind,
  relayFallbackActive,
  relayFallbackDecision,
  relayGroupRatios,
  relaySpendBetween,
  rememberRelayFallback,
} from "../src/services/agentTask/relayCatalog";

const relay = { baseUrl: "https://api.mugua.link" };

// 取自木瓜API 的 /api/pricing（2026-12-06），只留测试要用的几条。
const pricing = {
  success: true,
  vendors: [{ id: 2, name: "OpenAI" }, { id: 3, name: "Anthropic" }, { id: -1009, name: "MiniMax" }, { id: 9 }, null],
  group_ratio: { default: 1, 优质Claude: 2.4, 特价Claude: 0.3, 特价Codex: 0.28, 优质Codex: 0.5, 特价国产: 0.4, 优质Gemini: 1.6 },
  data: [
    { model_name: "claude-opus-5-5", vendor_id: 3, quota_type: 0, model_ratio: 37.5, completion_ratio: 1, enable_groups: ["优质Claude", "特价Claude"], supported_endpoint_types: ["anthropic", "openai"], billing_mode: "tiered_expr", billing_expr: 'tier("base", p * 4 + c * 20 + cr * 0.2 + cc1h * 8 + cc * 5)' },
    { model_name: "gpt-6.2-sol", vendor_id: 2, quota_type: 0, model_ratio: 37.5, completion_ratio: 2, enable_groups: ["优质Codex", "特价Codex"], supported_endpoint_types: ["openai"], billing_mode: "tiered_expr", billing_expr: 'len <= 272000 ? tier("standard", p * 2 + c * 10 + cr * 0.1 + cc * 2.5) : tier("long_context", p * 4 + c * 15 + cr * 0.2 + cc * 5)' },
    { model_name: "deepseek-v4.1-flash", quota_type: 0, model_ratio: 37.5, completion_ratio: 1, enable_groups: ["特价国产"], supported_endpoint_types: ["openai", "openai-response", "openai-response-compact", "anthropic", "gemini", "openai-alpha-search"], billing_mode: "tiered_expr", billing_expr: '(tier("base", p * 1 + c * 4 + cr * 0.02)) * (hour("Asia/Shanghai") >= 9 && hour("Asia/Shanghai") < 12 ? 2 : 1)' },
    { model_name: "grok-4.7", vendor_id: 4, quota_type: 0, model_ratio: 37.5, completion_ratio: 1, enable_groups: ["特价Grok"], supported_endpoint_types: ["openai", "openai-response"], billing_mode: "tiered_expr", billing_expr: 'tier("base", p * 2 + c * 6 + cr * 0.5)' },
    { model_name: "gemini-4-carbon", quota_type: 0, model_ratio: 37.5, completion_ratio: 4, enable_groups: ["优质Gemini"], supported_endpoint_types: ["gemini", "openai"], billing_mode: "tiered_expr", billing_expr: 'tier("base", p * 4 + c * 20 + cr * 0.2)' },
    { model_name: "gpt-image-2.6", vendor_id: 2, quota_type: 0, model_ratio: 37.5, completion_ratio: 2, enable_groups: ["default"], supported_endpoint_types: ["image-generation", "openai"], billing_mode: "tiered_expr", billing_expr: 'tier("base", fixed(0.12))' },
    { model_name: "pictor-xl", quota_type: 1, model_ratio: 0, model_price: 0.1, enable_groups: ["default"], supported_endpoint_types: ["image-generation"] },
    { model_name: "legacy-chat", quota_type: 0, model_ratio: 1.25, completion_ratio: 4, cache_ratio: 0.1, enable_groups: ["default"], supported_endpoint_types: ["openai"] },
  ],
};
const status = { success: true, data: { quota_per_unit: 500000, quota_display_type: "USD" } };

test("按模型选接口：Claude 走 Messages，OpenAI 系走 Responses，其它看中转站声明，都没有才走 Chat Completions", () => {
  assert.equal(relayEndpointKind("claude-opus-5-5"), "messages");
  assert.equal(relayEndpointKind("anthropic/claude-sonnet-5"), "messages");
  for (const model of ["gpt-6.2-sol", "GPT-5.6-terra", "o3", "o4-mini", "chatgpt-6o-latest", "codex-mini-latest", "openai/gpt-6-astra"]) {
    assert.equal(relayEndpointKind(model), "responses", model);
  }
  // OpenAI 系不看声明：new-api 对 OpenAI 渠道默认只标 openai
  assert.equal(relayEndpointKind("gpt-6.2-sol", ["openai"]), "responses");
  assert.equal(relayEndpointKind("deepseek-v4.1-flash", ["openai", "openai-response", "anthropic"]), "messages");
  assert.equal(relayEndpointKind("grok-4.7", ["openai", "openai-response"]), "responses");
  assert.equal(relayEndpointKind("gemini-4-carbon", ["gemini", "openai"]), "chat");
  assert.equal(relayEndpointKind("deepseek-v4-pro"), "chat");
  assert.equal(relayEndpointKind("olympus-1"), "chat");
  assert.equal(relayEndpointKind("glm-5.3", null), "chat");

  assert.equal(relayEndpointFor(relay, "claude-opus-5-5"), "https://api.mugua.link/v1/messages");
  assert.equal(relayEndpointFor({ baseUrl: "https://api.mugua.link/" }, "gpt-6-sol"), "https://api.mugua.link/v1/responses");
  assert.equal(relayEndpointFor(relay, "grok-4.7", ["openai", "openai-response"]), "https://api.mugua.link/v1/responses");
  assert.equal(relayEndpointFor(relay, "deepseek-v4-pro"), "https://api.mugua.link/v1/chat/completions");
});

test("计价表达式：系数就是每百万 token 的美元价；分档读第一档；按次的读 fixed；读不懂回 null", () => {
  assert.deepEqual(parseBillingExpr('tier("base", p * 4 + c * 20 + cr * 0.2 + cc1h * 8 + cc * 5)'), { input: 4, output: 20, cacheRead: 0.2, perRequest: null, varies: false });
  assert.deepEqual(
    parseBillingExpr('len <= 272000 ? tier("standard", p * 2 + c * 10 + cr * 0.1 + cc * 2.5) : tier("long_context", p * 4 + c * 15 + cr * 0.2 + cc * 5)'),
    { input: 2, output: 10, cacheRead: 0.1, perRequest: null, varies: true },
  );
  const timed = parseBillingExpr('(tier("base", p * 1 + c * 4 + cr * 0.02)) * (hour("Asia/Shanghai") >= 9 && hour("Asia/Shanghai") < 12 ? 2 : 1)');
  assert.deepEqual(timed, { input: 1, output: 4, cacheRead: 0.02, perRequest: null, varies: true });
  assert.deepEqual(parseBillingExpr('tier("request", fixed(0.1))'), { input: null, output: null, cacheRead: null, perRequest: 0.1, varies: false });
  assert.deepEqual(parseBillingExpr("v1:p * 2.5 + c * 10"), { input: 2.5, output: 10, cacheRead: null, perRequest: null, varies: false });
  assert.deepEqual(parseBillingExpr("3 * p + 15 * c"), { input: 3, output: 15, cacheRead: null, perRequest: null, varies: false });
  assert.equal(parseBillingExpr(""), null);
  assert.equal(parseBillingExpr("some_plugin_price()"), null);
});

test("模型目录：接口类型、标价、分组倍率、额度换算；旧倍率计价也认；字段不全不报错", () => {
  const catalog = parseRelayCatalog(pricing, status)!;
  assert.equal(catalog.quotaPerUnit, 500000);
  assert.deepEqual(catalog.models.get("claude-opus-5-5")?.endpoints, ["anthropic", "openai"]);
  assert.deepEqual(catalog.models.get("claude-opus-5-5")?.price, { input: 4, output: 20, cacheRead: 0.2, perRequest: null, varies: false });
  // 旧倍率：倍率 1 = 每百万 token 2 美元
  assert.deepEqual(catalog.models.get("legacy-chat")?.price, { input: 2.5, output: 10, cacheRead: 0.25, perRequest: null, varies: false });
  assert.deepEqual(catalog.models.get("pictor-xl")?.price, { input: null, output: null, cacheRead: null, perRequest: 0.1, varies: false });
  assert.deepEqual(relayGroupRatios(catalog, "claude-opus-5-5"), [{ group: "特价Claude", ratio: 0.3 }, { group: "优质Claude", ratio: 2.4 }]);
  assert.deepEqual(relayGroupRatios(catalog, "grok-4.7"), []);
  assert.deepEqual(relayGroupRatios(null, "claude-opus-5-5"), []);

  assert.equal(parseRelayCatalog(null, null), null);
  assert.equal(parseRelayCatalog({ data: "oops" }, status), null);
  assert.equal(parseRelayCatalog({ data: [] }, status), null);
  // /api/status 读不到：换算比例用 new-api 的默认值
  assert.equal(parseRelayCatalog({ data: [{ model_name: "m" }] }, null)?.quotaPerUnit, 500000);
  assert.equal(parseRelayCatalog({ data: [{ model_name: "m" }, null, { nope: 1 }] }, { data: { quota_per_unit: 1000 } })?.quotaPerUnit, 1000);

  const details = describeRelayModels(["claude-opus-5-5", "gpt-6.2-sol", "not-listed"], catalog);
  assert.equal(details["claude-opus-5-5"].endpoint, "messages");
  assert.equal(details["gpt-6.2-sol"].endpoint, "responses");
  assert.deepEqual(details["not-listed"], { endpoint: "chat", price: null, groups: [], applied: null, vendor: "", image: false, effortLevels: null, effortSource: "none", effortCheckedAt: null, effortDefault: null });

  // 厂商名照中转站标的；编号对不上、没标的留空。出图模型单独标出来，选模型时不列
  assert.equal(catalog.models.get("claude-opus-5-5")?.vendor, "Anthropic");
  assert.equal(catalog.models.get("grok-4.7")?.vendor, "");
  assert.equal(catalog.models.get("legacy-chat")?.vendor, "");
  const shown = describeRelayModels(["gpt-6.2-sol", "gpt-image-2.6", "pictor-xl", "legacy-chat"], catalog);
  assert.deepEqual([shown["gpt-6.2-sol"].vendor, shown["gpt-6.2-sol"].image], ["OpenAI", false]);
  assert.deepEqual([shown["gpt-image-2.6"].vendor, shown["gpt-image-2.6"].image], ["OpenAI", true]);
  assert.equal(shown["pictor-xl"].image, true);
  assert.equal(shown["legacy-chat"].image, false);
});

// 分组布局照木瓜API 的 /api/pricing（2026-12-06）：每个分组开放的模型都不一样。
const groupedPricing = {
  success: true,
  group_ratio: { default: 1, auto: 1, "特价Claude": 0.3, "优质Claude": 2.4, "特价Codex": 0.28, "优质Codex": 0.5 },
  auto_groups: ["default", "特价Codex", "优质Codex", "特价Claude", "优质Claude"],
  data: [
    { model_name: "claude-opus-5-5", enable_groups: ["优质Claude", "特价Claude"], billing_mode: "tiered_expr", billing_expr: 'tier("base", p * 4 + c * 20 + cr * 0.2)' },
    { model_name: "claude-fable-5", enable_groups: ["优质Claude", "特价Claude"], billing_mode: "tiered_expr", billing_expr: 'tier("base", p * 8 + c * 40)' },
    { model_name: "claude-haiku-5-5", enable_groups: ["优质Claude"], billing_mode: "tiered_expr", billing_expr: 'tier("base", p * 1 + c * 5)' },
    { model_name: "gpt-6-sol", enable_groups: ["特价Codex", "优质Codex"], billing_mode: "tiered_expr", billing_expr: 'tier("base", p * 2 + c * 10)' },
    { model_name: "gpt-6.1-terra", enable_groups: ["优质Codex"], billing_mode: "tiered_expr", billing_expr: 'tier("base", p * 1 + c * 4)' },
    { model_name: "gpt-image-2.6", enable_groups: ["default"], quota_type: 1, model_price: 0.1 },
  ],
};

test("密钥在哪个分组：能用的模型正好是某个分组的就是它；跨了几个分组的是自动分组；对不上就不猜", () => {
  const catalog = parseRelayCatalog(groupedPricing, status)!;
  assert.deepEqual(catalog.autoGroups, ["default", "特价Codex", "优质Codex", "特价Claude", "优质Claude"]);

  assert.deepEqual(inferRelayKeyGroup(catalog, ["claude-opus-5-5", "claude-fable-5"]), { kind: "group", group: "特价Claude" });
  assert.deepEqual(inferRelayKeyGroup(catalog, ["claude-haiku-5-5", "claude-fable-5", "claude-opus-5-5"]), { kind: "group", group: "优质Claude" });
  // 目录里没有的模型不影响判断
  assert.deepEqual(inferRelayKeyGroup(catalog, ["gpt-6-sol", "brand-new-model"]), { kind: "group", group: "特价Codex" });
  // 密钥限制了模型：列表比分组少，只有一个分组装得下时也认得出
  assert.deepEqual(inferRelayKeyGroup(catalog, ["gpt-6.1-terra"]), { kind: "group", group: "优质Codex" });
  // 两个分组都装得下：不猜
  assert.equal(inferRelayKeyGroup(catalog, ["claude-opus-5-5"]), null);
  // 自动分组：只算模型全在列表里的分组，顺序照站点的尝试顺序
  assert.deepEqual(
    inferRelayKeyGroup(catalog, ["claude-opus-5-5", "claude-fable-5", "claude-haiku-5-5", "gpt-6-sol", "gpt-6.1-terra", "gpt-image-2.6"]),
    { kind: "auto", groups: ["default", "特价Codex", "优质Codex", "特价Claude", "优质Claude"] },
  );
  // 密钥的自动分组只勾了一部分：优质Claude 的 haiku 不在列表里，所以它不在其中
  assert.deepEqual(inferRelayKeyGroup(catalog, ["claude-opus-5-5", "claude-fable-5", "gpt-6-sol"]), { kind: "auto", groups: ["特价Codex", "特价Claude"] });
  // 又限制了模型、没有哪个分组列全：有模型在列表里的分组都算
  assert.deepEqual(inferRelayKeyGroup(catalog, ["claude-opus-5-5", "gpt-6.1-terra"]), { kind: "auto", groups: ["优质Codex", "特价Claude", "优质Claude"] });
  assert.equal(inferRelayKeyGroup(catalog, []), null);
  assert.equal(inferRelayKeyGroup(catalog, ["brand-new-model"]), null);
  assert.equal(inferRelayKeyGroup(null, ["claude-opus-5-5"]), null);
  // 站点没开自动分组：跨分组的列表认不出
  assert.equal(inferRelayKeyGroup({ ...catalog, autoGroups: [] }, ["claude-opus-5-5", "gpt-6-sol"]), null);
});

test("实际倍率：固定分组按分组算；自动分组先看最近的扣费记录，没有就按尝试顺序里的第一个；认不出是 null", () => {
  const catalog = parseRelayCatalog(groupedPricing, status)!;
  const cheap = { kind: "group", group: "特价Claude" } as const;
  assert.deepEqual(relayAppliedGroup(catalog, "claude-opus-5-5", cheap), { group: "特价Claude", ratio: 0.3, source: "key" });
  assert.deepEqual(relayAppliedGroup(catalog, "claude-opus-5-5", { kind: "group", group: "优质Claude" }), { group: "优质Claude", ratio: 2.4, source: "key" });
  // 这个分组没开这个模型
  assert.equal(relayAppliedGroup(catalog, "gpt-6-sol", cheap), null);

  const auto = { kind: "auto", groups: ["default", "特价Codex", "优质Codex", "特价Claude", "优质Claude"] } as const;
  assert.deepEqual(relayAppliedGroup(catalog, "claude-opus-5-5", auto), { group: "特价Claude", ratio: 0.3, source: "auto" });
  assert.deepEqual(relayAppliedGroup(catalog, "claude-haiku-5-5", auto), { group: "优质Claude", ratio: 2.4, source: "auto" });
  assert.deepEqual(relayAppliedGroup(catalog, "claude-opus-5-5", { kind: "auto", groups: ["优质Claude"] }), { group: "优质Claude", ratio: 2.4, source: "auto" });
  assert.equal(relayAppliedGroup(catalog, "claude-opus-5-5", { kind: "auto", groups: ["特价Codex"] }), null);

  const recent = parseRelayRecentGroups({
    success: true,
    data: [
      { type: 2, model_name: "claude-opus-5-5", group: "优质Claude", other: JSON.stringify({ group_ratio: 2.16, user_group_ratio: 2.16 }) },
      { type: 2, model_name: "claude-opus-5-5", group: "特价Claude", other: JSON.stringify({ group_ratio: 0.3 }) },
      { type: 5, model_name: "gpt-6-sol", group: "优质Codex", other: "" },
      { type: 2, model_name: "gpt-6-sol", group: "特价Codex", other: "not json" },
      { type: 2, model_name: "", group: "default" },
      null,
    ],
  })!;
  assert.deepEqual([...recent], [["claude-opus-5-5", { group: "优质Claude", ratio: 2.16 }], ["gpt-6-sol", { group: "特价Codex", ratio: null }]]);
  // 记录里的倍率算上了账号单独的折扣，比目录准
  assert.deepEqual(relayAppliedGroup(catalog, "claude-opus-5-5", auto, recent), { group: "优质Claude", ratio: 2.16, source: "recent" });
  assert.deepEqual(relayAppliedGroup(catalog, "claude-opus-5-5", null, recent), { group: "优质Claude", ratio: 2.16, source: "recent" });
  // 记录里没带倍率：按目录里这个分组的倍率
  assert.deepEqual(relayAppliedGroup(catalog, "gpt-6-sol", null, recent), { group: "特价Codex", ratio: 0.28, source: "recent" });
  // 密钥固定在一个分组时不看记录（可能是换分组之前留下的）
  assert.deepEqual(relayAppliedGroup(catalog, "claude-opus-5-5", cheap, recent), { group: "特价Claude", ratio: 0.3, source: "key" });
  assert.equal(relayAppliedGroup(catalog, "claude-fable-5", null, recent), null);
  assert.equal(relayAppliedGroup(null, "claude-opus-5-5", auto), null);

  assert.equal(parseRelayRecentGroups({ success: false, message: "Token not provided" }), null);
  assert.equal(parseRelayRecentGroups(null), null);

  const details = describeRelayModels(["claude-opus-5-5", "gpt-6-sol"], catalog, { keyGroup: cheap, recent: null });
  assert.deepEqual(details["claude-opus-5-5"].applied, { group: "特价Claude", ratio: 0.3, source: "key" });
  assert.equal(details["gpt-6-sol"].applied, null);
});

test("按标价估花费：命中缓存的按缓存价，没有缓存价按输入价；没有价目就是 0", () => {
  const price = parseBillingExpr('tier("base", p * 4 + c * 20 + cr * 0.2)');
  assert.equal(estimateListCostUsd(price, { input: 1_000_000, cached: 0, output: 0 }), 4);
  assert.ok(Math.abs(estimateListCostUsd(price, { input: 100_000, cached: 900_000, output: 50_000 }) - (0.4 + 0.18 + 1)) < 1e-9);
  assert.equal(estimateListCostUsd(parseBillingExpr("p * 2 + c * 10"), { input: 0, cached: 500_000, output: 0 }), 1);
  assert.equal(estimateListCostUsd(parseBillingExpr('tier("request", fixed(0.1))'), { input: 10, cached: 0, output: 10 }), 0.1);
  assert.equal(estimateListCostUsd(null, { input: 1_000_000, cached: 0, output: 1_000_000 }), 0);
});

test("模型列表：密钥设了模型限制的只列允许的；中转站声明只做生图的不列", () => {
  const catalog = parseRelayCatalog(pricing, status);
  const available = ["claude-opus-5-5", "gpt-6.2-sol", "deepseek-v4.1-flash", "pictor-xl", "gpt-image-2.6", "olympus-1"];
  const open = { models: [], restrictModels: false };
  assert.deepEqual(arrangeRelayModels(available, open, { catalog }), ["claude-opus-5-5", "deepseek-v4.1-flash", "gpt-6.2-sol", "olympus-1"]);
  assert.deepEqual(arrangeRelayModels(available, open, { catalog, limits: ["gpt-6.2-sol", "pictor-xl"] }), ["gpt-6.2-sol"]);
  assert.deepEqual(arrangeRelayModels(available, open, { limits: [] }), ["claude-opus-5-5", "deepseek-v4.1-flash", "gpt-6.2-sol", "olympus-1", "pictor-xl"]);
  for (const id of ["grok-imagine-image", "bge-m3", "veo-4", "kling-v3", "suno-v5", "text-embedding-3-large", "whisper-1"]) assert.equal(isChatModelId(id), false, id);
  for (const id of ["claude-haiku-5-5", "kimi-k3", "minimax-m3.1-flash", "mugua/step-5-preview", "qwen3.8-max"]) assert.equal(isChatModelId(id), true, id);
});

test("令牌额度：有限额的看密钥自己，不限额的看账户；到期和模型限制带出来；认不出的回 null", () => {
  const limited = parseRelayTokenUsage({
    code: true,
    message: "ok",
    data: { object: "token_usage", name: "拾间任务", total_granted: 5_000_000, total_used: 1_250_000, total_available: 3_750_000, unlimited_quota: false, model_limits: { "claude-opus-5-5": true, "gpt-6.2-sol": true }, model_limits_enabled: true, expires_at: 1798675200 },
  })!;
  assert.deepEqual(limited.modelLimits, ["claude-opus-5-5", "gpt-6.2-sol"]);
  assert.deepEqual(describeRelayKeyStatus(limited, null, 500000), {
    remainingUsd: 7.5,
    keyRemainingUsd: 7.5,
    accountRemainingUsd: null,
    unlimited: false,
    usedUsd: 2.5,
    name: "拾间任务",
    expiresAt: "2026-12-31T00:00:00.000Z",
    modelLimits: ["claude-opus-5-5", "gpt-6.2-sol"],
  });

  // 密钥额度比账户余额多：能花的是账户里那点
  const withAccount = parseRelayTokenUsage({ code: true, data: { name: "k", total_used: 0, total_available: 5_000_000, unlimited_quota: false, model_limits: {}, model_limits_enabled: false, expires_at: 0, user_quota: { total_available: 1_000_000, total_used: 400_000 } } })!;
  const both = describeRelayKeyStatus(withAccount, null, 500000);
  assert.equal(both.remainingUsd, 2);
  assert.equal(both.keyRemainingUsd, 10);
  assert.equal(both.accountRemainingUsd, 2);
  assert.equal(both.expiresAt, null);
  assert.equal(both.modelLimits, null);

  const unlimited = parseRelayTokenUsage({ code: true, data: { name: "u", total_used: 900_000, total_available: -900_000, unlimited_quota: true, model_limits: {}, model_limits_enabled: false, expires_at: 0 } })!;
  // 账户额度没放开查询：退回账单接口的数；账单接口也没有就不显示
  assert.deepEqual(
    [describeRelayKeyStatus(unlimited, { remainingUsd: 12.34 }, 500000).remainingUsd, describeRelayKeyStatus(unlimited, null, 500000).remainingUsd],
    [12.34, null],
  );
  assert.equal(describeRelayKeyStatus(unlimited, null, 500000).keyRemainingUsd, null);
  assert.equal(describeRelayKeyStatus(unlimited, null, 500000).unlimited, true);

  // 没有令牌接口的老站点：只有账单接口的余额
  assert.equal(describeRelayKeyStatus(null, { remainingUsd: 3.2 }).remainingUsd, 3.2);
  assert.equal(describeRelayKeyStatus(null, null).remainingUsd, null);

  assert.equal(parseRelayTokenUsage({ success: false, message: "Invalid token" }), null);
  assert.equal(parseRelayTokenUsage({ code: true, data: { name: "x" } }), null);
  assert.equal(parseRelayTokenUsage(null), null);
});

test("new-api 的报错码都分得清", () => {
  // 令牌设了“只能用这些模型”，用了别的：算模型问题，换一个模型就能接着做
  assert.equal(classifyUpstreamError(403, '{"error":{"message":"This token has no access to model gpt-6-sol","type":"new_api_error","code":"model_access_denied"}}'), "model");
  assert.equal(classifyUpstreamError(403, '{"error":{"message":"该令牌无权访问模型 gpt-6-sol","type":"new_api_error"}}'), "model");
  assert.equal(classifyUpstreamError(403, '{"error":{"code":"insufficient_user_quota","message":"用户额度不足"}}'), "balance");
  assert.equal(classifyUpstreamError(403, '{"error":{"code":"pre_consume_token_quota_failed","message":"预扣费失败"}}'), "balance");
  assert.equal(classifyUpstreamError(429, '{"error":{"type":"insufficient_quota","message":"You exceeded your current quota, please check your plan and billing details."}}'), "balance");
  assert.equal(classifyUpstreamError(400, '{"error":{"message":"Your credit balance is too low to access the API"}}'), "balance");
  assert.equal(classifyUpstreamError(403, '{"error":{"code":"token_not_found","message":"token not found"}}'), "auth");
  assert.equal(classifyUpstreamError(403, '{"error":{"message":"该令牌状态不可用"}}'), "auth");
  assert.equal(classifyUpstreamError(403, '{"error":{"message":"The token has been disabled"}}'), "auth");
  assert.equal(classifyUpstreamError(401, '{"message":"Invalid token","success":false}'), "auth");
  assert.equal(classifyUpstreamError(503, '{"error":{"code":"model_not_found","message":"No available channel for model gpt-6.2-sol under group default"}}'), "model");
  assert.equal(classifyUpstreamError(403, '{"error":{"message":"无权访问 优质Claude 分组"}}'), "model");
  assert.equal(classifyUpstreamError(400, '{"error":{"message":"model gpt-6.2-sol is not allowed for this token"}}'), "model");
  // 限流不是余额问题
  assert.equal(classifyUpstreamError(429, '{"error":{"message":"Quota exceeded for quota metric \'Generate Content API requests per minute\'"}}'), "other");
  assert.equal(classifyUpstreamError(429, '{"error":{"message":"您已达到请求数限制：1分钟内最多请求60次"}}'), "other");
});

test("原生接口用不了才退到 Chat Completions：密钥、余额、限流、上游繁忙都不退", () => {
  // 木瓜对不认识的路径的真实回法
  const invalidUrl = '{"error":{"message":"Invalid URL (POST /v1/responses)","type":"invalid_request_error","param":"","code":""}}';
  assert.equal(isEndpointUnsupportedError(404, invalidUrl), true);
  assert.deepEqual(relayFallbackDecision(404, invalidUrl), { retry: true, confirmed: true });
  assert.deepEqual(relayFallbackDecision(400, '{"error":{"message":"This model does not support the Responses API endpoint"}}'), { retry: true, confirmed: true });
  assert.deepEqual(relayFallbackDecision(500, '{"error":{"code":"convert_request_failed","message":"not implemented"}}'), { retry: true, confirmed: true });
  assert.deepEqual(relayFallbackDecision(503, '{"error":{"message":"当前分组 default 下对于模型 gpt-6.2-sol 无可用渠道"}}'), { retry: true, confirmed: true });
  // 说不清原因的 4xx：试一次，但不记到模型上
  assert.deepEqual(relayFallbackDecision(400, '{"error":{"message":"bad request"}}'), { retry: true, confirmed: false });

  assert.deepEqual(relayFallbackDecision(401, '{"error":{"message":"Invalid token"}}'), { retry: false, confirmed: false });
  assert.deepEqual(relayFallbackDecision(403, '{"error":{"message":"用户额度不足, 剩余额度: ＄0.000000"}}'), { retry: false, confirmed: false });
  assert.deepEqual(relayFallbackDecision(404, '{"error":{"code":"insufficient_user_quota"}}'), { retry: false, confirmed: false });
  assert.deepEqual(relayFallbackDecision(429, '{"error":{"message":"rate limit exceeded"}}'), { retry: false, confirmed: false });
  assert.deepEqual(relayFallbackDecision(500, '{"error":{"message":"upstream error"}}'), { retry: false, confirmed: false });
  assert.deepEqual(relayFallbackDecision(502, "Bad Gateway"), { retry: false, confirmed: false });
  assert.deepEqual(relayFallbackDecision(408, ""), { retry: false, confirmed: false });
});

test("退路记在任务上；上游明说用不了的，同一个模型的别的任务也直接走退路", () => {
  forgetRelayFallbacks();
  assert.equal(relayFallbackActive(relay, "gpt-6.2-sol", "task-a"), false);
  rememberRelayFallback(relay, "gpt-6.2-sol", "task-a", false);
  assert.equal(relayFallbackActive(relay, "gpt-6.2-sol", "task-a"), true);
  assert.equal(relayFallbackActive(relay, "gpt-6.2-sol", "task-b"), false);
  rememberRelayFallback(relay, "gpt-6.1-sol", "task-c", true);
  assert.equal(relayFallbackActive(relay, "gpt-6.1-sol", "task-d"), true);
  assert.equal(relayFallbackActive({ baseUrl: "https://other.example" }, "gpt-6.1-sol", "task-d"), false);
  forgetRelayFallbacks();
  assert.equal(relayFallbackActive(relay, "gpt-6.1-sol", "task-d"), false);
});

test("任务前后密钥额度的差就是花的钱：两个读数取大的；中途充值、换密钥不会算出负数或乱数", () => {
  const mark = (available: number, used: number, hint = "sk-ab…wxyz") => ({ hint, available, used, quotaPerUnit: 500000 });
  assert.equal(relaySpendBetween(mark(5_000_000, 0), mark(4_750_000, 250_000)), 0.5);
  // 缓存里已用额度还没更新，剩余额度已经扣了
  assert.equal(relaySpendBetween(mark(5_000_000, 0), mark(4_750_000, 0)), 0.5);
  // 中途充了值：剩余变多，看已用
  assert.equal(relaySpendBetween(mark(1_000_000, 100_000), mark(5_900_000, 200_000)), 0.2);
  assert.equal(relaySpendBetween(mark(1_000_000, 100_000), mark(1_000_000, 100_000)), 0);
  assert.equal(relaySpendBetween(mark(1_000_000, 100_000), mark(2_000_000, 100_000)), 0);
  assert.equal(relaySpendBetween(mark(5_000_000, 0, "sk-aa…1111"), mark(1_000_000, 900_000, "sk-bb…2222")), 0);
});

// ---------- Responses 接口的请求和回包 ----------

function sse(events: Array<Record<string, unknown>>) {
  const body = events.map((event) => `event: ${String(event.type)}\ndata: ${JSON.stringify(event)}\n\n`).join("");
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

async function withFetch<T>(handler: (url: string, init: RequestInit) => Response, run: () => Promise<T>) {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => handler(String(input), init ?? {})) as typeof fetch;
  try { return await run(); } finally { globalThis.fetch = original; }
}

const conversation = [
  { role: "system" as const, content: "你在执行一个任务，只输出一个 JSON 对象。" },
  { role: "user" as const, content: "【任务】查一下" },
  { role: "assistant" as const, content: '{"note":"先搜","toolCalls":[{"tool":"web_search","args":{"query":"x"}}],"final":null}' },
  { role: "user" as const, content: "【工具结果】[]" },
];

test("Responses 原生写法：系统提示放 instructions、不存对话、整段历史每轮带上；回包的文字和用量读得出来", async () => {
  const seen: Array<{ url: string; body: any; auth: string }> = [];
  const meter = createAiMeter(false, true);
  const content = await runWithAiMeter(meter, () => withFetch((url, init) => {
    seen.push({ url, body: JSON.parse(String(init.body)), auth: String((init.headers as Record<string, string>).Authorization ?? (init.headers as Record<string, string>).authorization ?? "") });
    return sse([
      { type: "response.created", response: { id: "resp_1" } },
      { type: "response.output_text.delta", delta: '{"note":"查到了",' },
      { type: "response.output_text.delta", delta: '"toolCalls":[],"final":{"title":"t","answer":"a","files":[]}}' },
      { type: "response.completed", response: { id: "resp_1", usage: { input_tokens: 1200, input_tokens_details: { cached_tokens: 1000 }, output_tokens: 80, total_tokens: 1280 } } },
    ]);
  }, async () => {
    beginMeteredLog(null);
    const upstream = await sendAiJsonRequest({
      endpoint: "https://relay.example/v1/responses",
      apiKey: "sk-test-key-0000000000000000",
      provider: "openai",
      model: "gpt-6.2-sol",
      temperature: 0.2,
      maxTokens: 8000,
      messages: conversation,
      stream: true,
      promptCacheKey: "agent-task-v1:demo",
      responsesNative: true,
      scene: "agent-task-own",
    });
    assert.equal(upstream.mode, "responses");
    return readAiJsonTextStream(upstream.response, upstream.mode, () => undefined);
  }));

  assert.equal(seen.length, 1);
  const { url, body, auth } = seen[0];
  assert.equal(url, "https://relay.example/v1/responses");
  assert.equal(auth, "Bearer sk-test-key-0000000000000000");
  assert.equal(body.model, "gpt-6.2-sol");
  assert.equal(body.instructions, conversation[0].content);
  assert.equal(body.store, false);
  assert.equal(body.stream, true);
  assert.equal(body.max_output_tokens, 8000);
  assert.equal(body.text, undefined);
  assert.equal(body.previous_response_id, undefined);
  assert.deepEqual(body.input, conversation.slice(1).map(({ role, content: text }) => ({ role, content: text })));
  assert.equal(JSON.parse(content).final.answer, "a");
  // 用量：输入里命中缓存的单独记
  assert.deepEqual([meter.logs[0]?.input, meter.logs[0]?.cached, meter.logs[0]?.output], [200, 1000, 80]);
  assert.equal(meter.costMicros, 0);
});

test("不开原生写法时 Responses 请求体和以前一样（站内线路不受影响）", async () => {
  let body: any = null;
  await withFetch((_url, init) => {
    body = JSON.parse(String(init.body));
    return new Response(JSON.stringify({ output_text: "{}", usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200, headers: { "content-type": "application/json" } });
  }, async () => {
    await sendAiJsonRequest({ endpoint: "https://relay.example/v1/responses", apiKey: "sk-test-key-0000000000000000", model: "gpt-6.2-sol", messages: conversation });
  });
  assert.equal(body.instructions, undefined);
  assert.equal(body.store, undefined);
  assert.deepEqual(body.text, { format: { type: "json_object" } });
  assert.equal(body.input.length, conversation.length);
  assert.equal(body.input[0].role, "system");
});
