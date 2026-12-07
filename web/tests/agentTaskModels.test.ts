import assert from "node:assert/strict";
import test from "node:test";
import { compareModels, groupModels, OTHER_MODEL_GROUP } from "../src/utils/agentTaskModels";

// 照木瓜API 的模型列表（2026-12-06）取的一部分，顺序是 /v1/models 给的字母序。
const ids = [
  "claude-fable-5", "claude-fable-5-1", "claude-fable-5-2", "claude-haiku-5-5", "claude-opus-4-7", "claude-opus-4-8", "claude-opus-5", "claude-opus-5-5",
  "deepseek-v4-pro", "deepseek-v4-pro-0813", "deepseek-v4.1-flash",
  "gemini-3.8-flash", "gemini-4-carbon",
  "gpt-5.6-sol", "gpt-6-astra", "gpt-6-sol", "gpt-6.1-sol", "gpt-6.2-astra", "gpt-6.2-sol", "gpt-image-2.6",
  "grok-4.6", "grok-4.7",
  "mugua/step-5-preview",
];
const vendorOf = (id: string) => (
  id.startsWith("claude") ? "Anthropic"
    : id.startsWith("gpt") ? "OpenAI"
      : id.startsWith("gemini") ? "Google"
        : id.startsWith("deepseek") ? "DeepSeek"
          : id.startsWith("grok") ? "xAI" : ""
);
const details = Object.fromEntries(ids.map((id) => [id, { vendor: vendorOf(id), image: id.includes("image") }]));

test("同一系列排在一起，系列里新版本在前", () => {
  const sorted = (list: string[]) => [...list].sort(compareModels);
  assert.deepEqual(sorted(["claude-opus-4-8", "claude-fable-5", "claude-opus-5-5", "claude-fable-5-2", "claude-opus-5", "claude-fable-5-1"]),
    ["claude-fable-5-2", "claude-fable-5-1", "claude-fable-5", "claude-opus-5-5", "claude-opus-5", "claude-opus-4-8"]);
  assert.deepEqual(sorted(["gpt-5.6-sol", "gpt-6-astra", "gpt-6-sol", "gpt-6.1-sol", "gpt-6.2-astra", "gpt-6.2-sol", "gpt-10-sol"]),
    ["gpt-6.2-astra", "gpt-6-astra", "gpt-10-sol", "gpt-6.2-sol", "gpt-6.1-sol", "gpt-6-sol", "gpt-5.6-sol"]);
  // 带 "vendor/" 前缀的和不带的算同一个系列
  assert.deepEqual(sorted(["mugua/glm-5.3-flash", "glm-5.4", "glm-5.3-flash", "glm-5.3"]), ["glm-5.4", "glm-5.3", "glm-5.3-flash", "mugua/glm-5.3-flash"]);
});

test("按中转站标的厂商分组：DeepSeek、OpenAI 在最前，其余模型多的组在前，没标厂商的进“其他”垫底，出图模型不列", () => {
  const groups = groupModels(ids, details);
  assert.deepEqual(groups.map((group) => group.name), ["DeepSeek", "OpenAI", "Anthropic", "Google", "xAI", OTHER_MODEL_GROUP]);
  assert.deepEqual(groups[0].models, ["deepseek-v4.1-flash", "deepseek-v4-pro", "deepseek-v4-pro-0813"]);
  assert.deepEqual(groups[2].models.slice(0, 4), ["claude-fable-5-2", "claude-fable-5-1", "claude-fable-5", "claude-haiku-5-5"]);
  assert.deepEqual(groups[1].models, ["gpt-6.2-astra", "gpt-6-astra", "gpt-6.2-sol", "gpt-6.1-sol", "gpt-6-sol", "gpt-5.6-sol"]);
  assert.deepEqual(groups.at(-1)?.models, ["mugua/step-5-preview"]);
  assert.equal(groups.flatMap((group) => group.models).length, ids.length - 1);

  // 顺序不跟着当前选的模型变；正选着的出图模型留在列表里
  assert.deepEqual(groupModels(ids, details, { selected: "grok-4.7" }).map((group) => group.name), groups.map((group) => group.name));
  assert.ok(groupModels(ids, details, { selected: "gpt-image-2.6" })[1].models.includes("gpt-image-2.6"));
});

test("搜索：匹配模型名或分组名，空的组不显示", () => {
  assert.deepEqual(groupModels(ids, details, { query: "sol" }), [{ name: "OpenAI", models: ["gpt-6.2-sol", "gpt-6.1-sol", "gpt-6-sol", "gpt-5.6-sol"] }]);
  assert.deepEqual(groupModels(ids, details, { query: " Google " }), [{ name: "Google", models: ["gemini-4-carbon", "gemini-3.8-flash"] }]);
  assert.deepEqual(groupModels(ids, details, { query: "4" }).map((group) => group.name), ["DeepSeek", "Anthropic", "Google", "xAI"]);
  assert.deepEqual(groupModels(ids, details, { query: "没有这个" }), []);
});

test("中转站没标厂商：按模型名开头归类，落单的并进“其他”；只有一组时不带组名", () => {
  const groups = groupModels(ids, {});
  assert.deepEqual(groups.map((group) => group.name), ["deepseek", "gpt", "claude", "gemini", "grok", OTHER_MODEL_GROUP]);
  assert.deepEqual(groups.at(-1)?.models, ["mugua/step-5-preview"]);
  // 没有详情时认不出出图模型，照常列出
  assert.ok(groups[1].models.includes("gpt-image-2.6"));

  assert.deepEqual(groupModels(["claude-opus-5", "claude-opus-5-5"], {}), [{ name: "", models: ["claude-opus-5-5", "claude-opus-5"] }]);
  assert.deepEqual(groupModels(["alpha-1", "beta-2"], {}), [{ name: "", models: ["alpha-1", "beta-2"] }]);
  assert.deepEqual(groupModels([], {}), []);
});
