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

/** 代码里按官方文档写的默认表；新模型、档位变了靠实测和管理员覆盖（见下面的 runtime）。 */
export function builtinEffortLevels(model: string): ReasoningEffort[] | null {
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

/**
 * 用户没选档位时用哪一档（推荐表）。“自动”（什么都不发）在几类模型上效果很差：
 * 经中转站走 Claude 格式的国产模型不带 thinking 就不思考，Opus 4.7／4.8 不带 thinking 也不思考，
 * GLM、Kimi 不发时按最高档跑，又慢又贵。所以按系列给一个明确的档位，理由写在 why 里给后台看。
 * 新模型、表里不对的，后台可以按模型改；用户自己选过的不受影响。
 */
export interface DefaultEffortRule { pattern: RegExp; effort: ReasoningEffort | null; why: string }

export const DEFAULT_EFFORT_RULES: DefaultEffortRule[] = [
  { pattern: /^claude-opus-4-[678]/u, effort: "high", why: "经中转站不带思考参数就不思考（实测直接答错）；官方建议从 high 起步" },
  { pattern: /^claude-(?:opus|haiku)-5-5/u, effort: "medium", why: "官方默认中档；经中转站 Haiku 不写明就不思考（实测答错）" },
  { pattern: /^claude-(?:fable|mythos|opus-5|sonnet-5|haiku-5)/u, effort: "high", why: "官方默认 high；经中转站 Sonnet 等不写明就不思考（实测答错）" },
  { pattern: /^gpt-(?:5\.[6-9]|[6-9])/u, effort: "medium", why: "官方默认中档；经中转站不传时想得很少（实测 gpt-6.1 两次答错）" },
  { pattern: /^gpt-5\.[1-5](?!.*-chat)/u, effort: "medium", why: "GPT-5.1～5.5 不传时是不思考（none），做任务明显变差" },
  { pattern: /^deepseek-v[4-9]/u, effort: "high", why: "官方默认 high；经中转站不传时思考量忽多忽少（实测 700～2300 字）" },
  { pattern: /^gemini-4-(?:neon|hydrogen)/u, effort: "high", why: "官方默认 high" },
  { pattern: /^gemini-/u, effort: "medium", why: "Gemini 3.8 Flash、4 Carbon 官方默认中档（实测不传与 medium 相同）" },
  { pattern: /^glm-5/u, effort: null, why: "不传时按最高档跑，实测比写明 high 更稳（high 答错过一次）" },
  { pattern: /^kimi-k3/u, effort: null, why: "总会思考，不传与 high 实测一样" },
  { pattern: /^grok-4\.(?:[5-9])/u, effort: "high", why: "官方默认 high；官方建议每次写明" },
];

export function builtinDefaultEffort(model: string): { effort: ReasoningEffort | null; why: string } | null {
  const name = bare(model);
  const rule = DEFAULT_EFFORT_RULES.find((item) => item.pattern.test(name));
  return rule ? { effort: rule.effort, why: rule.why } : null;
}

export type DefaultEffortSource = "admin" | "builtin" | "none";

/**
 * 用户没选时这个模型用哪档：后台指定 → 推荐表 → 不发（模型自己的默认）。
 * 不在这个模型现在认的档位里的不用（比如实测发现它不认），这时也是不发。
 */
export function resolveDefaultEffort(model: string): { effort: ReasoningEffort | null; source: DefaultEffortSource; why: string } {
  const levels = modelEffortLevels(model) ?? [];
  const usable = (effort: ReasoningEffort | null) => (effort && levels.includes(effort) ? effort : null);
  const admin = runtimeModelEffort(model)?.defaultEffort;
  if (admin === "auto") return { effort: null, source: "admin", why: "后台设为不传，用模型自己的默认" };
  if (admin && isReasoningEffort(admin)) return { effort: usable(admin), source: "admin", why: "后台指定" };
  const builtin = builtinDefaultEffort(model);
  if (builtin) return { effort: usable(builtin.effort), source: "builtin", why: builtin.why };
  return { effort: null, source: "none", why: "" };
}

/** 实际发给模型的档位：用户选过（且这个模型认）就用用户的，否则用默认档。 */
export function effectiveEffort(model: string, picked: unknown): ReasoningEffort | undefined {
  return effortForModel(model, picked) ?? resolveDefaultEffort(model).effort ?? undefined;
}

/** 实测时试的档位：全部都试，模型认哪几档以上游拒不拒为准。 */
export const PROBE_EFFORTS: readonly ReasoningEffort[] = REASONING_EFFORTS;

export interface RuntimeModelEffort {
  /** 实测认的档位；null 是没测过或测不出来 */
  probed: ReasoningEffort[] | null;
  /** ok：结果可信；lenient：乱填的也收，测不出来 */
  probeStatus: string;
  probedAt: Date | null;
  /** 管理员覆盖；null 是不覆盖，空数组是不能调 */
  override: ReasoningEffort[] | null;
  /** 管理员指定的默认档："auto" 是不发；null 是按推荐表 */
  defaultEffort?: string | null;
}

/** 数据库里的实测结果和管理员覆盖，按模型 id（小写）。由 modelEffortRegistry 定期从数据库读进来。 */
const runtime = new Map<string, RuntimeModelEffort>();

export function setRuntimeModelEfforts(entries: Iterable<[string, RuntimeModelEffort]>) {
  runtime.clear();
  for (const [model, entry] of entries) runtime.set(model.trim().toLowerCase(), entry);
}

export function runtimeModelEffort(model: string) {
  return runtime.get(String(model || "").trim().toLowerCase()) ?? null;
}

function ordered(levels: Iterable<string>): ReasoningEffort[] {
  const set = new Set(levels);
  return REASONING_EFFORTS.filter((level) => set.has(level));
}

export type ModelEffortSource = "admin" | "probe" | "builtin" | "none";

/**
 * 这个模型认哪几档、依据是什么：管理员覆盖 → 实测 → 代码里的默认表。
 * 实测时上游如果每一档都收（DeepSeek 这类会把不认的档位就近折算），说明它不挑，
 * 这时默认表里有的就以默认表为准，免得列出一堆效果一样的档位。
 */
export function resolveModelEffort(model: string): { levels: ReasoningEffort[] | null; source: ModelEffortSource } {
  const entry = runtimeModelEffort(model);
  if (entry?.override) return { levels: entry.override.length ? ordered(entry.override) : null, source: "admin" };
  const builtin = builtinEffortLevels(model);
  if (entry?.probeStatus === "ok" && entry.probed) {
    const acceptsAll = PROBE_EFFORTS.every((level) => entry.probed!.includes(level));
    if (builtin && acceptsAll) return { levels: builtin, source: "builtin" };
    return { levels: entry.probed.length ? ordered(entry.probed) : null, source: "probe" };
  }
  return builtin ? { levels: builtin, source: "builtin" } : { levels: null, source: "none" };
}

/** 这个模型认哪几档推理强度；不能调的返回 null。 */
export function modelEffortLevels(model: string): ReasoningEffort[] | null {
  return resolveModelEffort(model).levels;
}

export function isReasoningEffort(value: unknown): value is ReasoningEffort {
  return typeof value === "string" && (REASONING_EFFORTS as readonly string[]).includes(value);
}

/** 用户选的档位这个模型认不认；不认（或没选）就不发，用模型默认。 */
export function effortForModel(model: string, effort: unknown): ReasoningEffort | undefined {
  if (!isReasoningEffort(effort)) return undefined;
  return modelEffortLevels(model)?.includes(effort) ? effort : undefined;
}
