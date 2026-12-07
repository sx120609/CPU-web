/**
 * 各家模型能调的推理强度不一样：Claude 新款有 low～max 五档，GPT-5 有 minimal，GPT-5.1 起有 none，
 * 5.2 起有 xhigh，Gemini 3 Pro 只有 low/high……这里按模型名给出它认的档位，认不出的返回 null（不调）。
 * 页面只列模型自己认的档位；“自动”就是什么都不发，用模型默认。
 */

export const REASONING_EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

/** 模型名里最后一段（去掉 "vendor/" 这样的前缀），小写。 */
function bare(model: string) {
  return String(model || "").trim().toLowerCase().split("/").pop() ?? "";
}

function versionOf(text: string) {
  const parts = text.split(/[.-]/u).map(Number);
  return { major: parts[0] || 0, minor: Number.isFinite(parts[1]) ? parts[1] : 0 };
}

function claudeLevels(name: string): ReasoningEffort[] | null {
  if (/^claude-(?:fable|mythos)/u.test(name)) return ["low", "medium", "high", "xhigh", "max"];
  if (/^claude-haiku-5/u.test(name)) return ["low", "medium", "high", "xhigh", "max"];
  const match = /^claude-(opus|sonnet)-(\d+)(?:[-.](\d+))?/u.exec(name);
  if (!match) return null;
  const major = Number(match[2]);
  // claude-opus-4-20250514 这样的日期后缀不是小版本号
  const minor = match[3] && match[3].length <= 2 ? Number(match[3]) : 0;
  if (major >= 5) return ["low", "medium", "high", "xhigh", "max"];
  if (major === 4 && minor >= 7) return ["low", "medium", "high", "xhigh", "max"];
  if (major === 4 && minor === 6) return ["low", "medium", "high", "max"];
  return null;
}

function openAiLevels(name: string): ReasoningEffort[] | null {
  if (/^o[134](?:-mini|-pro)?(?:-|$)/u.test(name)) {
    if (/^o1-mini/u.test(name)) return null;
    return ["low", "medium", "high"];
  }
  const match = /^gpt-(\d+)(?:\.(\d+))?/u.exec(name);
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2] ?? 0);
  if (major < 5) return null;
  // 聊天版（gpt-5-chat、gpt-5.1-chat-latest）不带推理强度
  if (/-chat(?:-|$)/u.test(name)) return null;
  const late = major > 5 || minor >= 2;
  if (/codex/u.test(name)) {
    return late || /codex-max/u.test(name) ? ["low", "medium", "high", "xhigh"] : ["low", "medium", "high"];
  }
  if (/-pro(?:-|$)/u.test(name)) return late ? ["medium", "high", "xhigh"] : ["high"];
  if (late) return ["none", "low", "medium", "high", "xhigh"];
  if (minor === 1) return ["none", "low", "medium", "high"];
  return ["minimal", "low", "medium", "high"];
}

function geminiLevels(name: string): ReasoningEffort[] | null {
  const match = /^gemini-(\d+(?:\.\d+)?)-(pro|flash)/u.exec(name);
  if (!match) return null;
  const { major, minor } = versionOf(match[1]);
  const pro = match[2] === "pro";
  if (major >= 3) return pro ? ["low", "high"] : ["minimal", "low", "medium", "high"];
  if (major === 2 && minor >= 5) return pro ? ["low", "medium", "high"] : ["none", "low", "medium", "high"];
  return null;
}

/** 这个模型认哪几档推理强度；不能调的返回 null。 */
export function modelEffortLevels(model: string): ReasoningEffort[] | null {
  const name = bare(model);
  if (!name) return null;
  if (name.startsWith("claude")) return claudeLevels(name);
  if (/^(?:gpt|o\d)/u.test(name)) return openAiLevels(name);
  if (name.startsWith("gemini")) return geminiLevels(name);
  if (/^grok-3-mini/u.test(name)) return ["low", "high"];
  return null;
}

export function isReasoningEffort(value: unknown): value is ReasoningEffort {
  return typeof value === "string" && (REASONING_EFFORTS as readonly string[]).includes(value);
}

/** 用户选的档位这个模型认不认；不认（或没选）就不发，用模型默认。 */
export function effortForModel(model: string, effort: unknown): ReasoningEffort | undefined {
  if (!isReasoningEffort(effort)) return undefined;
  return modelEffortLevels(model)?.includes(effort) ? effort : undefined;
}
