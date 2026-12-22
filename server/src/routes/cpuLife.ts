import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../prisma";
import { authOptional, authRequired } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { Errors, ok } from "../utils/response";
import {
  CPU_LIFE_ACHIEVEMENTS,
  cpuLifeAchievementProgress,
  cpuLifeTooFast,
  earnedCpuLifeAchievementCodes,
  readCpuLifeSave,
} from "../services/cpuLifePolicy";
import { publicFlightName } from "../services/yaodaFlightPolicy";
import { publicAvatarValue } from "../utils/publicAvatar";
import { withCache } from "../services/cache";
import { requestSchoolId } from "../schools/modules";
import { getSchool } from "../schools/registry";

export const cpuLifeRouter = Router();

const saveSchema = z.object({
  /** 客户端手里这份存档是从云端第几版接着玩的；云端还没有存档时是 0。 */
  revision: z.number().int().min(0),
  data: z.record(z.unknown()),
});

const rankFields = { userId: true, bestScore: true, bestCredits: true, bestDay: true, savedAt: true, user: { select: { nickname: true, avatar: true } } } as const;

/** 排行榜只排本校同学；同分的，用的天数少排前面。 */
async function loadLeaderboard(schoolId: string, currentUserId?: number) {
  const eligible: Prisma.CpuLifeSaveWhereInput = { bestScore: { gt: 0 }, user: { schoolId, status: { not: "banned" } } };
  const [top, totalPlayers, mine, unlocked] = await Promise.all([
    prisma.cpuLifeSave.findMany({ where: eligible, orderBy: [{ bestScore: "desc" }, { bestDay: "asc" }, { userId: "asc" }], take: 30, select: rankFields }),
    prisma.cpuLifeSave.count({ where: eligible }),
    currentUserId ? prisma.cpuLifeSave.findFirst({ where: { ...eligible, userId: currentUserId }, select: { ...rankFields, data: true } }) : null,
    currentUserId ? prisma.cpuLifeAchievement.findMany({ where: { userId: currentUserId }, select: { code: true, unlockedAt: true } }) : [],
  ]);
  const ahead = (row: { bestScore: number; bestDay: number }): Prisma.CpuLifeSaveWhereInput => ({
    AND: [eligible, { OR: [{ bestScore: { gt: row.bestScore } }, { bestScore: row.bestScore, bestDay: { lt: row.bestDay } }] }],
  });
  const entry = (row: Prisma.CpuLifeSaveGetPayload<{ select: typeof rankFields }>, rank: number) => ({
    rank,
    userId: row.userId,
    name: publicFlightName(row.user.nickname, getSchool(schoolId).shortName),
    avatar: publicAvatarValue({ id: row.userId, ...row.user }),
    bestScore: row.bestScore,
    bestCredits: row.bestCredits,
    bestDay: row.bestDay,
  });
  let rank = 0;
  const leaderboard = top.map((row, index) => {
    const previous = top[index - 1];
    if (!previous || previous.bestScore !== row.bestScore || previous.bestDay !== row.bestDay) rank = index + 1;
    return entry(row, rank);
  });
  const read = mine ? readCpuLifeSave(mine.data) : null;
  const summary = read && "summary" in read ? read.summary : null;
  const unlockedAt = new Map(unlocked.map((item) => [item.code, item.unlockedAt]));
  return {
    leaderboard,
    me: mine ? entry(mine, await prisma.cpuLifeSave.count({ where: ahead(mine) }) + 1) : null,
    totalPlayers,
    achievements: CPU_LIFE_ACHIEVEMENTS.map((achievement) => {
      const at = unlockedAt.get(achievement.code);
      return {
        code: achievement.code,
        title: achievement.title,
        description: achievement.description,
        icon: achievement.icon,
        target: achievement.target,
        progress: at ? achievement.target : cpuLifeAchievementProgress(achievement, summary),
        unlocked: Boolean(at),
      };
    }),
  };
}

cpuLifeRouter.get("/leaderboard", authOptional, async (req, res, next) => {
  try {
    const schoolId = requestSchoolId(req);
    const userId = req.user?.userId;
    ok(res, userId ? await loadLeaderboard(schoolId, userId) : await withCache("game-leaderboard", ["cpu-life", schoolId], 15_000, () => loadLeaderboard(schoolId)));
  } catch (error) {
    next(error);
  }
});

cpuLifeRouter.get("/save", authRequired, async (req, res, next) => {
  try {
    const save = await prisma.cpuLifeSave.findUnique({
      where: { userId: req.user!.userId },
      select: { data: true, revision: true, savedAt: true },
    });
    res.setHeader("Cache-Control", "no-store");
    ok(res, save ? { data: save.data, revision: save.revision, savedAt: save.savedAt.toISOString() } : null);
  } catch (error) {
    next(error);
  }
});

cpuLifeRouter.put("/save", authRequired, validate(saveSchema), async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const { revision, data } = req.body as z.infer<typeof saveSchema>;
    const read = readCpuLifeSave(data);
    if ("error" in read) throw Errors.badRequest(read.error);
    const { summary } = read;
    const now = new Date();
    const current = await prisma.cpuLifeSave.findUnique({ where: { userId } });
    if ((current?.revision ?? 0) !== revision) throw Errors.conflict("云端有更新的进度");
    if (current && cpuLifeTooFast({ attempts: summary.attempts, knownAttempts: current.attempts, elapsedMs: now.getTime() - current.savedAt.getTime() })) {
      throw Errors.badRequest("答题速度异常，进度没有同步");
    }
    const better = !current || summary.score > current.bestScore || summary.score === current.bestScore && summary.day < current.bestDay;
    const fields = {
      data: data as Prisma.InputJsonObject,
      attempts: Math.max(summary.attempts, current?.attempts ?? 0),
      savedAt: now,
      ...(better ? { bestScore: summary.score, bestCredits: summary.credits, bestDay: summary.day } : {}),
    };
    if (current) {
      const updated = await prisma.cpuLifeSave.updateMany({ where: { userId, revision }, data: { ...fields, revision: { increment: 1 } } });
      if (updated.count !== 1) throw Errors.conflict("云端有更新的进度");
    } else {
      // 两台设备同时第一次存档时，后到的一份撞主键，按冲突处理。
      const created = await prisma.cpuLifeSave.createMany({ data: [{ userId, ...fields }], skipDuplicates: true });
      if (created.count !== 1) throw Errors.conflict("云端有更新的进度");
    }

    const codes = earnedCpuLifeAchievementCodes(summary);
    const known = codes.length
      ? new Set((await prisma.cpuLifeAchievement.findMany({ where: { userId, code: { in: codes } }, select: { code: true } })).map((item) => item.code))
      : new Set<string>();
    const fresh = codes.filter((code) => !known.has(code));
    if (fresh.length) {
      await prisma.cpuLifeAchievement.createMany({ data: fresh.map((code) => ({ userId, code, unlockedAt: now })), skipDuplicates: true });
    }
    ok(res, {
      revision: revision + 1,
      savedAt: now.toISOString(),
      bestScore: better ? summary.score : current!.bestScore,
      newlyUnlocked: CPU_LIFE_ACHIEVEMENTS.filter((item) => fresh.includes(item.code)).map(({ code, title, icon }) => ({ code, title, icon })),
    });
  } catch (error) {
    next(error);
  }
});
