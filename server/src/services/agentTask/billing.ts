/**
 * 任务按 token 计量。
 *
 * 用户用自己在中转站的密钥跑任务，花多少由中转站按 token 直接向用户结算，本站不再折算成“次”、
 * 也不扣点数。这里只做三件事：数 token、守住用户给这次任务定的 token 上限、
 * 认出上游报的是“密钥不对”还是“余额不够”，好让任务停在能接着做的地方。
 */

export type TaskRoundMode = "run" | "final" | "exhausted";

/** 到目前为止用了多少 token：输入（含命中缓存的）加输出。 */
export function taskTokensUsed(task: { inputTokens: number; outputTokens: number }) {
  return Math.max(0, Math.round(task.inputTokens + task.outputTokens));
}

/**
 * 这一轮还能不能干活。上限为 0 表示不设上限。
 * 快到上限时只让模型收尾：收尾那一轮和上一轮差不多大，所以留两轮的量，至少留上限的 5%，最多留一半。
 */
export function planTokenRound(input: { usedTokens: number; tokenLimit: number; lastRoundTokens?: number }): TaskRoundMode {
  const limit = Math.max(0, Math.floor(input.tokenLimit));
  if (!limit) return "run";
  const remaining = limit - input.usedTokens;
  if (remaining <= 0) return "exhausted";
  const reserve = Math.min(Math.max((input.lastRoundTokens ?? 0) * 2, limit * 0.05), limit / 2);
  return remaining <= reserve ? "final" : "run";
}

export type TaskUpstreamProblem = "balance" | "auth" | "model" | "other";

const BALANCE_PATTERN = /额度不足|余额不足|额度已用尽|额度已耗尽|insufficient[\s_-]*(?:user[\s_-]*|token[\s_-]*)?(?:quota|balance|credits?)|quota[\s_-]*(?:is[\s_-]*)?(?:exhausted|not[\s_-]*enough)|exceeded your current quota|pre_consume|billing[\s_-]*hard[\s_-]*limit|credit balance|balance is too low/iu;
const AUTH_PATTERN = /invalid[\s_-]*(?:api[\s_-]*)?(?:token|key)|token[\s_-]*(?:not[\s_-]*found|invalid|disabled)|authentication[\s_-]*error|无效的令牌|令牌[^，。]{0,12}(?:过期|禁用|不可用|失效|不存在|删除)|token[^,.]{0,20}(?:expired|has been disabled|status is unavailable)|incorrect api key/iu;
const MODEL_PATTERN = /无可用渠道|no[\s_-]*available[\s_-]*channel|model[\s_-]*not[\s_-]*(?:found|available|supported|allowed)|模型[^，。]{0,20}(?:不存在|不可用|未开放|已下线)|does not exist|not supported model|unsupported model|无权[^，。]{0,10}模型|model\s+\S{1,80}\s+is not allowed|no access to (?:any )?models?|model[\s_-]*access[\s_-]*denied|分组[^，。]{0,20}(?:无权|不可用|已被禁用|已被弃用)|无权访问[^，。]{0,20}分组/iu;

/**
 * 上游报错属于哪一类。余额放在前面判断：有的中转站额度用完时也回 401。
 * 认的是 new-api / one-api 的错误码和中英文提示：insufficient_user_quota、pre_consume_token_quota_failed、
 * token_not_found、model_not_found、“无可用渠道”这些。
 */
export function classifyUpstreamError(status: number, text: string): TaskUpstreamProblem {
  const body = text.slice(0, 2_000);
  if (status === 402 || BALANCE_PATTERN.test(body)) return "balance";
  if (status === 401 || AUTH_PATTERN.test(body)) return "auth";
  if (MODEL_PATTERN.test(body)) return "model";
  return "other";
}

export class AgentTaskModelError extends Error {
  constructor(public readonly problem: TaskUpstreamProblem, message: string, public readonly status = 0) {
    super(message);
    this.name = "AgentTaskModelError";
  }
}

/** 给人看的 token 数：1.2 万、356 万。 */
export function formatTokens(tokens: number) {
  if (tokens < 10_000) return String(Math.round(tokens));
  const wan = tokens / 10_000;
  return `${wan >= 100 ? Math.round(wan) : Math.round(wan * 10) / 10} 万`;
}
