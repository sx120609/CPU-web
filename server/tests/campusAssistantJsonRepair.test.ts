import assert from "node:assert/strict";
import test from "node:test";
import { escapeControlCharactersInJsonStrings, normalizeAssistantResponse, normalizeCampusAssistantAnswerText, parseAssistantJson } from "../src/services/campusAssistant";
import { normalizeAiTextControlEscapes } from "../../web/src/utils/markdownNormalize";

test("拾间AI 接受字符串里直接换行的 JSON 回复", () => {
  const raw = "{\"answer\":\"第一段\n\n第二段\t结尾\",\"actionIds\":[],\n\"suggestions\":[\"再问\"]}";
  assert.deepEqual(parseAssistantJson(raw), {
    answer: "第一段\n\n第二段\t结尾",
    actionIds: [],
    suggestions: ["再问"],
  });
  assert.equal(
    escapeControlCharactersInJsonStrings("{\"a\":\"x\\\"\ny\"}\n"),
    "{\"a\":\"x\\\"\\ny\"}\n",
  );
});

test("拾间AI 对没有 JSON 模式的模型接受完整的纯文字回答，并在失败时带上原始回复", () => {
  assert.deepEqual(
    parseAssistantJson("鸭粪的气味和牛粪、鸡粪一样难闻。", { allowPlainText: true }),
    { answer: "鸭粪的气味和牛粪、鸡粪一样难闻。", actionIds: [], suggestions: [] },
  );
  assert.throws(
    () => parseAssistantJson("这不是 JSON"),
    (error: Error & { rawContent?: string }) => error.message === "拾间AI返回格式异常" && error.rawContent === "这不是 JSON",
  );
});

test("模型在纯文本回答里把公式反斜杠写成两个时减半，正常的换行不动", () => {
  // 2026-12-02 线上“三种含量测定方法对比”：Claude 没按 JSON 输出，按提示把反斜杠写了两个，原样进了页面
  const doubled = "紫外，对照品比较法：\n\n$$c_X = c_R \\\\times \\\\frac{A_X}{A_R}$$\n\n吸收系数（$E_{1cm}^{1\\\\%}$ 为百分吸收系数）";
  const expected = "紫外，对照品比较法：\n\n$$c_X = c_R \\times \\frac{A_X}{A_R}$$\n\n吸收系数（$E_{1cm}^{1\\%}$ 为百分吸收系数）";
  const plain = parseAssistantJson(doubled, { allowPlainText: true }) as { answer: string };
  assert.equal(normalizeAssistantResponse(plain, []).answer, expected);
  assert.equal(normalizeCampusAssistantAnswerText(doubled), expected);
  assert.equal(normalizeAiTextControlEscapes(doubled), expected);
  assert.equal(normalizeCampusAssistantAnswerText(expected), expected);
  // 方程组里的换行和单反斜杠命令并存，不能减半；只有换行、没有命令的也不动；公式外的不动
  for (const ok of [
    "$$\\begin{cases} x = 1 \\\\ y = \\frac{1}{2} \\end{cases}$$",
    "$$a \\\\ b$$",
    "代码里的 \\\\times 不在公式里",
  ]) {
    assert.equal(normalizeCampusAssistantAnswerText(ok), ok);
    assert.equal(normalizeAiTextControlEscapes(ok), ok);
  }
  // 二次转义的方程组整段成对，减半后还是合法的换行
  assert.equal(
    normalizeCampusAssistantAnswerText("$$\\\\begin{aligned} a &= 1 \\\\\\\\ b &= 2 \\\\end{aligned}$$"),
    "$$\\begin{aligned} a &= 1 \\\\ b &= 2 \\end{aligned}$$",
  );
});
