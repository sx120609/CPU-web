// 药大人生的存档校验、成长值和成就。游戏本体是 web/public/games/cpu-life/ 里导入的独立页面，
// 测试会直接跑那份脚本，核对题库、商品和存档格式与这里一致。
// 分数由服务端按存档算，不收客户端报的分。

/** 新版存档的版本号。旧版（1）由页面转换后再传，这里不再收。 */
export const CPU_LIFE_SAVE_VERSION = 5;
export const CPU_LIFE_COURSES = 15;
export const CPU_LIFE_UNITS = 20;
export const CPU_LIFE_QUESTIONS = 1100;
export const CPU_LIFE_QUESTS = 8;
export const CPU_LIFE_MAX_BYTES = 256 * 1024;
export const CPU_LIFE_HOURS_PER_DAY = 14;
export const CPU_LIFE_GOOD_COSTS = [20, 35, 55, 28] as const;
/** 大四升到毕业要攒够的学分。 */
export const CPU_LIFE_GRADUATE_CREDITS = 64;
/** 一天最多卖出这么多件。新版每小时最多进 15 件货，旧版存档里一天最多 225 件，取大的。 */
export const CPU_LIFE_MAX_SOLD_PER_DAY = 225;

export const CPU_LIFE_SCORE = {
  credit: 8,
  exam: 6,
  profitPerPoint: 25,
  profitMax: 2000,
  shopLevel: 100,
  room: 60,
  quest: 20,
} as const;

/** 题号对应的课程和章节：前 50 道是基础题，接着前五门课各 90 道按章节排，后十门课每节 3 道。 */
export function cpuLifeQuestionUnit(id: number) {
  if (id >= 500) {
    const unit = 100 + Math.floor((id - 500) / 3);
    return { course: Math.floor(unit / CPU_LIFE_UNITS), order: (unit % CPU_LIFE_UNITS) + 1 };
  }
  if (id < 50) return { course: Math.floor(id / 10), order: (id % 10) + 1 };
  const rest = (id - 50) % 90;
  return {
    course: Math.floor((id - 50) / 90),
    order: rest < 40 ? Math.floor(rest / 4) + 1 : 11 + Math.floor((rest - 40) / 5),
  };
}

export interface CpuLifeSummary {
  score: number;
  day: number;
  credits: number;
  attempts: number;
  profit: number;
  units: number;
  papers: number;
  bestPaper: number;
  finished: number;
  open: number;
  shopLevel: number;
  room: number;
  /** 至少上过一节课的课程数。 */
  courses: number;
  /** 好感度到 4 的朋友数。 */
  friends: number;
  graduated: number;
}

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isInt = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
const isIntList = (value: unknown, length: number, min: number, max: number): value is number[] =>
  Array.isArray(value) && value.length === length && value.every((item) => isInt(item, min, max));

/** 存档自相矛盾，或者做到这些事要花的时间超过了过掉的天数，就不收。 */
export function readCpuLifeSave(data: unknown): { error: string } | { summary: CpuLifeSummary } {
  const bad = (error: string) => ({ error });
  if (isObject(data) && data.version === 1) return bad("游戏更新了，刷新页面后接着玩");
  if (!isObject(data) || data.version !== CPU_LIFE_SAVE_VERSION) return bad("存档格式不对");
  if (Buffer.byteLength(JSON.stringify(data)) > CPU_LIFE_MAX_BYTES) return bad("存档太大");
  const { day, attempts, correct, profit, salesCount: sold, shopLevel, room, quest, open } = data;
  if (!isInt(day, 1, 100_000)) return bad("存档天数不对");
  if (!isInt(attempts, 0, 1e9) || !isInt(correct, 0, attempts)) return bad("存档答题数不对");
  if (!isInt(profit, -1e9, 1e9) || !isInt(sold, 0, 1e9)) return bad("存档账目不对");
  if (!isInt(shopLevel, 1, 5) || !isInt(room, 0, 5) || !isInt(quest, 0, CPU_LIFE_QUESTS) || typeof open !== "boolean") return bad("存档内容不对");
  if (!isIntList(data.units, CPU_LIFE_COURSES, 0, CPU_LIFE_UNITS)) return bad("存档课程进度不对");
  const units = data.units;
  const stock = data.stock;
  if (!isIntList(stock, CPU_LIFE_GOOD_COSTS.length, 0, 999)) return bad("存档库存不对");

  const mastered = data.mastered;
  if (!Array.isArray(mastered) || mastered.length > CPU_LIFE_QUESTIONS || !mastered.every((id) => isInt(id, 0, CPU_LIFE_QUESTIONS - 1))
    || new Set(mastered).size !== mastered.length) return bad("存档学分不对");
  if (mastered.length > correct) return bad("学分多于答对的题");
  if (mastered.some((id: number) => {
    const unit = cpuLifeQuestionUnit(id);
    return unit.order > units[unit.course];
  })) return bad("学分对应的章节还没学");

  const scores = data.scores;
  if (!Array.isArray(scores) || scores.length !== CPU_LIFE_COURSES) return bad("存档考试成绩不对");
  const papers: number[] = [];
  let exam = 0;
  let finished = 0;
  for (const [course, pair] of scores.entries()) {
    if (!isIntList(pair, 2, -1, 100) || pair.some((score) => score !== -1 && score % 10 !== 0)) return bad("存档考试成绩不对");
    const [middle, final] = pair;
    if (middle >= 0 && units[course] < 10 || final >= 0 && (units[course] < 20 || middle < 0)) return bad("考试对应的章节还没学");
    papers.push(...pair.filter((score) => score >= 0));
    exam += Math.round(Math.max(0, middle) * 0.4 + Math.max(0, final) * 0.6);
    if (final >= 0) finished += 1;
  }
  if (attempts < papers.length * 10) return bad("考试场次与答题数不匹配");
  if (correct < Math.max(0, ...papers) / 10) return bad("考试成绩与答对数不匹配");

  if (open ? mastered.length < 3 : shopLevel > 1 || sold > 0 || profit !== 0 || stock.some((count) => count > 0)) return bad("药店经营与学分不匹配");
  const studied = units.reduce((sum, count) => sum + count, 0);
  // 最省时间的答题方式是一小时五道：新版考试两小时十道，旧版复习一小时五道。
  if (studied * 2 + attempts / 5 > day * CPU_LIFE_HOURS_PER_DAY) return bad("学习进度超过了过掉的天数");
  if (sold > day * CPU_LIFE_MAX_SOLD_PER_DAY) return bad("销量超过了过掉的天数");
  const stockCost = stock.reduce((sum, count, index) => sum + count * CPU_LIFE_GOOD_COSTS[index], 0);
  // 单件最多赚进价的两倍，再加一成进货折扣。
  if (profit > sold * 116 + stockCost * 0.12 + 100) return bad("利润与销量不匹配");

  const life = isObject(data.life) ? data.life : {};
  const graduated = life.year === 4 && isInt(life.career, 0, 5);
  if (graduated && mastered.length < CPU_LIFE_GRADUATE_CREDITS) return bad("毕业与学分不匹配");
  const friends = isIntList(life.bond, 3, 0, 10) ? life.bond.filter((bond) => bond >= 4).length : 0;

  const score = mastered.length * CPU_LIFE_SCORE.credit
    + exam * CPU_LIFE_SCORE.exam
    + Math.min(CPU_LIFE_SCORE.profitMax, Math.floor(Math.max(0, profit) / CPU_LIFE_SCORE.profitPerPoint))
    + (open ? shopLevel * CPU_LIFE_SCORE.shopLevel : 0)
    + room * CPU_LIFE_SCORE.room
    + quest * CPU_LIFE_SCORE.quest;
  return {
    summary: {
      score, day, attempts, profit, room, finished,
      credits: mastered.length,
      units: studied,
      papers: papers.length,
      bestPaper: Math.max(0, ...papers),
      open: open ? 1 : 0,
      shopLevel: open ? shopLevel : 0,
      courses: units.filter((count) => count > 0).length,
      friends,
      graduated: graduated ? 1 : 0,
    },
  };
}

/** 两次存档之间多答的题，不能比真实过去的时间还多。第一次存档不查：可能是未登录时玩出来的。 */
export function cpuLifeTooFast(input: { attempts: number; knownAttempts: number; elapsedMs: number }) {
  return input.attempts - input.knownAttempts > Math.max(0, input.elapsedMs) / 1_000 + 40;
}

export interface CpuLifeAchievementDefinition {
  code: string;
  title: string;
  description: string;
  icon: string;
  metric: keyof CpuLifeSummary;
  target: number;
}

export const CPU_LIFE_ACHIEVEMENTS: readonly CpuLifeAchievementDefinition[] = [
  { code: "first_day", title: "开学第一天", description: "在学校过完第一天", icon: "🌱", metric: "day", target: 2 },
  { code: "credits_10", title: "渐入佳境", description: "累计 10 个学分", icon: "✏️", metric: "credits", target: 10 },
  { code: "credits_40", title: "学长学姐", description: "累计 40 个学分", icon: "🎒", metric: "credits", target: 40 },
  { code: "credits_160", title: "学有所成", description: "累计 160 个学分", icon: "📖", metric: "credits", target: 160 },
  { code: "credits_500", title: "学海无涯", description: "累计 500 个学分", icon: "👑", metric: "credits", target: 500 },
  { code: "units_100", title: "百节课堂", description: "累计学完 100 节课", icon: "📚", metric: "units", target: 100 },
  { code: "paper_first", title: "走进考场", description: "参加一场阶段考试", icon: "📝", metric: "papers", target: 1 },
  { code: "paper_perfect", title: "满分卷", description: "一场阶段考试拿到 100 分", icon: "💯", metric: "bestPaper", target: 100 },
  { code: "finished_5", title: "全部结课", description: "考完五门课的期末", icon: "🏛️", metric: "finished", target: 5 },
  { code: "shop_open", title: "开张大吉", description: "模拟药店开业", icon: "🏪", metric: "open", target: 1 },
  { code: "shop_5", title: "金牌门店", description: "药店升到 5 级", icon: "⭐", metric: "shopLevel", target: 5 },
  { code: "profit_10000", title: "生意兴隆", description: "累计经营利润 10000 元", icon: "💰", metric: "profit", target: 10_000 },
  { code: "profit_50000", title: "校园首富", description: "累计经营利润 50000 元", icon: "💎", metric: "profit", target: 50_000 },
  { code: "room_5", title: "最美宿舍", description: "宿舍五件家具添齐", icon: "🛋️", metric: "room", target: 5 },
  { code: "graduated", title: "毕业快乐", description: "完成四年任务，选好毕业去向", icon: "🎓", metric: "graduated", target: 1 },
  { code: "courses_15", title: "通识达人", description: "十五门课都上过至少一节", icon: "🧭", metric: "courses", target: 15 },
  { code: "friends_3", title: "三人行", description: "小满、阿程和乔乔的好感度都到 4", icon: "🤝", metric: "friends", target: 3 },
];

export function cpuLifeAchievementProgress(achievement: CpuLifeAchievementDefinition, summary: CpuLifeSummary | null) {
  return summary ? Math.min(achievement.target, Math.max(0, summary[achievement.metric])) : 0;
}

export function earnedCpuLifeAchievementCodes(summary: CpuLifeSummary) {
  return CPU_LIFE_ACHIEVEMENTS.filter((item) => cpuLifeAchievementProgress(item, summary) >= item.target).map((item) => item.code);
}
