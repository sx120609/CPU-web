// 药大人生的存档：游戏本体（web/public/games/cpu-life/）写出来的是一份 JSON，外层页面只比较、转存和算分，不改内容。

export type LifeSaveData = Record<string, any>;

export const CPU_LIFE_SAVE_VERSION = 5;

/** 成长值的构成。服务端 cpuLifePolicy.ts 有同一份，测试会核对。 */
export const LIFE_SCORE = {
  credit: 8,
  exam: 6,
  profitPerPoint: 25,
  profitMax: 2000,
  shopLevel: 100,
  room: 60,
  quest: 20,
} as const;

export const LIFE_SCORE_RULES = [
  `每个学分 ${LIFE_SCORE.credit} 分`,
  `每门课总评（期中四成、期末六成）每分 ${LIFE_SCORE.exam} 分`,
  `药店利润每 ¥${LIFE_SCORE.profitPerPoint} 得 1 分，最多 ${LIFE_SCORE.profitMax} 分`,
  `药店每级 ${LIFE_SCORE.shopLevel} 分，宿舍家具每件 ${LIFE_SCORE.room} 分，成长目标每个 ${LIFE_SCORE.quest} 分`,
] as const;

const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const list = (value: unknown): any[] => (Array.isArray(value) ? value : []);

export function lifeSaveScore(data: LifeSaveData) {
  const exam = list(data.scores).reduce((sum: number, pair) =>
    sum + Math.round(Math.max(0, count(pair?.[0])) * 0.4 + Math.max(0, count(pair?.[1])) * 0.6), 0);
  return list(data.mastered).length * LIFE_SCORE.credit
    + exam * LIFE_SCORE.exam
    + Math.min(LIFE_SCORE.profitMax, Math.floor(Math.max(0, count(data.profit)) / LIFE_SCORE.profitPerPoint))
    + (data.open === true ? count(data.shopLevel) * LIFE_SCORE.shopLevel : 0)
    + count(data.room) * LIFE_SCORE.room
    + count(data.quest) * LIFE_SCORE.quest;
}

/** 十二月第一版的存档换成新版游戏认得的写法；学分、成绩、资金和药店照旧，剧情从大一开始。 */
export function upgradeLifeSave(input: unknown): LifeSaveData | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const old = input as LifeSaveData;
  if (old.version === CPU_LIFE_SAVE_VERSION) return old;
  if (old.version !== 1) return null;
  // 已经换过、游戏还没来得及存成新版的，再换一次会把卖出件数和上课次数清零。
  if (!("sold" in old) && "salesCount" in old) return old;
  const { sold, studied, researchDay, asked, session, sellsToday: _sells, graduatedDay: _graduated, lastCourse, ...kept } = old;
  const credits = list(old.mastered).length;
  const goals = [
    count(studied) >= 1, credits >= 3, old.open === true, count(sold) >= 10,
    count(old.shopLevel) >= 2, credits >= 15, count(old.profit) >= 1500, credits >= 30,
  ];
  const unmet = goals.indexOf(false);
  const next: LifeSaveData = {
    ...kept,
    credits,
    salesCount: count(sold),
    studyCount: count(studied),
    marketDay: count(researchDay),
    lesson: count(lastCourse),
    // 旧版做到的目标已经发过奖励，直接算完成，不再重复发。
    quest: unmet < 0 ? goals.length : unmet,
    examDay: Object.fromEntries(list(asked).map((id) => [id, old.day])),
  };
  // 考到一半的卷子接着考；随堂练习没有进度可丢，重新开始就行。
  if (session?.kind === "paper" && list(session.ids).length === 10 && list(session.picks).length < 10) {
    next.paper = { c: session.course, k: session.stage, ids: session.ids, responses: session.picks };
    next.activeQuiz = session.ids[session.picks.length];
  }
  return next;
}

/** 利润最多能有多少，和服务端 cpuLifePolicy.ts 的校验一致，测试会核对。 */
const GOOD_COSTS = [20, 35, 55, 28] as const;
const PROFIT_PER_SOLD = 116;
const profitLimit = (data: LifeSaveData, sold: number) =>
  sold * PROFIT_PER_SOLD + GOOD_COSTS.reduce((sum, cost, index) => sum + cost * count(list(data.stock)[index]), 0) * 0.12 + 100;

/**
 * 2026-12-31 之前旧版存档可能被换过两次，卖出件数丢了，云端不收。
 * 从还留着的旧版存档（云端或本机）里补回来；找不到时按利润补到最少需要的件数。没坏的原样返回。
 */
export function repairLifeSave(data: LifeSaveData, olds: unknown[]): LifeSaveData {
  const sold = count(data.salesCount);
  const profit = count(data.profit);
  if (data.version !== CPU_LIFE_SAVE_VERSION || data.open !== true || profit <= profitLimit(data, sold)) return data;
  const old = olds.find((item) => (item as LifeSaveData | null)?.version === 1 && count((item as LifeSaveData).sold) > 0) as LifeSaveData | undefined;
  return {
    ...data,
    salesCount: Math.max(sold + count(old?.sold), Math.ceil((profit - 100) / PROFIT_PER_SOLD)),
    studyCount: count(data.studyCount) + count(old?.studied),
  };
}

/** 站在哪儿不算进度；数据库会重排键的顺序，比较前先排好。 */
export function lifeProgress(data: LifeSaveData) {
  const sorted = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(sorted);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, item]) => [key, sorted(item)]));
  };
  return JSON.stringify(sorted({ ...data, scene: "", x: 0, y: 0 }));
}

export function lifePlayed(data: LifeSaveData) {
  return count(data.day) > 1 || count(data.attempts) > 0 || count(data.studyCount) > 0 || Number.isInteger(data.skin);
}
