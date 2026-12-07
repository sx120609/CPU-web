import assert from "node:assert/strict";
import test from "node:test";
import { Marked } from "marked";
import { doubleTildeStrikethroughOnly, normalizeAdjacentStrongDelimiters, normalizeAiTextControlEscapes, restoreSwallowedLatexEscapes } from "../src/utils/markdownNormalize";

test("公式里被吃掉的反斜杠补回来", () => {
  const broken = "1. 快：$$\\mathrm{HNO_3 + 2H_2SO_4 \nightleftharpoons NO_2^+}$$ 很快";
  assert.equal(normalizeAiTextControlEscapes(broken), "1. 快：$$\\mathrm{HNO_3 + 2H_2SO_4 \\rightleftharpoons NO_2^+}$$ 很快");
  assert.equal(restoreSwallowedLatexEscapes("$a \rightarrow b$").includes("\r"), false);
  assert.equal(restoreSwallowedLatexEscapes("$a \times b$ 和 $\frac{1}{2}$，$\beta$"), "$a \\times b$ 和 $\\frac{1}{2}$，$\\beta$");
  assert.equal(restoreSwallowedLatexEscapes("$x \neq y$"), "$x \\neq y$");
});

test("没有被吃掉的公式、公式外的换行和表格不动", () => {
  const ok = "第一行\n$$\nE = mc^2\n$$\n第二行 $\\rightleftharpoons$";
  assert.equal(normalizeAiTextControlEscapes(ok), ok);
  assert.equal(normalizeAiTextControlEscapes("价格 $5\n右边 $6"), "价格 $5\n右边 $6");
  assert.equal(normalizeAiTextControlEscapes("甲\\n乙"), "甲\n乙");
});

test("公式里二次转义的 LaTeX 命令不还原成换行", () => {
  assert.equal(normalizeAiTextControlEscapes("$$A \\rightleftharpoons B$$"), "$$A \\rightleftharpoons B$$");
  assert.equal(normalizeAiTextControlEscapes("$A \\nearrow B$"), "$A \\nearrow B$");
});

test("加粗按行两两配对，不跨行也不跨前后两段加粗", () => {
  const list = "- **第 3 步正好相反**：脱质子非常快。\n\n**实验证据**\n- 下一条";
  assert.equal(normalizeAdjacentStrongDelimiters(list), list);
  const same = "**甲**：内容 **乙**：内容";
  assert.equal(normalizeAdjacentStrongDelimiters(same), same);
  assert.equal(normalizeAdjacentStrongDelimiters("**标题：**正文，**另一个：**正文"), "<strong>标题：</strong>正文，<strong>另一个：</strong>正文");
  assert.equal(normalizeAdjacentStrongDelimiters("代码 `a ** b` 和 **重点：**正文"), "代码 `a ** b` 和 <strong>重点：</strong>正文");
  assert.equal(normalizeAdjacentStrongDelimiters("没写完的 **加粗"), "没写完的 **加粗");
});

test("单个波浪线不当删除线，成对的才是", () => {
  const markdown = new Marked({ breaks: true, gfm: true }, doubleTildeStrikethroughOnly);
  const render = (source: string) => markdown.parse(source, { async: false }) as string;
  const hours = [
    "22点关门的是2楼~6楼公共区域：",
    "- 自修室（1楼东北）：周一~周五 7:30~23:00 [1]",
    "- 公共区域（2楼~6楼）：周一~周五 7:30~22:00 [1]",
    "- 各借阅室：周一~周五 8:30~21:30 [1]",
  ].join("\n");
  assert.equal(render(hours).includes("<del>"), false);
  assert.match(render(hours), /周一~周五 7:30~23:00/u);
  assert.equal(render("好的~ 谢谢~").includes("<del>"), false);
  assert.equal(render("约 5~10 分钟，~20 元~").includes("<del>"), false);
  assert.match(render("原价 ~~30 元~~ 现价 20 元"), /<del>30 元<\/del>/u);
  assert.match(render("```\na ~ b ~ c\n```"), /a ~ b ~ c/u);
});
