import assert from "node:assert/strict";
import test from "node:test";
import { filestoreNamingData } from "../src/services/filestoreNaming";
import { parseTaskDraft } from "../src/services/filestoreTaskDraft";

const now = new Date("2026-11-29T04:00:00Z");

test("AI 草稿换成任务配置，只用预设的格式和命名", () => {
  const draft = parseTaskDraft(JSON.stringify({
    title: "药理学实验报告",
    description: "请交 PDF 或 Word",
    deadline: "2026-12-04 22:00",
    fields: [{ kind: "name" }, { kind: "student_id", digits: 10 }, { kind: "custom", label: "宿舍号" }],
    questions: [{ label: "是否需要纸质版", type: "single", options: ["需要", "不需要"] }],
    fileTypes: ["pdf", "word"],
    maxCount: 2,
    maxSizeMb: 500,
    naming: ["name", "student_id", "q1", "text:实验报告"],
  }), "", now);
  assert.equal(draft.title, "药理学实验报告");
  assert.equal(draft.deadline, "2026-12-04T14:00:00.000Z");
  assert.deepEqual(draft.fields.map((field) => [field.key, field.label, field.pattern]), [
    ["name", "姓名", "^[\\u4e00-\\u9fa5·]{2,20}$"],
    ["student_id", "学号", "^\\d{10}$"],
    ["field_3", "宿舍号", ""],
  ]);
  assert.deepEqual(draft.surveyFields[0].options, ["需要", "不需要"]);
  assert.deepEqual(draft.fileRules, { allowedTypes: ["pdf", "doc", "docx"], maxSizeMb: 20, maxCount: 2 });
  assert.equal(draft.renameTemplate, "{name}-{student_id}-{q_1}-实验报告");
});

test("模型输出乱码时落到可用的默认值", () => {
  const draft = parseTaskDraft("抱歉我不明白", "收证件照", now);
  assert.equal(draft.title, "收证件照");
  assert.deepEqual(draft.fields.map((field) => field.key), ["name", "student_id"]);
  assert.equal(draft.renameTemplate, "{name}-{student_id}");
  assert.equal(draft.deadline, null);
  assert.deepEqual(draft.fileRules.allowedTypes, []);
});

test("过去的截止时间和未知的命名部分被丢掉", () => {
  const draft = parseTaskDraft("```json\n{\"deadline\":\"2020-01-01\",\"fields\":[{\"kind\":\"exam_id\"}],\"naming\":[\"q9\",\"bogus\"]}\n```", "", now);
  assert.equal(draft.deadline, null);
  assert.equal(draft.renameTemplate, "{exam_id}");
});

test("文件命名可以用问卷答案，身份字段同名时优先", () => {
  assert.deepEqual(
    filestoreNamingData({ name: "张三" }, { q_1: "需要", q_2: ["A", "B"], name: "别的" }),
    { q_1: "需要", q_2: "A、B", name: "张三" },
  );
});
