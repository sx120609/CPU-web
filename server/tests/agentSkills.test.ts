import assert from "node:assert/strict";
import test from "node:test";
import { agentCategoryPermission, agentToolCategory, resolveAgentPermissionLevels } from "../src/services/agentTask/permissions";
import { SKILL_LIBRARY } from "../src/services/agentTask/skillLibrary";
import { SkillFormatError, cleanSkillFiles, parseSkillMarkdown } from "../src/services/agentTask/skills";
import { patchPaths, patchStaysInWorkspace } from "../src/services/agentTask/tools";

test("SKILL.md：读出 name、description 和正文，多行简介合成一行", () => {
  const parsed = parseSkillMarkdown("\uFEFF---\r\nname: exam-plan\r\ndescription: >\r\n  按考试日期\r\n  排复习计划\r\n---\r\n\r\n# 做法\r\n先列考试。\r\n");
  assert.equal(parsed.name, "exam-plan");
  assert.equal(parsed.description, "按考试日期 排复习计划");
  assert.equal(parsed.body, "# 做法\n先列考试。");
  assert.equal(parseSkillMarkdown("---\nname: \"带引号\"\ndescription: 'x'\n---\n正文").name, "带引号");
});

test("SKILL.md：缺头、名字带空格、没简介、没正文都不收", () => {
  assert.throws(() => parseSkillMarkdown("# 只有正文"), SkillFormatError);
  assert.throws(() => parseSkillMarkdown("---\nname: a b\ndescription: x\n---\n正文"), SkillFormatError);
  assert.throws(() => parseSkillMarkdown("---\nname: ok\n---\n正文"), SkillFormatError);
  assert.throws(() => parseSkillMarkdown("---\nname: ok\ndescription: x\n---\n   "), SkillFormatError);
});

test("附带文件：只收技能文件夹里的相对路径，越界的整个不收", () => {
  const files = cleanSkillFiles([{ path: "./scripts\\run.py", content: "print(1)" }, { path: "SKILL.md", content: "dup" }]);
  assert.deepEqual(files.map((file) => file.path), ["scripts/run.py"]);
  for (const path of ["../escape.txt", "/etc/passwd", "C:/Windows/x.txt", "a//b.txt"]) {
    assert.throws(() => cleanSkillFiles([{ path, content: "x" }]), SkillFormatError, path);
  }
  assert.throws(() => cleanSkillFiles([{ path: "bin.dat", content: "a\u0000b" }]), SkillFormatError);
});

test("内置技能库的每一份都能通过解析", () => {
  assert.ok(SKILL_LIBRARY.length >= 4);
  for (const item of SKILL_LIBRARY) assert.doesNotThrow(() => parseSkillMarkdown(item.markdown), item.id);
});

test("补丁：相对路径算工作文件夹里的事，绝对路径、~ 和 .. 要完全权限", () => {
  const inside = "*** Begin Patch\n*** Update File: notes/a.md\n@@\n-x\n+y\n*** Add File: b.csv\n+1\n*** End Patch";
  assert.deepEqual(patchPaths(inside), ["notes/a.md", "b.csv"]);
  assert.equal(patchStaysInWorkspace(inside), true);
  for (const path of ["C:/Users/a.txt", "/home/a.txt", "~/a.txt", "../a.txt", "a/../../b.txt"]) {
    assert.equal(patchStaysInWorkspace(`*** Begin Patch\n*** Update File: ${path}\n@@\n-x\n+y\n*** End Patch`), false, path);
  }
  assert.equal(patchStaysInWorkspace("*** Begin Patch\n*** Update File: a.md\n*** Move to: /tmp/a.md\n@@\n-x\n+y\n*** End Patch"), false);
  assert.equal(patchStaysInWorkspace("没有文件头"), false);
});

test("新工具归类：MCP 默认先问，后台命令算运行命令，读输出算看文件", () => {
  const levels = resolveAgentPermissionLevels({});
  assert.equal(agentToolCategory("mcp_call"), "mcp");
  assert.equal(agentCategoryPermission(levels, "mcp"), "ask");
  assert.equal(agentToolCategory("computer_start"), "computer");
  assert.equal(agentToolCategory("computer_output"), "computerRead");
  assert.equal(agentToolCategory("skill_read"), "read");
  assert.equal(agentCategoryPermission(resolveAgentPermissionLevels({ mcp: "deny" }), "mcp"), "deny");
});
