import assert from "node:assert/strict";
import test from "node:test";
import {
  buildNamingTemplate,
  describeCustomPattern,
  describeFileTypes,
  detectFieldFormat,
  fieldFormatPattern,
  parseNamingTemplate,
  sampleIdentityValue,
} from "../src/views/services/filestore/editorModel";

test("命名规则拆成几段后能原样拼回去", () => {
  for (const template of ["{name}-{student_id}", "{class_name}_{name}_作业1", "{name} {student_id|last:2}", "{name}-{student_id}-{q_1}"]) {
    const parsed = parseNamingTemplate(template);
    assert.ok(parsed, template);
    assert.equal(buildNamingTemplate(parsed.parts, parsed.sep), template);
  }
  assert.deepEqual(parseNamingTemplate("{name}-{student_id}")?.parts.map((part) => part.kind === "token" && part.key), ["name", "student_id"]);
});

test("两个变量直接相连的旧规则拆不开，交给手动编辑", () => {
  assert.equal(parseNamingTemplate("{name}{student_id}"), null);
});

test("身份字段的格式在预设和正则之间来回换", () => {
  assert.deepEqual(detectFieldFormat(fieldFormatPattern("digits_n", 10)), { kind: "digits_n", digits: 10 });
  assert.equal(detectFieldFormat(fieldFormatPattern("chinese_name")).kind, "chinese_name");
  assert.equal(detectFieldFormat("").kind, "any");
  assert.equal(detectFieldFormat("^2020\\d{6}$").kind, "custom");
  assert.equal(describeCustomPattern("^2020\\d{6}$"), "以 2020 开头、共 10 位的数字");
});

test("文件格式和示例值说成人话", () => {
  assert.equal(describeFileTypes(["pdf", "doc", "docx", "txt"]), "PDF、Word、txt");
  assert.equal(describeFileTypes([]), "任意格式");
  assert.equal(sampleIdentityValue({ id: "student_id", key: "student_id", label: "学号", required: true, pattern: "^2020\\d{6}$", placeholder: "例如 2020240444" }), "2020240444");
  assert.equal(sampleIdentityValue({ id: "name", key: "name", label: "姓名", required: true, pattern: "", placeholder: "请输入中文姓名" }), "张三");
  assert.equal(sampleIdentityValue({ id: "group", key: "group", label: "组别", required: true, pattern: "", placeholder: "例如 第 3 组" }), "第 3 组");
  assert.equal(sampleIdentityValue({ id: "class_name", key: "class_name", label: "班级", required: true, pattern: "", placeholder: "例如 药学 2 班，写全称" }), "药学 2 班");
  assert.equal(sampleIdentityValue({ id: "room", key: "room", label: "编号", required: true, pattern: "^A\\d{3}$", placeholder: "例如 A101 这样的编号" }), "A101");
});
