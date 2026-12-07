/**
 * 各家模型能调的推理强度不一样：Claude 新款有 low～max 五档，GPT-5 有 minimal，GPT-5.1 起有 none，
 * 5.6 起有 max（6.1 Sol、6.2、Astra 不认 none），Gemini 4 Carbon 只到 high，DeepSeek 只有 low/high/max……
 * 这里按各家官方文档（2026-12 核对）给出它认的档位，认不出的返回 null（不调）。
 * “none”对 GPT、Grok 是推理强度的一档；对 DeepSeek、通义这类走 Claude 格式的，是把思考关掉（thinking disabled）。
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
  // GPT-5.6、GPT-6 系列（Sol／Terra／Astra／Luna）：none～max，Astra、6.1 Sol 和 6.2 起不认 none
  if (major > 5 || minor >= 6) {
    if (/codex|-pro(?:-|$)/u.test(name)) return ["low", "medium", "high", "xhigh", "max"];
    const version = major + minor / 10;
    const noNone = /-astra(?:-|$)/u.test(name) || version >= 6.2 || (/-sol(?:-|$)/u.test(name) && version >= 6.1);
    const levels: ReasoningEffort[] = ["none", "low", "medium", "high", "xhigh", "max"];
    return noNone ? levels.slice(1) : levels;
  }
  if (/codex/u.test(name)) {
    return late || /codex-max/u.test(name) ? ["low", "medium", "high", "xhigh"] : ["low", "medium", "high"];
  }
  if (/-pro(?:-|$)/u.test(name)) return late ? ["medium", "high", "xhigh"] : ["high"];
  if (late) return ["none", "low", "medium", "high", "xhigh"];
  if (minor === 1) return ["none", "low", "medium", "high"];
  return ["minimal", "low", "medium", "high"];
}

function geminiLevels(name: string): ReasoningEffort[] | null {
  // Gemini 4：Carbon（和 Argon）low～high，Neon、Hydrogen 多一档 xhigh；思考关不掉
  const four = /^gemini-(\d+)(?:\.\d+)?-(carbon|argon|neon|hydrogen)/u.exec(name);
  if (four && Number(four[1]) >= 4) return four[2] === "neon" || four[2] === "hydrogen" ? ["low", "medium", "high", "xhigh"] : ["low", "medium", "high"];
  const match = /^gemini-(\d+(?:\.\d+)?)-(pro|flash)/u.exec(name);
  if (!match) return null;
  const { major, minor } = versionOf(match[1]);
  const pro = match[2] === "pro";
  if (major >= 4 || (major === 3 && minor >= 8)) return ["low", "medium", "high"];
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
  if (name.startsWith("grok-")) return grokLevels(name);
  if (name.startsWith("deepseek-")) return deepseekLevels(name);
  if (/^kimi-k3/u.test(name)) return ["low", "high", "max"];
  if (/^glm-5\.[3-9]/u.test(name)) return ["low", "high", "max"];
  // 通义 3.8 没有强度档，只能开关思考
  if (/^qwen3\.(?:[8-9])/u.test(name)) return ["none"];
  return null;
}

function grokLevels(name: string): ReasoningEffort[] | null {
  const match = /^grok-(\d+)\.(\d+)(?:-|$)/u.exec(name);
  if (!match || /image|imagine/u.test(name)) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  if (major > 4 || (major === 4 && minor >= 6)) return ["low", "medium", "high", "xhigh"];
  if (major === 4 && minor === 5) return ["low", "medium", "high"];
  if (major === 4 && minor === 3) return ["none", "low", "medium"];
  return null;
}

/** DeepSeek V4：思考可以关（none），强度 low／high／max；V4 Pro 不认 low。 */
function deepseekLevels(name: string): ReasoningEffort[] | null {
  if (!/^deepseek-v(?:[4-9])/u.test(name)) return null;
  if (/^deepseek-v4-pro$/u.test(name)) return ["none", "high", "max"];
  return ["none", "low", "high", "max"];
}

export function isReasoningEffort(value: unknown): value is ReasoningEffort {
  return typeof value === "string" && (REASONING_EFFORTS as readonly string[]).includes(value);
}

/** 用户选的档位这个模型认不认；不认（或没选）就不发，用模型默认。 */
export function effortForModel(model: string, effort: unknown): ReasoningEffort | undefined {
  if (!isReasoningEffort(effort)) return undefined;
  return modelEffortLevels(model)?.includes(effort) ? effort : undefined;
}
