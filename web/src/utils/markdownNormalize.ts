/**
 * CommonMark 会把 `**标题：**正文` 视为无效的强调边界（中文标点后紧跟文字时尤为常见）。
 * 模型经常生成这种写法；先转换成等价 HTML，最终仍由 Markdown 渲染层的 DOMPurify 清洗。
 */
export function normalizeAdjacentStrongDelimiters(markdown: string) {
  return String(markdown || "").split("\n").map(normalizeStrongInLine).join("\n");
}

/** 按行把 ** 从左到右两两配对；前一对的结尾不能再当下一对的开头。 */
function normalizeStrongInLine(line: string) {
  if (!line.includes("**") || line.includes("***")) return line;
  const masked = line.replace(/(`+)[^`]*\1/gu, (code) => " ".repeat(code.length));
  const marks = [...masked.matchAll(/\*\*/gu)].map((match) => match.index);
  let output = "";
  let from = 0;
  for (let i = 0; i + 1 < marks.length; i += 2) {
    const [open, close] = [marks[i], marks[i + 1]];
    const inner = line.slice(open + 2, close);
    output += line.slice(from, open);
    output += inner.trim() && !inner.includes("*") && /^[\p{L}\p{N}]/u.test(line.slice(close + 2))
      ? `<strong>${inner.trimEnd()}</strong>`
      : line.slice(open, close + 2);
    from = close + 2;
  }
  return output + line.slice(from);
}

/**
 * GFM 把单个波浪线也当删除线：`周一~周五 7:30~23:00` 会把中间一段划掉。
 * 中文里单个 ~ 是“到”或语气符号，只有成对的 ~~ 才是删除线。
 * 用法：marked.use(doubleTildeStrikethroughOnly)。
 */
export const doubleTildeStrikethroughOnly = {
  tokenizer: {
    // 返回 false 交回 marked 自带规则，返回 undefined 表示这里不是删除线
    del(source: string): false | undefined {
      return source.startsWith("~~") ? false : undefined;
    },
  },
};

// CJK punctuation, fullwidth forms (～，（）！), curly quotes, dashes, ellipsis and
// the middle dot never belong to a bare URL.
const URL_STOP_PATTERN = /[\u00B7\u2010-\u2027\u3000-\u303F\uFF00-\uFFEF]/u;
const HAN_PATTERN = /\p{Script=Han}/u;
// Han characters continue a URL only as a path segment or a query value, as in
// /wiki/中国药科大学 or ?q=成绩; right after other characters they are prose.
const URL_HAN_SEGMENT_STARTS = new Set(["/", "=", "?", "&", "#"]);
const URL_LIKE_CHARACTER = /[A-Za-z0-9./@:_~%?#=&+-]/u;

/**
 * marked 的 GFM 自动链接会一直延伸到空白处，而中文正文里没有空白：
 * `https://cputime.cn/jwxt查看成绩`、`https://cputime.cn。后续说明` 都会整体进入
 * href，点开就是错误页面。裸链接一旦紧接中文或全角标点，就在那里截断并补上
 * CommonMark 自动链接尖括号；显式 Markdown 链接地址末尾多出的标点也一并去掉。
 * 代码和已有的尖括号链接保持原样。
 */
export function normalizeBareUrlBoundaries(markdown: string) {
  const source = String(markdown || "");
  let fenceMarker = "";
  let fenceLength = 0;

  return source.split("\n").map((line) => {
    const fence = /^\s*(`{3,}|~{3,})/u.exec(line)?.[1] || "";
    if (fence) {
      if (!fenceMarker) {
        fenceMarker = fence[0];
        fenceLength = fence.length;
      } else if (fence[0] === fenceMarker && fence.length >= fenceLength) {
        fenceMarker = "";
        fenceLength = 0;
      }
      return line;
    }
    if (fenceMarker) return line;
    return normalizeBareUrlBoundariesInLine(line);
  }).join("\n");
}

function normalizeBareUrlBoundariesInLine(line: string) {
  let normalized = "";
  let index = 0;
  let inlineCodeFenceLength = 0;

  while (index < line.length) {
    if (line[index] === "`") {
      let runLength = 1;
      while (line[index + runLength] === "`") runLength += 1;
      if (!inlineCodeFenceLength) inlineCodeFenceLength = runLength;
      else if (runLength === inlineCodeFenceLength) inlineCodeFenceLength = 0;
      normalized += line.slice(index, index + runLength);
      index += runLength;
      continue;
    }

    const scheme = inlineCodeFenceLength ? "" : bareUrlSchemeAt(line, index);
    if (scheme && line.slice(0, index).endsWith("](")) {
      const targetEnd = findLinkTargetEnd(line, index);
      if (line[targetEnd] === ")") {
        normalized += trimLinkTargetPunctuation(line.slice(index, targetEnd));
        index = targetEnd;
        continue;
      }
    }
    if (scheme && !isProtectedMarkdownUrl(line, index)) {
      const { end, stoppedByCjk } = findBareUrlEnd(line, index);
      if (stoppedByCjk) {
        const { url, trailing } = splitTrailingUrlPunctuation(line.slice(index, end));
        if (url.length > scheme.length) {
          normalized += scheme === "www."
            ? `[${url}](http://${url})${trailing}`
            : `<${url}>${trailing}`;
          index = end;
          continue;
        }
      }
    }

    normalized += line[index];
    index += 1;
  }
  return normalized;
}

function bareUrlSchemeAt(line: string, index: number) {
  if (line.startsWith("https://", index)) return "https://";
  if (line.startsWith("http://", index)) return "http://";
  // "www." inside a longer URL or host name is not a separate link.
  if (line.startsWith("www.", index) && !URL_LIKE_CHARACTER.test(line[index - 1] || "")) return "www.";
  return "";
}

/** Scans a bare URL and reports whether CJK text or punctuation, rather than whitespace, ended it. */
function findBareUrlEnd(line: string, start: number) {
  let end = start;
  let inHanSegment = false;
  while (end < line.length) {
    const char = String.fromCodePoint(line.codePointAt(end) ?? 0);
    if (/[\s<>`]/u.test(char)) return { end, stoppedByCjk: false };
    if (URL_STOP_PATTERN.test(char)) return { end, stoppedByCjk: true };
    if (HAN_PATTERN.test(char)) {
      if (!inHanSegment && !URL_HAN_SEGMENT_STARTS.has(line[end - 1] || "")) return { end, stoppedByCjk: true };
      inHanSegment = true;
    } else {
      inHanSegment = false;
    }
    end += char.length;
  }
  return { end, stoppedByCjk: false };
}

/** Sentence punctuation, emphasis markers and an unmatched ")" before the cut belong to the prose. */
function splitTrailingUrlPunctuation(candidate: string) {
  let end = candidate.length;
  while (end > 0) {
    const char = candidate[end - 1];
    if (/[.,!?;:'"*_~]/u.test(char)) {
      end -= 1;
      continue;
    }
    const head = candidate.slice(0, end);
    if (char === ")" && head.split("(").length < head.split(")").length) {
      end -= 1;
      continue;
    }
    break;
  }
  return { url: candidate.slice(0, end), trailing: candidate.slice(end) };
}

/** The ")" closing a Markdown link target, allowing balanced parentheses inside it. */
function findLinkTargetEnd(line: string, start: number) {
  let depth = 0;
  let end = start;
  while (end < line.length && !/\s/u.test(line[end])) {
    if (line[end] === "(") depth += 1;
    else if (line[end] === ")") {
      if (!depth) return end;
      depth -= 1;
    }
    end += 1;
  }
  return end;
}

function trimLinkTargetPunctuation(target: string) {
  let end = target.length;
  while (end > 0 && (URL_STOP_PATTERN.test(target[end - 1]) || /[.,!?;:'"]/u.test(target[end - 1]))) end -= 1;
  return target.slice(0, end) || target;
}

function isProtectedMarkdownUrl(line: string, index: number) {
  const prefix = line.slice(0, index);
  if (prefix.lastIndexOf("<") > prefix.lastIndexOf(">")) return true;
  if (prefix.lastIndexOf("[") > prefix.lastIndexOf("]")) return true;
  return prefix.lastIndexOf("](") > prefix.lastIndexOf(")");
}

const AI_TEXT_LATEX_COMMANDS = new Set([
  "alpha", "approx", "beta", "cdot", "chi", "cos", "delta", "displaystyle", "ell", "epsilon", "eta",
  "exists", "frac", "gamma", "ge", "geq", "gg", "in", "infty", "int", "iota", "kappa", "lambda",
  "le", "leq", "left", "ln", "log", "mapsto", "mid", "mu", "nabla", "ne", "neq", "newcommand", "nu",
  "not", "omega", "overline", "partial", "phi", "pi", "pm", "psi", "rho", "right", "rightarrow",
  "rm", "roman", "root", "rule", "sigma", "sin", "sqrt", "sum", "tau", "text", "theta", "times",
  "to", "top", "triangle", "underline", "upsilon", "varepsilon", "varphi", "varpi", "varrho", "varsigma",
  "vartheta", "vec", "xi", "zeta",
]);

/** 数学公式所在的区间：$…$、$$…$$。 */
const MATH_SPAN_PATTERN = /\$\$[\s\S]{1,2000}?\$\$|\$(?!\s)[^$\n]{1,600}?\$/gu;
const DOUBLED_LATEX_COMMAND = /\\\\(?:[dt]?frac|times|cdots?|div|text|math(?:rm|bf|it)|operatorname|(?:long)?(?:right|left)arrow|rightleftharpoons|sqrt|sum|prod|int|lim|log|ln|lg|exp|left|right|approx|pm|le|leq|ge|geq|ne|neq|circ|degree|quad|qquad|begin|end|ce|infty|partial|overline|underline|hat|bar|vec|alpha|beta|gamma|delta|Delta|epsilon|varepsilon|theta|lambda|mu|nu|pi|rho|sigma|tau|phi|omega|Omega)(?![A-Za-z])/u;
/**
 * 模型把公式里的每个反斜杠都写成了两个（`\\times`、`\\frac`），在纯文本回答里没有 JSON 解码，
 * 原样进了页面。只有所有公式里的反斜杠都成对出现、并且确实有 `\\命令` 时才减半；
 * 正常的换行 `\\`（与单反斜杠命令同在）不动。
 */
export function collapseDoubledLatexBackslashes(source: string) {
  const spans = source.match(MATH_SPAN_PATTERN) ?? [];
  if (!spans.some((span) => DOUBLED_LATEX_COMMAND.test(span))) return source;
  if (!spans.every((span) => (span.match(/\\+/gu) ?? []).every((run) => run.length % 2 === 0))) return source;
  return source.replace(MATH_SPAN_PATTERN, (span) => span.replace(/\\\\/gu, "\\"));
}

/**
 * 模型在 JSON 里少写一个反斜杠时，`\rightarrow`、`\times`、`\frac` 的开头会被当成回车、制表符、
 * 换页符吃掉，公式只剩 “ightarrow”“imes”“rac”。只在公式里，按剩下的字母认出来再补回去。
 */
export function restoreSwallowedLatexEscapes(source: string) {
  // 被吃掉的那个反斜杠可能变成了换行，所以这里的 $…$ 允许跨行
  return source.replace(/\r\n/gu, "\n").replace(/\$\$[\s\S]{1,2000}?\$\$|\$(?! )[^$]{1,600}?\$/gu, (span) => span
    .replace(/[\r\n](?=(?:ight[a-z]*|ho|angle|ceil|floor|vert)(?![a-z]))/gu, "\\r")
    .replace(/[\r\n](?=(?:eq|abla|earrow|warrow|eg|olimits|mid|subseteq)(?![a-z]))/gu, "\\n")
    .replace(/\t(?=(?:ext[a-z]*|imes|heta|au|o|an|anh|frac|riangle[a-z]*|ilde|op)(?![a-z]))/gu, "\\t")
    .replace(/\f(?=(?:rac|lat|orall|rown)(?![a-z]))/gu, "\\f")
    .replace(/[\u0008](?=(?:eta|ar|inom|oldsymbol|mod|ullet|ig[a-z]*|egin|ecause)(?![a-z]))/gu, "\\b"));
}

/** 公式里的 \n…、\r…、\t… 都是 LaTeX 命令的开头，不能还原成换行和制表符。 */
function mathRanges(source: string) {
  return [...source.matchAll(MATH_SPAN_PATTERN)].map((match) => [match.index, match.index + match[0].length] as const);
}

/**
 * 部分 OpenAI 兼容上游会把 answer 再序列化一次，导致 `\n`、`\r\n`
 * 等控制字符以普通文本进入页面。恢复这些字符，同时保留常见 LaTeX 命令。
 */
export function normalizeAiTextControlEscapes(value: string) {
  const source = restoreSwallowedLatexEscapes(collapseDoubledLatexBackslashes(String(value || ""))).replace(/\r\n?/g, "\n");
  const math = mathRanges(source);
  let normalized = "";
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (char !== "\\" || index + 1 >= source.length) {
      normalized += char;
      continue;
    }
    const escape = source[index + 1];
    if (
      (escape === "r" || escape === "n")
      && source[index + 2] === "\\"
      && source[index + 3] === (escape === "r" ? "n" : "r")
    ) {
      normalized += "\n";
      index += 3;
      continue;
    }
    if (escape === "u") {
      const hex = source.slice(index + 2, index + 6);
      if (/^[0-9a-fA-F]{4}$/.test(hex)) {
        normalized += String.fromCharCode(Number.parseInt(hex, 16));
        index += 5;
        continue;
      }
    }
    if (escape === "n" || escape === "r" || escape === "t") {
      const command = source.slice(index + 1).match(/^[A-Za-z]+/u)?.[0] || "";
      if (!AI_TEXT_LATEX_COMMANDS.has(command) && !(command.length > 1 && math.some(([from, to]) => index >= from && index < to))) {
        normalized += escape === "t" ? "\t" : "\n";
        index += 1;
        continue;
      }
    }
    normalized += char;
  }
  return normalized.replace(/\n{3,}/g, "\n\n");
}
