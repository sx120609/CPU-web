import { prisma } from "../prisma";
import { Errors } from "../utils/response";
import { refundAssistantPoint, spendAssistantPoint, spendAssistantPointPostpaid } from "./campusAssistantPoints";
import { AI_FREE_PAUSED_MESSAGE, AI_STOPPED_MESSAGE, getAiBudgetState, getAiCostConfig, type AiUnitPrices } from "./aiCost";
import { getSiteConfig } from "./siteSettings";
import { buildUserTrustSnapshot } from "./userTrust";

const CHINA_TIME_OFFSET_MS = 8 * 60 * 60 * 1000;

export type CampusAssistantQuotaStatus = {
  level: number;
  levelName: string;
  dailyQuota: number;
  used: number;
  remaining: number;
  points: number;
  totalRemaining: number;
  dateKey: string;
  nextResetAt: string;
  /** 当天的免费预算发完了，只能用点数。 */
  freePaused?: boolean;
  /** 一次提问扣几次。 */
  units?: AiUnitPrices;
};

export type CampusAssistantQuotaReservation = {
  source: "daily" | "points";
  dateKey: string;
  transactionId?: number;
  pointCost?: number;
  /** 这次占用的日额度次数；没有这个字段的旧预留按 1 次退。 */
  dailyUnits?: number;
};

export function campusAssistantDateKey(date = new Date()) {
  return new Date(date.getTime() + CHINA_TIME_OFFSET_MS).toISOString().slice(0, 10);
}

export function nextCampusAssistantResetAt(date = new Date()) {
  const [year, month, day] = campusAssistantDateKey(date).split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 16, 0, 0, 0));
}

export function resolveCampusAssistantDailyQuota(level: number) {
  const tiers = getSiteConfig().assistantDailyQuotas;
  return Math.max(0, tiers.find((item) => item.level === level)?.quota ?? tiers[0]?.quota ?? 0);
}

export function resolveCampusAssistantQuotaLevel(reputation: number, reputationLevel: number) {
  return reputation <= 0 ? 0 : reputationLevel;
}

async function resolveUserQuota(userId: number) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      createdAt: true,
      postCount: true,
      replyCount: true,
      forumEnabled: true,
      forumEnabledAt: true,
      assistantPoints: true,
    },
  });
  if (!user) throw Errors.unauthorized("账号不存在或已失效，请重新登录");
  const trust = buildUserTrustSnapshot(user);
  const level = resolveCampusAssistantQuotaLevel(trust.reputation, trust.reputationLevel.level);
  return {
    level,
    levelName: level === 0 ? "新账号" : trust.reputationLevel.name,
    dailyQuota: resolveCampusAssistantDailyQuota(level),
    points: user.assistantPoints,
  };
}

function buildQuotaStatus(
  quota: Awaited<ReturnType<typeof resolveUserQuota>>,
  used: number,
  date = new Date(),
  freePaused = false,
): CampusAssistantQuotaStatus {
  const normalizedUsed = Math.max(0, used);
  const remaining = freePaused ? 0 : Math.max(0, quota.dailyQuota - normalizedUsed);
  return {
    level: quota.level,
    levelName: quota.levelName,
    dailyQuota: quota.dailyQuota,
    used: normalizedUsed,
    remaining,
    points: Math.max(0, quota.points),
    totalRemaining: remaining + Math.max(0, quota.points),
    dateKey: campusAssistantDateKey(date),
    nextResetAt: nextCampusAssistantResetAt(date).toISOString(),
    ...(freePaused ? { freePaused: true } : {}),
  };
}

export async function getCampusAssistantQuotaStatus(userId: number, date = new Date()) {
  const dateKey = campusAssistantDateKey(date);
  const [quota, budget, costConfig, usage] = await Promise.all([
    resolveUserQuota(userId),
    getAiBudgetState(),
    getAiCostConfig(),
    prisma.campusAssistantDailyUsage.findUnique({
      where: { userId_dateKey: { userId, dateKey } },
      select: { used: true },
    }),
  ]);
  return { ...buildQuotaStatus(quota, usage?.used ?? 0, date, budget.freePaused), units: costConfig.units };
}

/** 从日额度里占 units 次，不够就占剩下的；返回占到的次数。 */
async function takeDailyUnits(userId: number, dateKey: string, dailyQuota: number, units: number) {
  if (dailyQuota <= 0) return 0;
  await prisma.campusAssistantDailyUsage.upsert({
    where: { userId_dateKey: { userId, dateKey } },
    update: {},
    create: { userId, dateKey, used: 0 },
  });
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const usage = await prisma.campusAssistantDailyUsage.findUnique({
      where: { userId_dateKey: { userId, dateKey } },
      select: { used: true },
    });
    const used = usage?.used ?? 0;
    const take = Math.min(units, Math.max(0, dailyQuota - used));
    if (!take) return 0;
    // 按读到的值更新：并发的另一次提问先改了就重读
    const updated = await prisma.campusAssistantDailyUsage.updateMany({
      where: { userId, dateKey, used },
      data: { used: { increment: take } },
    });
    if (updated.count === 1) return take;
  }
  return 0;
}

async function returnDailyUnits(userId: number, dateKey: string, units: number) {
  if (units <= 0) return;
  await prisma.campusAssistantDailyUsage.updateMany({
    where: { userId, dateKey, used: { gte: units } },
    data: { used: { decrement: units } },
  });
}

/**
 * 先扣日额度，不够的部分扣点数（pointCost 是每次的点数）。当天的免费预算发完后只能扣点数，
 * 总预算到上限后不再接新提问。
 */
export async function consumeCampusAssistantQuota(
  userId: number,
  date = new Date(),
  pointCost = 1,
  options?: { allowPointDebt?: boolean; reason?: string; units?: number },
) {
  const units = Math.max(1, Math.floor(options?.units ?? 1));
  const [quota, budget] = await Promise.all([resolveUserQuota(userId), getAiBudgetState()]);
  if (budget.stopped) throw Errors.forbidden(AI_STOPPED_MESSAGE);
  const dateKey = campusAssistantDateKey(date);
  const dailyUnits = budget.freePaused ? 0 : await takeDailyUnits(userId, dateKey, quota.dailyQuota, units);
  const readUsed = async () => (quota.dailyQuota > 0
    ? (await prisma.campusAssistantDailyUsage.findUnique({
        where: { userId_dateKey: { userId, dateKey } },
        select: { used: true },
      }))?.used ?? 0
    : 0);
  if (dailyUnits === units) {
    return {
      ...buildQuotaStatus(quota, await readUsed(), date, budget.freePaused),
      reservation: { source: "daily", dateKey, ...(dailyUnits === 1 ? {} : { dailyUnits }) } as CampusAssistantQuotaReservation,
    };
  }

  const normalizedPointCost = Math.max(1, Math.round((Number(pointCost) || 1) * 2) / 2) * (units - dailyUnits);
  const pointSpend = options?.allowPointDebt
    ? await spendAssistantPointPostpaid(userId, normalizedPointCost, options.reason)
    : await spendAssistantPoint(userId, normalizedPointCost);
  if (!pointSpend) {
    await returnDailyUnits(userId, dateKey, dailyUnits);
    if (budget.freePaused) throw Errors.forbidden(AI_FREE_PAUSED_MESSAGE);
    throw Errors.forbidden(units > 1
      ? `这次要用 ${units} 次额度，剩下的不够；日额度明天 00:00 恢复`
      : "今天的拾间 AI 额度和点数都已用完，日额度会在明天 00:00 自动恢复");
  }
  return {
    ...buildQuotaStatus({ ...quota, points: pointSpend.balance }, await readUsed(), date, budget.freePaused),
    reservation: {
      source: "points",
      dateKey,
      ...(dailyUnits ? { dailyUnits } : {}),
      transactionId: pointSpend.transactionId,
      pointCost: pointSpend.points,
    } as CampusAssistantQuotaReservation,
  };
}

/** 联网、生图这类跑完才知道的加收；余额不够就少收，不欠账、不影响已经给出的回答。 */
export async function chargeExtraAssistantUnits(userId: number, units: number, date = new Date()) {
  for (let left = Math.floor(units); left > 0; left -= 1) {
    try {
      return { units: left, reservation: (await consumeCampusAssistantQuota(userId, date, 1, { units: left })).reservation };
    } catch {
      // 少收一次再试
    }
  }
  return { units: 0, reservation: null };
}

export async function refundCampusAssistantQuota(
  userId: number,
  reservation: CampusAssistantQuotaReservation,
) {
  if (reservation.source === "points" && reservation.transactionId) {
    await refundAssistantPoint(userId, reservation.transactionId);
    await returnDailyUnits(userId, reservation.dateKey, reservation.dailyUnits ?? 0);
    return;
  }
  await returnDailyUnits(userId, reservation.dateKey, reservation.dailyUnits ?? 1);
}

export async function resetCampusAssistantDailyUsage(date = new Date()) {
  const dateKey = campusAssistantDateKey(date);
  const result = await prisma.campusAssistantDailyUsage.updateMany({
    where: {
      dateKey,
      used: { gt: 0 },
    },
    data: { used: 0 },
  });
  return {
    dateKey,
    resetUsers: result.count,
  };
}
