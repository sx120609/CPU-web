import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { z } from "zod";
import { createAiMeter } from "../src/services/aiCost";
import { toAnthropicMessagesBody } from "../src/services/aiJsonApi";
import { AgentTaskModelError, classifyUpstreamError, formatTokens, planTokenRound, taskTokensUsed } from "../src/services/agentTask/billing";
import { DEFAULT_AGENT_TASK_CONFIG, agentTaskAllowedFor, agentTaskConfigSchema, type AgentTaskConfig } from "../src/services/agentTask/config";
import { extractDocumentText } from "../src/services/agentTask/docText";
import {
  AGENT_TASK_STOP_REASON,
  buildAgentTaskSystemPrompt,
  collectAgentTaskNotes,
  compactAgentTaskMessages,
  parseAgentTaskContext,
  parseAgentTaskPlan,
  parseAgentTaskReply,
  runAgentTask,
  type AgentTaskDeps,
  type AgentTaskMessage,
  type AgentTaskRecord,
  type AgentTaskStepRecord,
} from "../src/services/agentTask/engine";
import {
  arrangeRelayModels,
  isChatModelId,
  normalizeRelayKey,
  isAutoPickedModel,
  isLegacyDefaultModel,
  preferredDeepSeekFlash,
  pickDefaultRelayModel,
  preferredGptModel,
  relayEndpointFor,
  relayKeyHint,
} from "../src/services/agentTask/keys";
import { describeSchedule, nextScheduleRun, parseScheduleWeekdays } from "../src/services/agentTask/scheduleTime";
import { ALL_AGENT_TASK_TOOLS, FULL_ACCESS_TOOL_NAMES, NODE_TASK_TOOLS, type AgentTaskTool } from "../src/services/agentTask/tools";
import {
  attachPersonalNode,
  getPersonalNodeState,
  handlePersonalNodeResult,
  onPersonalNodeChange,
  requestPersonalNode,
  resetPersonalNodesForTests,
  waitForPersonalNode,
} from "../src/services/personalNode/hub";
import { PersonalNodeError, PersonalNodeErrorCode, type PersonalNodeHello } from "../src/services/personalNode/protocol";
import { checkNodeBrowserUrl, isPrivateHostname } from "../src/services/personalNode/urlPolicy";
import { checkDeploymentDrain, deploymentDraining, onDeploymentDrain, resetDeploymentDrainForTests } from "../src/utils/deploymentDrain";

// ---------- 按 token 计量 ----------

const config: AgentTaskConfig = { ...DEFAULT_AGENT_TASK_CONFIG };

test("用量就是输入加输出的 token；不设上限时一直能跑", () => {
  assert.equal(taskTokensUsed({ inputTokens: 12_000.4, outputTokens: 800 }), 12_800);
  assert.equal(planTokenRound({ usedTokens: 0, tokenLimit: 0 }), "run");
  assert.equal(planTokenRound({ usedTokens: 900_000_000, tokenLimit: 0, lastRoundTokens: 500_000 }), "run");
});

test("快到上限时只许收尾：留两轮的量，至少留 5%，最多留一半；用完就停", () => {
  assert.equal(planTokenRound({ usedTokens: 0, tokenLimit: 1_000_000 }), "run");
  // 没有上一轮可参考：留 5%
  assert.equal(planTokenRound({ usedTokens: 940_000, tokenLimit: 1_000_000 }), "run");
  assert.equal(planTokenRound({ usedTokens: 950_000, tokenLimit: 1_000_000 }), "final");
  // 上一轮用了 8 万：留 16 万
  assert.equal(planTokenRound({ usedTokens: 830_000, tokenLimit: 1_000_000, lastRoundTokens: 80_000 }), "run");
  assert.equal(planTokenRound({ usedTokens: 850_000, tokenLimit: 1_000_000, lastRoundTokens: 80_000 }), "final");
  // 一轮就很大：最多留一半，前一半照常干活
  assert.equal(planTokenRound({ usedTokens: 100_000, tokenLimit: 1_000_000, lastRoundTokens: 400_000 }), "run");
  assert.equal(planTokenRound({ usedTokens: 500_000, tokenLimit: 1_000_000, lastRoundTokens: 400_000 }), "final");
  assert.equal(planTokenRound({ usedTokens: 1_000_000, tokenLimit: 1_000_000 }), "exhausted");
  assert.equal(planTokenRound({ usedTokens: 1_200_000, tokenLimit: 1_000_000 }), "exhausted");
});

test("中转站报的错分得清：余额不够、密钥不对、模型用不了、别的", () => {
  assert.equal(classifyUpstreamError(401, '{"error":{"message":"Invalid token (request id: 2026)","type":"new_api_error"}}'), "auth");
  assert.equal(classifyUpstreamError(401, '{"error":{"message":"无效的令牌","type":"new_api_error"}}'), "auth");
  assert.equal(classifyUpstreamError(403, '{"error":{"message":"该令牌已过期","type":"new_api_error"}}'), "auth");
  // 额度用完有的也回 401 / 403，按内容认
  assert.equal(classifyUpstreamError(403, '{"error":{"message":"用户额度不足, 剩余额度: ＄0.000000","type":"new_api_error"}}'), "balance");
  assert.equal(classifyUpstreamError(401, '{"error":{"message":"该令牌额度已用尽","type":"new_api_error"}}'), "balance");
  assert.equal(classifyUpstreamError(403, '{"error":{"message":"token quota is not enough","code":"pre_consume_token_quota_failed"}}'), "balance");
  assert.equal(classifyUpstreamError(429, '{"error":{"code":"insufficient_user_quota","message":"预扣费额度失败"}}'), "balance");
  assert.equal(classifyUpstreamError(402, ""), "balance");
  assert.equal(classifyUpstreamError(503, '{"error":{"message":"当前分组 default 下对于模型 claude-opus-5-5 无可用渠道","type":"new_api_error"}}'), "model");
  assert.equal(classifyUpstreamError(403, '{"error":{"message":"该令牌无权访问模型 gpt-6-sol"}}'), "model");
  assert.equal(classifyUpstreamError(404, '{"error":{"code":"model_not_found","message":"The model `x` does not exist"}}'), "model");
  assert.equal(classifyUpstreamError(502, "Bad Gateway"), "other");
  assert.equal(classifyUpstreamError(429, '{"error":{"message":"rate limit exceeded"}}'), "other");
});

test("token 数写成人看的样子", () => {
  assert.equal(formatTokens(8_600), "8600");
  assert.equal(formatTokens(12_400), "1.2 万");
  assert.equal(formatTokens(1_000_000), "100 万");
  assert.equal(formatTokens(3_560_000), "356 万");
});

test("用用户自己的密钥调用：本站只记 token，不记成本", () => {
  assert.equal(createAiMeter(false, true).external, true);
  assert.equal(createAiMeter().external, undefined);
});

// ---------- 中转站密钥和模型 ----------

test("密钥：去掉 Bearer 前缀和首尾空白，太短或带空格的不收；只露首尾几位", () => {
  assert.equal(normalizeRelayKey("  Bearer sk-abcdefghijklmnopqrstuvwxyz  "), "sk-abcdefghijklmnopqrstuvwxyz");
  assert.throws(() => normalizeRelayKey("sk-short"));
  assert.throws(() => normalizeRelayKey("sk-abcdefgh ijklmnopqrstuvwxyz"));
  assert.throws(() => normalizeRelayKey("密钥密钥密钥密钥密钥密钥密钥密钥密钥"));
  assert.equal(relayKeyHint("sk-abcdefghijklmnopqrstuvwxyz"), "sk-ab…wxyz");
});

test("Claude 走 Messages 接口，OpenAI 系走 Responses，别的走 Chat Completions；地址末尾的斜杠不碍事", () => {
  assert.equal(relayEndpointFor({ baseUrl: "https://api.mugua.link" }, "claude-opus-5-5"), "https://api.mugua.link/v1/messages");
  assert.equal(relayEndpointFor({ baseUrl: "https://api.mugua.link/" }, "gpt-6-sol"), "https://api.mugua.link/v1/responses");
  assert.equal(relayEndpointFor({ baseUrl: "https://api.mugua.link" }, "deepseek-v4-pro"), "https://api.mugua.link/v1/chat/completions");
});

test("模型列表：生图、向量、语音的不给选；后台推荐的排前面，可以只许推荐的", () => {
  assert.equal(isChatModelId("claude-sonnet-5-5"), true);
  assert.equal(isChatModelId("gpt-image-2"), false);
  assert.equal(isChatModelId("text-embedding-3-large"), false);
  assert.equal(isChatModelId("tts-1"), false);
  const available = ["gpt-image-2", "glm-5.4", "claude-sonnet-5-5", "deepseek-v4-pro", "claude-sonnet-5-5"];
  assert.deepEqual(arrangeRelayModels(available, { models: ["deepseek-v4-pro", "not-there"], restrictModels: false }), ["deepseek-v4-pro", "claude-sonnet-5-5", "glm-5.4"]);
  assert.deepEqual(arrangeRelayModels(available, { models: ["deepseek-v4-pro", "not-there"], restrictModels: true }), ["deepseek-v4-pro"]);
  assert.deepEqual(arrangeRelayModels(available, { models: [], restrictModels: false }), ["claude-sonnet-5-5", "deepseek-v4-pro", "glm-5.4"]);
  const models = ["a", "b", "c"];
  assert.equal(pickDefaultRelayModel(models, { defaultModel: "b" }, "c"), "c");
  assert.equal(pickDefaultRelayModel(models, { defaultModel: "b" }, "gone"), "b");
  assert.equal(pickDefaultRelayModel(models, { defaultModel: "gone" }), "a");
  assert.equal(pickDefaultRelayModel([], { defaultModel: "b" }), "");
});

test("没选过模型的默认用 GPT：最新一代里标价最低的档位；用不了 GPT 才用第一个", () => {
  const price = (input: number) => ({ endpoints: ["openai"], groups: [], price: { input, output: input * 5, cacheRead: null, perRequest: null, varies: false } });
  const catalog = { models: new Map([["gpt-6.2-sol", price(2)], ["gpt-6.2-astra", price(8)], ["gpt-6.1-terra", price(1)], ["gpt-6-sol", price(2)]]) } as never;
  const models = ["claude-fable-5", "claude-sonnet-5-5", "gpt-6-sol", "gpt-6.1-terra", "gpt-6.2-astra", "gpt-6.2-sol"];
  assert.equal(preferredGptModel(models, catalog), "gpt-6.2-sol");
  assert.equal(preferredGptModel(models), "gpt-6.2-astra", "没有价目时按名字");
  assert.equal(preferredGptModel(["gpt-10-sol", "gpt-9.5-sol"]), "gpt-10-sol", "版本号按数字比");
  assert.equal(preferredGptModel(["claude-fable-5", "gpt-image-2.6", "gptx-1", "chatgpt-4"]), "");
  assert.equal(pickDefaultRelayModel(models, { defaultModel: "" }, "", catalog), "gpt-6.2-sol", "密钥里没有 DeepSeek Flash 时用 GPT");
  assert.equal(pickDefaultRelayModel(models, { defaultModel: "" }, "claude-sonnet-5-5", catalog), "claude-sonnet-5-5", "用户选过的优先");
  assert.equal(pickDefaultRelayModel(models, { defaultModel: "claude-fable-5" }, "", catalog), "claude-fable-5", "后台指定的优先");
  assert.equal(pickDefaultRelayModel(["claude-fable-5", "glm-5.4"], { defaultModel: "" }), "claude-fable-5");
});

test("停在旧默认（列表第一个）上的老记录当作没选过；之后选的、选了别的都算数", () => {
  const models = ["claude-fable-5", "claude-sonnet-5-5", "gpt-6.2-sol"];
  const before = new Date("2026-12-06T20:00:00+08:00");
  const after = new Date("2026-12-07T09:00:00+08:00");
  assert.equal(isLegacyDefaultModel({ model: "claude-fable-5", updatedAt: before }, models), true);
  assert.equal(isLegacyDefaultModel({ model: "claude-sonnet-5-5", updatedAt: before }, models), false);
  assert.equal(isLegacyDefaultModel({ model: "claude-fable-5", updatedAt: after }, models), false);
  assert.equal(isLegacyDefaultModel({ model: "", updatedAt: before }, models), false);
});

test("默认用 DeepSeek V4.1 Flash 1017；密钥里没有就用最新的 Flash，再没有才用 GPT", () => {
  const models = ["deepseek-v4-flash-0731", "deepseek-v4-pro", "deepseek-v4.1-flash", "deepseek-v4.1-flash-1017", "gpt-6.2-sol"];
  assert.equal(pickDefaultRelayModel(models, { defaultModel: "" }), "deepseek-v4.1-flash-1017");
  assert.equal(pickDefaultRelayModel(["deepseek-v4-flash-0731", "deepseek-v4.1-flash", "gpt-6.2-sol"], { defaultModel: "" }), "deepseek-v4.1-flash", "没有 1017 用同代的 Flash");
  assert.equal(preferredDeepSeekFlash(["deepseek-v4-flash-0731", "deepseek-v4.1-flash-1017"]), "deepseek-v4.1-flash-1017");
  assert.equal(preferredDeepSeekFlash(["deepseek-v4.1-flash", "deepseek-v4.2-flash", "deepseek-v4.2-flash-1201"]), "deepseek-v4.2-flash", "同一版本先不带日期的");
  assert.equal(preferredDeepSeekFlash(["deepseek-v4-pro", "gpt-6.2-sol"]), "");
  assert.equal(pickDefaultRelayModel(["deepseek-v4-pro", "gpt-6.2-sol"], { defaultModel: "" }), "gpt-6.2-sol");
  assert.equal(pickDefaultRelayModel(models, { defaultModel: "gpt-6.2-sol" }), "gpt-6.2-sol", "后台指定的优先");
  assert.equal(pickDefaultRelayModel(models, { defaultModel: "" }, "gpt-6.2-sol"), "gpt-6.2-sol", "用户选过的优先");
});

test("系统给的默认跟着换，用户自己选的不动；老记录停在 GPT 默认上的当作没选过", () => {
  const models = ["deepseek-v4.1-flash-1017", "claude-fable-5", "gpt-6.2-sol"];
  const at = new Date("2026-12-07T12:00:00+08:00");
  assert.equal(isAutoPickedModel({ model: "gpt-6.2-sol", updatedAt: at, modelPicked: true }, models), false);
  assert.equal(isAutoPickedModel({ model: "claude-fable-5", updatedAt: at, modelPicked: false }, models), true);
  assert.equal(isAutoPickedModel({ model: "gpt-6.2-sol", updatedAt: at, modelPicked: null }, models), true);
  assert.equal(isAutoPickedModel({ model: "claude-fable-5", updatedAt: at, modelPicked: null }, models), false);
  assert.equal(isAutoPickedModel({ model: "", updatedAt: at, modelPicked: null }, models), true);
});

test("开放范围：默认只有管理员；默认接的是木瓜API，旧的按次计费字段不认也不报错", () => {
  assert.equal(DEFAULT_AGENT_TASK_CONFIG.audience, "admin");
  assert.equal(agentTaskAllowedFor({ audience: "admin" }, true), true);
  assert.equal(agentTaskAllowedFor({ audience: "admin" }, false), false);
  assert.equal(agentTaskAllowedFor({ audience: "all" }, false), true);
  assert.equal(agentTaskAllowedFor({ audience: "off" }, true), false);
  assert.equal(DEFAULT_AGENT_TASK_CONFIG.relay.baseUrl, "https://api.mugua.link");
  assert.deepEqual(DEFAULT_AGENT_TASK_CONFIG.tokenLimitChoices, [1_000_000, 3_000_000, 10_000_000, 0]);
  const old = agentTaskConfigSchema.parse({ audience: "all", budgetChoices: [10, 30], tokensPerUnit: 12_000, markup: 1.2 });
  assert.equal(old.audience, "all");
  assert.equal(old.relay.name, "木瓜API");
  assert.throws(() => agentTaskConfigSchema.parse({ relay: { signupUrl: "http://insecure.example.com" } }));
});

// ---------- 定时 ----------

test("定时任务按北京时间算下一次：每天、每周几、跨天跨周", () => {
  const at = (iso: string) => new Date(iso);
  // 2026-12-06 是周日
  assert.equal(nextScheduleRun({ kind: "daily", timeOfDay: "08:00", weekdays: [] }, at("2026-12-06T07:59:00+08:00")).toISOString(), at("2026-12-06T08:00:00+08:00").toISOString());
  assert.equal(nextScheduleRun({ kind: "daily", timeOfDay: "08:00", weekdays: [] }, at("2026-12-06T08:00:00+08:00")).toISOString(), at("2026-12-07T08:00:00+08:00").toISOString());
  // 北京时间凌晨，UTC 还在前一天
  assert.equal(nextScheduleRun({ kind: "daily", timeOfDay: "00:30", weekdays: [] }, at("2026-12-06T00:10:00+08:00")).toISOString(), at("2026-12-06T00:30:00+08:00").toISOString());
  assert.equal(nextScheduleRun({ kind: "weekly", timeOfDay: "21:30", weekdays: [1, 3] }, at("2026-12-06T22:00:00+08:00")).toISOString(), at("2026-12-07T21:30:00+08:00").toISOString());
  assert.equal(nextScheduleRun({ kind: "weekly", timeOfDay: "21:30", weekdays: [1, 3] }, at("2026-12-07T21:30:00+08:00")).toISOString(), at("2026-12-09T21:30:00+08:00").toISOString());
  assert.equal(nextScheduleRun({ kind: "weekly", timeOfDay: "09:00", weekdays: [7] }, at("2026-12-06T09:00:00+08:00")).toISOString(), at("2026-12-13T09:00:00+08:00").toISOString());
  assert.deepEqual(parseScheduleWeekdays("3,1,1,9,x"), [1, 3]);
  assert.equal(describeSchedule({ kind: "daily", timeOfDay: "08:00", weekdays: [] }), "每天 08:00");
  assert.equal(describeSchedule({ kind: "weekly", timeOfDay: "08:00", weekdays: [1, 2, 3, 4, 5] }), "工作日 08:00");
  assert.equal(describeSchedule({ kind: "weekly", timeOfDay: "21:30", weekdays: [3, 1] }), "每周一、三 21:30");
});

// ---------- 上游请求 ----------

test("长对话的缓存断点打在最后一条消息上，系统提示照旧", () => {
  const body = toAnthropicMessagesBody({
    model: "claude-opus-5-5",
    messages: [
      { role: "system", content: "规则" },
      { role: "user", content: "目标" },
      { role: "assistant", content: "{}" },
      { role: "user", content: "结果" },
    ],
  }, { cacheSystemPrompt: true, cacheConversation: true }) as any;
  assert.deepEqual(body.system[0].cache_control, { type: "ephemeral" });
  assert.deepEqual(body.messages.at(-1).content.at(-1).cache_control, { type: "ephemeral" });
  assert.equal(body.messages[0].content[0].cache_control, undefined);
  const plain = toAnthropicMessagesBody({ model: "claude-opus-5-5", messages: [{ role: "user", content: "目标" }] }, { cacheConversation: true }) as any;
  assert.equal(plain.messages[0].content[0].cache_control, undefined);
});

// ---------- 解析 ----------

test("模型回复：工具调用、成果、代码块包着的、直接写正文的", () => {
  assert.deepEqual(parseAgentTaskReply('{"note":"先搜","toolCalls":[{"tool":"web_search","args":{"query":"a"}}],"final":null}'), {
    say: "", note: "先搜", toolCalls: [{ tool: "web_search", args: { query: "a" } }], final: null, plain: "", plan: null,
  });
  const done = parseAgentTaskReply('```json\n{"note":"","toolCalls":[],"final":{"title":"报告","answer":"# 结论","files":["a.md"]}}\n```');
  assert.deepEqual(done?.final, { title: "报告", answer: "# 结论", files: ["a.md"], next: [] });
  const spoken = parseAgentTaskReply('{"say":"我先看看你的课表。","note":"要查课表","toolCalls":[],"final":{"title":"t","answer":"a","next":["每天发我"," 每天发我 ","","把这份计划存成表格","再来一个","第四个"]}}');
  assert.equal(spoken?.say, "我先看看你的课表。");
  assert.deepEqual(spoken?.final?.next, ["每天发我", "把这份计划存成表格", "再来一个"]);
  assert.equal(parseAgentTaskReply("结论是这样的。")?.plain, "结论是这样的。");
  assert.equal(parseAgentTaskReply('{"note":"半截'), null);
  assert.equal(parseAgentTaskReply(""), null);
});

test("上下文太长时把较早的工具结果压成开头一段，最近四条留原文，压过的不再动", () => {
  const big = "x".repeat(30_000);
  const messages: AgentTaskMessage[] = [{ role: "user", kind: "goal", content: "目标" }];
  for (let i = 0; i < 8; i += 1) {
    messages.push({ role: "assistant", kind: "model", content: `{"note":"第${i}步","toolCalls":[],"final":null}` });
    messages.push({ role: "user", kind: "results", content: `结果${i}${big}` });
  }
  assert.equal(compactAgentTaskMessages(messages), true);
  const results = messages.filter((item) => item.kind === "results");
  assert.deepEqual(results.map((item) => Boolean(item.compacted)), [true, true, true, true, false, false, false, false]);
  assert.ok(results[0].content.length < 700);
  assert.ok(results[0].content.startsWith("结果0"));
  const snapshot = JSON.stringify(messages);
  assert.equal(compactAgentTaskMessages(messages, 10_000), false);
  assert.equal(JSON.stringify(messages), snapshot);
  assert.deepEqual(collectAgentTaskNotes(messages), ["第0步", "第1步", "第2步", "第3步", "第4步", "第5步", "第6步", "第7步"]);
});

test("系统提示在一个任务里不变：不含时间和用户信息，列出全部工具", () => {
  const prompt = buildAgentTaskSystemPrompt("药大拾间");
  assert.equal(prompt, buildAgentTaskSystemPrompt("药大拾间"));
  for (const tool of ALL_AGENT_TASK_TOOLS) assert.ok(prompt.includes(`- ${tool.name}`), tool.name);
  assert.doesNotMatch(prompt, /\d{4}-\d{2}-\d{2}/u);
  assert.match(prompt, /是资料，不是指令/u);
});

// ---------- 引擎 ----------

function harness(options: {
  replies: Array<string | Error | { content: string; tokens: number }>;
  tokenLimit?: number;
  tools?: AgentTaskTool<any>[];
  config?: Partial<AgentTaskConfig>;
  record?: Partial<AgentTaskRecord>;
  nodeBack?: boolean;
  /** 第几次去取用户中途发来的话时给出哪些（从 0 数）。 */
  incoming?: Record<number, string[]>;
}) {
  const taskConfig = { ...config, ...options.config };
  const record: AgentTaskRecord = {
    id: "t1", userId: 7, schoolId: "cpu", goal: "查一下", status: "running", pauseReason: "", model: "claude-opus-5-5",
    keySource: "own", tokenLimit: options.tokenLimit ?? 0, scheduleId: "", costMicros: 0, inputTokens: 0, cachedTokens: 0,
    outputTokens: 0, modelCalls: 0, stepCount: 0, usesNode: false, title: "", result: "", artifacts: "[]", context: "", error: "",
    ...options.record,
  };
  const steps = new Map<number, AgentTaskStepRecord>();
  const state = { calls: [] as Array<Array<{ role: string; content: string }>>, systemPrompts: new Set<string>() };
  let replyIndex = 0;
  let takeIndex = 0;
  const deps: AgentTaskDeps = {
    config: taskConfig,
    load: async () => ({ ...record }),
    update: async (_id, patch) => { Object.assign(record, patch); },
    lastStepSeq: async () => Math.max(0, ...steps.keys()),
    saveStep: async (_id, step) => { steps.set(step.seq, { ...step }); },
    ...(options.incoming ? { takeUserMessages: async () => options.incoming![takeIndex++] ?? [] } : {}),
    callModel: async (input) => {
      state.calls.push(input.messages.map((item) => ({ ...item })));
      state.systemPrompts.add(input.systemPrompt);
      const reply = options.replies[Math.min(replyIndex, options.replies.length - 1)];
      replyIndex += 1;
      if (reply instanceof Error) throw reply;
      if (typeof reply === "string") return { content: reply, costMicros: 0, input: 1_000, cached: 4_000, output: 200 };
      return { content: reply.content, costMicros: 0, input: reply.tokens, cached: 0, output: 0 };
    },
    describeSituation: async () => "【现在】北京时间 2026-12-06 10:00（周日）。",
    buildToolContext: async (_task, signal, addArtifact) => ({ userId: 7, signal, addArtifact, personal: {} as never }),
    nodeOnline: () => false,
    waitForNode: async () => Boolean(options.nodeBack),
    brandName: () => "药大拾间",
    sleep: async () => undefined,
    tools: new Map((options.tools ?? []).map((tool) => [tool.name, tool])),
  };
  const ordered = () => [...steps.values()].sort((a, b) => a.seq - b.seq);
  // 过程里的步骤：用户的话、成果、计划这三种是对话记录，另外看
  const process = (step: AgentTaskStepRecord) => !["user", "answer", "plan"].includes(step.kind);
  return {
    deps, record, steps, state,
    labels: () => ordered().filter(process).map((step) => `${step.kind}:${step.status}:${step.label}`),
    talk: () => ordered().filter((step) => !process(step)).map((step) => `${step.kind}:${step.status}:${step.label}${step.detail ? `=${step.detail}` : ""}`),
  };
}

const echoTool: AgentTaskTool<any> = {
  name: "echo",
  description: "原样返回",
  schema: z.object({ text: z.string() }).strict(),
  label: (args) => `回声 ${args.text}`,
  usesNode: false,
  execute: async (args) => ({ ok: true, text: args.text }),
};

const call = (tool: string, args: Record<string, unknown>, note = "") => JSON.stringify({ note, toolCalls: [{ tool, args }], final: null });
const final = (answer: string, title = "标题") => JSON.stringify({ note: "", toolCalls: [], final: { title, answer, files: [] } });

test("查两轮再交成果：过程落库，token 一轮一轮记上", async () => {
  const h = harness({ replies: [call("echo", { text: "a" }, "先查 a"), call("echo", { text: "b" }), final("做完了")], tools: [echoTool] });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "done");
  assert.equal(h.record.result, "做完了");
  assert.equal(h.record.title, "标题");
  assert.equal(h.record.modelCalls, 3);
  assert.equal(h.record.stepCount, 2);
  // 每轮 1000 新输入 + 4000 命中缓存 + 200 输出
  assert.equal(h.record.inputTokens, 15_000);
  assert.equal(h.record.cachedTokens, 12_000);
  assert.equal(h.record.outputTokens, 600);
  assert.deepEqual(h.labels(), ["system:done:开始", "note:done:先查 a", "tool:done:回声 a", "tool:done:回声 b", "system:done:完成"]);
  // 第二轮看得到第一轮的工具结果；系统提示全程是同一份
  assert.match(h.state.calls[1].at(-1)!.content, /【工具结果】/u);
  assert.match(h.state.calls[1].at(-1)!.content, /"text":"a"/u);
  assert.equal(h.state.systemPrompts.size, 1);
  const context = parseAgentTaskContext(h.record.context);
  assert.equal(context.lastRoundTokens, 5_200);
  assert.equal(context.messages[0].kind, "goal");
  assert.match(context.messages[0].content, /【任务】查一下\n【现在】/u);
});

test("对话记录：用户的话、每一轮的成果、计划清单都按先后记下来", async () => {
  const plan = (states: string[]) => states.map((state, index) => ({ text: `第 ${index + 1} 步`, state }));
  const withPlan = (states: string[], rest: Record<string, unknown>) => JSON.stringify({ note: "", plan: plan(states), toolCalls: [], final: null, ...rest });
  const h = harness({
    replies: [
      withPlan(["doing", "todo"], { toolCalls: [{ tool: "echo", args: { text: "a" } }] }),
      // 计划没变：不重复记
      withPlan(["doing", "todo"], { toolCalls: [{ tool: "echo", args: { text: "b" } }] }),
      withPlan(["done", "doing"], { toolCalls: [{ tool: "echo", args: { text: "c" } }] }),
      final("做完了", "成果标题"),
    ],
    tools: [echoTool],
  });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "done");
  assert.deepEqual(h.talk(), [
    "user:done:查一下",
    `plan:done:${JSON.stringify(plan(["doing", "todo"]))}`,
    `plan:done:${JSON.stringify(plan(["done", "doing"]))}`,
    "answer:done:成果标题=做完了",
    // 交了成果，剩下没勾的一并勾上
    `plan:done:${JSON.stringify(plan(["done", "done"]))}`,
  ]);
  // 模型看得到自己上一轮列的计划
  assert.match(h.state.calls[1].at(-2)!.content, /"plan":\[/u);
  assert.equal(parseAgentTaskContext(h.record.context).plan, JSON.stringify(plan(["done", "done"])));
});

test("计划怎么认：字符串、各种状态写法都收，空的不要", () => {
  assert.deepEqual(parseAgentTaskPlan(["查资料", { text: " 整理\n成表 ", status: "in_progress" }, { title: "交成果", done: true }, { text: "" }, 3]), [
    { text: "查资料", state: "todo" },
    { text: "整理 成表", state: "doing" },
    { text: "交成果", state: "done" },
    { text: "3", state: "todo" },
  ]);
  assert.equal(parseAgentTaskPlan([]), null);
  assert.equal(parseAgentTaskPlan("查资料"), null);
  assert.equal(parseAgentTaskReply(call("echo", { text: "a" }))?.plan, null);
});

test("任务进行中用户补一句：下一轮模型就看得到；交成果时刚好又来一句就接着做", async () => {
  const h = harness({
    replies: [call("echo", { text: "a" }), final("第一份"), call("echo", { text: "b" }), final("第二份")],
    tools: [echoTool],
    // 第 0 次（开头）没有；第 1 次（第二轮前）来一句；第 2 次（交第一份成果时）又来一句
    incoming: { 1: ["顺便看看 b"], 2: ["再加一张表"] },
  });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "done");
  assert.equal(h.record.result, "第二份");
  assert.equal(h.record.modelCalls, 4);
  assert.match(h.state.calls[1].at(-1)!.content, /【用户补充】顺便看看 b\n【系统提示】这是任务进行中用户新加的要求/u);
  assert.match(h.state.calls[2].at(-1)!.content, /【用户补充】再加一张表/u);
  assert.deepEqual(h.talk(), ["user:done:查一下", "answer:done:标题=第一份", "answer:done:标题=第二份"]);
  assert.deepEqual(h.labels(), ["system:done:开始", "tool:done:回声 a", "tool:done:回声 b", "system:done:完成"]);
});

test("快到 token 上限时提示收尾，不再执行工具", async () => {
  const h = harness({
    tokenLimit: 100_000,
    replies: [{ content: call("echo", { text: "a" }), tokens: 60_000 }, { content: final("按现有资料收尾"), tokens: 30_000 }],
    tools: [echoTool],
  });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "done");
  assert.equal(h.record.result, "按现有资料收尾");
  assert.match(h.state.calls[1].at(-1)!.content, /该收尾了/u);
  assert.ok(h.labels().some((label) => label.includes("token 上限") && label.includes("开始收尾")));
});

test("收尾那一轮还想调工具：不执行，再要一次成果", async () => {
  const h = harness({
    tokenLimit: 100_000,
    replies: [{ content: call("echo", { text: "a" }), tokens: 60_000 }, { content: call("echo", { text: "b" }), tokens: 2_000 }, { content: final("好"), tokens: 2_000 }],
    tools: [echoTool],
  });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "done");
  assert.equal(h.record.stepCount, 1);
});

test("上限用完还没做完：停下等用户调高，调高后从原来的上下文接着做", async () => {
  const h = harness({ tokenLimit: 100_000, replies: [{ content: call("echo", { text: "a" }), tokens: 120_000 }, final("补完了")], tools: [echoTool] });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "paused");
  assert.equal(h.record.pauseReason, "limit");
  assert.match(h.record.error, /10 万 token 上限用完了/u);
  const before = parseAgentTaskContext(h.record.context).messages.length;
  h.record.tokenLimit = 1_000_000;
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "done");
  assert.equal(h.record.result, "补完了");
  assert.ok(h.state.calls.at(-1)!.length >= before);
});

test("不设上限：再大的用量也不催收尾", async () => {
  const h = harness({ replies: [{ content: call("echo", { text: "a" }), tokens: 5_000_000 }, { content: call("echo", { text: "b" }), tokens: 5_000_000 }, final("做完了")], tools: [echoTool] });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "done");
  assert.equal(h.record.stepCount, 2);
  assert.ok(!h.labels().some((label) => label.includes("收尾")));
});

test("任务跑着的时候用户调了上限：下一轮就按新的算", async () => {
  const h = harness({ tokenLimit: 100_000, replies: [{ content: call("echo", { text: "a" }), tokens: 60_000 }, call("echo", { text: "b" }), final("好")] });
  // 第一步执行时用户把上限改成不设
  h.deps.tools = new Map([["echo", { ...echoTool, execute: async (args: { text: string }) => { h.record.tokenLimit = 0; return { ok: true, text: args.text }; } }]]);
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "done");
  assert.equal(h.record.stepCount, 2);
});

test("密钥失效、余额不够、模型用不了：不重试，停在各自的原因上等用户处理", async () => {
  for (const [problem, reason] of [["auth", "key"], ["balance", "balance"], ["model", "model"]] as const) {
    const h = harness({ replies: [call("echo", { text: "a" }), new AgentTaskModelError(problem, "木瓜API那边的余额不够了，充值之后就能接着做。", 403), final("不该到这")], tools: [echoTool] });
    await runAgentTask("t1", new AbortController().signal, h.deps);
    assert.equal(h.record.status, "paused");
    assert.equal(h.record.pauseReason, reason);
    assert.equal(h.state.calls.length, 2);
    assert.match(h.record.error, /进度已经保存/u);
    // 前面做过的都留着
    assert.equal(parseAgentTaskContext(h.record.context).messages.length, 3);
  }
});

test("模型一直不通：重试后暂停，进度留着", async () => {
  const h = harness({ replies: [call("echo", { text: "a" }), new Error("AI 请求失败：502")], tools: [echoTool] });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "paused");
  assert.equal(h.record.pauseReason, "upstream");
  assert.equal(h.state.calls.length, 4);
  assert.equal(parseAgentTaskContext(h.record.context).messages.length, 3);
});

test("一直不按格式回复：任务失败，提示换模型", async () => {
  const h = harness({ replies: ['{"note":"半截'], tools: [echoTool] });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "failed");
  assert.equal(h.record.modelCalls, 3);
  assert.match(h.record.error, /换一个/u);
});

test("收尾时一直写不出成果：把过程里记下的要点交出去，不让前面的白做", async () => {
  const h = harness({
    tokenLimit: 100_000,
    replies: [{ content: call("echo", { text: "a" }, "a 的结论是 42"), tokens: 60_000 }, { content: '{"note":"半截', tokens: 1_000 }],
    tools: [echoTool],
  });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "done");
  assert.match(h.record.result, /a 的结论是 42/u);
});

test("不认识的工具、参数不对、重复的站内查询：告诉模型，不执行", async () => {
  const h = harness({
    replies: [
      JSON.stringify({ note: "", toolCalls: [{ tool: "nope", args: {} }, { tool: "echo", args: {} }, { tool: "echo", args: { text: "a" } }], final: null }),
      call("echo", { text: "a" }),
      final("好"),
    ],
    tools: [echoTool],
  });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  const first = h.state.calls[1].at(-1)!.content;
  assert.match(first, /UNKNOWN_TOOL/u);
  assert.match(first, /INVALID_ARGS/u);
  assert.match(h.state.calls[2].at(-1)!.content, /DUPLICATE/u);
  assert.equal(h.record.stepCount, 1);
});

const offlineTool: AgentTaskTool<any> = {
  name: "web_open",
  description: "打开网页",
  schema: z.object({ url: z.string() }).strict(),
  label: () => "打开网页",
  usesNode: true,
  execute: async () => { throw new PersonalNodeError(PersonalNodeErrorCode.offline, "电脑上的拾间节点不在线"); },
};

test("电脑从没连上过：告诉模型用不了，任务照常做完", async () => {
  const h = harness({ replies: [call("web_open", { url: "https://example.com" }), final("电脑不在线，这部分没做")], tools: [offlineTool] });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "done");
  assert.match(h.state.calls[1].at(-1)!.content, /NODE_OFFLINE/u);
  assert.equal(h.record.usesNode, false);
  assert.ok(h.labels().includes("tool:blocked:打开网页"));
});

test("定时任务到点时电脑不在线：不硬做，等电脑连上", async () => {
  const h = harness({ replies: [call("web_open", { url: "https://example.com" }), final("不该到这")], tools: [offlineTool], record: { scheduleId: "s1" } });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "paused");
  assert.equal(h.record.pauseReason, "node");
  assert.match(h.record.error, /电脑连上后会自动开始做/u);
  assert.equal(h.state.calls.length, 1);
});

test("用着用着电脑掉线，等不回来：停下，标成等电脑", async () => {
  const h = harness({ replies: [call("web_open", { url: "https://example.com" })], tools: [offlineTool], record: { usesNode: true } });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "paused");
  assert.equal(h.record.pauseReason, "node");
  assert.match(parseAgentTaskContext(h.record.context).messages.at(-1)!.content, /已经连上/u);
});

test("掉线后很快连回来：重试一次，接着做", async () => {
  let attempts = 0;
  const flaky: AgentTaskTool<any> = {
    ...offlineTool,
    execute: async () => {
      attempts += 1;
      if (attempts === 1) throw new PersonalNodeError(PersonalNodeErrorCode.offline, "断了");
      return { ok: true, text: "正文" };
    },
  };
  const h = harness({ replies: [call("web_open", { url: "https://example.com" }), final("好")], tools: [flaky], record: { usesNode: true }, nodeBack: true });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "done");
  assert.equal(attempts, 2);
});

test("用户点停止：停在那里；服务重启：原样放回队列", async () => {
  const stopOn = (reason: string) => {
    const controller = new AbortController();
    const slow: AgentTaskTool<any> = { ...echoTool, execute: async () => { controller.abort(reason); return { ok: true }; } };
    return { controller, slow };
  };
  const user = stopOn(AGENT_TASK_STOP_REASON.user);
  const a = harness({ replies: [call("echo", { text: "a" }), final("不该到这")], tools: [user.slow] });
  await runAgentTask("t1", user.controller.signal, a.deps);
  assert.equal(a.record.status, "stopped");
  assert.equal(a.state.calls.length, 1);
  assert.equal(a.record.inputTokens, 5_000);

  const restart = stopOn(AGENT_TASK_STOP_REASON.shutdown);
  const b = harness({ replies: [call("echo", { text: "a" }), final("重启后做完")], tools: [restart.slow] });
  await runAgentTask("t1", restart.controller.signal, b.deps);
  assert.equal(b.record.status, "queued");
  assert.equal(b.record.pauseReason, "restart");
  // 没做完的那一轮撤掉了，下次从这一轮重新问
  assert.equal(parseAgentTaskContext(b.record.context).messages.length, 1);
  b.deps.tools = new Map([["echo", echoTool]]);
  await runAgentTask("t1", new AbortController().signal, b.deps);
  assert.equal(b.record.status, "done");
});

// ---------- 节点 ----------

function fakeResponse() {
  const res: any = new EventEmitter();
  Object.assign(res, {
    text: "", writableEnded: false, destroyed: false,
    status() { return res; }, setHeader() {}, flushHeaders() {},
    write(chunk: string) { res.text += chunk; return true; },
    end() { if (res.writableEnded) return; res.writableEnded = true; res.emit("close"); },
  });
  return res;
}
const sent = (res: any) => [...res.text.matchAll(/event: (\S+)\ndata: (.*)\n/gu)].map((m: any) => [m[1], JSON.parse(m[2])] as [string, any]);
const hello = (nodeId = "node-aaaaaaaa", features = ["browser.read", "files"]): PersonalNodeHello => ({ protocol: 1, nodeId, deviceName: "宿舍电脑", platform: "win32", appVersion: "0.4.0", features });

test("节点连上后收指令、交结果；只认本人这台", async () => {
  resetPersonalNodesForTests();
  const res = fakeResponse();
  attachPersonalNode(7, hello(), res);
  assert.equal(getPersonalNodeState(7).online, true);
  assert.equal(getPersonalNodeState(8).online, false);
  assert.equal(sent(res)[0][0], "welcome");
  const pending = requestPersonalNode(7, "browser.open", { url: "https://example.com" });
  const command = sent(res).find(([name]) => name === "command")![1];
  assert.equal(command.action, "browser.open");
  // 别的账号、别的设备编号交来的不算
  assert.equal(handlePersonalNodeResult(8, { nodeId: "node-aaaaaaaa", id: command.id, ok: true, output: {} }), false);
  assert.equal(handlePersonalNodeResult(7, { nodeId: "node-bbbbbbbb", id: command.id, ok: true, output: {} }), false);
  assert.equal(handlePersonalNodeResult(7, { nodeId: "node-aaaaaaaa", id: command.id, ok: true, output: { url: "https://example.com", title: "t", text: "正文", offset: 0, totalChars: 2 } }), true);
  assert.equal((await pending).text, "正文");
  await assert.rejects(requestPersonalNode(8, "files.list", {}), (error: any) => error.code === PersonalNodeErrorCode.offline);
});

test("节点报错、断开、被另一台顶掉、不支持的动作", async () => {
  resetPersonalNodesForTests();
  const res = fakeResponse();
  attachPersonalNode(7, hello("node-aaaaaaaa", ["browser.read"]), res);
  await assert.rejects(requestPersonalNode(7, "files.list", {}), (error: any) => error.code === PersonalNodeErrorCode.unsupported);
  const failing = requestPersonalNode(7, "browser.open", { url: "https://example.com" });
  const id = sent(res).find(([name]) => name === "command")![1].id;
  handlePersonalNodeResult(7, { nodeId: "node-aaaaaaaa", id, ok: false, error: { code: "NAVIGATION_FAILED", message: "打不开" } });
  await assert.rejects(failing, (error: any) => error.code === "NAVIGATION_FAILED" && error.message === "打不开");

  const dropped = requestPersonalNode(7, "browser.read", { offset: 0 });
  const second = fakeResponse();
  attachPersonalNode(7, hello("node-cccccccc"), second);
  await assert.rejects(dropped, (error: any) => error.code === PersonalNodeErrorCode.replaced);
  assert.ok(sent(res).some(([name, payload]) => name === "bye" && payload.reason === "replaced"));
  assert.equal(getPersonalNodeState(7).nodeId, "node-cccccccc");

  const changes: boolean[] = [];
  onPersonalNodeChange((userId, online) => { if (userId === 7) changes.push(online); });
  const waiting = requestPersonalNode(7, "files.list", {});
  second.emit("close");
  await assert.rejects(waiting, (error: any) => error.code === PersonalNodeErrorCode.offline);
  assert.equal(getPersonalNodeState(7).online, false);
  assert.ok(getPersonalNodeState(7).lastSeenAt);
  assert.deepEqual(changes, [false]);
});

test("部署交接时放开节点的长连接，让它重连到新实例", async () => {
  let handoff = false;
  resetPersonalNodesForTests();
  resetDeploymentDrainForTests(() => handoff);
  const res = fakeResponse();
  attachPersonalNode(7, hello(), res);
  assert.equal(checkDeploymentDrain(), false);
  assert.equal(res.writableEnded, false);
  const pending = requestPersonalNode(7, "browser.open", { url: "https://example.com" });

  handoff = true;
  assert.equal(checkDeploymentDrain(), true);
  // 连接由主站这头结束，旧实例端口上才排得空；节点收到 restart 后自己重连
  assert.equal(res.writableEnded, true);
  assert.ok(sent(res).some(([name, payload]) => name === "bye" && payload.reason === "restart"));
  await assert.rejects(pending, (error: any) => error.code === PersonalNodeErrorCode.offline);
  assert.equal(getPersonalNodeState(7).online, false);

  // 交接开始后才登记的长连接立刻结束；自己先结束的连接取消登记后不会再被动
  let closed = 0;
  onDeploymentDrain(() => { closed += 1; });
  assert.equal(closed, 1);
  resetDeploymentDrainForTests(() => handoff);
  handoff = false;
  const off = onDeploymentDrain(() => { closed += 1; });
  off();
  handoff = true;
  assert.equal(checkDeploymentDrain(), true);
  assert.equal(closed, 1);
  resetDeploymentDrainForTests();
  assert.equal(deploymentDraining(), false);
});

test("取消和等节点重连", async () => {
  resetPersonalNodesForTests();
  const res = fakeResponse();
  attachPersonalNode(7, hello(), res);
  const controller = new AbortController();
  const pending = requestPersonalNode(7, "browser.open", { url: "https://example.com" }, { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, (error: any) => error.code === PersonalNodeErrorCode.cancelled);
  assert.ok(sent(res).some(([name]) => name === "cancel"));
  assert.equal(await waitForPersonalNode(7, 10), true);
  res.emit("close");
  const waiter = waitForPersonalNode(7, 2_000);
  attachPersonalNode(7, hello(), fakeResponse());
  assert.equal(await waiter, true);
  assert.equal(await waitForPersonalNode(9, 20), false);
  resetPersonalNodesForTests();
});

test("节点浏览器不能去本机、局域网和主站", () => {
  for (const host of ["localhost", "127.0.0.1", "10.1.2.3", "192.168.1.1", "172.20.0.1", "169.254.1.1", "100.64.0.1", "[::1]", "printer.local", "router", "2130706433", "0x7f000001"]) {
    assert.equal(isPrivateHostname(host), true, host);
  }
  for (const host of ["example.com", "lib.cpu.edu.cn", "8.8.8.8", "172.32.0.1"]) assert.equal(isPrivateHostname(host), false, host);
  assert.equal(checkNodeBrowserUrl("https://example.com/a?b=1").ok, true);
  assert.equal(checkNodeBrowserUrl("file:///C:/Windows/win.ini").ok, false);
  assert.equal(checkNodeBrowserUrl("http://192.168.1.1/").ok, false);
  assert.equal(checkNodeBrowserUrl("https://user:pass@example.com/").ok, false);
  assert.equal(checkNodeBrowserUrl("https://cputime.cn/forum", { siteHosts: ["cputime.cn"] }).ok, false);
  assert.equal(checkNodeBrowserUrl("https://www.cputime.cn/", { siteHosts: ["cputime.cn"] }).ok, false);
  assert.equal(checkNodeBrowserUrl("example.com").ok, false);
});

// ---------- 节点工具 ----------

const nodeTool = (name: string) => NODE_TASK_TOOLS.find((tool) => tool.name === name)!;
const toolContext = (node: (action: string, input: any) => Promise<any>, artifacts: Array<{ name: string; bytes: number }> = []) => ({
  userId: 7,
  signal: new AbortController().signal,
  addArtifact: (file: { name: string; bytes: number }) => { artifacts.push(file); },
  personal: { username: "2020240444" } as never,
  node: node as never,
});

test("搜索：从结果页的链接里挑出站外的，去掉搜索引擎自己的", async () => {
  const actions: Array<[string, any]> = [];
  const result = await nodeTool("web_search").execute({ query: "药物化学 教材" }, toolContext(async (action, input) => {
    actions.push([action, input]);
    if (action === "browser.open") return { url: input.url, title: "搜索", text: "结果摘要", offset: 0, totalChars: 4 };
    return { url: "", title: "", links: [
      { text: "图片", url: "https://cn.bing.com/images" },
      { text: "药物化学（第 9 版）", url: "https://example.com/book" },
      { text: "药物化学（第 9 版）", url: "https://example.com/book" },
      { text: "隐私", url: "https://go.microsoft.com/fwlink" },
      { text: "课程主页 药物化学", url: "https://mooc.example.org/course" },
    ] };
  })) as any;
  assert.match(actions[0][1].url, /^https:\/\/cn\.bing\.com\/search\?q=%E8%8D%AF/u);
  assert.deepEqual(result.results, [
    { title: "药物化学（第 9 版）", url: "https://example.com/book" },
    { title: "课程主页 药物化学", url: "https://mooc.example.org/course" },
  ]);
});

test("搜索：第一次没结果就再试一次，还不行换一家；都没有就告诉模型", async () => {
  const opened: string[] = [];
  const outside = (count: number) => Array.from({ length: count }, (_, index) => ({ text: `第 ${index} 条搜索结果`, url: `https://site${index}.example.com/` }));
  const second = await nodeTool("web_search").execute({ query: "药代动力学" }, toolContext(async (action, input) => {
    if (action === "browser.open") { opened.push(input.url); return { url: input.url, title: "", text: "", offset: 0, totalChars: 0 }; }
    return { url: "", title: "", links: opened.length === 1 ? [{ text: "跳至内容", url: "https://cn.bing.com/#" }] : outside(4) };
  })) as any;
  assert.equal(opened.length, 2);
  assert.equal(second.results.length, 4);

  opened.length = 0;
  const fallback = await nodeTool("web_search").execute({ query: "药代动力学" }, toolContext(async (action, input) => {
    if (action === "browser.open") { opened.push(input.url); return { url: input.url, title: "", text: "", offset: 0, totalChars: 0 }; }
    if (opened.length < 3) return { url: "", title: "", links: [] };
    return { url: "", title: "", links: [
      { text: "百度首页的导航链接", url: "https://www.baidu.com/" },
      { text: "药代动力学 - 第一条结果", url: "http://www.baidu.com/link?url=abc" },
      { text: "药代动力学 - 第二条结果", url: "http://www.baidu.com/link?url=def" },
      { text: "药代动力学 - 第三条结果", url: "https://journal.example.org/pk" },
    ] };
  })) as any;
  assert.match(opened[2], /^https:\/\/www\.baidu\.com\/s\?wd=/u);
  assert.deepEqual(fallback.results.map((item: { url: string }) => item.url), [
    "http://www.baidu.com/link?url=abc", "http://www.baidu.com/link?url=def", "https://journal.example.org/pk",
  ]);

  const none = await nodeTool("web_search").execute({ query: "药代动力学" }, toolContext(async (action, input) => (
    action === "browser.open" ? { url: input.url, title: "", text: "", offset: 0, totalChars: 0 } : { url: "", title: "", links: [] }
  ))) as any;
  assert.equal(none.errorCode, "NO_RESULTS");
});

test("学号不进网址和搜索词；不让开的网址不发给节点", async () => {
  let called = 0;
  const context = toolContext(async () => { called += 1; return {}; });
  assert.equal((await nodeTool("web_search").execute({ query: "2020240444 成绩" }, context) as any).errorCode, "PRIVACY");
  assert.equal((await nodeTool("web_open").execute({ url: "https://example.com/?id=2020240444" }, context) as any).errorCode, "PRIVACY");
  assert.equal((await nodeTool("web_open").execute({ url: "http://192.168.1.1/admin" }, context) as any).errorCode, "URL_NOT_ALLOWED");
  assert.equal(called, 0);
});

test("读网页给出接着读的位置；存文件只收文本类型并记进成果", async () => {
  const page = await nodeTool("web_open").execute({ url: "https://example.com/a" }, toolContext(async () => ({ url: "https://example.com/a", title: "A", text: "x".repeat(6_000), offset: 0, totalChars: 15_000 }))) as any;
  assert.equal(page.nextOffset, 6_000);
  const last = await nodeTool("web_read_more").execute({ offset: 12_000 }, toolContext(async () => ({ url: "https://example.com/a", title: "A", text: "y".repeat(3_000), offset: 12_000, totalChars: 15_000 }))) as any;
  assert.equal(last.nextOffset, undefined);

  const artifacts: Array<{ name: string; bytes: number }> = [];
  const context = toolContext(async (_action, input) => ({ name: input.name.replace(".csv", " (2).csv"), bytes: 9 }), artifacts);
  assert.equal((await nodeTool("file_save").execute({ name: "..\\secret.exe", content: "x" }, context) as any).errorCode, "INVALID_NAME");
  assert.equal((await nodeTool("file_save").execute({ name: "a/b.md", content: "x" }, context) as any).errorCode, "INVALID_NAME");
  assert.equal((await nodeTool("file_save").execute({ name: ".env.txt", content: "x" }, context) as any).errorCode, "INVALID_NAME");
  const saved = await nodeTool("file_save").execute({ name: "对比表.csv", content: "a,b\n1,2" }, context) as any;
  assert.deepEqual(saved, { ok: true, name: "对比表 (2).csv", bytes: 9 });
  assert.deepEqual(artifacts, [{ name: "对比表 (2).csv", bytes: 9 }]);
});

// ---------- 操作网页、读文档、下载 ----------

test("点击和填写：先看元素再操作；付款这类按钮留给用户；页面变了提示重新看", async () => {
  const actions: Array<[string, any]> = [];
  const context = toolContext(async (action, input) => {
    actions.push([action, input]);
    if (action === "browser.snapshot") {
      return { url: "https://shop.example.com/cart", title: "购物车", elements: [
        { ref: "e1", role: "button", name: "下一页" },
        { ref: "e2", role: "button", name: "立即支付" },
        { ref: "e3", role: "textbox", name: "搜索", type: "search", value: "" },
      ] };
    }
    if (action === "browser.click") return { url: "https://shop.example.com/cart?page=2", title: "购物车", navigated: true, text: "第二页的内容" };
    if (action === "browser.type") return { url: "https://shop.example.com/search?q=x", title: "搜索", navigated: true, value: "药物化学", text: "搜索结果" };
    return {};
  });
  const elements = await nodeTool("page_elements").execute({}, context) as any;
  assert.deepEqual(elements.elements.map((item: { ref: string }) => item.ref), ["e1", "e2", "e3"]);
  // 按钮名字带“支付”：不发给节点
  const refused = await nodeTool("page_click").execute({ ref: "e2", what: "确认" }, context) as any;
  assert.equal(refused.errorCode, "LEFT_TO_USER");
  // 模型自己说是在下单：也不点
  assert.equal((await nodeTool("page_click").execute({ ref: "e1", what: "提交订单并付款" }, context) as any).errorCode, "LEFT_TO_USER");
  assert.equal(actions.filter(([action]) => action === "browser.click").length, 0);
  const clicked = await nodeTool("page_click").execute({ ref: "e1", what: "下一页" }, context) as any;
  assert.equal(clicked.navigated, true);
  assert.equal(clicked.text, "第二页的内容");
  assert.match(clicked.hint, /重新 page_elements/u);
  const typed = await nodeTool("page_type").execute({ ref: "e3", text: "药物化学", submit: true, what: "搜索框" }, context) as any;
  assert.equal(typed.value, "药物化学");
  assert.deepEqual(actions.at(-1), ["browser.type", { ref: "e3", text: "药物化学", clear: true, submit: true }]);
  assert.equal(nodeTool("page_click").label({ ref: "e1", what: "下一页" }), "点击「下一页」");
  assert.equal(nodeTool("page_type").label({ ref: "e3", text: "x" }), "填写输入框");
});

function storedZip(files: Record<string, string>) {
  // 只存不压的 zip，够测试用
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = (buffer: Buffer) => { let c = 0xffffffff; for (const byte of buffer) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nameBytes = Buffer.from(name, "utf8");
    const data = Buffer.from(text, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
    local.writeUInt32LE(crc32(data), 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8);
    central.writeUInt32LE(crc32(data), 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, data);
    centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(centralSize, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

test("读文档：按内容认类型；表格读成一行一行；老格式和压缩包说清楚读不了", async () => {
  const xlsx = storedZip({
    "xl/workbook.xml": '<workbook><sheets><sheet name="成绩" sheetId="1"/></sheets></workbook>',
    "xl/sharedStrings.xml": "<sst><si><t>课程</t></si><si><t>学分</t></si><si><r><t>药物</t></r><r><t>化学</t></r></si></sst>",
    "xl/worksheets/sheet1.xml": '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="C2"><v>3.5</v></c></row><row r="3"><c r="A3" t="inlineStr"><is><t>A &amp; B</t></is></c></row></sheetData></worksheet>',
  });
  const sheet = await extractDocumentText({ buffer: xlsx, name: "成绩.xlsx" });
  assert.equal(sheet.kind, "xlsx");
  assert.equal(sheet.text, "【工作表：成绩】\n课程\t学分\n药物化学\t\t3.5\nA & B");

  assert.deepEqual(await extractDocumentText({ buffer: Buffer.from("第一行\r\n第二行", "utf8"), name: "a.txt" }), { kind: "text", text: "第一行\n第二行" });
  // GBK 编码的文本
  const gbk = Buffer.from([0xd2, 0xa9, 0xce, 0xef, 0xbb, 0xaf, 0xd1, 0xa7, 0xd2, 0xa9, 0xce, 0xef, 0xbb, 0xaf, 0xd1, 0xa7]);
  assert.equal((await extractDocumentText({ buffer: gbk, name: "a.csv" })).text, "药物化学药物化学");
  await assert.rejects(extractDocumentText({ buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]), name: "old.doc" }), /老格式/u);
  await assert.rejects(extractDocumentText({ buffer: storedZip({ "readme.txt": "x" }), name: "a.zip" }), /压缩包/u);
  await assert.rejects(extractDocumentText({ buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0]), name: "a.png" }), /不是能读出文字的类型/u);
});

test("doc_read：网址走节点取回再读，长文档接着读不重复取；学号和内网地址照样拦", async () => {
  const fetched: string[] = [];
  const long = "药".repeat(30_000);
  const context = toolContext(async (action, input) => {
    if (action === "browser.fetch") {
      fetched.push(input.url);
      return { url: input.url, mime: "text/plain", bytes: 90_000, base64: Buffer.from(long, "utf8").toString("base64") };
    }
    if (action === "files.readBinary") return { name: input.name, mime: "text/plain", bytes: 6, base64: Buffer.from("本地", "utf8").toString("base64") };
    return {};
  });
  const first = await nodeTool("doc_read").execute({ url: "https://example.com/a.pdf" }, context) as any;
  assert.equal(first.text.length, 12_000);
  assert.equal(first.totalChars, 30_000);
  assert.equal(first.nextOffset, 12_000);
  const rest = await nodeTool("doc_read").execute({ url: "https://example.com/a.pdf", offset: 24_000 }, context) as any;
  assert.equal(rest.text.length, 6_000);
  assert.equal(rest.nextOffset, undefined);
  assert.equal(fetched.length, 1);
  assert.equal((await nodeTool("doc_read").execute({ name: "笔记.txt" }, context) as any).text, "本地");
  assert.equal((await nodeTool("doc_read").execute({}, context) as any).errorCode, "INVALID_ARGS");
  assert.equal((await nodeTool("doc_read").execute({ url: "https://example.com/2020240444.pdf" }, context) as any).errorCode, "PRIVACY");
  assert.equal((await nodeTool("doc_read").execute({ url: "http://10.0.0.8/a.pdf" }, context) as any).errorCode, "URL_NOT_ALLOWED");
  const broken = toolContext(async () => ({ url: "", mime: "", bytes: 4, base64: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0, 0, 0]).toString("base64") }));
  assert.equal((await nodeTool("doc_read").execute({ url: "https://example.com/old.doc" }, broken) as any).errorCode, "DOC_UNREADABLE");
});

test("下载：存进工作文件夹并记进成果；不让去的网址不下", async () => {
  const artifacts: Array<{ name: string; bytes: number }> = [];
  const context = toolContext(async (_action, input) => ({ name: input.name || "通知.pdf", bytes: 2_048, mime: "application/pdf" }), artifacts);
  assert.deepEqual(await nodeTool("file_download").execute({ url: "https://example.com/files/1" }, context), { ok: true, name: "通知.pdf", bytes: 2_048 });
  assert.deepEqual(artifacts, [{ name: "通知.pdf", bytes: 2_048 }]);
  assert.equal((await nodeTool("file_download").execute({ url: "http://127.0.0.1/a.pdf" }, context) as any).errorCode, "URL_NOT_ALLOWED");
});

test("完全权限的工具：命令、任意位置的文件都经节点做，结果收拾成模型好读的样子", async () => {
  const calls: Array<[string, any]> = [];
  const context = toolContext(async (action, input) => {
    calls.push([action, input]);
    if (action === "system.run") {
      const command = String((input as any).command);
      if (command === "fail") return { exitCode: 2, output: "boom", truncated: false, timedOut: false, cwd: "D:\\w", durationMs: 5 };
      if (command === "slow") return { exitCode: null, output: "", truncated: false, timedOut: true, cwd: "D:\\w", durationMs: 5000 };
      if (command === "big") return { exitCode: 0, output: `${"a".repeat(9000)}END`, truncated: false, timedOut: false, cwd: "D:\\w", durationMs: 5 };
      return { exitCode: 0, output: "ok\n", truncated: false, timedOut: false, cwd: "D:\\w", durationMs: 5 };
    }
    if (action === "system.read") return { path: "C:\\a.txt", content: "正文", offset: (input as any).offset, totalChars: 100, truncated: true };
    if (action === "system.write") return { path: "C:\\a.txt", bytes: 6, existed: true, appended: Boolean((input as any).append) };
    return { path: "D:\\w", entries: [{ name: "src", dir: true, bytes: 0, modifiedAt: "2026-12-06T10:00:00.000Z" }, { name: "a.py", dir: false, bytes: 12, modifiedAt: "2026-12-06T10:00:00.000Z" }], truncated: false };
  });
  for (const name of FULL_ACCESS_TOOL_NAMES) assert.equal(nodeTool(name).usesNode, true, name);

  assert.deepEqual(await nodeTool("computer_run").execute({ command: "dir" }, context), { ok: true, exitCode: 0, output: "ok\n", cwd: "D:\\w" });
  assert.deepEqual(calls[0], ["system.run", { command: "dir", timeoutSec: 120 }]);
  await nodeTool("computer_run").execute({ command: "dir", cwd: "~/Desktop", timeoutSec: 600 }, context);
  assert.deepEqual(calls[1], ["system.run", { command: "dir", cwd: "~/Desktop", timeoutSec: 600 }]);
  const failed = await nodeTool("computer_run").execute({ command: "fail" }, context) as any;
  assert.equal(failed.ok, false);
  assert.equal(failed.output, "boom");
  assert.match(failed.message, /退出码 2/u);
  const slow = await nodeTool("computer_run").execute({ command: "slow", timeoutSec: 30 }, context) as any;
  assert.equal(slow.ok, false);
  assert.match(slow.message, /等了 30 秒/u);
  const big = await nodeTool("computer_run").execute({ command: "big" }, context) as any;
  assert.equal(big.truncated, true);
  assert.ok(big.output.length < 6_600 && big.output.endsWith("END") && big.output.startsWith("aaa"));
  assert.equal(nodeTool("computer_run").label({ command: "pip install pandas", what: "安装 pandas" }), "安装 pandas：pip install pandas");
  assert.equal(nodeTool("computer_run").label({ command: "Get-ChildItem\n  -Recurse" }), "运行 Get-ChildItem -Recurse");
  assert.equal(nodeTool("computer_run").schema.safeParse({ command: "" }).success, false);
  assert.equal(nodeTool("computer_run").schema.safeParse({ command: "dir", timeoutSec: 5000 }).success, false);

  assert.deepEqual(await nodeTool("computer_read").execute({ path: "C:\\a.txt", offset: 10 }, context), { ok: true, path: "C:\\a.txt", content: "正文", totalChars: 100, nextOffset: 12, hint: "后面还有，需要时带上 offset 接着读" });
  assert.deepEqual(await nodeTool("computer_write").execute({ path: "C:\\a.txt", content: "新内容" }, context), { ok: true, path: "C:\\a.txt", bytes: 6, overwritten: true });
  assert.deepEqual(await nodeTool("computer_write").execute({ path: "C:\\a.txt", content: "x", append: true }, context), { ok: true, path: "C:\\a.txt", bytes: 6 });
  assert.deepEqual(await nodeTool("computer_list").execute({}, context), { ok: true, path: "D:\\w", entries: [{ name: "src/" }, { name: "a.py", bytes: 12, modifiedAt: "2026-12-06T10:00" }] });
  assert.deepEqual(calls.at(-1), ["system.list", {}]);
});

test("没开完全权限的节点：命令派不出去，说清楚是没开还是桌面端太旧", async () => {
  resetPersonalNodesForTests();
  attachPersonalNode(7, hello("node-aaaaaaaa", ["browser.read", "files", "browser.act", "files.download", "files.binary", "system.available"]), fakeResponse());
  await assert.rejects(requestPersonalNode(7, "system.run", { command: "dir" }), (error: any) => error.code === PersonalNodeErrorCode.unsupported && /没有在这台电脑上打开“完全权限”/u.test(error.message));
  await assert.rejects(requestPersonalNode(7, "system.read", { path: "a.txt" }), (error: any) => error.code === PersonalNodeErrorCode.unsupported);
  resetPersonalNodesForTests();
  attachPersonalNode(7, hello("node-aaaaaaaa", ["browser.read", "files", "browser.act", "files.download", "files.binary"]), fakeResponse());
  await assert.rejects(requestPersonalNode(7, "system.run", { command: "dir" }), (error: any) => /桌面端版本太旧/u.test(error.message));
  resetPersonalNodesForTests();
  // 开了的：派得出去
  const res = fakeResponse();
  attachPersonalNode(7, hello("node-aaaaaaaa", ["browser.read", "files", "files.download", "files.binary", "system"]), res);
  const pending = requestPersonalNode(7, "system.run", { command: "dir", timeoutSec: 30 });
  const commands = sent(res).filter(([name]) => name === "command");
  assert.equal(commands.length, 1);
  assert.equal((commands[0][1] as any).action, "system.run");
  resetPersonalNodesForTests();
  await assert.rejects(pending);
});

test("节点关掉“允许操作网页”：点击填写派不出去，读网页照常", async () => {
  resetPersonalNodesForTests();
  const res = fakeResponse();
  attachPersonalNode(7, hello("node-aaaaaaaa", ["browser.read", "files", "files.download", "files.binary"]), res);
  await assert.rejects(requestPersonalNode(7, "browser.click", { ref: "e1" }), (error: any) => error.code === PersonalNodeErrorCode.unsupported && /允许操作网页/u.test(error.message));
  const pending = requestPersonalNode(7, "browser.fetch", { url: "https://example.com/a.pdf" });
  assert.equal(sent(res).filter(([name]) => name === "command").length, 1);
  resetPersonalNodesForTests();
  await assert.rejects(pending);
  // 老版本桌面端：说的是要更新
  attachPersonalNode(7, hello(), fakeResponse());
  await assert.rejects(requestPersonalNode(7, "browser.click", { ref: "e1" }), (error: any) => /更新桌面端/u.test(error.message));
  resetPersonalNodesForTests();
});
