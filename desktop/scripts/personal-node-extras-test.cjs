#!/usr/bin/env node
// 拾间节点 0.3.35 新加的本领：按补丁改文件、后台命令、MCP 配置。跑之前要先 npm run build。
//
//   node scripts/personal-node-extras-test.cjs
//
// 补丁守的是：对不上就一个文件都不动；没开完全权限时出不了工作文件夹、写不出能直接运行的文件。

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const dist = path.join(__dirname, "..", "dist", "electron");
let patchModule;
let mcpModule;
let backgroundModule;
let policy;
try {
  patchModule = require(path.join(dist, "personal-node-patch.js"));
  mcpModule = require(path.join(dist, "personal-node-mcp.js"));
  backgroundModule = require(path.join(dist, "personal-node-background.js"));
  policy = require(path.join(dist, "personal-node-policy.js"));
} catch (error) {
  console.error("找不到编译产物，请先执行 npm run build。");
  console.error(error.message);
  process.exit(1);
}

const { parsePatch, applyHunks, applyPatch, resolvePatchPath } = patchModule;
const { parseMcpConfig, mcpResultText } = mcpModule;
const { createBackgroundJobs } = backgroundModule;

let passed = 0;
let failed = 0;
const tests = [];
const check = (name, fn) => tests.push({ name, fn });

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "shijian-patch-"));

check("补丁拆成新增、修改（带改名）、删除三类", () => {
  const ops = parsePatch([
    "*** Begin Patch",
    "*** Add File: notes/a.md",
    "+第一行",
    "+第二行",
    "*** Update File: b.txt",
    "*** Move to: c.txt",
    "@@ 标题",
    " 上文",
    "-旧",
    "+新",
    "*** Delete File: d.txt",
    "*** End Patch",
    ""
  ].join("\n"));
  assert.equal(ops.length, 3);
  assert.deepEqual(ops[0], { kind: "add", path: "notes/a.md", content: "第一行\n第二行\n" });
  assert.equal(ops[1].moveTo, "c.txt");
  assert.equal(ops[1].hunks[0].header, "标题");
  assert.deepEqual(ops[1].hunks[0].lines.map((line) => line.kind), [" ", "-", "+"]);
  assert.equal(ops[2].kind, "delete");
});

check("格式不对的补丁直接拒绝", () => {
  assert.throws(() => parsePatch("*** Update File: a\n-x\n+y\n*** End Patch"), /Begin Patch/u);
  assert.throws(() => parsePatch("*** Begin Patch\n*** Update File: a\n-x\n+y\n"), /End Patch/u);
  assert.throws(() => parsePatch("*** Begin Patch\n*** Add File: a\nno plus\n*** End Patch"), /\+ 开头/u);
});

check("按上下文改中间几行，保留换行风格和行尾", () => {
  const original = "a\r\nb\r\nc\r\nd\r\n";
  const ops = parsePatch("*** Begin Patch\n*** Update File: x\n@@\n b\n-c\n+C\n d\n*** End Patch");
  assert.equal(applyHunks(original, ops[0].hunks, "x"), "a\r\nb\r\nC\r\nd\r\n");
});

check("行尾空白不同也能对上；完全对不上就报错", () => {
  const ops = parsePatch("*** Begin Patch\n*** Update File: x\n@@\n-value = 1\n+value = 2\n*** End Patch");
  assert.equal(applyHunks("value = 1   \nend\n", ops[0].hunks, "x"), "value = 2\nend\n");
  assert.throws(() => applyHunks("other\n", ops[0].hunks, "x"), /对不上/u);
});

check("只有加的行：加在文件末尾；补丁末尾多出的空行不当上下文", () => {
  const ops = parsePatch("*** Begin Patch\n*** Update File: x\n@@\n+tail\n\n*** End Patch");
  assert.equal(applyHunks("head\n", ops[0].hunks, "x"), "head\ntail\n");
});

check("没开完全权限：路径出不了工作文件夹，也写不出能运行的文件", () => {
  const workspace = path.join(tmp, "ws");
  assert.equal(resolvePatchPath("sub/a.md", workspace, false), path.join(workspace, "sub", "a.md"));
  assert.throws(() => resolvePatchPath("../escape.md", workspace, false), /工作文件夹/u);
  assert.throws(() => resolvePatchPath(path.join(tmp, "other.md"), workspace, false), /工作文件夹/u);
  assert.throws(() => resolvePatchPath("run.bat", workspace, false), /能直接运行/u);
  assert.equal(resolvePatchPath(path.join(tmp, "other.md"), workspace, true), path.join(tmp, "other.md"));
});

check("一份补丁有一处对不上，所有文件都不动", async () => {
  const workspace = path.join(tmp, "atomic");
  fs.mkdirSync(workspace, { recursive: true });
  fs.writeFileSync(path.join(workspace, "keep.txt"), "one\ntwo\n");
  await assert.rejects(applyPatch({
    patch: "*** Begin Patch\n*** Add File: new.md\n+hi\n*** Update File: keep.txt\n@@\n-missing\n+x\n*** End Patch"
  }, { workspace, fullAccess: false }), /对不上/u);
  assert.equal(fs.existsSync(path.join(workspace, "new.md")), false);
  assert.equal(fs.readFileSync(path.join(workspace, "keep.txt"), "utf8"), "one\ntwo\n");
});

check("新增、修改、改名、删除一次做完", async () => {
  const workspace = path.join(tmp, "full");
  fs.mkdirSync(workspace, { recursive: true });
  fs.writeFileSync(path.join(workspace, "a.py"), "def main():\n    print(1)\n");
  fs.writeFileSync(path.join(workspace, "old.txt"), "bye\n");
  const result = await applyPatch({
    patch: [
      "*** Begin Patch",
      "*** Add File: docs/readme.md",
      "+# 说明",
      "*** Update File: a.py",
      "*** Move to: main.py",
      "@@ def main():",
      "-    print(1)",
      "+    print(2)",
      "*** Delete File: old.txt",
      "*** End Patch"
    ].join("\n")
  }, { workspace, fullAccess: false });
  assert.deepEqual(result.files.map((file) => file.change), ["add", "move", "delete"]);
  assert.equal(fs.readFileSync(path.join(workspace, "docs", "readme.md"), "utf8"), "# 说明\n");
  assert.equal(fs.readFileSync(path.join(workspace, "main.py"), "utf8"), "def main():\n    print(2)\n");
  assert.equal(fs.existsSync(path.join(workspace, "a.py")), false);
  assert.equal(fs.existsSync(path.join(workspace, "old.txt")), false);
});

check("新增已存在的文件会被拒绝，不会覆盖", async () => {
  const workspace = path.join(tmp, "exists");
  fs.mkdirSync(workspace, { recursive: true });
  fs.writeFileSync(path.join(workspace, "a.md"), "原来的");
  await assert.rejects(applyPatch({ patch: "*** Begin Patch\n*** Add File: a.md\n+新的\n*** End Patch" }, { workspace, fullAccess: true }), /已经有了/u);
  assert.equal(fs.readFileSync(path.join(workspace, "a.md"), "utf8"), "原来的");
});

check("MCP 配置：读 mcpServers，跳过 disabled，写错给原因", () => {
  const parsed = parseMcpConfig(JSON.stringify({
    mcpServers: {
      fs: { command: "npx", args: ["-y", "server-fs", "D:/x"], env: { A: "1", B: 2 } },
      off: { command: "x", disabled: true }
    }
  }));
  assert.equal(parsed.error, undefined);
  assert.deepEqual(parsed.servers, [{ name: "fs", command: "npx", args: ["-y", "server-fs", "D:/x"], env: { A: "1" } }]);
  assert.match(parseMcpConfig("{").error, /JSON/u);
  assert.match(parseMcpConfig("{}").error, /mcpServers/u);
  assert.match(parseMcpConfig(JSON.stringify({ mcpServers: { web: { url: "https://x" } } })).error, /url/u);
  assert.deepEqual(parseMcpConfig("").servers, []);
});

check("MCP 结果转成文字：文字、资源、图片", () => {
  const result = mcpResultText({ content: [{ type: "text", text: "甲" }, { type: "resource", resource: { uri: "file:///a", text: "乙" } }, { type: "image", mimeType: "image/png", data: "xx" }], isError: false });
  assert.equal(result.content, "甲\n乙\n[图片 image/png，没有转成文字]");
  assert.equal(result.isError, false);
  assert.equal(mcpResultText({ content: [], structuredContent: { a: 1 } }).content, "{\"a\":1}");
});

check("节点本领：补丁一直报，后台命令要完全权限，MCP 要配置过", () => {
  assert.ok(policy.nodeFeatures(true, false, false).includes("files.patch"));
  assert.ok(!policy.nodeFeatures(true, false, false).includes("system.bg"));
  assert.ok(policy.nodeFeatures(true, true, false).includes("system.bg"));
  assert.ok(!policy.nodeFeatures(true, true, false).includes("mcp"));
  assert.ok(policy.nodeFeatures(true, true, true).includes("mcp"));
});

check("后台命令：启动、读到输出、结束后有退出码", async () => {
  const jobs = createBackgroundJobs();
  const workspace = path.join(tmp, "bg");
  const command = process.platform === "win32" ? "Write-Output 'hello-bg'" : "echo hello-bg";
  const started = await jobs.start({ command }, { workspace });
  let polled;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    polled = jobs.poll({ id: started.id, offset: 0 });
    if (!polled.running) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(polled.running, false);
  assert.equal(polled.exitCode, 0);
  assert.match(polled.output, /hello-bg/u);
  const again = jobs.poll({ id: started.id, offset: polled.nextOffset });
  assert.equal(again.output, "");
  assert.throws(() => jobs.poll({ id: "nope" }), /没有这条/u);
  jobs.stopAll();
});

(async () => {
  for (const test of tests) {
    try {
      await test.fn();
      passed += 1;
      console.log(`✓ ${test.name}`);
    } catch (error) {
      failed += 1;
      console.error(`✗ ${test.name}\n  ${error && error.stack ? error.stack.split("\n").slice(0, 4).join("\n  ") : error}`);
    }
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${passed} 项通过，${failed} 项失败。`);
  process.exit(failed === 0 ? 0 : 1);
})();
