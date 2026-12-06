import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { z } from "zod";
import { DEFAULT_AI_COST_CONFIG, priceFor, tokenCostMicros } from "../src/services/aiCost";
import { toAnthropicMessagesBody } from "../src/services/aiJsonApi";
import { estimateStepsForBudget, planTaskRound, settledTaskUnits, taskUsedUnits, type TaskCharge } from "../src/services/agentTask/billing";
import { DEFAULT_AGENT_TASK_CONFIG, agentTaskAllowedFor, type AgentTaskConfig } from "../src/services/agentTask/config";
import {
  AGENT_TASK_STOP_REASON,
  buildAgentTaskSystemPrompt,
  collectAgentTaskNotes,
  compactAgentTaskMessages,
  parseAgentTaskContext,
  parseAgentTaskReply,
  runAgentTask,
  type AgentTaskDeps,
  type AgentTaskMessage,
  type AgentTaskRecord,
  type AgentTaskStepRecord,
} from "../src/services/agentTask/engine";
import { ALL_AGENT_TASK_TOOLS, NODE_TASK_TOOLS, type AgentTaskTool } from "../src/services/agentTask/tools";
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

// ---------- 计费 ----------

const cost = { ...DEFAULT_AI_COST_CONFIG, prices: [{ match: "opus-5-5", input: 30, cached: 1.5, output: 150 }, { match: "", input: 20, cached: 2, output: 100 }] };
const config: AgentTaskConfig = { ...DEFAULT_AGENT_TASK_CONFIG, tokensPerUnit: 12_000, reserveUnits: 3, minUnitsPerCall: 0.05 };

test("花费按任务所用模型的输入单价折成次数，缓存和输出各按各的价", () => {
  // 12000 个全价输入 token 正好一次
  const micros = tokenCostMicros(cost, "claude-opus-5-5", { input: 12_000, cached: 0, output: 0, estimated: false });
  assert.equal(taskUsedUnits({ config, cost, model: "claude-opus-5-5", costMicros: micros, modelCalls: 1 }), 1);
  // 输出贵五倍，命中缓存只有二十分之一
  const mixed = tokenCostMicros(cost, "claude-opus-5-5", { input: 0, cached: 24_000, output: 2_400, estimated: false });
  assert.ok(Math.abs(taskUsedUnits({ config, cost, model: "claude-opus-5-5", costMicros: mixed, modelCalls: 1 }) - 1.1) < 1e-9);
  // 加收两成
  assert.ok(Math.abs(taskUsedUnits({ config: { ...config, markup: 1.2 }, cost, model: "claude-opus-5-5", costMicros: micros, modelCalls: 1 }) - 1.2) < 1e-9);
});

test("单价填成 0 或上游不报用量时，按调用次数保底", () => {
  const free = { ...cost, prices: [{ match: "", input: 0, cached: 0, output: 0 }] };
  assert.equal(taskUsedUnits({ config, cost: free, model: "local", costMicros: 0, modelCalls: 40 }), 2);
});

test("同一个模型在中转站另有单价：带域名的行只对那个域名生效", () => {
  const relay = { prices: [...cost.prices, { match: "opus-5-5@relay.example.com", input: 12, cached: 0.6, output: 60 }] };
  assert.equal(priceFor(relay, "claude-opus-5-5", "https://api.relay.example.com/v1/chat/completions").input, 12);
  assert.equal(priceFor(relay, "claude-opus-5-5", "https://api.anthropic.com/v1/messages").input, 30);
  assert.equal(priceFor(relay, "claude-opus-5-5").input, 30);
  assert.equal(priceFor(relay, "gpt-x", "https://api.relay.example.com/v1").input, 20);
  // 折算用的也是中转站的价：同样的花费在便宜的线路上折出来次数一样多
  const micros = tokenCostMicros(relay, "claude-opus-5-5", { input: 12_000, cached: 0, output: 0, estimated: false }, "https://relay.example.com/v1");
  assert.equal(taskUsedUnits({ config, cost: { ...cost, ...relay }, model: "claude-opus-5-5", endpoint: "https://relay.example.com/v1", costMicros: micros, modelCalls: 1 }), 1);
});

test("每轮开始前比已花的多扣一次，快到上限时只许收尾，花完就停", () => {
  assert.deepEqual(planTaskRound({ usedUnits: 0, budgetUnits: 10, reserveUnits: 3 }), { mode: "run", chargeTo: 1 });
  assert.deepEqual(planTaskRound({ usedUnits: 2.3, budgetUnits: 10, reserveUnits: 3 }), { mode: "run", chargeTo: 4 });
  assert.deepEqual(planTaskRound({ usedUnits: 7.2, budgetUnits: 10, reserveUnits: 3 }), { mode: "final", chargeTo: 9 });
  assert.deepEqual(planTaskRound({ usedUnits: 9.6, budgetUnits: 10, reserveUnits: 3 }), { mode: "final", chargeTo: 10 });
  assert.deepEqual(planTaskRound({ usedUnits: 10, budgetUnits: 10, reserveUnits: 3 }), { mode: "exhausted", chargeTo: 10 });
  // 上限比预留还小：先干活，到一半再收尾
  assert.equal(planTaskRound({ usedUnits: 0, budgetUnits: 2, reserveUnits: 3 }).mode, "run");
  assert.equal(planTaskRound({ usedUnits: 1.2, budgetUnits: 2, reserveUnits: 3 }).mode, "final");
});

test("一轮花得多了，预扣和收尾的余量跟着涨，不让用户先欠着", () => {
  // 上一轮花了 1.7 次：下一轮按 2.125 次预扣，收尾留两轮的量
  assert.deepEqual(planTaskRound({ usedUnits: 16.9, budgetUnits: 30, reserveUnits: 3, lastRoundUnits: 1.7 }), { mode: "run", chargeTo: 20 });
  assert.deepEqual(planTaskRound({ usedUnits: 26, budgetUnits: 30, reserveUnits: 3, lastRoundUnits: 1.7 }), { mode: "final", chargeTo: 29 });
  // 便宜的轮次和原来一样
  assert.deepEqual(planTaskRound({ usedUnits: 2.3, budgetUnits: 10, reserveUnits: 3, lastRoundUnits: 0.3 }), { mode: "run", chargeTo: 4 });
  // 预扣永远不超过上限
  assert.deepEqual(planTaskRound({ usedUnits: 8.5, budgetUnits: 10, reserveUnits: 3, lastRoundUnits: 4 }), { mode: "final", chargeTo: 10 });
});

test("结算：按实际花的向上取整，至少一次，最多到上限，没调过模型不收", () => {
  assert.equal(settledTaskUnits({ usedUnits: 0, budgetUnits: 10, modelCalls: 0 }), 0);
  assert.equal(settledTaskUnits({ usedUnits: 0.2, budgetUnits: 10, modelCalls: 1 }), 1);
  assert.equal(settledTaskUnits({ usedUnits: 3.01, budgetUnits: 10, modelCalls: 6 }), 4);
  assert.equal(settledTaskUnits({ usedUnits: 4, budgetUnits: 10, modelCalls: 6 }), 4);
  assert.equal(settledTaskUnits({ usedUnits: 12.4, budgetUnits: 10, modelCalls: 30 }), 10);
  assert.equal(estimateStepsForBudget(10, 3), 14);
});

test("开放范围：默认只有管理员", () => {
  assert.equal(DEFAULT_AGENT_TASK_CONFIG.audience, "admin");
  assert.equal(agentTaskAllowedFor({ audience: "admin" }, true), true);
  assert.equal(agentTaskAllowedFor({ audience: "admin" }, false), false);
  assert.equal(agentTaskAllowedFor({ audience: "all" }, false), true);
  assert.equal(agentTaskAllowedFor({ audience: "off" }, true), false);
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
    note: "先搜", toolCalls: [{ tool: "web_search", args: { query: "a" } }], final: null, plain: "",
  });
  const done = parseAgentTaskReply('```json\n{"note":"","toolCalls":[],"final":{"title":"报告","answer":"# 结论","files":["a.md"]}}\n```');
  assert.deepEqual(done?.final, { title: "报告", answer: "# 结论", files: ["a.md"] });
  assert.equal(parseAgentTaskReply("结论是这样的。")?.plain, "结论是这样的。");
  assert.equal(parseAgentTaskReply('{"note":"半截'), null);
  assert.equal(parseAgentTaskReply(""), null);
});

test("上下文太长时把较早的工具结果压成开头一段，最近三条留原文，压过的不再动", () => {
  const big = "x".repeat(20_000);
  const messages: AgentTaskMessage[] = [{ role: "user", kind: "goal", content: "目标" }];
  for (let i = 0; i < 6; i += 1) {
    messages.push({ role: "assistant", kind: "model", content: `{"note":"第${i}步","toolCalls":[],"final":null}` });
    messages.push({ role: "user", kind: "results", content: `结果${i}${big}` });
  }
  assert.equal(compactAgentTaskMessages(messages), true);
  const results = messages.filter((item) => item.kind === "results");
  assert.deepEqual(results.map((item) => Boolean(item.compacted)), [true, true, true, false, false, false]);
  assert.ok(results[0].content.length < 700);
  assert.ok(results[0].content.startsWith("结果0"));
  const snapshot = JSON.stringify(messages);
  assert.equal(compactAgentTaskMessages(messages, 10_000), false);
  assert.equal(JSON.stringify(messages), snapshot);
  assert.deepEqual(collectAgentTaskNotes(messages), ["第0步", "第1步", "第2步", "第3步", "第4步", "第5步"]);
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
  replies: Array<string | Error | { content: string; units: number }>;
  budgetUnits?: number;
  wallet?: number;
  tools?: AgentTaskTool<any>[];
  config?: Partial<AgentTaskConfig>;
  record?: Partial<AgentTaskRecord>;
  nodeBack?: boolean;
}) {
  const taskConfig = { ...config, ...options.config };
  const record: AgentTaskRecord = {
    id: "t1", userId: 7, schoolId: "cpu", goal: "查一下", status: "running", pauseReason: "", model: "claude-opus-5-5",
    budgetUnits: options.budgetUnits ?? 10, chargedUnits: 0, chargedPoints: 0, costMicros: 0, inputTokens: 0, cachedTokens: 0,
    outputTokens: 0, modelCalls: 0, stepCount: 0, usesNode: false, title: "", result: "", artifacts: "[]", context: "", error: "",
    ...options.record,
  };
  const steps = new Map<number, AgentTaskStepRecord>();
  const state = { wallet: options.wallet ?? 100, charged: 0, refunded: 0, calls: [] as Array<Array<{ role: string; content: string }>>, systemPrompts: new Set<string>() };
  let replyIndex = 0;
  // 一次 = 12000 个全价输入 token
  const microsPerUnit = 12_000 * 30;
  const deps: AgentTaskDeps = {
    config: taskConfig,
    cost,
    load: async () => ({ ...record }),
    update: async (_id, patch) => { Object.assign(record, patch); },
    lastStepSeq: async () => Math.max(0, ...steps.keys()),
    saveStep: async (_id, step) => { steps.set(step.seq, { ...step }); },
    callModel: async (input) => {
      state.calls.push(input.messages.map((item) => ({ ...item })));
      state.systemPrompts.add(input.systemPrompt);
      const reply = options.replies[Math.min(replyIndex, options.replies.length - 1)];
      replyIndex += 1;
      if (reply instanceof Error) throw reply;
      const content = typeof reply === "string" ? reply : reply.content;
      const units = typeof reply === "string" ? 0.5 : reply.units;
      return { content, costMicros: units * microsPerUnit, input: 1_000, cached: 4_000, output: 200 };
    },
    describeSituation: async () => "【现在】北京时间 2026-12-06 10:00（周日）。",
    buildToolContext: async (_task, signal, addArtifact) => ({ userId: 7, signal, addArtifact, personal: {} as never }),
    charge: async (_userId, units, charges: TaskCharge[]) => {
      let done = 0;
      while (done < units && state.wallet > 0) {
        state.wallet -= 1;
        state.charged += 1;
        done += 1;
        charges.push({ reservation: { source: "daily", dateKey: "2026-12-06" }, at: "" });
      }
      return done === units ? { ok: true, charged: done, pointsSpent: 0 } : { ok: false, charged: done, pointsSpent: 0, message: "今天的拾间 AI 额度和点数都已用完" };
    },
    refund: async (_userId, units, charges: TaskCharge[]) => {
      let done = 0;
      while (done < units && charges.length) {
        charges.pop();
        state.wallet += 1;
        state.refunded += 1;
        done += 1;
      }
      return { refunded: done, pointsReturned: 0 };
    },
    nodeOnline: () => false,
    waitForNode: async () => Boolean(options.nodeBack),
    brandName: () => "药大拾间",
    sleep: async () => undefined,
    tools: new Map((options.tools ?? []).map((tool) => [tool.name, tool])),
  };
  return { deps, record, steps, state, labels: () => [...steps.values()].sort((a, b) => a.seq - b.seq).map((step) => `${step.kind}:${step.status}:${step.label}`) };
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

test("查两轮再交成果：过程落库，按实际花的结算，多扣的退回", async () => {
  const h = harness({ replies: [call("echo", { text: "a" }, "先查 a"), call("echo", { text: "b" }), final("做完了")], tools: [echoTool] });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "done");
  assert.equal(h.record.result, "做完了");
  assert.equal(h.record.title, "标题");
  assert.equal(h.record.modelCalls, 3);
  assert.equal(h.record.stepCount, 2);
  // 花了 1.5 次：结算 2 次，跑的过程中多扣的那一次退了
  assert.equal(h.record.chargedUnits, 2);
  assert.equal(h.state.wallet, 98);
  assert.deepEqual(h.labels(), ["system:done:开始", "note:done:先查 a", "tool:done:回声 a", "tool:done:回声 b", "system:done:完成"]);
  // 第二轮看得到第一轮的工具结果；系统提示全程是同一份
  assert.match(h.state.calls[1].at(-1)!.content, /【工具结果】/u);
  assert.match(h.state.calls[1].at(-1)!.content, /"text":"a"/u);
  assert.equal(h.state.systemPrompts.size, 1);
  const context = parseAgentTaskContext(h.record.context);
  assert.equal(context.charges.length, 2);
  assert.equal(context.messages[0].kind, "goal");
  assert.match(context.messages[0].content, /【任务】查一下\n【现在】/u);
});

test("快到上限时提示收尾，不再执行工具；最多扣到上限", async () => {
  const h = harness({
    budgetUnits: 6,
    replies: [{ content: call("echo", { text: "a" }), units: 3.5 }, { content: final("按现有资料收尾"), units: 3 }],
    tools: [echoTool],
  });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "done");
  assert.equal(h.record.result, "按现有资料收尾");
  assert.match(h.state.calls[1].at(-1)!.content, /该收尾了/u);
  // 实际花了 6.5 次，只收 6 次
  assert.equal(h.record.chargedUnits, 6);
  assert.ok(h.labels().some((label) => label.includes("开始收尾")));
});

test("收尾那一轮还想调工具：不执行，再要一次成果", async () => {
  const h = harness({
    budgetUnits: 6,
    replies: [{ content: call("echo", { text: "a" }), units: 3.5 }, { content: call("echo", { text: "b" }), units: 0.2 }, { content: final("好"), units: 0.2 }],
    tools: [echoTool],
  });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "done");
  assert.equal(h.record.stepCount, 1);
});

test("上限花完还没做完：停下等追加，追加后从原来的上下文接着做", async () => {
  const h = harness({ budgetUnits: 4, replies: [{ content: call("echo", { text: "a" }), units: 4.2 }, final("补完了")], tools: [echoTool] });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "paused");
  assert.equal(h.record.pauseReason, "budget");
  assert.equal(h.record.chargedUnits, 4);
  const before = parseAgentTaskContext(h.record.context).messages.length;
  h.record.budgetUnits = 10;
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "done");
  assert.equal(h.record.result, "补完了");
  assert.ok(h.state.calls.at(-1)!.length >= before);
  assert.equal(h.record.chargedUnits, 5);
});

test("额度和点数都扣不动：暂停，不欠账", async () => {
  const h = harness({ wallet: 1, replies: [{ content: call("echo", { text: "a" }), units: 1.4 }, final("不该到这")], tools: [echoTool] });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "paused");
  assert.equal(h.record.pauseReason, "quota");
  assert.equal(h.state.wallet, 0);
  assert.equal(h.record.chargedUnits, 1);
  assert.equal(h.record.modelCalls, 1);
});

test("模型一直不通：重试后暂停，进度留着", async () => {
  const h = harness({ replies: [call("echo", { text: "a" }), new Error("AI 请求失败：502")], tools: [echoTool] });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "paused");
  assert.equal(h.record.pauseReason, "upstream");
  assert.equal(h.state.calls.length, 4);
  assert.equal(parseAgentTaskContext(h.record.context).messages.length, 3);
  assert.equal(h.record.chargedUnits, 1);
});

test("一直不按格式回复：任务失败，扣的全退", async () => {
  const h = harness({ replies: ['{"note":"半截'], tools: [echoTool] });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "failed");
  assert.equal(h.record.chargedUnits, 0);
  assert.equal(h.state.wallet, 100);
  assert.equal(h.record.modelCalls, 3);
});

test("收尾时一直写不出成果：把过程里记下的要点交出去，不让前面的白做", async () => {
  const h = harness({
    budgetUnits: 6,
    replies: [{ content: call("echo", { text: "a" }, "a 的结论是 42"), units: 3.5 }, { content: '{"note":"半截', units: 0.1 }],
    tools: [echoTool],
  });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "done");
  assert.match(h.record.result, /a 的结论是 42/u);
  assert.equal(h.record.chargedUnits, 4);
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

test("用着用着电脑掉线，等不回来：停下，标成等电脑", async () => {
  const h = harness({ replies: [call("web_open", { url: "https://example.com" })], tools: [offlineTool], record: { usesNode: true } });
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "paused");
  assert.equal(h.record.pauseReason, "node");
  assert.match(parseAgentTaskContext(h.record.context).messages.at(-1)!.content, /重新连上/u);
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

test("用户点停止：按已经花的结算；服务重启：原样放回队列", async () => {
  const stopOn = (reason: string) => {
    const controller = new AbortController();
    const slow: AgentTaskTool<any> = { ...echoTool, execute: async () => { controller.abort(reason); return { ok: true }; } };
    return { controller, slow };
  };
  const user = stopOn(AGENT_TASK_STOP_REASON.user);
  const a = harness({ replies: [call("echo", { text: "a" }), final("不该到这")], tools: [user.slow] });
  await runAgentTask("t1", user.controller.signal, a.deps);
  assert.equal(a.record.status, "stopped");
  assert.equal(a.record.chargedUnits, 1);
  assert.equal(a.state.calls.length, 1);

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
