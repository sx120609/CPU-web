import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { prisma } from "../src/prisma";
import { aiTransport } from "../src/services/aiTransport";
import { DEEPSEEK_ASR_URL, DEEPSEEK_CHAT_URL, DEEPSEEK_MODEL, DEEPSEEK_MODELS_URL } from "../src/services/deepSeek";
import {
  applyDeepSeekSettings, getStoredSiteConfig, isConfiguredDeepSeekService, isDeepSeekOnlyEnabled, setAiServiceDisabled, getSiteConfig, loadFeatures,
  resolveAiServiceCandidatesForScene, setAiReviewConfig, setDeepSeekOnlyEnabled,
} from "../src/services/siteSettings";
import { fetchAiModelCatalog } from "../src/services/aiModelCatalog";
import { sendAiJsonRequest, sendAiUpstreamRequest } from "../src/services/aiJsonApi";
import { transcribeDeepSeekWav } from "../src/services/audioTranscription";
import { generateCampusAssistantImage } from "../src/services/campusAssistantImage";
import { askCampusAssistant, buildSystemPrompt, streamCampusAssistant } from "../src/services/campusAssistant";
import { reviewTopicContent } from "../src/services/topicAiReview";
import { shouldRunImageReview } from "../src/services/imageModeration";
import { shouldRunVideoReview } from "../src/services/videoModeration";

import { resolveOwnChatRoute } from "../src/services/agentTask/chatRoute";
import { fetchRelayModels } from "../src/services/agentTask/keys";
import { getRelayCatalog } from "../src/services/agentTask/relayCatalog";
import { resolveAgentTaskRoute } from "../src/services/agentTask/service";
import { assistantModelOf, runWithAiRouteOverride } from "../src/services/aiRouteOverride";

const official = {
  id: "ds", name: "DeepSeek", provider: "deepseek", apiKey: "fixture-only",
  apiUrl: "https://api.deepseek.com/v1/chat/completions",
  assistantContextMaxMessages: 0, assistantContextMaxCharsPerMessage: 0,
};
const relay = { ...official, id: "relay", apiKey: "foreign-key", apiUrl: "https://api.deepseek.com.example/v1" };
const headers = { Authorization: "Bearer fixture-only" };

function mockSettings(t: TestContext, rows: Array<{ key: string; value: string }>) {
  // Prisma exposes delegate methods via a proxy without property descriptors.
  const raw = prisma.$queryRaw;
  prisma.$queryRaw = (async () => []) as unknown as typeof raw;
  t.after(() => { prisma.$queryRaw = raw; });
  const settings = prisma.siteSetting;
  const logs = prisma.aiReviewLog;
  const findMany = settings.findMany;
  const create = logs.create;
  const upsert = settings.upsert;
  const writes: string[] = [];
  settings.findMany = (async ({ where }: any) => rows.filter((row) => where.key.in.includes(row.key))) as typeof findMany;
  settings.upsert = (async ({ create, update }: any) => {
    writes.push(create.key);
    const row = rows.find((row) => row.key === create.key);
    if (row) Object.assign(row, update);
    else rows.push(create);
    return row || create;
  }) as typeof upsert;
  logs.create = (async () => null) as unknown as typeof create;
  t.after(() => { settings.findMany = findMany; settings.upsert = upsert; logs.create = create; });
  return writes;
}

const policyRow = { key: "forum.anonymous.policyVersion", value: "new-user-weekly-v2" };
const onRow = { key: "ai.deepSeekOnly", value: "on" };

async function enableForTest(t: TestContext) {
  mockSettings(t, [policyRow, { ...onRow }, { key: "ai.services", value: JSON.stringify([official]) }]);
  await loadFeatures();
}

test("the independent switch persists across reloads and restores the entire original config", async (t) => {
  const rows = [
    policyRow,
    { key: "ai.services", value: JSON.stringify([relay, official]) },
    { key: "assistant.serviceId", value: relay.id },
    { key: "assistant.model", value: "custom-main" },
    { key: "ai.review.model", value: "custom-review" },
    { key: "ai.serviceFallbacks", value: JSON.stringify({ assistant: [{ serviceId: "ds", model: "custom-backup" }] }) },
  ];
  const writes = mockSettings(t, rows);
  await loadFeatures();
  const before = getSiteConfig();
  assert.equal(before.assistantModel, "custom-main");
  assert.equal(before.aiServiceFallbacks.assistant[0].model, "custom-backup");
  assert.equal(isDeepSeekOnlyEnabled(), false);
  assert.equal(getStoredSiteConfig().aiServices.some(isConfiguredDeepSeekService), true);

  await setDeepSeekOnlyEnabled(true);
  assert.equal(getSiteConfig().assistantModel, DEEPSEEK_MODEL);
  assert.equal(getSiteConfig().aiReviewModel, DEEPSEEK_MODEL);
  assert.deepEqual(getStoredSiteConfig(), before);
  await assert.rejects(setAiServiceDisabled(official.id, true), /保留至少一个/);
  assert.match(buildSystemPrompt([], true, DEEPSEEK_MODEL), /deepseek-flash/);
  assert.doesNotMatch(buildSystemPrompt([], true, DEEPSEEK_MODEL), /generateImage|Qwen|GPT5/);
  await assert.rejects(generateCampusAssistantImage({ prompt: "test", providers: [] }), /暂停生成图片/);
  await assert.rejects(setAiReviewConfig({ aiServices: [relay] }), /保留至少一个/);
  await loadFeatures();
  assert.equal(getSiteConfig().assistantModel, DEEPSEEK_MODEL);
  await setDeepSeekOnlyEnabled(false);
  assert.deepEqual(getSiteConfig(), before);
  await loadFeatures();
  assert.deepEqual(getSiteConfig(), before);
  assert.deepEqual(writes, ["ai.deepSeekOnly", "ai.deepSeekOnly"]);
  assert.equal(rows.find((row) => row.key === onRow.key)?.value, "off");

  const network = t.mock.method(globalThis, "fetch", async () => Response.json({ choices: [] }));
  await sendAiUpstreamRequest({ endpoint: relay.apiUrl, apiKey: relay.apiKey, body: { model: "custom-main", messages: [{ role: "user", content: "test" }] } });
  assert.equal(network.mock.callCount(), 1);
  const [url, init] = network.mock.calls[0].arguments as unknown as [string, RequestInit];
  assert.equal(url, relay.apiUrl);
  assert.deepEqual(JSON.parse(String(init.body)), { model: "custom-main", messages: [{ role: "user", content: "test" }] });
});

test("both switch states report the active model and keep personal keys off the site route", async (t) => {
  const rows = [
    policyRow,
    { key: "ai.services", value: JSON.stringify([relay, official]) },
    { key: "ai.review.enabled", value: "on" },
    { key: "assistant.serviceId", value: relay.id },
    { key: "assistant.model", value: "custom-original-model" },
  ];
  mockSettings(t, rows);
  await loadFeatures();
  const network = t.mock.method(globalThis, "fetch", async () => { throw new Error("unexpected network"); });
  const identity = () => askCampusAssistant({
    message: "你是什么模型？", history: [],
    context: { loggedIn: true, forumAccessEnabled: false, features: {} as any },
  });
  assert.match((await identity()).answer, /custom-original-model/);
  await setDeepSeekOnlyEnabled(true);
  assert.match((await identity()).answer, /deepseek-flash/);
  const task = resolveAgentTaskRoute({ serviceId: relay.id, model: "custom-task" });
  assert.equal(task?.model, DEEPSEEK_MODEL);
  assert.equal(task?.providers.length, 1);
  assert.equal(task?.providers[0].apiKey, official.apiKey);
  await assert.rejects(resolveOwnChatRoute({ userId: 42, isAdmin: true }), /暂停个人密钥/);
  await assert.rejects(fetchRelayModels({ baseUrl: relay.apiUrl } as any, relay.apiKey), /暂停个人密钥/);
  assert.equal(await getRelayCatalog({ baseUrl: relay.apiUrl }), null);
  await runWithAiRouteOverride({ providers: [relay], model: "own-model", failures: [] }, async () => {
    assert.equal(assistantModelOf(getSiteConfig()), DEEPSEEK_MODEL);
    assert.equal(resolveAiServiceCandidatesForScene(getSiteConfig(), "assistant")[0].apiKey, official.apiKey);
    await setDeepSeekOnlyEnabled(false);
    assert.equal(assistantModelOf(getSiteConfig()), "own-model");
  });
  assert.match((await identity()).answer, /custom-original-model/);
  assert.equal(resolveAgentTaskRoute({ serviceId: relay.id, model: "custom-task" })?.model, "custom-task");
  assert.equal(network.mock.callCount(), 0);
});

test("saving moderation changes while enabled never persists the projected model or loses backups", async (t) => {
  const rows = [
    policyRow, { ...onRow },
    { key: "ai.services", value: JSON.stringify([relay, official]) },
    { key: "ai.review.serviceId", value: relay.id },
    { key: "ai.review.model", value: "original-review" },
    { key: "ai.review.fallbackModels", value: "backup-review" },
    { key: "ai.serviceFallbacks", value: JSON.stringify({ "text-review": [{ serviceId: "ds", model: "backup-route" }] }) },
  ];
  const writes = mockSettings(t, rows);
  const transaction = prisma.$transaction;
  prisma.$transaction = (async (items: any[]) => Promise.all(items)) as typeof prisma.$transaction;
  t.after(() => { prisma.$transaction = transaction; });
  await loadFeatures();
  const admin = getStoredSiteConfig();
  assert.equal(admin.aiReviewFallbackModels, "backup-review");
  assert.equal(admin.aiReviewApiKey, relay.apiKey);
  assert.equal(getSiteConfig().aiReviewApiKey, official.apiKey);
  await setAiReviewConfig({ ...admin, aiReviewThreshold: 63 });
  assert.ok(!writes.includes(onRow.key));
  await loadFeatures();
  assert.equal(getSiteConfig().aiReviewThreshold, 63);
  assert.equal(getSiteConfig().aiReviewModel, DEEPSEEK_MODEL);
  assert.equal(getSiteConfig().aiReviewFallbackModels, "");
  assert.equal(getStoredSiteConfig().aiReviewModel, "original-review");
  await setDeepSeekOnlyEnabled(false);
  const restored = getSiteConfig();
  assert.equal(restored.aiReviewModel, "original-review");
  assert.equal(restored.aiReviewThreshold, 63);
  assert.equal(restored.aiReviewFallbackModels, "backup-review");
  assert.deepEqual(restored.aiServices, admin.aiServices);
  assert.deepEqual(restored.aiServiceFallbacks, admin.aiServiceFallbacks);
  assert.deepEqual(restored.learningAssistantTiers, admin.learningAssistantTiers);
  await setDeepSeekOnlyEnabled(true);
  await setDeepSeekOnlyEnabled(false);
  assert.deepEqual(getSiteConfig(), restored);
});

test("a missing official credential or failed write cannot change the live mode", async (t) => {
  const rows = [policyRow, { key: "ai.services", value: JSON.stringify([relay, { ...official, disabled: true }]) }];
  const writes = mockSettings(t, rows);
  await loadFeatures();
  assert.equal(getStoredSiteConfig().aiServices.some(isConfiguredDeepSeekService), false);
  await assert.rejects(setDeepSeekOnlyEnabled(true), /API Key/);
  assert.deepEqual(writes, []);
  rows[1].value = JSON.stringify([official]);
  await loadFeatures();
  prisma.siteSetting.upsert = (async () => { throw new Error("write failed"); }) as typeof prisma.siteSetting.upsert;
  await assert.rejects(setDeepSeekOnlyEnabled(true), /write failed/);
  assert.equal(isDeepSeekOnlyEnabled(), false);
});

test("legacy providers, tier overrides and backups cannot change the effective model", () => {
  const config = getSiteConfig();
  config.aiServices = [relay, official];
  config.assistantServiceId = "relay";
  config.assistantModel = config.imageReviewModel = config.learningAssistantTiers.max.model = "legacy";
  config.smartPostFallbackModels = "legacy";
  config.aiServiceFallbacks.assistant = [{ serviceId: "relay", model: "legacy" }];
  const effective = applyDeepSeekSettings(config);
  for (const scene of Object.keys(effective.aiServiceFallbacks) as Array<keyof typeof effective.aiServiceFallbacks>) {
    const candidates = resolveAiServiceCandidatesForScene(effective, scene);
    assert.equal(candidates.length, 1, scene);
    assert.equal(candidates[0].apiUrl, DEEPSEEK_CHAT_URL);
    assert.equal(candidates[0].apiKey, official.apiKey);
  }
  for (const [key, value] of Object.entries(effective)) {
    if (key.endsWith("Model")) assert.equal(value, DEEPSEEK_MODEL, key);
    if (key.endsWith("FallbackModels")) assert.equal(value, "", key);
  }
  assert.ok(Object.values(effective.learningAssistantTiers).every((t) => t.model === DEEPSEEK_MODEL));
  assert.doesNotMatch(JSON.stringify(effective), /foreign-key|legacy/);
});

test("foreign credentials are never repurposed and enabled reviews stay enabled without a key", async (t) => {
  const rows = [
    policyRow, { ...onRow },
    { key: "ai.services", value: JSON.stringify([relay, { ...official, provider: "openai", apiKey: "foreign-key" }]) },
    { key: "ai.imageReview.enabled", value: "on" },
    { key: "ai.videoReview.enabled", value: "on" },
  ];
  mockSettings(t, rows);
  await loadFeatures();
  const config = getSiteConfig();
  assert.equal(config.aiReviewApiKey, "");
  assert.doesNotMatch(JSON.stringify(config), /foreign-key/);
  assert.ok(shouldRunImageReview());
  assert.ok(shouldRunVideoReview());
});

test("the outbound boundary rejects foreign URLs, unapproved models, redirects via URL, and missing keys", async (t) => {
  await enableForTest(t);
  const network = t.mock.method(globalThis, "fetch", async () => { throw new Error("unexpected network"); });
  const request = (endpoint: string, model = DEEPSEEK_MODEL, apiKey = official.apiKey) =>
    sendAiUpstreamRequest({ endpoint, apiKey, body: { model, messages: [{ role: "user", content: "test" }] } });
  for (const url of [relay.apiUrl, "https://api.deepseek.com@other.example/chat/completions",
    "http://api.deepseek.com/chat/completions", DEEPSEEK_CHAT_URL + "?redirect=external"]) {
    await assert.rejects(request(url), /DeepSeek 官方接口/);
    await assert.rejects(fetchAiModelCatalog({ ...official, apiUrl: url }));
  }
  await assert.rejects(request(DEEPSEEK_CHAT_URL, "gpt-image-2.5"), /DeepSeek Flash/);
  await assert.rejects(request(DEEPSEEK_CHAT_URL, DEEPSEEK_MODEL, ""), /API Key/);
  await assert.rejects(aiTransport.fetch(DEEPSEEK_CHAT_URL, {
    method: "POST", headers, body: JSON.stringify({ model: DEEPSEEK_MODEL, safety_check: { level: "low" } }),
  }), /安全检查/);
  assert.equal(network.mock.callCount(), 0);
});

test("official chat, model list and ASR use their own request formats and disallow redirects", async (t) => {
  await enableForTest(t);
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push(url);
    assert.equal(init.redirect, "error");
    assert.equal(new Headers(init.headers).get("authorization"), headers.Authorization);
    if (url === DEEPSEEK_MODELS_URL) return Response.json({ data: [{ id: DEEPSEEK_MODEL }] });
    if (url === DEEPSEEK_ASR_URL) {
      assert.ok(init.body instanceof FormData);
      assert.deepEqual([...init.body.keys()], ["file"]);
      return Response.json({ text: "语音测试" });
    }
    const body = JSON.parse(String(init.body));
    assert.equal(body.model, "deepseek-flash");
    assert.equal(body.safety_check.level, "high");
    assert.equal(body.stream, undefined);
    assert.equal(body.stream_options, undefined);
    assert.equal(body.prompt_cache_key, undefined);
    assert.equal(body.web_search_options, undefined);
    assert.deepEqual(body.tools, [{ type: "deepseek_web_search" }, { type: "deepseek_read_url" }]);
    assert.equal(body.messages[0].content[1].type, "image_url");
    return Response.json({ choices: [{ message: { content: "{}" }, finish_reason: "stop" }] });
  });
  const result = await sendAiJsonRequest({
    endpoint: DEEPSEEK_CHAT_URL, apiKey: official.apiKey, model: DEEPSEEK_MODEL, webSearch: true,
    stream: true, includeUsage: true, promptCacheKey: "test-cache", messages: [{ role: "user", content: [
      { type: "text", text: "请识别图片，用 JSON 返回" },
      { type: "image_url", image_url: { url: "data:image/png;base64,AA==" } },
    ] }],
  });
  assert.ok(result.response.ok);
  assert.deepEqual((await fetchAiModelCatalog(official)).models, [DEEPSEEK_MODEL]);
  assert.equal(await transcribeDeepSeekWav(Buffer.from("fixture"), official.apiKey), "语音测试");
  assert.deepEqual(calls, [DEEPSEEK_CHAT_URL, DEEPSEEK_MODELS_URL, DEEPSEEK_ASR_URL]);
});

test("both refusal formats suppress output, do not retry another model and keep forum content blocked", async (t) => {
  mockSettings(t, [
    policyRow, { ...onRow },
    { key: "ai.services", value: JSON.stringify([official]) },
    { key: "ai.review.enabled", value: "on" },
  ]);
  await loadFeatures();
  let inputBlocked = true;
  const network = t.mock.method(globalThis, "fetch", async () => inputBlocked
    ? new Response("Content Exists Risk", { status: 400 })
    : Response.json({ choices: [{ finish_reason: "content_filter", message: { content: '{"answer":"不能显示"}' } }] }));
  const review = await reviewTopicContent({ title: "论坛测试", content: "普通内容" });
  assert.equal(review.status, "blocked_ai");
  assert.equal(JSON.parse(review.detail).contentFilter, true);
  inputBlocked = false;
  const deltas: string[] = [];
  const result = await streamCampusAssistant({
    message: "测试回复", history: [], context: { loggedIn: true, forumAccessEnabled: false, features: {} as any },
  }, (delta) => { deltas.push(delta); });
  assert.match(result.answer, /安全检查/);
  assert.doesNotMatch(deltas.join(""), /不能显示/);
  assert.equal(network.mock.callCount(), 2);
});
