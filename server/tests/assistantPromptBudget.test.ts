import assert from "node:assert/strict";
import test from "node:test";
import { PROMPT_CACHE_BREAK, splitPromptCacheBlocks, stripPromptCacheBreaksFromBody } from "../src/services/aiPromptCache";
import { claudeThinkingFields, readAiJsonTextStream, toAnthropicMessagesBody } from "../src/services/aiJsonApi";
import { compactAssistantHistory, selectRelevantKnowledge } from "../src/services/assistantPromptBudget";
import { buildAssistantMessages, listCampusAssistantActions, loadCampusAssistantKnowledge, needsCampusKnowledge, selectCampusAssistantKnowledge } from "../src/services/campusAssistant";
import { getFeatures } from "../src/services/siteSettings";
import { findOrganicLibraryItem } from "../src/services/organicChem/library";
import { organicQuestionKind, parseOrganicReply } from "../src/services/organicChem/contract";
import { mayNeedOrganicMechanism, parseOrganicTriage } from "../src/services/organicChem/triage";
import { createAiMeter, beginMeteredLog, meterAiResponse, resetAiCostForTests, runWithAiMeter, takeMeteredLog } from "../src/services/aiCost";

const turn = (role: "user" | "assistant", content: string) => ({ role, content });

test("历史按总量收：最近一条回答留得多，更早的只留开头，长对话不会越滚越大", () => {
  const history = Array.from({ length: 30 }, (_, i) => turn(i % 2 ? "assistant" : "user", (i % 2 ? "答" : "问").repeat(3000)));
  const kept = compactAssistantHistory(history);
  assert.ok(kept.length <= 10);
  assert.ok(kept.reduce((sum, item) => sum + item.content.length, 0) <= 6_100);
  assert.ok(kept.at(-1)!.content.length > 1_900);
  assert.ok(kept.filter((item) => item.role === "assistant").slice(0, -1).every((item) => item.content.length <= 501));
  assert.deepEqual(compactAssistantHistory([turn("user", "你好"), turn("assistant", "在")]), [turn("user", "你好"), turn("assistant", "在")]);
  assert.deepEqual(compactAssistantHistory([]), []);
});

test("站内说明只带相关的，问题命中的入口全带，平台身份始终带", () => {
  const entries = [{ id: "a", fact: "平台身份" }, { id: "b", fact: "课表可以导出到手机日历" }, { id: "c", fact: "鸣谢墙和点数" }, { id: "d", fact: "失物招领" }];
  assert.deepEqual(selectRelevantKnowledge(entries, { message: "课表怎么导出到日历", isDirect: () => false }).map((x) => x.id), ["a", "b"]);
  assert.deepEqual(selectRelevantKnowledge(entries, { message: "你好", isDirect: (x) => x.id === "d" }).map((x) => x.id), ["a", "d"]);
  const ids = ["home", "campus-assistant", "services", "profile"];
  const hello = selectCampusAssistantKnowledge(ids, "你好", []);
  assert.ok(hello.length <= 3, String(hello.length));
  assert.ok(selectCampusAssistantKnowledge(ids, "学习通刷课用什么", []).some((x) => x.fact.includes("学习通")));
  assert.ok(selectCampusAssistantKnowledge(ids, "AI 额度和点数怎么算", []).some((x) => x.fact.includes("AI 点数")));
});

test("不变的规则在缓存断点之前，两个不同的问题前缀完全一样", () => {
  const ctx = { features: getFeatures(), forumAccessEnabled: true, loggedIn: true, schoolId: "cpu" };
  const actions = listCampusAssistantActions(ctx as any);
  const prompt = (q: string) => String(buildAssistantMessages(q, [], actions, true, "claude-opus-5-5")[0].content);
  const [first, second] = [prompt("宿舍电费在哪查"), prompt("补考怎么申请")];
  assert.equal(first.split(PROMPT_CACHE_BREAK)[0], second.split(PROMPT_CACHE_BREAK)[0]);
  assert.match(first.split(PROMPT_CACHE_BREAK)[1], /^knowledge=/);
});

test("发往 Claude 时只缓存断点之前的段，其他协议去掉标记", () => {
  const body = { model: "claude-opus-5-5", messages: [{ role: "system", content: `固定${PROMPT_CACHE_BREAK}本轮` }, { role: "user", content: "问" }] };
  const claude = toAnthropicMessagesBody(body, { cacheSystemPrompt: true }) as any;
  assert.deepEqual(claude.system, [{ type: "text", text: "固定", cache_control: { type: "ephemeral" } }, { type: "text", text: "本轮" }]);
  const plain = toAnthropicMessagesBody({ ...body, messages: [{ role: "system", content: "一段" }, body.messages[1]] }, { cacheSystemPrompt: true }) as any;
  assert.deepEqual(plain.system, [{ type: "text", text: "一段", cache_control: { type: "ephemeral" } }]);
  assert.equal((stripPromptCacheBreaksFromBody(body).messages[0] as any).content, "固定\n本轮");
  assert.equal((stripPromptCacheBreaksFromBody(body).messages[1] as any).content, "问");
  assert.equal(splitPromptCacheBlocks(["1", "2", "3", "4"].join(PROMPT_CACHE_BREAK)).length, 3);
});

test("打招呼和查本人数据不检索学校文件，问规定照常检索", () => {
  for (const q of ["你好", "谢谢！", "好的"]) assert.equal(needsCampusKnowledge(q, []), false, q);
  assert.equal(needsCampusKnowledge("宿舍电费还剩多少？", ["life_dorm_electric"]), false);
  assert.equal(needsCampusKnowledge("绩点不够怎么申请保研", ["academic_grades_analysis"]), true);
  assert.equal(needsCampusKnowledge("补办学生证找哪个部门", []), true);
});

test("像化学的才去问模型要不要画，解析失败返回 null", () => {
  for (const q of ["给我介绍一下费歇尔吲哚合成法", "傅克反应是什么", "Diels-Alder"]) assert.equal(mayNeedOrganicMechanism(q, []), true, q);
  for (const q of ["宿舍电费还剩多少？", "这周有哪些课", "谢谢"]) assert.equal(mayNeedOrganicMechanism(q, []), false, q);
  const history = [turn("user", "给我介绍一下费歇尔吲哚合成法"), turn("assistant", "芳基肼与酮在酸催化下缩合成腙，再发生重排和环化，失去氨得到吲哚。")] as any;
  assert.equal(mayNeedOrganicMechanism("写一下整个过程", history), true);
  assert.equal(mayNeedOrganicMechanism("写一下整个过程", [turn("user", "奖学金"), turn("assistant", "按学院细则评。")] as any), false);
  assert.deepEqual(parseOrganicTriage('好的 {"draw":true,"question":" 苯肼和丙酮 "}'), { draw: true, question: "苯肼和丙酮" });
  assert.equal(parseOrganicTriage("不知道"), null);
  assert.equal(parseOrganicTriage('{"draw":"yes"}'), null);
});

test("回答过程中另跑一次的调用记在自己的日志上", async () => {
  resetAiCostForTests();
  const call = (n: number) => meterAiResponse(new Response(JSON.stringify({ usage: { prompt_tokens: n, completion_tokens: 0 } }), { headers: { "content-type": "application/json" } }), { scene: "assistant", model: "m", provider: "openai", requestText: () => "", webSearch: false });
  await runWithAiMeter(createAiMeter(), async () => {
    beginMeteredLog(1);
    await call(100);
    beginMeteredLog(2);
    await call(7);
    assert.equal(takeMeteredLog(2)?.inputTokens, 7);
    await call(50);
    assert.equal(takeMeteredLog(1)?.inputTokens, 150);
  });
});

test("换了话题的短问题不被上一问带偏，照样查得到学校文件", async () => {
  const context = { features: { ...getFeatures(), forum: false, coursereview: false }, forumAccessEnabled: false, loggedIn: true, schoolId: "cpu" } as any;
  const history = [turn("user", "给我介绍一下费歇尔吲哚合成法"), turn("assistant", "芳基肼与酮缩合成腙。")];
  assert.ok((await loadCampusAssistantKnowledge("补考怎么申请", history, context)).length > 0);
});

test("思考强度和思考摘要只给认得它们的 Claude，正文和思考分开读", async () => {
  assert.deepEqual(claudeThinkingFields("claude-opus-5-5", { effort: "low", showThinking: true }), { output_config: { effort: "low" }, thinking: { type: "adaptive", display: "summarized" } });
  assert.deepEqual(claudeThinkingFields("claude-sonnet-4-5", { effort: "low", showThinking: true }), {});
  assert.deepEqual(claudeThinkingFields("gpt-6-luna", { effort: "low" }), {});
  const event = (delta: object) => `data: ${JSON.stringify({ type: "content_block_delta", delta })}\n\n`;
  const body = event({ type: "thinking_delta", thinking: "先看亚胺离子。" }) + event({ type: "text_delta", text: "答案" });
  let thought = "", text = "";
  const all = await readAiJsonTextStream(new Response(body, { headers: { "content-type": "text/event-stream" } }), "anthropic_messages", (d) => { text += d; }, undefined, (d) => { thought += d; });
  assert.deepEqual([all, text, thought], ["答案", "答案", "先看亚胺离子。"]);
});

test("费歇尔吲哚走机理库，换了底物不算命中", () => {
  for (const q of ["给我介绍一下费歇尔吲哚合成法", "写出苯肼和丙酮在酸催化下费歇尔吲哚合成的机理", "请介绍苯肼与丙酮在酸性加热条件下进行的费歇尔吲哚合成法，并画出逐步反应机理。"]) assert.equal(findOrganicLibraryItem(q)?.id, "fischer-indole", q);
  assert.equal(findOrganicLibraryItem("苯肼和环己酮的费歇尔吲哚合成机理"), null);
  assert.ok(findOrganicLibraryItem("费歇尔吲哚")?.intro);
  // 光提到同样的底物不算：克莱森缩合、费歇尔酯化、费歇尔投影式都不是库里的反应
  for (const q of ["写出乙酸乙酯在乙醇钠作用下克莱森酯缩合的机理", "介绍一下克莱森酯缩合", "乙酸和乙醇的费歇尔酯化机理", "费歇尔投影式怎么看", "丙酮的羰基还原", "丙烯和溴的加成"]) assert.equal(findOrganicLibraryItem(q), null, q);
  assert.equal(findOrganicLibraryItem("费歇尔吲哚合成有什么应用"), null);
  assert.equal(findOrganicLibraryItem("乙酸乙酯的皂化机理")?.id, "saponification");
});

test("合成路线换成净反应步骤来画，填空题逐空写进回答，题型提示照上游判断", () => {
  const route = parseOrganicReply(JSON.stringify({ answer: "**两步**", suggestions: [], mechanism: null, synthesis: {
    title: "由苯合成苯乙酮", retrosynthesis: [{ target: "CC(=O)c1ccccc1", precursors: ["c1ccccc1", "CC(=O)Cl"], note: "傅克酰基化" }],
    steps: [{ title: "傅克酰基化", reactants: ["c1ccccc1", "CC(=O)Cl"], products: ["CC(=O)c1ccccc1", "Cl"], reagents: "AlCl₃", conditions: "Δ" }] } }))!;
  assert.equal(route.mechanism?.steps[0].step_kind, "net");
  assert.equal(route.mechanism?.steps[0].conditions, "AlCl₃，Δ");
  assert.match(route.answer, /逆合成[\s\S]*\{\{mol:CC\(=O\)c1ccccc1\}\} ⇒/u);
  const fill = parseOrganicReply(JSON.stringify({ answer: "", suggestions: [], mechanism: null, synthesis: null, blanks: [{ label: "空1", value: "{{mol:CCO}}", reason: "还原" }] }))!;
  assert.equal(fill.answer, "- **空1**：{{mol:CCO}}\n  还原");
  assert.equal(organicQuestionKind("如何由苯合成间硝基苯乙酮"), "synthesis");
  assert.equal(organicQuestionKind("完成下列反应式：CH3CH2Br + NaCN → ?"), "fill");
  assert.equal(organicQuestionKind("黄鸣龙还原的机理"), "named-mechanism");
  assert.equal(organicQuestionKind("SN2 和 SN1 的区别"), "general");
});
