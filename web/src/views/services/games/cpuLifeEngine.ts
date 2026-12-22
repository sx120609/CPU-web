// 药大人生的规则：日程、上课答题、药店经营和存档。只有纯数据，不碰页面，测试和调数值的脚本直接引用。
import { LIFE_COURSES, LIFE_EVENTS, LIFE_QUESTIONS, LIFE_UNITS, type LifeQuestion } from "./cpuLifeContent";

export type LifePlaceId = "dorm" | "class" | "library" | "canteen" | "startup" | "shop";
export type LifeScene = "campus" | LifePlaceId;
export type LifeSessionKind = "practice" | "review" | "paper";

export interface LifePlace {
  id: LifePlaceId;
  name: string;
  summary: string;
  x: number;
  y: number;
  w: number;
  h: number;
  door: readonly [number, number];
}

export interface LifeLog {
  day: number;
  hour: number;
  text: string;
}

/** 一组正在作答的题。中途关掉页面，回来接着答。 */
export interface LifeSession {
  kind: LifeSessionKind;
  course: number;
  /** 阶段考试：0 期中，1 期末；练习和复习是 null。 */
  stage: 0 | 1 | null;
  ids: number[];
  picks: number[];
  earned: number;
}

export interface LifeState {
  version: 1;
  day: number;
  hour: number;
  cash: number;
  energy: number;
  /** 五门课各自的知识。 */
  knowledge: number[];
  /** 五门课各学到第几节。 */
  units: number[];
  /** 五门课的期中、期末最高分，没考过是 -1。 */
  scores: Array<[number, number]>;
  /** 五门课的期中、期末最近一次是哪天考的。 */
  sitting: Array<[number, number]>;
  mastered: number[];
  wrong: number[];
  /** 今天已经答过的题，睡觉后清空。 */
  asked: number[];
  attempts: number;
  correct: number;
  studied: number;
  /** 今天剩下的事件加成落在哪门课：最近上的那门。 */
  lastCourse: number;
  rep: number;
  weather: number;
  market: number;
  open: boolean;
  shopLevel: number;
  stock: number[];
  prices: number[];
  sellsToday: number;
  sold: number;
  profit: number;
  room: number;
  quest: number;
  challengeDay: number;
  researchDay: number;
  /** 毕业那天是第几天；没毕业是 0。 */
  graduatedDay: number;
  logs: LifeLog[];
  session: LifeSession | null;
  scene: LifeScene;
  x: number;
  y: number;
}

export interface LifeResult {
  ok: boolean;
  message: string;
  /** 这一步达成的成长目标。 */
  quests?: string[];
}

export interface LifeSaleLine {
  index: number;
  count: number;
  wanted: number;
}

export interface LifeSaleResult extends LifeResult {
  lines?: LifeSaleLine[];
  revenue?: number;
  margin?: number;
}

export interface LifeAnswerResult {
  question: LifeQuestion;
  pick: number;
  good: boolean;
  /** 第一次答对，拿到学分。 */
  fresh: boolean;
  /** 这一组答完了。 */
  done: boolean;
  session: LifeSession;
  score: number | null;
  quests: string[];
  graduated: boolean;
}

export const LIFE_RULES = {
  dayStart: 8,
  dayEnd: 22,
  seasonDays: 7,
  startCash: 1000,
  /** 每 40 学分升一个年级，160 学分毕业。 */
  gradeCredits: 40,
  graduateCredits: 160,
  creditCash: 25,
  practiceSize: 5,
  paperSize: 10,
  openCredits: 3,
  openCash: 600,
  weeklyCash: 250,
  scholarshipPerCredit: 5,
  scholarshipMax: 400,
  maxShopLevel: 5,
  maxRoom: 5,
  maxStock: 999,
  orderStep: 5,
  orderMax: 60,
  /** 同一天反复营业，来的人一次比一次少。 */
  sellDecay: [1, 0.65, 0.4, 0.2, 0.1],
  /** 知识学满时的专业加成：客流、进货折扣、顾客对涨价的敏感度。 */
  trafficPerk: 0.25,
  discountPerk: 0.1,
  pricingPerk: 0.15,
  /** 一门课全部在教学楼上完的知识，也是单科加成的满值。 */
  fullKnowledge: 240,
} as const;

/** 成长值的构成，满分 10000。服务端 cpuLifePolicy.ts 有同一份，测试会核对。 */
export const LIFE_SCORE = {
  credit: 8,
  exam: 6,
  profitPerPoint: 25,
  profitMax: 2000,
  shopLevel: 100,
  room: 60,
  quest: 20,
} as const;

export const LIFE_PLACES: readonly LifePlace[] = [
  { id: "dorm", name: "宿舍", summary: "睡觉、小憩、添置家具", x: 1, y: 1, w: 5, h: 4, door: [3, 5] },
  { id: "class", name: "教学楼", summary: "上课、随堂练习、阶段考试", x: 8, y: 1, w: 6, h: 4, door: [11, 5] },
  { id: "library", name: "图书馆", summary: "自习、复习错题", x: 16, y: 1, w: 5, h: 4, door: [18, 5] },
  { id: "canteen", name: "食堂", summary: "吃饭恢复体力，也能兼职", x: 1, y: 8, w: 5, h: 4, door: [3, 7] },
  { id: "startup", name: "创业中心", summary: "申请开店、调研、商业挑战", x: 8, y: 8, w: 6, h: 4, door: [11, 7] },
  { id: "shop", name: "模拟药店", summary: "进货、定价、营业、升级", x: 16, y: 8, w: 5, h: 4, door: [18, 7] },
];

export const LIFE_GOODS = [
  { name: "健康护理用品", cost: 20, price: 32, base: 13, elastic: 0.43 },
  { name: "日常保健用品", cost: 35, price: 52, base: 9, elastic: 0.26 },
  { name: "家庭护理套装", cost: 55, price: 82, base: 6, elastic: 0.15 },
] as const;

export const LIFE_FURNITURE = ["绿植", "双人沙发", "编织地毯", "电脑桌", "风景挂画"] as const;

export interface LifeQuest {
  title: string;
  text: string;
  place: LifePlaceId;
  target: number;
  progress: (state: LifeState) => number;
}

export const LIFE_QUESTS: readonly LifeQuest[] = [
  { title: "初入校园", text: "去教学楼上一节专业课", place: "class", target: 1, progress: (s) => s.studied },
  { title: "学业起步", text: "做随堂练习，攒够 3 个学分", place: "class", target: 3, progress: credits },
  { title: "创业计划", text: "带 600 元去创业中心申请开店", place: "startup", target: 1, progress: (s) => (s.open ? 1 : 0) },
  { title: "第一笔交易", text: "进货、定价，累计卖出 10 件商品", place: "shop", target: 10, progress: (s) => s.sold },
  { title: "升一级", text: "把药店升到 2 级，解锁第二种商品", place: "shop", target: 2, progress: (s) => s.shopLevel },
  { title: "升入大二", text: "累计拿到 40 个学分", place: "class", target: 40, progress: credits },
  { title: "期中过关", text: "任意一门课期中考到 60 分", place: "class", target: 60, progress: (s) => Math.max(0, ...s.scores.map((item) => item[0])) },
  { title: "校园创业之星", text: "累计经营利润达到 3000 元", place: "shop", target: 3000, progress: (s) => Math.max(0, s.profit) },
  { title: "博采众长", text: "五门课都学到第 4 节", place: "class", target: 5, progress: (s) => s.units.filter((count) => count >= 4).length },
  { title: "顺利毕业", text: "累计拿到 160 个学分", place: "class", target: 160, progress: credits },
];

export function credits(state: Pick<LifeState, "mastered">) {
  return state.mastered.length;
}

export function questReward(index: number) {
  return 75 + index * 25;
}

export function seasonOf(day: number) {
  return Math.floor((day - 1) / LIFE_RULES.seasonDays) % 4;
}

export function gradeName(count: number) {
  return ["大一", "大二", "大三", "大四", "已毕业"][Math.min(4, Math.floor(count / LIFE_RULES.gradeCredits))];
}

export function lifePlace(id: LifePlaceId) {
  return LIFE_PLACES.find((place) => place.id === id)!;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function createLifeState(): LifeState {
  return {
    version: 1,
    day: 1,
    hour: LIFE_RULES.dayStart,
    cash: LIFE_RULES.startCash,
    energy: 100,
    knowledge: [0, 0, 0, 0, 0],
    units: [0, 0, 0, 0, 0],
    scores: LIFE_COURSES.map(() => [-1, -1] as [number, number]),
    sitting: LIFE_COURSES.map(() => [0, 0] as [number, number]),
    mastered: [],
    wrong: [],
    asked: [],
    attempts: 0,
    correct: 0,
    studied: 0,
    lastCourse: 0,
    rep: 0,
    weather: 0,
    market: 100,
    open: false,
    shopLevel: 1,
    stock: [0, 0, 0],
    prices: LIFE_GOODS.map((good) => good.price),
    sellsToday: 0,
    sold: 0,
    profit: 0,
    room: 0,
    quest: 0,
    challengeDay: 0,
    researchDay: 0,
    graduatedDay: 0,
    logs: [{ day: 1, hour: 8, text: "开学第一天。先去教学楼上一节专业课吧。" }],
    session: null,
    scene: "campus",
    x: 11,
    y: 6,
  };
}

/** 读回来的存档逐项校正；认不出来就返回 null。 */
export function restoreLifeState(input: unknown): LifeState | null {
  if (!input || typeof input !== "object" || (input as LifeState).version !== 1) return null;
  const raw = input as Partial<Record<keyof LifeState, any>>;
  const state = createLifeState();
  const int = (value: unknown, fallback: number, min: number, max: number) =>
    typeof value === "number" && Number.isFinite(value) ? clamp(Math.round(value), min, max) : fallback;
  const questionIds = (value: unknown) =>
    Array.isArray(value) ? [...new Set(value.filter((id) => Number.isInteger(id) && id >= 0 && id < LIFE_QUESTIONS.length))] as number[] : [];

  state.day = int(raw.day, 1, 1, 100_000);
  state.hour = int(raw.hour, 8, LIFE_RULES.dayStart, LIFE_RULES.dayEnd);
  state.cash = int(raw.cash, 0, 0, 1e9);
  state.energy = int(raw.energy, 100, 0, 100);
  state.knowledge = state.knowledge.map((_, i) => int(raw.knowledge?.[i], 0, 0, 999));
  state.units = state.units.map((_, i) => int(raw.units?.[i], 0, 0, 20));
  const examScore = (value: unknown) => (Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 100 && (value as number) % 10 === 0 ? value as number : -1);
  state.scores = state.scores.map((_, i) => [examScore(raw.scores?.[i]?.[0]), examScore(raw.scores?.[i]?.[1])]);
  state.sitting = state.sitting.map((_, i) => [int(raw.sitting?.[i]?.[0], 0, 0, state.day), int(raw.sitting?.[i]?.[1], 0, 0, state.day)]);
  state.mastered = questionIds(raw.mastered);
  const mastered = new Set(state.mastered);
  state.wrong = questionIds(raw.wrong).filter((id) => !mastered.has(id));
  state.asked = questionIds(raw.asked);
  state.attempts = int(raw.attempts, 0, 0, 1e9);
  state.correct = Math.min(state.attempts, int(raw.correct, 0, 0, 1e9));
  state.studied = int(raw.studied, 0, 0, 100);
  state.lastCourse = int(raw.lastCourse, 0, 0, 4);
  state.rep = int(raw.rep, 0, 0, 100);
  state.weather = int(raw.weather, 0, 0, 2);
  state.market = int(raw.market, 100, 60, 140);
  state.open = raw.open === true;
  state.shopLevel = int(raw.shopLevel, 1, 1, LIFE_RULES.maxShopLevel);
  state.stock = state.stock.map((_, i) => int(raw.stock?.[i], 0, 0, LIFE_RULES.maxStock));
  state.prices = state.prices.map((price, i) => int(raw.prices?.[i], price, LIFE_GOODS[i].cost, LIFE_GOODS[i].cost * 3));
  state.sellsToday = int(raw.sellsToday, 0, 0, 20);
  state.sold = int(raw.sold, 0, 0, 1e9);
  state.profit = int(raw.profit, 0, -1e9, 1e9);
  state.room = int(raw.room, 0, 0, LIFE_RULES.maxRoom);
  state.quest = int(raw.quest, 0, 0, LIFE_QUESTS.length);
  state.challengeDay = int(raw.challengeDay, 0, 0, state.day);
  state.researchDay = int(raw.researchDay, 0, 0, state.day);
  state.graduatedDay = int(raw.graduatedDay, 0, 0, state.day);
  if (Array.isArray(raw.logs)) {
    state.logs = raw.logs
      .filter((item: any) => item && typeof item.text === "string")
      .slice(0, 50)
      .map((item: any) => ({ day: int(item.day, 1, 1, state.day), hour: int(item.hour, 8, 8, 22), text: item.text.slice(0, 200) }));
  }
  state.scene = raw.scene === "campus" || LIFE_PLACES.some((place) => place.id === raw.scene) ? raw.scene : "campus";
  state.x = int(raw.x, 11, 0, 21);
  state.y = int(raw.y, 6, 0, 12);
  if (!lifeWalkable(state.scene, state.x, state.y)) [state.x, state.y] = [11, state.scene === "campus" ? 6 : 10];

  const session = raw.session;
  if (session && ["practice", "review", "paper"].includes(session.kind) && Array.isArray(session.ids) && Array.isArray(session.picks)) {
    const ids = questionIds(session.ids);
    const paper = session.kind === "paper";
    const valid = ids.length === session.ids.length
      && ids.length > 0
      && ids.length <= LIFE_RULES.paperSize
      && session.picks.length < ids.length
      && session.picks.every((pick: unknown) => pick === 0 || pick === 1 || pick === 2)
      && Number.isInteger(session.course) && session.course >= 0 && session.course < LIFE_COURSES.length
      && (paper ? session.stage === 0 || session.stage === 1 : true);
    if (valid) {
      state.session = {
        kind: session.kind,
        course: session.course,
        stage: paper ? session.stage : null,
        ids,
        picks: [...session.picks],
        earned: int(session.earned, 0, 0, ids.length),
      };
    }
  }
  return state;
}

export function lifeLog(state: LifeState, text: string) {
  state.logs.unshift({ day: state.day, hour: state.hour, text });
  state.logs.length = Math.min(state.logs.length, 50);
}

/** 扣掉时间、体力和钱；不够时返回原因，什么都不扣。 */
function spend(state: LifeState, hours: number, energy: number, cash = 0): string | null {
  if (state.hour + hours > LIFE_RULES.dayEnd) return "今天太晚了，回宿舍睡觉吧";
  if (state.energy < energy) return "体力不够，去食堂吃饭或回宿舍歇会儿";
  if (state.cash < cash) return "钱不够，可以去食堂兼职";
  state.hour += hours;
  state.energy -= energy;
  state.cash -= cash;
  return null;
}

const refuse = (message: string): LifeResult => ({ ok: false, message });

function settle(state: LifeState, message: string): LifeResult {
  lifeLog(state, message);
  return { ok: true, message, quests: settleQuests(state) };
}

function settleQuests(state: LifeState) {
  const done: string[] = [];
  while (state.quest < LIFE_QUESTS.length) {
    const quest = LIFE_QUESTS[state.quest];
    if (quest.progress(state) < quest.target) break;
    const reward = questReward(state.quest);
    state.cash += reward;
    state.quest += 1;
    done.push(quest.title);
    lifeLog(state, `达成目标「${quest.title}」，奖励 ¥${reward}。`);
  }
  return done;
}

// ---------- 学业 ----------

/** 上课（教学楼）或自学（图书馆）下一节。上课更累，知识涨得多。 */
export function lifeStudy(state: LifeState, course: number, inClass: boolean): LifeResult {
  if (state.session) return refuse("先把手上的题答完");
  if (state.units[course] === undefined) return refuse("请选择课程");
  if (state.units[course] >= 20) return refuse("这门课已经学完了");
  const failed = spend(state, 2, inClass ? 15 : 10);
  if (failed) return refuse(failed);
  const gain = inClass ? 12 : 8;
  state.knowledge[course] = clamp(state.knowledge[course] + gain, 0, 999);
  state.units[course] += 1;
  state.studied += 1;
  state.lastCourse = course;
  const unit = LIFE_UNITS[course * 20 + state.units[course] - 1];
  return settle(state, `${inClass ? "上了" : "自学了"}一节${LIFE_COURSES[course]}「${unit.name}」，知识 +${gain}。`);
}

/** 这门课现在能练的题：学过的章节里没掌握、今天没答过的，新学的一节排在前面。 */
export function practicePool(state: LifeState, course: number) {
  const mastered = new Set(state.mastered);
  const asked = new Set(state.asked);
  return LIFE_QUESTIONS.filter((question) =>
    question.course === course
    && LIFE_UNITS[question.unit].order <= state.units[course]
    && !mastered.has(question.id)
    && !asked.has(question.id));
}

export function reviewPool(state: LifeState) {
  const asked = new Set(state.asked);
  return state.wrong.filter((id) => !asked.has(id));
}

export function practiceCost(count: number) {
  return { hours: count > 2 ? 2 : 1, energy: count * 3 };
}

export function reviewCost(count: number) {
  return { hours: 1, energy: count * 2 };
}

function shuffled<T>(items: T[], rng: () => number) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function startPractice(state: LifeState, course: number, rng: () => number = Math.random): LifeResult {
  if (state.session) return refuse("先把手上的题答完");
  if (state.units[course] === 0) return refuse("先上第一节课，再来练习");
  const pool = practicePool(state, course);
  if (!pool.length) return refuse("学过的题都练过了，上新课或者明天再来");
  // 按章节从新到旧取题，同一节里打乱。
  const ids = shuffled(pool, rng)
    .sort((left, right) => right.unit - left.unit)
    .slice(0, LIFE_RULES.practiceSize)
    .map((question) => question.id);
  const cost = practiceCost(ids.length);
  const failed = spend(state, cost.hours, cost.energy);
  if (failed) return refuse(failed);
  state.lastCourse = course;
  state.session = { kind: "practice", course, stage: null, ids: shuffled(ids, rng), picks: [], earned: 0 };
  return { ok: true, message: "" };
}

export function startReview(state: LifeState, rng: () => number = Math.random): LifeResult {
  if (state.session) return refuse("先把手上的题答完");
  if (!state.wrong.length) return refuse("错题本是空的");
  const pool = reviewPool(state);
  if (!pool.length) return refuse("今天都复习过了，明天再来");
  const ids = shuffled(pool, rng).slice(0, LIFE_RULES.practiceSize);
  const cost = reviewCost(ids.length);
  const failed = spend(state, cost.hours, cost.energy);
  if (failed) return refuse(failed);
  state.session = { kind: "review", course: LIFE_QUESTIONS[ids[0]].course, stage: null, ids, picks: [], earned: 0 };
  return { ok: true, message: "" };
}

/** 阶段考试现在能不能考；能考返回 null，不能考返回原因。 */
export function paperBlocked(state: LifeState, course: number, stage: 0 | 1): string | null {
  if (state.units[course] < (stage + 1) * 10) return `学完第 ${(stage + 1) * 10} 节后解锁`;
  if (stage === 1 && state.scores[course][0] < 0) return "先考期中";
  if (state.scores[course][stage] === 100) return "已经满分";
  if (state.sitting[course][stage] === state.day) return "明天可以重考";
  return null;
}

export function startPaper(state: LifeState, course: number, stage: 0 | 1, rng: () => number = Math.random): LifeResult {
  if (state.session) return refuse("先把手上的题答完");
  const blocked = paperBlocked(state, course, stage);
  if (blocked) return refuse(blocked);
  const failed = spend(state, 2, 16);
  if (failed) return refuse(failed);
  // 从十个不同的章节各抽一题，没掌握的题更容易抽到。
  const mastered = new Set(state.mastered);
  const candidates = LIFE_QUESTIONS
    .filter((question) => question.course === course && LIFE_UNITS[question.unit].order <= 10 * (stage + 1))
    .map((question) => ({ question, weight: rng() * (mastered.has(question.id) ? 0.25 : 1) }))
    .sort((left, right) => right.weight - left.weight);
  const ids: number[] = [];
  const seen = new Set<number>();
  for (const { question } of candidates) {
    if (seen.has(question.unit)) continue;
    seen.add(question.unit);
    ids.push(question.id);
    if (ids.length === LIFE_RULES.paperSize) break;
  }
  state.sitting[course][stage] = state.day;
  state.session = { kind: "paper", course, stage, ids, picks: [], earned: 0 };
  return { ok: true, message: "" };
}

export function currentQuestion(state: LifeState) {
  const session = state.session;
  return session ? LIFE_QUESTIONS[session.ids[session.picks.length]] : null;
}

export function answerQuestion(state: LifeState, pick: number): LifeAnswerResult | null {
  const session = state.session;
  const question = currentQuestion(state);
  if (!session || !question || pick !== 0 && pick !== 1 && pick !== 2) return null;
  const good = pick === question.correct;
  const fresh = good && !state.mastered.includes(question.id);
  const before = credits(state);
  state.attempts += 1;
  if (!state.asked.includes(question.id)) state.asked.push(question.id);
  if (good) {
    state.correct += 1;
    state.wrong = state.wrong.filter((id) => id !== question.id);
    if (fresh) {
      state.mastered.push(question.id);
      state.cash += LIFE_RULES.creditCash;
      session.earned += 1;
    }
  } else if (!state.wrong.includes(question.id) && !state.mastered.includes(question.id)) {
    state.wrong.push(question.id);
  }
  session.picks.push(pick);
  const done = session.picks.length >= session.ids.length;
  const score = done ? closeSession(state) : null;
  const graduated = before < LIFE_RULES.graduateCredits && credits(state) >= LIFE_RULES.graduateCredits;
  if (graduated) {
    state.graduatedDay = state.day;
    lifeLog(state, `拿到第 ${LIFE_RULES.graduateCredits} 个学分，毕业快乐！`);
  }
  return { question, pick, good, fresh, done, session, score, quests: settleQuests(state), graduated };
}

/** 练习和复习可以提前结束，没答的题不算答过；考试不行。 */
export function quitSession(state: LifeState) {
  if (!state.session || state.session.kind === "paper") return false;
  closeSession(state);
  return true;
}

export function sessionScore(session: LifeSession) {
  return session.picks.filter((pick, index) => LIFE_QUESTIONS[session.ids[index]].correct === pick).length;
}

function closeSession(state: LifeState) {
  const session = state.session!;
  state.session = null;
  const right = sessionScore(session);
  if (session.kind === "paper") {
    const score = right * 10;
    const stage = session.stage as 0 | 1;
    state.scores[session.course][stage] = Math.max(state.scores[session.course][stage], score);
    lifeLog(state, `${LIFE_COURSES[session.course]}${stage ? "期末" : "期中"}考试 ${score} 分${session.earned ? `，学分 +${session.earned}` : ""}。`);
    return score;
  }
  if (session.picks.length) {
    lifeLog(state, `${session.kind === "review" ? "复习错题" : `${LIFE_COURSES[session.course]}随堂练习`}答对 ${right}/${session.picks.length}${session.earned ? `，学分 +${session.earned}` : ""}。`);
  }
  return null;
}

/** 课程总评：期中四成、期末六成；两场都考过才有。 */
export function courseTotal(state: Pick<LifeState, "scores">, course: number) {
  const [middle, final] = state.scores[course];
  return middle < 0 || final < 0 ? null : Math.round(middle * 0.4 + final * 0.6);
}

export function gradePoint(total: number) {
  return total < 60 ? 0 : Math.min(4, 1 + (total - 60) / 10);
}

export function averagePoint(state: Pick<LifeState, "scores">) {
  const points = LIFE_COURSES.map((_, course) => courseTotal(state, course)).filter((total): total is number => total !== null).map(gradePoint);
  return points.length ? points.reduce((sum, value) => sum + value, 0) / points.length : null;
}

// ---------- 生活 ----------

export function lifeRest(state: LifeState): LifeResult {
  if (state.energy >= 100) return refuse("精神正好，不用歇");
  const failed = spend(state, 1, 0);
  if (failed) return refuse(failed);
  state.energy = clamp(state.energy + 28, 0, 100);
  return settle(state, "在宿舍小憩了一会儿，体力 +28。");
}

export function lifeEat(state: LifeState): LifeResult {
  if (state.energy >= 100) return refuse("还不饿");
  const failed = spend(state, 1, 0, 15);
  if (failed) return refuse(failed);
  state.energy = clamp(state.energy + 40, 0, 100);
  return settle(state, "在食堂吃了顿饭，体力 +40。");
}

export function lifeWork(state: LifeState): LifeResult {
  const failed = spend(state, 3, 22);
  if (failed) return refuse(failed);
  state.cash += 100;
  return settle(state, "在食堂兼职三小时，收入 ¥100。");
}

export function furnitureCost(level: number) {
  return [100, 200, 350, 600, 1000][level] ?? 1000;
}

export function lifeFurnish(state: LifeState): LifeResult {
  if (state.room >= LIFE_RULES.maxRoom) return refuse("宿舍已经布置齐了");
  const failed = spend(state, 1, 3, furnitureCost(state.room));
  if (failed) return refuse(failed);
  state.room += 1;
  return settle(state, `宿舍添了${LIFE_FURNITURE[state.room - 1]}。`);
}

export function lifeSleep(state: LifeState, rng: () => number = Math.random): LifeResult {
  if (state.session) return refuse("先把手上的题答完");
  if (state.hour < 12) return refuse("才起床没多久，中午以后再睡");
  state.day += 1;
  state.hour = LIFE_RULES.dayStart;
  state.energy = 100;
  state.asked = [];
  state.sellsToday = 0;
  state.weather = Math.floor(rng() * 3);
  state.market = 75 + Math.floor(rng() * 61);
  if ((state.day - 1) % 7 === 0) {
    state.cash += LIFE_RULES.weeklyCash;
    lifeLog(state, `收到这周的生活费 ¥${LIFE_RULES.weeklyCash}。`);
    const award = Math.min(LIFE_RULES.scholarshipMax, credits(state) * LIFE_RULES.scholarshipPerCredit);
    if (award) {
      state.cash += award;
      lifeLog(state, `按学分发的奖学金 ¥${award}。`);
    }
  }
  if (rng() < 0.78) {
    const [title, text, cash, knowledge, rep] = LIFE_EVENTS[Math.floor(rng() * LIFE_EVENTS.length)];
    const change = Math.max(-state.cash, cash);
    state.cash += change;
    state.knowledge[state.lastCourse] = clamp(state.knowledge[state.lastCourse] + knowledge, 0, 999);
    state.rep = clamp(state.rep + rep, 0, 100);
    const effects = [
      change ? `资金 ${change > 0 ? "+" : "−"}${Math.abs(change)}` : "",
      knowledge ? `知识 +${knowledge}` : "",
      rep ? `声誉 +${rep}` : "",
    ].filter(Boolean).join("，");
    lifeLog(state, `${title}：${text}${effects}`);
  }
  return { ok: true, message: "新的一天开始了", quests: settleQuests(state) };
}

// ---------- 创业 ----------

export function lifeOpenShop(state: LifeState): LifeResult {
  if (state.open) return refuse("药店已经开业了");
  if (credits(state) < LIFE_RULES.openCredits) return refuse(`开店要先拿到 ${LIFE_RULES.openCredits} 个学分`);
  const failed = spend(state, 2, 10, LIFE_RULES.openCash);
  if (failed) return refuse(failed);
  state.open = true;
  state.profit -= LIFE_RULES.openCash;
  return settle(state, "模拟药店开业了。");
}

export function lifeResearch(state: LifeState): LifeResult {
  if (state.researchDay === state.day) return refuse("今天已经调研过了");
  const failed = spend(state, 2, 10);
  if (failed) return refuse(failed);
  state.researchDay = state.day;
  state.knowledge[3] = clamp(state.knowledge[3] + 8, 0, 999);
  state.rep = clamp(state.rep + 3, 0, 100);
  return settle(state, "做了一次校园市场调研，营销知识 +8，声誉 +3。");
}

/** 每天一道保本题：摊位费除以每件赚的钱。数字按天数变。 */
export function lifeChallenge(day: number) {
  const unit = [12, 15, 8, 20, 10, 25][day % 6];
  const cost = [20, 35, 12, 40, 18, 55][day % 6];
  const answer = 10 + (day % 7) * 5;
  const options = [0, 1, 2].map((slot) => answer + (slot - (day % 3)) * 4);
  return { fee: unit * answer, price: cost + unit, cost, unit, answer, options };
}

export function answerChallenge(state: LifeState, value: number): LifeResult & { good?: boolean } {
  if (state.challengeDay === state.day) return refuse("今天已经挑战过了");
  const good = lifeChallenge(state.day).answer === value;
  state.challengeDay = state.day;
  if (good) state.cash += 60;
  return { ...settle(state, good ? "商业挑战答对了，奖金 ¥60。" : "商业挑战没答对，明天还有一题。"), good };
}

const ratio = (value: number, full: number) => clamp(value / full, 0, 1);

/** 学到的知识在药店里的用处。 */
export function lifePerks(state: Pick<LifeState, "knowledge">) {
  const full = LIFE_RULES.fullKnowledge;
  return {
    /** 市场营销、医药商业：来的客人更多。 */
    traffic: LIFE_RULES.trafficPerk * ratio(state.knowledge[3] + state.knowledge[4], full * 2),
    /** 管理学、会计学：进货更便宜。 */
    discount: LIFE_RULES.discountPerk * ratio(state.knowledge[1] + state.knowledge[2], full * 2),
    /** 微观经济学：定价更准，涨价时少流失客人。 */
    pricing: LIFE_RULES.pricingPerk * ratio(state.knowledge[0], full),
  };
}

/** 下一次开门营业，这种商品大约有多少人想买。 */
export function lifeDemand(state: LifeState, index: number) {
  const good = LIFE_GOODS[index];
  const perks = lifePerks(state);
  const wanted = Math.max(0, good.base - (state.prices[index] - good.cost) * good.elastic * (1 - perks.pricing));
  const base = wanted * (state.market / 100) * (1 + perks.traffic);
  // 声誉和店铺等级带来的回头客也看价格：标价离谱就没人买。
  const loyal = wanted > 0 ? state.rep / 18 + (state.shopLevel - 1) * 1.3 : 0;
  const decay = LIFE_RULES.sellDecay[Math.min(state.sellsToday, LIFE_RULES.sellDecay.length - 1)];
  return (base + loyal) * decay;
}

export function orderCost(state: LifeState, counts: readonly number[]) {
  const total = counts.reduce((sum, count, index) => sum + count * LIFE_GOODS[index].cost, 0);
  const discount = Math.floor(total * lifePerks(state).discount);
  return { total, discount, pay: total - discount };
}

/** 一张进货单可以同时进几种商品，跑一趟只花一小时。 */
export function lifeOrder(state: LifeState, counts: readonly number[]): LifeResult {
  if (!state.open) return refuse("先去创业中心申请开店");
  if (!counts.some((count) => count > 0)) return refuse("还没选要进多少");
  for (const [index, count] of counts.entries()) {
    if (!Number.isInteger(count) || count < 0 || count > LIFE_RULES.orderMax) return refuse("进货数量不对");
    if (count > 0 && index >= state.shopLevel) return refuse(`药店 ${index + 1} 级后才能卖${LIFE_GOODS[index].name}`);
    if (state.stock[index] + count > LIFE_RULES.maxStock) return refuse("仓库放不下了");
  }
  const { pay, discount } = orderCost(state, counts);
  const failed = spend(state, 1, 6, pay);
  if (failed) return refuse(failed);
  counts.forEach((count, index) => { state.stock[index] += count; });
  state.profit += discount;
  const text = counts.map((count, index) => (count ? `${LIFE_GOODS[index].name} ×${count}` : "")).filter(Boolean).join("、");
  return settle(state, `进货 ${text}，花了 ¥${pay}${discount ? `（省下 ¥${discount}）` : ""}。`);
}

export function setPrice(state: LifeState, index: number, value: number) {
  const good = LIFE_GOODS[index];
  if (!good || !Number.isFinite(value)) return;
  state.prices[index] = clamp(Math.round(value), good.cost, good.cost * 3);
}

export function lifeSell(state: LifeState, rng: () => number = Math.random): LifeSaleResult {
  if (!state.open) return refuse("先去创业中心申请开店");
  if (!state.stock.some((count) => count > 0)) return refuse("没有库存，先进货");
  const failed = spend(state, 2, 12);
  if (failed) return refuse(failed);
  const lines: LifeSaleLine[] = [];
  let revenue = 0;
  let margin = 0;
  let total = 0;
  for (const [index, good] of LIFE_GOODS.entries()) {
    if (index >= state.shopLevel) continue;
    const demand = lifeDemand(state, index);
    const wanted = demand > 0 ? Math.max(0, Math.round(demand + rng() * 2 - 1)) : 0;
    const count = Math.min(state.stock[index], wanted);
    state.stock[index] -= count;
    revenue += count * state.prices[index];
    margin += count * (state.prices[index] - good.cost);
    total += count;
    lines.push({ index, count, wanted });
  }
  state.cash += revenue;
  state.profit += margin;
  state.sold += total;
  state.sellsToday += 1;
  if (total) state.rep = clamp(state.rep + 1, 0, 100);
  const result = settle(state, total ? `开门营业，卖出 ${total} 件，收入 ¥${revenue}，毛利 ¥${margin}。` : "开门营业，一件也没卖出去。");
  return { ...result, lines, revenue, margin };
}

export function lifePromote(state: LifeState): LifeResult {
  if (!state.open) return refuse("先去创业中心申请开店");
  if (state.rep >= 100) return refuse("声誉已经满了");
  const failed = spend(state, 1, 6, 50);
  if (failed) return refuse(failed);
  state.rep = clamp(state.rep + 6, 0, 100);
  state.profit -= 50;
  return settle(state, "做了一次合规宣传，声誉 +6。");
}

/** 从 1 级起，每升一级要的钱和声誉。 */
const UPGRADE_COSTS = [
  { cash: 500, rep: 5 },
  { cash: 1200, rep: 15 },
  { cash: 2600, rep: 30 },
  { cash: 5000, rep: 50 },
];

export function upgradeCost(level: number) {
  return UPGRADE_COSTS[level - 1] ?? UPGRADE_COSTS[UPGRADE_COSTS.length - 1];
}

export function lifeUpgrade(state: LifeState): LifeResult {
  if (!state.open) return refuse("先去创业中心申请开店");
  if (state.shopLevel >= LIFE_RULES.maxShopLevel) return refuse("药店已经满级了");
  const cost = upgradeCost(state.shopLevel);
  if (state.rep < cost.rep) return refuse(`声誉要到 ${cost.rep} 才能升级`);
  const failed = spend(state, 2, 10, cost.cash);
  if (failed) return refuse(failed);
  state.shopLevel += 1;
  state.profit -= cost.cash;
  const unlocked = LIFE_GOODS[state.shopLevel - 1];
  return settle(state, `药店升到 ${state.shopLevel} 级，客人更多了${unlocked ? `，可以卖${unlocked.name}了` : ""}。`);
}

// ---------- 成长值 ----------

export function lifeScoreParts(state: LifeState) {
  const exam = LIFE_COURSES.reduce((sum, _, course) => {
    const [middle, final] = state.scores[course];
    return sum + Math.round(Math.max(0, middle) * 0.4 + Math.max(0, final) * 0.6);
  }, 0);
  return {
    credit: credits(state) * LIFE_SCORE.credit,
    exam: exam * LIFE_SCORE.exam,
    profit: Math.min(LIFE_SCORE.profitMax, Math.floor(Math.max(0, state.profit) / LIFE_SCORE.profitPerPoint)),
    shop: state.open ? state.shopLevel * LIFE_SCORE.shopLevel : 0,
    room: state.room * LIFE_SCORE.room,
    quest: state.quest * LIFE_SCORE.quest,
  };
}

export function lifeScore(state: LifeState) {
  return Object.values(lifeScoreParts(state)).reduce((sum, value) => sum + value, 0);
}

// ---------- 走路 ----------

const ROOM_OBSTACLES: Record<LifePlaceId, ReadonlyArray<readonly [left: number, top: number, right: number, bottom: number]>> = {
  shop: [[1, 4, 20, 5], [1, 6, 3, 11], [18, 6, 20, 11]],
  dorm: [[1, 4, 4, 5], [17, 4, 20, 5], [7, 4, 13, 4], [1, 7, 4, 8], [16, 7, 19, 8], [16, 10, 19, 10]],
  library: [[1, 4, 20, 4], [4, 6, 7, 6], [14, 6, 17, 6], [4, 9, 7, 9], [14, 9, 17, 9]],
  class: [[9, 4, 12, 4], ...[5, 7, 9].flatMap((row) => [[3, row, 5, row], [9, row, 11, row], [15, row, 17, row]] as const)],
  startup: [[2, 4, 5, 4], [9, 4, 12, 4], [16, 4, 19, 4], [1, 7, 4, 8], [8, 7, 13, 7]],
  canteen: [[1, 4, 20, 4], ...[6, 7, 9].flatMap((row) => [[2, row, 5, row], [9, row, 12, row], [15, row, 18, row]] as const)],
};

export function lifeWalkable(scene: LifeScene, x: number, y: number) {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 1 || x > 20 || y < 1 || y > 11) return false;
  if (scene === "campus") return !LIFE_PLACES.some((place) => x >= place.x && x < place.x + place.w && y >= place.y && y < place.y + place.h);
  return y >= 4 && !ROOM_OBSTACLES[scene].some(([left, top, right, bottom]) => x >= left && x <= right && y >= top && y <= bottom);
}

/** 从一格走到另一格的最短路；走不到返回空数组。 */
export function lifePath(scene: LifeScene, fromX: number, fromY: number, toX: number, toY: number): Array<[number, number]> {
  if (!lifeWalkable(scene, toX, toY)) return [];
  const queue: Array<{ x: number; y: number; from: number }> = [{ x: fromX, y: fromY, from: -1 }];
  const seen = new Set([`${fromX},${fromY}`]);
  for (let index = 0; index < queue.length; index += 1) {
    const { x, y } = queue[index];
    if (x === toX && y === toY) {
      const path: Array<[number, number]> = [];
      for (let at = index; at > 0; at = queue[at].from) path.unshift([queue[at].x, queue[at].y]);
      return path;
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const key = `${x + dx},${y + dy}`;
      if (seen.has(key) || !lifeWalkable(scene, x + dx, y + dy)) continue;
      seen.add(key);
      queue.push({ x: x + dx, y: y + dy, from: index });
    }
  }
  return [];
}
