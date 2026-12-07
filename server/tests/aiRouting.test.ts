import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../src/prisma";
import { buildAiRoutingPatch, buildAiRoutingState } from "../src/services/aiRouting";
import { shouldFallbackToNextProvider } from "../src/services/modelFallback";
import {
  AI_SERVICE_SCENES,
  applyAiServiceAvailability,
  emptyAiServiceFallbacks,
  getSiteConfig,
  getStoredSiteConfig,
  loadFeatures,
  resolveAiServiceCandidatesForScene,
  type AiServiceConfig,
  type SiteConfig,
} from "../src/services/siteSettings";

function service(id: string, disabled = false): AiServiceConfig {
  return {
    id,
    name: id.toUpperCase(),
    provider: "openai",
    apiUrl: `https://${id}.example.com/v1/chat/completions`,
    apiKey: `key-${id}`,
    ...(disabled ? { disabled: true } : {}),
  };
}

/** 三个服务：所有场景主用 a；文字审核回退到 b（换模型）再到 c，拾间 AI 回退到 b（沿用主模型名）。 */
function config(disabledIds: string[] = []): SiteConfig {
  const services = ["a", "b", "c"].map((id) => service(id, disabledIds.includes(id)));
  const tier = { reasoningEffort: "low", pointMultiplier: 1, freeInUnlimited: true } as const;
  return {
    aiServices: services,
    aiServiceFallbacks: {
      ...emptyAiServiceFallbacks(),
      assistant: [{ serviceId: "b", model: "" }],
      "learning-assistant": [{ serviceId: "c", model: "c-learn" }],
      "text-review": [{ serviceId: "b", model: "b-text" }, { serviceId: "c", model: "c-text" }],
    },
    assistantServiceId: "a",
    learningAssistantServiceId: "a",
    smartPostServiceId: "a",
    songReviewServiceId: "a",
    aiReviewServiceId: "a",
    imageReviewServiceId: "a",
    videoReviewServiceId: "a",
    assistantModel: "a-chat",
    learningAssistantModel: "a-low",
    learningAssistantTiers: {
      low: { ...tier, model: "a-low" },
      high: { ...tier, model: "a-high" },
      max: { ...tier, model: "a-max" },
    },
    smartPostModel: "a-post",
    smartPostFallbackModels: "",
    songReviewModel: "a-song",
    songReviewFallbackModels: "",
    aiReviewEnabled: true,
    aiReviewProvider: "openai",
    aiReviewApiUrl: services[0].apiUrl,
    aiReviewApiKey: services[0].apiKey,
    aiReviewModel: "a-text",
    aiReviewFallbackModels: "a-text-mini",
    imageReviewModel: "a-image",
    imageReviewFallbackModels: "",
    videoReviewModel: "a-video",
    videoReviewFallbackModels: "",
  } as unknown as SiteConfig;
}

test("没有停用的服务时配置原样返回", () => {
  const stored = config();
  assert.deepEqual(applyAiServiceAvailability(config()), stored);
});

test("主服务停用后由线路里的下一个服务连同它的模型顶上", () => {
  const effective = applyAiServiceAvailability(config(["a"]));
  assert.equal(effective.aiReviewServiceId, "b");
  assert.equal(effective.aiReviewApiUrl, "https://b.example.com/v1/chat/completions");
  assert.equal(effective.aiReviewApiKey, "key-b");
  assert.equal(effective.aiReviewModel, "b-text");
  assert.equal(effective.aiReviewFallbackModels, "", "原主服务的备选模型不带到新服务上");
  assert.deepEqual(effective.aiServiceFallbacks["text-review"], [{ serviceId: "c", model: "c-text" }]);

  const candidates = resolveAiServiceCandidatesForScene(effective, "text-review");
  assert.deepEqual(candidates.map((candidate) => candidate.serviceId), ["b", "c"]);
});

test("回退环没写模型时顶上来仍沿用主模型名", () => {
  const effective = applyAiServiceAvailability(config(["a"]));
  assert.equal(effective.assistantServiceId, "b");
  assert.equal(effective.assistantModel, "a-chat");
});

test("网课解题顶上来的服务对三个档位都用它的模型", () => {
  const effective = applyAiServiceAvailability(config(["a"]));
  assert.equal(effective.learningAssistantServiceId, "c");
  assert.deepEqual(
    Object.values(effective.learningAssistantTiers).map((tier) => tier.model),
    ["c-learn", "c-learn", "c-learn"],
  );
});

test("线路上的服务全部停用时不再给出可用的地址和密钥", () => {
  const effective = applyAiServiceAvailability(config(["a"]));
  assert.equal(effective.imageReviewServiceId, "a");
  assert.equal(effective.imageReviewApiUrl, "");
  assert.equal(effective.imageReviewApiKey, "");
  const [only, ...rest] = resolveAiServiceCandidatesForScene(effective, "image-review");
  assert.equal(rest.length, 0);
  assert.equal(only.apiUrl, "");
  assert.equal(only.apiKey, "");
});

test("只停用回退服务时主线路不变，回退里去掉它", () => {
  const effective = applyAiServiceAvailability(config(["b"]));
  assert.equal(effective.aiReviewServiceId, "a");
  assert.equal(effective.aiReviewModel, "a-text");
  assert.equal(effective.aiReviewFallbackModels, "a-text-mini");
  assert.deepEqual(effective.aiServiceFallbacks["text-review"], [{ serviceId: "c", model: "c-text" }]);
  assert.deepEqual(effective.aiServiceFallbacks.assistant, []);
});

test("直接按存储的配置取候选服务时同样跳过停用的服务", () => {
  const candidates = resolveAiServiceCandidatesForScene(config(["a"]), "text-review");
  assert.deepEqual(
    candidates.map((candidate) => [candidate.serviceId, candidate.model]),
    [["b", "b-text"], ["c", "c-text"]],
  );
});

test("线路状态把主服务、主模型和回退拼成一条链", () => {
  const state = buildAiRoutingState(config());
  const text = state.scenes.find((scene) => scene.scene === "text-review")!;
  assert.deepEqual(text.chain, [
    { serviceId: "a", model: "a-text" },
    { serviceId: "b", model: "b-text" },
    { serviceId: "c", model: "c-text" },
  ]);
  const learning = state.scenes.find((scene) => scene.scene === "learning-assistant")!;
  assert.deepEqual(learning.tierModels, { low: "a-low", high: "a-high", max: "a-max" });
});

test("线路保存换算回各场景的字段，原样保存不改变配置", () => {
  const stored = config();
  const state = buildAiRoutingState(stored);
  const scenes = Object.fromEntries(state.scenes.map((scene) => [scene.scene, scene]));
  const { patch, assistantModel, learningTiers } = buildAiRoutingPatch(stored, { services: state.services, scenes });
  assert.equal(patch.aiReviewServiceId, "a");
  assert.equal(patch.aiReviewModel, "a-text");
  assert.equal(assistantModel, "a-chat");
  assert.deepEqual(patch.aiServiceFallbacks, stored.aiServiceFallbacks);
  assert.deepEqual(learningTiers, stored.learningAssistantTiers);
});

test("把回退环提到最前就是换主服务", () => {
  const stored = config();
  const state = buildAiRoutingState(stored);
  const scenes = Object.fromEntries(state.scenes.map((scene) => [scene.scene, scene]));
  scenes["text-review"] = {
    ...scenes["text-review"],
    chain: [
      { serviceId: "c", model: "c-text" },
      { serviceId: "a", model: "a-text" },
    ],
  };
  const { patch } = buildAiRoutingPatch(stored, { services: state.services, scenes });
  assert.equal(patch.aiReviewServiceId, "c");
  assert.equal(patch.aiReviewModel, "c-text");
  assert.deepEqual(patch.aiServiceFallbacks?.["text-review"], [{ serviceId: "a", model: "a-text" }]);
});

test("线路保存拒绝缺模型、重复服务和不存在的服务", () => {
  const stored = config();
  const state = buildAiRoutingState(stored);
  const withTextChain = (chain: Array<{ serviceId: string; model: string }>) => {
    const scenes = Object.fromEntries(state.scenes.map((scene) => [scene.scene, scene]));
    scenes["text-review"] = { ...scenes["text-review"], chain };
    return { services: state.services, scenes };
  };
  assert.throws(() => buildAiRoutingPatch(stored, withTextChain([{ serviceId: "a", model: " " }])), /缺少模型/);
  assert.throws(() => buildAiRoutingPatch(stored, withTextChain([
    { serviceId: "a", model: "m" },
    { serviceId: "a", model: "n" },
  ])), /出现了两次/);
  assert.throws(() => buildAiRoutingPatch(stored, withTextChain([{ serviceId: "gone", model: "m" }])), /不存在的服务/);
});

test("密钥失效和欠费也换下一个服务，请求本身的问题不换", () => {
  assert.equal(shouldFallbackToNextProvider(401, "Incorrect API key provided"), true);
  assert.equal(shouldFallbackToNextProvider(402, ""), true);
  assert.equal(shouldFallbackToNextProvider(403, "Insufficient Balance"), true);
  assert.equal(shouldFallbackToNextProvider(400, "invalid image input"), false);
  assert.equal(shouldFallbackToNextProvider(403, "content policy"), false);
});

test("库里还留着已下线的 QQ 群广告场景时照常加载，其余场景的线路不变", async () => {
  const siteSetting = prisma.siteSetting;
  const originalFindMany = siteSetting.findMany;
  const originalUpdate = siteSetting.update;
  const [a, b, c] = ["a", "b", "c"].map((id) => service(id));
  const retiredService = {
    id: "qq-group-ad",
    name: "QQ群广告服务",
    provider: "ollama",
    apiUrl: "http://ollama.internal:11434",
    apiKey: "",
  };
  const fallbacks = {
    assistant: [{ serviceId: "b", model: "" }],
    "learning-assistant": [{ serviceId: "c", model: "c-learn" }],
    "smart-post": [],
    "text-review": [{ serviceId: "b", model: "b-text" }, { serviceId: "c", model: "c-text" }],
    "song-review": [],
    "image-review": [{ serviceId: "c", model: "c-image" }],
    "video-review": [],
  };
  const current: Record<string, string> = {
    "forum.anonymous.policyVersion": "new-user-weekly-v2",
    "ai.services": JSON.stringify([a, b, c]),
    "ai.serviceFallbacks": JSON.stringify(fallbacks),
    "assistant.serviceId": "a",
    "assistant.learningServiceId": "a",
    "assistant.model": "a-chat",
    "assistant.learningModel": "a-learn",
    "ai.smartPost.serviceId": "b",
    "ai.smartPost.model": "b-post",
    "ai.songReview.config": JSON.stringify({ enabled: true, serviceId: "c", model: "c-song", fallbackModels: "", rules: "只收中文歌" }),
    "ai.review.serviceId": "a",
    "ai.review.enabled": "on",
    "ai.review.model": "a-text",
    "ai.review.threshold": "30",
    "ai.imageReview.serviceId": "b",
    "ai.imageReview.enabled": "on",
    "ai.imageReview.model": "b-image",
    "ai.imageReview.threshold": "40",
    "ai.videoReview.serviceId": "c",
    "ai.videoReview.model": "c-video",
  };
  // 下线前的库：服务列表和回退里都有这个场景，另有它的全部独立设置行。
  const withRetiredScene: Record<string, string> = {
    ...current,
    "ai.services": JSON.stringify([a, retiredService, b, c]),
    "ai.serviceFallbacks": JSON.stringify({ ...fallbacks, "qq-group-ad": [{ serviceId: "b", model: "b-ad" }] }),
    "ai.qqGroupAdReview.serviceId": "qq-group-ad",
    "ai.qqGroupAdReview.enabled": "on",
    "ai.qqGroupAdReview.provider": "ollama",
    "ai.qqGroupAdReview.apiUrl": "http://ollama.internal:11434",
    "ai.qqGroupAdReview.model": "qwen3:8b",
    "ai.qqGroupAdReview.fallbackModels": "qwen3:4b",
    "ai.qqGroupAdReview.apiKey": "",
    "ai.qqGroupAdReview.peak.enabled": "on",
    "ai.qqGroupAdReview.peak.start": "00:30",
    "ai.qqGroupAdReview.peak.end": "08:30",
    "ai.qqGroupAdReview.peak.serviceId": "b",
    "ai.qqGroupAdReview.peak.model": "b-peak",
    "ai.qqGroupAdReview.systemPrompt": "旧的广告过滤提示词",
    "ai.qqGroupAdReview.userPrompt": "消息内容：{{content}}",
    "ai.qqGroupAdReview.threshold": "70",
  };
  let requestedKeys: string[] = [];
  const writes: unknown[] = [];
  // 不按请求的键过滤，原样把所有行交给加载逻辑：既看它不再去取这些行，也看取到了不会出错。
  const load = async (stored: Record<string, string>) => {
    siteSetting.findMany = (async (args: { where?: { key?: { in?: string[] } } }) => {
      requestedKeys = args.where?.key?.in ?? [];
      return Object.entries(stored).map(([key, value]) => ({ key, value }));
    }) as typeof siteSetting.findMany;
    await loadFeatures();
  };
  const routes = () => Object.fromEntries(AI_SERVICE_SCENES.map((scene) => [
    scene,
    resolveAiServiceCandidatesForScene(getSiteConfig(), scene).map((candidate) => [candidate.serviceId, candidate.model ?? ""]),
  ]));

  try {
    siteSetting.update = (async (args: unknown) => {
      writes.push(args);
      return {};
    }) as unknown as typeof siteSetting.update;

    await load(current);
    const expectedConfig = getStoredSiteConfig();
    const expectedRoutes = routes();
    assert.deepEqual(expectedRoutes, {
      assistant: [["a", ""], ["b", ""]],
      "learning-assistant": [["a", ""], ["c", "c-learn"]],
      "smart-post": [["b", ""]],
      "text-review": [["a", ""], ["b", "b-text"], ["c", "c-text"]],
      "song-review": [["c", ""]],
      "image-review": [["b", ""], ["c", "c-image"]],
      "video-review": [["c", ""]],
    });

    await load(withRetiredScene);
    const stored = getStoredSiteConfig();
    assert.deepEqual(requestedKeys.filter((key) => key.startsWith("ai.qqGroupAdReview.")), []);
    assert.deepEqual(stored.aiServices.map((item) => item.id), ["a", "b", "c"]);
    assert.deepEqual(Object.keys(stored.aiServiceFallbacks).sort(), [...AI_SERVICE_SCENES].sort());
    assert.deepEqual(Object.keys(stored).filter((key) => /qqGroupAd/i.test(key)), []);
    assert.deepEqual(routes(), expectedRoutes);
    assert.deepEqual(stored, expectedConfig, "其余场景的服务、模型、开关和阈值都和没有这些旧数据时一样");
    assert.equal(stored.aiReviewModel, "a-text");
    assert.equal(stored.aiReviewThreshold, 30);
    assert.equal(stored.imageReviewModel, "b-image");
    assert.equal(stored.imageReviewThreshold, 40);
    assert.equal(stored.songReviewModel, "c-song");
    assert.equal(stored.smartPostModel, "b-post");
    assert.equal(stored.videoReviewModel, "c-video");
    assert.equal(stored.assistantModel, "a-chat");

    // 旧服务被别的场景接着用时不能去掉，否则那个场景会被改到别的服务上。
    await load({ ...withRetiredScene, "ai.imageReview.serviceId": "qq-group-ad" });
    const reused = getStoredSiteConfig();
    assert.deepEqual(reused.aiServices.map((item) => item.id), ["a", "qq-group-ad", "b", "c"]);
    assert.equal(reused.imageReviewServiceId, "qq-group-ad");
    assert.equal(reused.imageReviewApiUrl, "http://ollama.internal:11434");
    assert.deepEqual(routes(), { ...expectedRoutes, "image-review": [["qq-group-ad", ""], ["c", "c-image"]] });

    assert.deepEqual(writes, [], "加载旧数据时不改写数据库");
  } finally {
    siteSetting.findMany = originalFindMany;
    siteSetting.update = originalUpdate;
  }
});
