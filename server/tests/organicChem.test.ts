import assert from "node:assert/strict";
import test from "node:test";
import { looksLikeOrganicFollowUp, looksLikeOrganicMechanism, repairOrganicChem, streamOrganicChem } from "../src/services/organicChem";
import { cleanOrganicMechanism, parseOrganicReply, partialOrganicAnswer, partialOrganicSteps } from "../src/services/organicChem/contract";
import { findOrganicLibraryItem, ORGANIC_LIBRARY } from "../src/services/organicChem/library";
import { sanitizeAssistantImageRead, withAssistantImageText } from "../src/services/assistantImageRead";
import type { PersonalAgentStepEvent } from "../src/services/personalAgent/types";

const mechanism = {
  title: "环氧乙烷开环",
  subtitle: "MeONa",
  steps: [{ title: "开环", conditions: "", reactants: ["[CH3:1][O-:2]", "[CH2:3]1[CH2:4][O:5]1"], products: ["[CH3:1][O:2][CH2:3][CH2:4][O-:5]"], why: "张力大" }],
};
const reply = (value: unknown) => JSON.stringify(value);
/** 分块吐字，模拟流式上游。 */
const runner = (texts: string[]) => {
  const seen: string[] = [];
  return {
    seen,
    modelRunner: async (messages: Array<{ content: unknown }>, onDelta: (delta: string) => Promise<void>) => {
      seen.push(String(messages[messages.length - 1].content));
      const text = texts.shift()!;
      for (let i = 0; i < text.length; i += 17) await onDelta(text.slice(i, i + 17));
      return text;
    },
  };
};

test("问有机机理才走有机机理，药理和课表不走", () => {
  for (const text of ["苯的硝化机理", "SN2 反应机理", "丙酮和 HCN 加成的机理是什么", "帮我推箭头：环氧乙烷开环", "E1 的机理", "环氧乙烷在甲醇钠里开环", "乙酸乙酯酸性水解的机理", "溴苯和氢氧化钠怎么反应", "甲苯硝化的反应历程", "写出丙酮羟醛缩合的过程", "叔丁基溴在水里生成什么，怎么走 SN1"]) {
    assert.equal(looksLikeOrganicMechanism(text), true, text);
  }
  for (const text of ["阿司匹林的作用机制", "这周有哪些课", "青霉素耐药机理", "受体激动剂的作用机理", "学校的奖学金评定机制", "E2 楼在哪里", "", "这周还有哪些课和日程？", "乙醇和头孢一起吃会反应吗", "酒精过敏反应怎么办", "有机化学实验报告怎么写", "苯的性质", "SN1 和 SN2 的区别", "硝化甘油的用途", "氧化还原反应课几点", "帮我把日程加成提醒"]) {
    assert.equal(looksLikeOrganicMechanism(text), false, text);
  }
});

test("上一条是机理时，接着问的话认得出来，换话题认得出来", () => {
  for (const text of ["这里面哪一步最慢，为什么？", "换成酸性呢", "第二步的过渡态长什么样", "产物还能继续反应吗", "为什么不是 SN1"]) assert.equal(looksLikeOrganicFollowUp(text), true, text);
  for (const text of ["宿舍电费还剩多少？", "明晚七点提醒我去开组会", "谢谢", "帮我发帖问问", "这周有什么课"]) assert.equal(looksLikeOrganicFollowUp(text), false, text);
});

test("内置机理只在条件和底物对得上时命中", () => {
  assert.equal(findOrganicLibraryItem("苯的硝化机理")?.id, "nitration");
  assert.equal(findOrganicLibraryItem("乙酸乙酯的碱性水解机理")?.id, "saponification");
  assert.equal(findOrganicLibraryItem("酯的酸性水解机理"), null);
  assert.equal(findOrganicLibraryItem("甲苯的硝化机理"), null);
  assert.equal(findOrganicLibraryItem("丙烯在过氧化物下加 HBr"), null);
  assert.equal(findOrganicLibraryItem("硝化和磺化的区别"), null);
  assert.ok(ORGANIC_LIBRARY.every((item) => item.steps.length > 0));
});

test("模型输出按不可信数据收拾", () => {
  assert.equal(parseOrganicReply("不是 JSON"), null);
  assert.equal(parseOrganicReply("{\"answer\":\"a\",\"mechanism\":null}")?.mechanism, null);
  const cleaned = cleanOrganicMechanism({ title: "x".repeat(99), steps: [{ title: 1, reactants: ["C", 3, "y".repeat(999)], products: "no" }] });
  assert.equal(cleaned?.title.length, 60);
  assert.deepEqual(cleaned?.steps[0].reactants, ["C"]);
  assert.deepEqual(cleaned?.steps[0].products, []);
  assert.equal(cleanOrganicMechanism({ steps: [] }), null);
  assert.equal(partialOrganicAnswer("{\"answer\":\"断\\n键"), "断\n键");
  assert.deepEqual(partialOrganicSteps("{\"answer\":\"\",\"mechanism\":{\"title\":\"t\",\"steps\":[{\"title\":\"一\",\"why\":\"\"},{\"title\":\"二\""), ["一"]);
});

test("命中内置机理不调用模型，重新回答时才调用", async () => {
  const model = runner([reply({ answer: "a", suggestions: [], mechanism })]);
  const hit = await streamOrganicChem({ userId: 1, message: "苯的硝化机理", history: [], ...model });
  assert.equal(hit.chem.source, "library");
  assert.equal(hit.chem.mechanism?.id, "nitration");
  assert.equal(hit.chem.ticket, undefined);
  assert.equal(model.seen.length, 0);
  const fresh = await streamOrganicChem({ userId: 1, message: "苯的硝化机理", history: [], skipLibrary: true, ...model });
  assert.equal(fresh.chem.source, "ai");
  assert.equal(model.seen.length, 1);
});

test("边写边推文字和步骤；核对没过最多改两次，票据一次性且只认本人", async () => {
  const steps: PersonalAgentStepEvent[] = [];
  let text = "";
  const model = runner([
    reply({ answer: "先讲一句。", suggestions: ["追问"], mechanism }),
    reply({ answer: "改过了。", suggestions: [], mechanism }),
    reply({ answer: "又改了。", suggestions: [], mechanism }),
  ]);
  const first = await streamOrganicChem({
    userId: 7, message: "环氧乙烷开环的机理", history: [{ role: "user", content: "你好" }],
    onStep: (step) => { steps.push(step); }, onAnswerDelta: (delta) => { text += delta; }, ...model,
  });
  assert.equal(text, "先讲一句。");
  assert.ok(steps.some((step) => step.label === "第 1 步 · 开环"));
  assert.deepEqual(first.suggestions, ["追问"]);
  const ticket = first.chem.ticket!;
  assert.ok(ticket);
  assert.equal(await repairOrganicChem({ userId: 8, ticket, problems: ["x"], ...model }), null, "别人的票据不能用");
  const second = await repairOrganicChem({ userId: 7, ticket, problems: ["第 1 步「氢守恒」不通过"], ...model });
  assert.equal(second?.answer, "改过了。");
  assert.match(model.seen[1], /氢守恒/u);
  assert.equal(await repairOrganicChem({ userId: 7, ticket, problems: ["x"], ...model }), null, "用过的票据作废");
  const third = await repairOrganicChem({ userId: 7, ticket: second!.chem.ticket!, problems: ["x"], ...model });
  assert.equal(third?.chem.ticket, undefined, "两次以后不再发票据");
});

test("追问某一步时带上位置，不再要机理", async () => {
  const model = runner([reply({ answer: "σ 电子回到氧上。", suggestions: [], mechanism: null })]);
  const res = await streamOrganicChem({
    userId: 1, message: "为什么", history: [], context: { title: "开环", step: 0, stepTitle: "开环", reactants: ["C"], products: ["O"], arrow: "C–O 键的电子移到 O 上" }, ...model,
  });
  assert.equal(res.chem.mechanism, null);
  assert.match(model.seen[0], /点选的箭头：C–O/u);
});

test("没写完整的输出按失败退回额度", async () => {
  const res = await streamOrganicChem({ userId: 1, message: "环氧开环机理", history: [], ...runner(["{\"answer\":\"半截"]) });
  assert.equal(res.fallback, true);
  assert.equal(res.chem.mechanism, null);
});

test("读图结果规整成文字，接在问题后面", () => {
  const read = sanitizeAssistantImageRead({ text: " 题目 ", kind: "organic", unsure: ["第 3 行", "", 4] });
  assert.deepEqual([read.ok, read.text, read.kind, read.unsure], [true, "题目", "organic", ["第 3 行", "4"]]);
  assert.equal(sanitizeAssistantImageRead({ text: "a", kind: "?" }).kind, "other");
  assert.equal(sanitizeAssistantImageRead({}).ok, false);
  assert.match(withAssistantImageText("", "题目"), /\[图片内容\]\n题目$/u);
});
