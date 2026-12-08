import { detectAiJsonApiMode, sendAiEffortProbe } from "../aiJsonApi";
import { getAgentTaskConfig } from "./config";
import { getUserRelayKey } from "./keys";
import { estimateListCostUsd, getRelayCatalog, relayEndpointKind, relayEndpointUrl } from "./relayCatalog";

/**
 * 后台“试一下”：用管理员自己保存的中转站密钥，拿同一道要推理的小题问一次某个模型，
 * 看这种写法下它有没有思考、答没答对、花了多少 token。只是一次普通的模型调用，服务器不做别的计算。
 * 用来定每个模型的默认推理强度，以及确认 Claude 格式的上游要不要带 thinking 才会思考。
 */

/** 两问都要算：日期推算和同余，不思考的模型常错其中一个。 */
export const EFFORT_TRIAL_PROMPT = [
  "2026年12月9日是星期三。",
  "问题一：2027年3月1日是星期几？",
  "问题二：一个正整数除以3余2、除以5余3、除以7余2。满足条件的正整数中，第三小的是多少？",
  '只输出一个 JSON 对象：{"weekday":"星期X","number":数字}，不要输出别的。',
].join("\n");
const EXPECTED = { weekday: "星期一", number: 233 };

export const EFFORT_TRIAL_VARIANTS = ["plain", "effort", "thinking", "adaptive"] as const;
export type EffortTrialVariant = (typeof EFFORT_TRIAL_VARIANTS)[number];

export interface EffortTrialInput {
  model: string;
  /** plain：什么都不带；effort：按接口带推理强度；thinking：Claude 格式带 thinking enabled（附预算）；adaptive：thinking adaptive 加推理强度 */
  variant: EffortTrialVariant;
  effort?: string;
}

export interface EffortTrialResult {
  model: string;
  variant: EffortTrialVariant;
  effort: string;
  endpoint: "messages" | "responses" | "chat";
  status: number;
  ms: number;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number | null;
  thinkingChars: number;
  answer: string;
  correct: boolean | null;
  costUsd: number;
  error: string;
}

const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);

/** 从三种接口的回复里取出用量、思考长度和回答文字。 */
export function readTrialReply(mode: string, raw: string) {
  let payload: any = null;
  try {
    payload = JSON.parse(raw);
  } catch {
    return { inputTokens: 0, outputTokens: 0, reasoningTokens: null, thinkingChars: 0, answer: "" };
  }
  if (mode === "anthropic_messages") {
    const blocks: any[] = Array.isArray(payload?.content) ? payload.content : [];
    const thinking = blocks.filter((block) => block?.type === "thinking" || block?.type === "redacted_thinking");
    return {
      inputTokens: num(payload?.usage?.input_tokens) + num(payload?.usage?.cache_read_input_tokens),
      outputTokens: num(payload?.usage?.output_tokens),
      reasoningTokens: null,
      thinkingChars: thinking.reduce((sum, block) => sum + String(block?.thinking ?? block?.data ?? "").length, 0) || (thinking.length ? 1 : 0),
      answer: blocks.filter((block) => block?.type === "text").map((block) => String(block.text ?? "")).join(""),
    };
  }
  if (mode === "responses") {
    const output: any[] = Array.isArray(payload?.output) ? payload.output : [];
    const text = output.flatMap((item) => (Array.isArray(item?.content) ? item.content : []))
      .filter((part: any) => part?.type === "output_text").map((part: any) => String(part.text ?? "")).join("");
    const reasoning = output.filter((item) => item?.type === "reasoning");
    return {
      inputTokens: num(payload?.usage?.input_tokens),
      outputTokens: num(payload?.usage?.output_tokens),
      reasoningTokens: payload?.usage?.output_tokens_details ? num(payload.usage.output_tokens_details.reasoning_tokens) : null,
      thinkingChars: reasoning.reduce((sum, item) => sum + JSON.stringify(item?.summary ?? item?.content ?? "").length, 0),
      answer: text,
    };
  }
  const message = payload?.choices?.[0]?.message ?? {};
  return {
    inputTokens: num(payload?.usage?.prompt_tokens),
    outputTokens: num(payload?.usage?.completion_tokens),
    reasoningTokens: payload?.usage?.completion_tokens_details ? num(payload.usage.completion_tokens_details.reasoning_tokens) : null,
    thinkingChars: String(message.reasoning_content ?? message.reasoning ?? "").length,
    answer: String(message.content ?? ""),
  };
}

/** 答对两问才算对；读不出 JSON 算错。 */
export function judgeTrialAnswer(answer: string): boolean | null {
  if (!answer.trim()) return null;
  const match = /\{[\s\S]*\}/u.exec(answer);
  if (!match) return false;
  try {
    const value = JSON.parse(match[0]) as { weekday?: unknown; number?: unknown };
    return String(value.weekday ?? "").replace(/\s/gu, "").replace("周", "星期") === EXPECTED.weekday && Number(value.number) === EXPECTED.number;
  } catch {
    return false;
  }
}

function variantBody(variant: EffortTrialVariant, mode: string, effort: string) {
  const extra: Record<string, unknown> = {};
  let sendEffort: string | undefined;
  if (variant === "effort") sendEffort = effort;
  if (mode === "anthropic_messages") {
    if (variant === "thinking") extra.thinking = { type: "enabled", budget_tokens: 4_000 };
    if (variant === "adaptive") {
      extra.thinking = { type: "adaptive" };
      if (effort) extra.output_config = { effort };
    }
  } else if (variant === "thinking" || variant === "adaptive") {
    // 只有 Claude 格式有 thinking 字段；别的接口这两种就等于带推理强度
    sendEffort = effort || undefined;
  }
  return { sendEffort, extra };
}

export async function runEffortTrial(userId: number, input: EffortTrialInput): Promise<EffortTrialResult> {
  const config = await getAgentTaskConfig();
  const saved = await getUserRelayKey(userId);
  if (!saved) throw new Error(`先在拾间AI 里保存你自己的${config.relay.name}密钥`);
  const catalog = await getRelayCatalog(config.relay).catch(() => null);
  const kind = relayEndpointKind(input.model, catalog?.models.get(input.model)?.endpoints);
  const endpoint = relayEndpointUrl(config.relay, kind);
  const mode = detectAiJsonApiMode(endpoint);
  const effort = String(input.effort || "").trim();
  const { sendEffort, extra } = variantBody(input.variant, mode, effort);
  const started = Date.now();
  let status = 0;
  let text = "";
  try {
    ({ status, text } = await sendAiEffortProbe({
      endpoint,
      apiKey: saved.key,
      model: input.model,
      effort: sendEffort,
      extra,
      prompt: EFFORT_TRIAL_PROMPT,
      maxTokens: 12_000,
      timeoutMs: 180_000,
      fullText: true,
    }));
  } catch (error) {
    text = error instanceof Error ? error.message : "请求失败";
  }
  const ms = Date.now() - started;
  const ok = status >= 200 && status < 300;
  const reply = ok ? readTrialReply(mode, text) : { inputTokens: 0, outputTokens: 0, reasoningTokens: null, thinkingChars: 0, answer: "" };
  const price = catalog?.models.get(input.model)?.price ?? null;
  return {
    model: input.model,
    variant: input.variant,
    effort,
    endpoint: kind,
    status,
    ms,
    ...reply,
    answer: reply.answer.slice(0, 300),
    correct: ok ? judgeTrialAnswer(reply.answer) : null,
    costUsd: estimateListCostUsd(price, { input: reply.inputTokens, cached: 0, output: reply.outputTokens }),
    error: ok ? "" : text.replace(/\s+/gu, " ").slice(0, 300),
  };
}
