import { priceFor, type AiCostConfig } from "../aiCost";
import {
  consumeCampusAssistantQuota,
  refundCampusAssistantQuota,
  type CampusAssistantQuotaReservation,
} from "../campusAssistantQuota";
import type { AgentTaskConfig } from "./config";

/**
 * 任务怎么收额度。
 *
 * 口径和拾间AI 提问一样：把这次任务的实际花费按“任务所用模型的输入单价”折回 token，每 tokensPerUnit 算一次。
 * 命中缓存的输入、输出、便宜模型都按各自的价钱算进去，换模型、换中转站只要在后台把单价填对，不用另调。
 *
 * 和提问不同的是：
 * - 没有“单次最多扣几次”的封顶，改成用户开任务时自己定的上限，最多扣到上限，多出来的平台承担；
 * - 边跑边扣：每一轮开始前保证已扣的比已花的多出一次，扣不动（额度和点数都没了）就暂停，不欠账；
 * - 离上限还剩 reserveUnits 时不再干新活，让模型收尾，保证上限之内交得出结果；
 * - 结束时按实际花的结算，多扣的退回；因为我们这边的故障失败的全退。
 */

export interface TaskCharge {
  /** 每笔只扣一次，退的时候可以一次一次退。 */
  reservation: CampusAssistantQuotaReservation;
  at: string;
}

type UnitConfig = Pick<AgentTaskConfig, "tokensPerUnit" | "markup" | "minUnitsPerCall">;

export function resolveTokensPerUnit(config: Pick<AgentTaskConfig, "tokensPerUnit">, cost: Pick<AiCostConfig, "tokensPerQuota">) {
  return config.tokensPerUnit > 0 ? config.tokensPerUnit : cost.tokensPerQuota;
}

/** 到目前为止花了多少次（带小数）。 */
export function taskUsedUnits(input: {
  config: UnitConfig;
  cost: Pick<AiCostConfig, "prices" | "tokensPerQuota">;
  model: string;
  endpoint?: string;
  costMicros: number;
  modelCalls: number;
}) {
  const inputPrice = priceFor(input.cost, input.model, input.endpoint).input;
  const tokens = inputPrice > 0 ? (input.costMicros * input.config.markup) / inputPrice : 0;
  const byCost = tokens / resolveTokensPerUnit(input.config, input.cost);
  const floor = Math.max(0, input.modelCalls) * input.config.minUnitsPerCall;
  return Math.max(byCost, floor);
}

export type TaskRoundMode = "run" | "final" | "exhausted";

/**
 * 下一轮怎么办：
 * - run：照常干活；final：只许收尾；exhausted：上限已经花完，停下等用户决定。
 * chargeTo 是这一轮开始前应该扣到的次数。
 */
export function planTaskRound(input: {
  usedUnits: number;
  budgetUnits: number;
  reserveUnits: number;
  /** 上一轮花了多少次。任务越做资料越多，一轮可能不止 1 次，预扣和收尾的余量都要跟着涨。 */
  lastRoundUnits?: number;
}): { mode: TaskRoundMode; chargeTo: number } {
  const budget = Math.max(0, Math.floor(input.budgetUnits));
  const remaining = budget - input.usedUnits;
  if (remaining <= 0) return { mode: "exhausted", chargeTo: budget };
  // 下一轮大概要花多少：按上一轮的花费留四分之一余量，至少按 1 次算
  const expected = Math.max(1, (input.lastRoundUnits ?? 0) * 1.25);
  const chargeTo = Math.min(budget, Math.max(1, Math.ceil(input.usedUnits + expected - 1e-9)));
  // 收尾那一轮的花费和上一轮差不多，留两轮的量；上限本身比预留还小时照样先干活，不然一开始就只能收尾
  const reserve = Math.min(Math.max(input.reserveUnits, expected * 2), budget / 2);
  return { mode: remaining <= reserve ? "final" : "run", chargeTo };
}

/** 结束时应该收多少次：按实际花的向上取整，至少 1 次（一次模型都没调就不收），最多到上限。 */
export function settledTaskUnits(input: { usedUnits: number; budgetUnits: number; modelCalls: number }) {
  if (input.modelCalls <= 0) return 0;
  return Math.min(Math.max(0, Math.floor(input.budgetUnits)), Math.max(1, Math.ceil(input.usedUnits - 1e-9)));
}

/** 新建任务时给用户看的大致能做多少：按一步约 0.5 次估。 */
export function estimateStepsForBudget(budgetUnits: number, reserveUnits: number) {
  return Math.max(1, Math.floor((budgetUnits - Math.min(reserveUnits, budgetUnits / 2)) / 0.5));
}

export interface TaskChargeResult { ok: boolean; charged: number; pointsSpent: number; message?: string }

/** 再扣 units 次，一次一笔；扣不动就停在已经扣到的地方。不欠账。 */
export async function chargeTaskUnits(userId: number, units: number, charges: TaskCharge[], now = new Date()): Promise<TaskChargeResult> {
  let charged = 0;
  let pointsSpent = 0;
  for (let index = 0; index < units; index += 1) {
    try {
      const { reservation } = await consumeCampusAssistantQuota(userId, now, 1);
      charges.push({ reservation, at: now.toISOString() });
      charged += 1;
      if (reservation.source === "points") pointsSpent += reservation.pointCost ?? 1;
    } catch (error) {
      return { ok: false, charged, pointsSpent, message: error instanceof Error ? error.message : "额度不够" };
    }
  }
  return { ok: true, charged, pointsSpent };
}

/** 退回最近扣的 units 次。 */
export async function refundTaskUnits(userId: number, units: number, charges: TaskCharge[]) {
  let refunded = 0;
  let pointsReturned = 0;
  while (refunded < units && charges.length) {
    const charge = charges.pop()!;
    await refundCampusAssistantQuota(userId, charge.reservation).catch(() => undefined);
    refunded += 1;
    if (charge.reservation.source === "points") pointsReturned += charge.reservation.pointCost ?? 1;
  }
  return { refunded, pointsReturned };
}
