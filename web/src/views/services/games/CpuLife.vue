<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { cpuLifeApi, type CpuLifeLeaderboard } from "@/api/cpuLife";
import UserAvatar from "@/components/common/UserAvatar.vue";
import { MINI_GAMES_PATH } from "@/data/miniGames";
import { useAuthStore } from "@/stores/auth";
import { useSchoolText } from "@/utils/schoolText";
import graduationImage from "@/assets/cpu-life/graduation.webp";
import meImage from "@/assets/cpu-life/me.webp";
import xiaomanImage from "@/assets/cpu-life/xiaoman.webp";
import { LIFE_COURSES, LIFE_QUESTIONS, LIFE_STORIES, LIFE_UNITS } from "./cpuLifeContent";
import {
  answerChallenge,
  answerQuestion,
  averagePoint,
  courseTotal,
  createLifeState,
  credits,
  currentQuestion,
  furnitureCost,
  gradeName,
  LIFE_FURNITURE,
  LIFE_GOODS,
  LIFE_PLACES,
  LIFE_QUESTS,
  LIFE_RULES,
  LIFE_SCORE,
  lifeChallenge,
  lifeDemand,
  lifeEat,
  lifeFurnish,
  lifeOpenShop,
  lifeOrder,
  lifePath,
  lifePerks,
  lifePlace,
  lifePromote,
  lifeResearch,
  lifeRest,
  lifeScore,
  lifeScoreParts,
  lifeSell,
  lifeSleep,
  lifeStudy,
  lifeUpgrade,
  lifeWalkable,
  lifeWork,
  orderCost,
  paperBlocked,
  practiceCost,
  practicePool,
  questReward,
  quitSession,
  reviewCost,
  reviewPool,
  seasonOf,
  sessionScore,
  setPrice,
  startPaper,
  startPractice,
  startReview,
  upgradeCost,
  type LifeAnswerResult,
  type LifePlaceId,
  type LifeResult,
  type LifeSaleResult,
  type LifeState,
} from "./cpuLifeEngine";
import { drawLife, LIFE_MAP_HEIGHT, LIFE_MAP_WIDTH, lifeArtReady, lifeIcon, lifeTileAt, type LifeActor, type LifeSceneState } from "./cpuLifeScene";
import { useCpuLifeSave } from "./useCpuLifeSave";

type Tab = "act" | "study" | "shop" | "diary";
type Dialog = "lesson" | "quiz" | "catalog" | "order" | "sale" | "morning" | "challenge" | "album" | "graduate" | "goals" | "score" | "help" | "settings" | "ranking" | "achievements" | "conflict" | "restart";

interface LifeAction {
  key: string;
  title: string;
  text: string;
  hours?: number;
  energy?: number;
  cash?: number;
  /** 除了时间、体力和钱以外，现在不能做的原因。 */
  blocked?: string | null;
  primary?: boolean;
  run: () => void;
}

const SEASONS = ["春季", "夏季", "秋季", "冬季"];
const WEATHERS = ["晴", "雨", "多云"];
const LETTERS = ["A", "B", "C"];
const TABS: Array<{ id: Tab; name: string }> = [
  { id: "act", name: "行动" },
  { id: "study", name: "学业" },
  { id: "shop", name: "药店" },
  { id: "diary", name: "日记" },
];
const DIALOG_TITLES: Record<Dialog, string> = {
  lesson: "课堂笔记", quiz: "答题", catalog: "课程目录", order: "进货单", sale: "营业结算", morning: "早安", challenge: "今日商业挑战",
  album: "四季画册", graduate: "毕业快乐", goals: "成长目标", score: "成长值", help: "玩法", settings: "设置", ranking: "全校排行", achievements: "成就",
  conflict: "选一份进度", restart: "重新开始",
};
const SOUND_KEY = "cpu-web:cpu-life:v1:sound";
const STEP_MS = 55;

// 外校显示成本校简称（见 utils/schoolText.ts）。
const st = useSchoolText();
const router = useRouter();
const auth = useAuthStore();
const mapEl = ref<HTMLCanvasElement | null>(null);
const panelEl = ref<HTMLElement | null>(null);
const dialogEl = ref<HTMLElement | null>(null);
const albumEls = ref<HTMLCanvasElement[]>([]);
const playing = ref(false);
const tab = ref<Tab>("act");
const dialog = ref<Dialog | null>(null);
const course = ref(0);
const soundEnabled = ref(true);
const toast = ref<{ id: number; text: string; tone: "good" | "bad" | "quest" } | null>(null);
const lesson = ref<{ unit: number; fresh: boolean } | null>(null);
const feedback = ref<LifeAnswerResult | null>(null);
const showPaper = ref(false);
const sale = ref<LifeSaleResult | null>(null);
const morning = ref<{ logs: string[] } | null>(null);
const challengePick = ref<number | null>(null);
const order = reactive([0, 0, 0]);
const board = ref<CpuLifeLeaderboard | null>(null);
const boardLoading = ref(false);
const boardError = ref("");
const actor = reactive<LifeActor>({ x: 11, y: 6, target: null, moving: false });

const { state, status, detail, conflict, open: openSave, touch, push, resolveConflict, restart } = useCpuLifeSave((receipt) => {
  for (const item of receipt.newlyUnlocked) notices.push(`${item.icon} 成就「${st(item.title)}」`);
  showNotices();
});

let toastSeq = 0;
let toastTimer = 0;
let notices: string[] = [];
let frame = 0;
let stepTimer = 0;
let path: Array<[number, number]> = [];
let arrive: (() => void) | null = null;
let audioContext: AudioContext | null = null;
let unmounted = false;
let labelScale = 1;
let resizeObserver: ResizeObserver | null = null;
const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const s = computed(() => state.value);
const creditCount = computed(() => credits(s.value));
const season = computed(() => seasonOf(s.value.day));
const score = computed(() => lifeScore(s.value));
const scoreParts = computed(() => lifeScoreParts(s.value));
const perks = computed(() => lifePerks(s.value));
const gpa = computed(() => averagePoint(s.value));
const quest = computed(() => {
  const item = LIFE_QUESTS[s.value.quest];
  if (!item) return null;
  const progress = Math.min(item.target, item.progress(s.value));
  return { ...item, progress, percent: Math.round((progress / item.target) * 100), reward: questReward(s.value.quest) };
});
const started = computed(() => s.value.day > 1 || s.value.studied > 0 || s.value.hour > LIFE_RULES.dayStart);
const place = computed(() => (s.value.scene === "campus" ? null : lifePlace(s.value.scene)));
const question = computed(() => feedback.value?.question ?? currentQuestion(s.value));
const session = computed(() => feedback.value?.session ?? s.value.session);
const questionNumber = computed(() => (session.value ? Math.min(session.value.ids.length, session.value.picks.length + (feedback.value ? 0 : 1)) : 0));
const challenge = computed(() => lifeChallenge(s.value.day));
const orderBill = computed(() => orderCost(s.value, order));
const statusText = computed(() => ({
  loading: "正在读取云端进度",
  guest: "进度保存在本机",
  pending: "待同步",
  syncing: "同步中",
  saved: "已存云端",
  offline: "已存本机，联网后同步",
  rejected: detail.value,
  conflict: "有两份进度",
}[status.value]));
const quizTitle = computed(() => {
  const current = session.value;
  if (!current) return "答题";
  if (current.kind === "review") return "复习错题";
  return `${LIFE_COURSES[current.course]} · ${current.kind === "practice" ? "随堂练习" : current.stage ? "期末考试" : "期中考试"}`;
});
const dialogTitle = computed(() => {
  if (dialog.value === "quiz") return quizTitle.value;
  if (dialog.value === "lesson" && lesson.value) return `${LIFE_COURSES[LIFE_UNITS[lesson.value.unit].course]} · 第 ${LIFE_UNITS[lesson.value.unit].order} 节`;
  if (dialog.value === "morning") return `第 ${s.value.day} 天早上`;
  return dialog.value ? DIALOG_TITLES[dialog.value] : "";
});
/** 正在考试或必须选存档时，不能随手关掉。 */
const dialogLocked = computed(() => dialog.value === "conflict" || dialog.value === "quiz" && session.value?.kind === "paper" && !feedback.value?.done);
const lessonUnit = computed(() => (lesson.value ? LIFE_UNITS[lesson.value.unit] : null));
const lessonStory = computed(() => LIFE_STORIES.find((item) => item.unit === lesson.value?.unit) ?? null);
const paperRows = computed(() => {
  const current = feedback.value?.done ? feedback.value.session : null;
  return current ? current.ids.map((id, index) => ({ question: LIFE_QUESTIONS[id], pick: current.picks[index] })) : [];
});
const scoreRows = computed(() => [
  { name: "学分", value: scoreParts.value.credit, rule: `每个学分 ${LIFE_SCORE.credit} 分` },
  { name: "考试", value: scoreParts.value.exam, rule: `五门课总评每分 ${LIFE_SCORE.exam} 分` },
  { name: "经营利润", value: scoreParts.value.profit, rule: `每 ¥${LIFE_SCORE.profitPerPoint} 得 1 分，最多 ${LIFE_SCORE.profitMax} 分` },
  { name: "药店", value: scoreParts.value.shop, rule: `每级 ${LIFE_SCORE.shopLevel} 分` },
  { name: "宿舍", value: scoreParts.value.room, rule: `每件家具 ${LIFE_SCORE.room} 分` },
  { name: "成长目标", value: scoreParts.value.quest, rule: `每个 ${LIFE_SCORE.quest} 分` },
]);

const actions = computed<LifeAction[]>(() => {
  const now = s.value;
  switch (now.scene) {
    case "dorm":
      return [
        { key: "sleep", title: "睡觉", text: "到明天早上，体力回满，进度存云端", blocked: now.hour < 12 ? "中午以后再睡" : null, primary: now.hour >= 18 || now.energy < 15, run: sleep },
        { key: "rest", title: "小憩", text: "体力 +28", hours: 1, blocked: now.energy >= 100 ? "精神正好" : null, run: () => act(lifeRest) },
        now.room < LIFE_RULES.maxRoom
          ? { key: "furnish", title: `添置${LIFE_FURNITURE[now.room]}`, text: `成长值 +${LIFE_SCORE.room}`, hours: 1, energy: 3, cash: furnitureCost(now.room), run: () => act(lifeFurnish) }
          : { key: "furnish", title: "宿舍布置", text: "五件家具都齐了", blocked: "已完成", run: () => undefined },
      ];
    case "class": {
      const unit = LIFE_UNITS[course.value * 20 + now.units[course.value]];
      const learned = now.units[course.value];
      const pool = practicePool(now, course.value).length;
      const count = Math.min(LIFE_RULES.practiceSize, pool);
      const cost = practiceCost(count || LIFE_RULES.practiceSize);
      const paper = ([0, 1] as const).map((stage): LifeAction => ({
        key: `paper${stage}`,
        title: stage ? "期末考试" : "期中考试",
        text: now.scores[course.value][stage] >= 0 ? `最高 ${now.scores[course.value][stage]} 分，可以重考` : "10 道题，交卷后看解析",
        hours: 2, energy: 16,
        blocked: paperBlocked(now, course.value, stage),
        run: () => beginQuiz((target) => startPaper(target, course.value, stage)),
      }));
      return [
        { key: "study", title: learned < 20 ? `上课：${unit.name}` : "上课", text: `第 ${Math.min(20, learned + 1)}/20 节，知识 +12`, hours: 2, energy: 15, blocked: learned >= 20 ? "这门课学完了" : null, primary: learned < 20 && !count, run: () => study(true) },
        { key: "practice", title: "随堂练习", text: count ? `${count} 道题，每个学分奖 ¥${LIFE_RULES.creditCash}` : learned ? "学过的题今天都练过了" : "答对一道新题得 1 个学分", hours: cost.hours, energy: cost.energy, blocked: learned === 0 ? "先上第一节课" : count ? null : "上新课或明天再来", primary: count > 0, run: () => beginQuiz((target) => startPractice(target, course.value)) },
        ...paper,
      ];
    }
    case "library": {
      const learned = now.units[course.value];
      const count = Math.min(LIFE_RULES.practiceSize, reviewPool(now).length);
      const cost = reviewCost(count || LIFE_RULES.practiceSize);
      return [
        { key: "study", title: learned < 20 ? `自学：${LIFE_UNITS[course.value * 20 + learned].name}` : "自学", text: `第 ${Math.min(20, learned + 1)}/20 节，知识 +8`, hours: 2, energy: 10, blocked: learned >= 20 ? "这门课学完了" : null, primary: !count, run: () => study(false) },
        { key: "review", title: "复习错题", text: now.wrong.length ? `错题本里有 ${now.wrong.length} 道，答对就移出` : "错题本是空的", hours: cost.hours, energy: cost.energy, blocked: !now.wrong.length ? "没有错题" : count ? null : "明天再来", primary: count > 0, run: () => beginQuiz((target) => startReview(target)) },
      ];
    }
    case "canteen":
      return [
        { key: "eat", title: "吃饭", text: "体力 +40", hours: 1, cash: 15, blocked: now.energy >= 100 ? "还不饿" : null, primary: now.energy < 60, run: () => act(lifeEat) },
        { key: "work", title: "兼职", text: "收入 ¥100", hours: 3, energy: 22, run: () => act(lifeWork) },
      ];
    case "startup":
      return [
        now.open
          ? { key: "open", title: "模拟药店", text: "已经开业", blocked: "已完成", run: () => undefined }
          : { key: "open", title: "申请开店", text: `需要 ${LIFE_RULES.openCredits} 个学分`, hours: 2, energy: 10, cash: LIFE_RULES.openCash, blocked: creditCount.value < LIFE_RULES.openCredits ? `还差 ${LIFE_RULES.openCredits - creditCount.value} 个学分` : null, primary: true, run: () => act(lifeOpenShop) },
        { key: "research", title: "市场调研", text: "营销知识 +8，声誉 +3", hours: 2, energy: 10, blocked: now.researchDay === now.day ? "今天调研过了" : null, run: () => act(lifeResearch) },
        { key: "challenge", title: "今日商业挑战", text: "算一道保本题，答对奖 ¥60", blocked: now.challengeDay === now.day ? "明天还有一题" : null, run: () => { challengePick.value = null; dialog.value = "challenge"; } },
      ];
    case "shop": {
      if (!now.open) return [{ key: "go", title: "还没开业", text: "先去创业中心申请开店", primary: true, run: () => goTo("startup") }];
      const stock = now.stock.reduce((sum, count) => sum + count, 0);
      const cost = upgradeCost(now.shopLevel);
      const next = LIFE_GOODS[now.shopLevel];
      const max = now.shopLevel >= LIFE_RULES.maxShopLevel;
      return [
        { key: "sell", title: "开门营业", text: now.sellsToday ? `今天第 ${now.sellsToday + 1} 次，客人只剩 ${Math.round(LIFE_RULES.sellDecay[Math.min(now.sellsToday, 4)] * 100)}%` : `预计卖出 ${forecast.value} 件`, hours: 2, energy: 12, blocked: stock ? null : "没有库存", primary: stock > 0, run: sell },
        { key: "order", title: "进货", text: `现有库存 ${stock} 件`, hours: 1, energy: 6, primary: !stock, run: openOrder },
        { key: "promote", title: "合规宣传", text: "声誉 +6", hours: 1, energy: 6, cash: 50, blocked: now.rep >= 100 ? "声誉已满" : null, run: () => act(lifePromote) },
        max
          ? { key: "upgrade", title: "药店升级", text: "5 级，已经满级", blocked: "已完成", run: () => undefined }
          : { key: "upgrade", title: `升到 ${now.shopLevel + 1} 级`, text: next ? `客人更多，解锁${next.name}` : "客人更多", hours: 2, energy: 10, cash: cost.cash, blocked: now.rep < cost.rep ? `声誉要到 ${cost.rep}` : null, run: () => act(lifeUpgrade) },
      ];
    }
    default:
      return [];
  }
});
const forecast = computed(() => LIFE_GOODS.reduce((sum, _, index) => sum + (index < s.value.shopLevel ? Math.min(s.value.stock[index], Math.round(lifeDemand(s.value, index))) : 0), 0));
const stockTotal = computed(() => s.value.stock.reduce((sum, count) => sum + count, 0));

onMounted(() => {
  document.documentElement.classList.add("yaoda-flight-open");
  try {
    soundEnabled.value = localStorage.getItem(SOUND_KEY) !== "0";
  } catch {
    // 读不到就按默认开着。
  }
  window.addEventListener("keydown", handleKeydown);
  document.addEventListener("visibilitychange", runLoop);
  resizeObserver = new ResizeObserver(([entry]) => {
    if (!entry.contentRect.width) return;
    labelScale = entry.contentRect.width < 480 ? 1.5 : 1;
    draw(performance.now());
  });
  if (mapEl.value) resizeObserver.observe(mapEl.value);
  void lifeArtReady.then(() => { if (!unmounted) draw(performance.now()); });
  runLoop();
  void initialize();
});

onBeforeUnmount(() => {
  unmounted = true;
  document.documentElement.classList.remove("yaoda-flight-open");
  cancelAnimationFrame(frame);
  window.clearTimeout(stepTimer);
  window.clearTimeout(toastTimer);
  resizeObserver?.disconnect();
  window.removeEventListener("keydown", handleKeydown);
  document.removeEventListener("visibilitychange", runLoop);
  void audioContext?.close();
});

watch(() => auth.user?.id ?? null, (id, before) => {
  if (id !== before && auth.ready) void openFor(id);
});
watch(state, placeActor);
watch(conflict, (value) => { if (value) dialog.value = "conflict"; });
watch(dialog, (value) => {
  runLoop();
  if (value) nextTick(() => dialogEl.value?.focus({ preventScroll: true }));
  else showNotices();
});
watch([tab, () => s.value.scene], () => { if (panelEl.value) panelEl.value.scrollTop = 0; });

async function initialize() {
  if (!auth.ready) await auth.fetchMe({ probe: true }).catch(() => undefined);
  if (!unmounted) await openFor(auth.user?.id ?? null);
}

async function openFor(id: number | null) {
  playing.value = false;
  dialog.value = null;
  feedback.value = null;
  await openSave(id);
  placeActor();
}

function placeActor() {
  stopWalking();
  actor.x = s.value.x;
  actor.y = s.value.y;
  course.value = s.value.lastCourse;
}

function begin() {
  playing.value = true;
  tone(620, 0.08);
  if (s.value.session) dialog.value = "quiz";
  else if (!started.value) dialog.value = "help";
}

/** 回到标题页时顺手把进度传上去。 */
function backToTitle() {
  stopWalking();
  dialog.value = null;
  feedback.value = null;
  playing.value = false;
  void push();
}

function leave() {
  void router.push(MINI_GAMES_PATH);
}

function goToLogin() {
  void router.push({ name: "login", query: { redirect: router.currentRoute.value.path } });
}

// ---------- 走一步 ----------

function act<T extends LifeResult>(step: (target: LifeState) => T): T {
  const result = step(state.value);
  if (result.ok) {
    touch();
    if (result.message) notify(result.message, "good");
    announceQuests(result.quests);
    tone(660, 0.07);
  } else {
    notify(result.message, "bad");
    tone(210, 0.1);
  }
  return result;
}

function queueQuests(titles: string[]) {
  for (const title of titles) notices.push(`达成目标「${title}」，奖 ¥${questReward(LIFE_QUESTS.findIndex((item) => item.title === title))}`);
}

function announceQuests(titles: string[] = []) {
  queueQuests(titles);
  showNotices();
}

/** 目标和成就的提示等弹窗关掉再出，一条一条来。 */
function showNotices() {
  if (dialog.value || !notices.length || toast.value?.tone === "quest") return;
  notify(notices.shift()!, "quest");
  tone(880, 0.18);
}

function notify(text: string, tone: "good" | "bad" | "quest") {
  window.clearTimeout(toastTimer);
  toast.value = { id: ++toastSeq, text, tone };
  toastTimer = window.setTimeout(() => {
    toast.value = null;
    showNotices();
  }, 2_400);
}

function shortage(action: LifeAction) {
  if (action.blocked) return action.blocked;
  if (s.value.hour + (action.hours ?? 0) > LIFE_RULES.dayEnd) return "今天太晚了";
  if (s.value.energy < (action.energy ?? 0)) return "体力不够";
  if (s.value.cash < (action.cash ?? 0)) return "钱不够";
  return "";
}

function study(inClass: boolean) {
  const index = course.value * 20 + s.value.units[course.value];
  if (!act((target) => lifeStudy(target, course.value, inClass)).ok) return;
  toast.value = null;
  lesson.value = { unit: index, fresh: true };
  dialog.value = "lesson";
}

function openLesson(unit: number) {
  lesson.value = { unit, fresh: false };
  dialog.value = "lesson";
}

function beginQuiz(step: (target: LifeState) => LifeResult) {
  if (!act(step).ok) return;
  feedback.value = null;
  showPaper.value = false;
  dialog.value = "quiz";
}

function answer(pick: number) {
  if (feedback.value) return;
  const paper = s.value.session?.kind === "paper";
  const result = answerQuestion(state.value, pick);
  if (!result) return;
  touch();
  queueQuests(result.quests);
  if (paper && !result.done) {
    tone(520, 0.05);
    if (dialogEl.value) dialogEl.value.scrollTop = 0;
    return;
  }
  feedback.value = result;
  if (paper) showPaper.value = true;
  if (result.graduated) graduated = true;
  tone(paper || result.good ? 780 : 220, 0.14);
}

let graduated = false;

function nextQuestion() {
  if (feedback.value?.done && !showPaper.value) {
    showPaper.value = true;
  } else {
    feedback.value = null;
  }
  if (dialogEl.value) dialogEl.value.scrollTop = 0;
}

function closeDialog() {
  if (dialogLocked.value) return;
  if (dialog.value === "quiz") {
    if (s.value.session) {
      quitSession(state.value);
      touch();
    }
    feedback.value = null;
    showPaper.value = false;
    if (graduated) {
      graduated = false;
      dialog.value = "graduate";
      return;
    }
  }
  if (dialog.value === "lesson" && lesson.value && !lesson.value.fresh) {
    dialog.value = "catalog";
    return;
  }
  dialog.value = null;
}

/** 答题时点到弹窗外面不算结束，免得误触丢掉这一组。 */
function clickShade() {
  if (dialog.value !== "quiz" || !s.value.session) closeDialog();
}

/** 刚上完课，趁热练五道。 */
function practiceNow() {
  dialog.value = null;
  if (s.value.scene !== "class") {
    goTo("class");
    return;
  }
  beginQuiz((target) => startPractice(target, course.value));
}

function sleep() {
  const before = s.value.logs[0];
  const result = act(lifeSleep);
  if (!result.ok) return;
  toast.value = null;
  const fresh: string[] = [];
  for (const item of s.value.logs) {
    if (item === before || item.day !== s.value.day) break;
    fresh.unshift(item.text);
  }
  morning.value = { logs: fresh };
  dialog.value = "morning";
  void push();
}

function sell() {
  const result = act((target) => lifeSell(target));
  if (!result.ok) return;
  toast.value = null;
  sale.value = result;
  dialog.value = "sale";
}

function openOrder() {
  order.fill(0);
  dialog.value = "order";
}

function changeOrder(index: number, delta: number) {
  order[index] = Math.max(0, Math.min(LIFE_RULES.orderMax, order[index] + delta));
}

/** 按预计销量补货：够今天和明天各营业一次。 */
function suggestOrder() {
  LIFE_GOODS.forEach((good, index) => {
    const need = index < s.value.shopLevel ? Math.ceil(lifeDemand({ ...s.value, sellsToday: 0 }, index) * 2) - s.value.stock[index] : 0;
    order[index] = Math.max(0, Math.min(LIFE_RULES.orderMax, Math.ceil(need / LIFE_RULES.orderStep) * LIFE_RULES.orderStep));
  });
  // 钱不够就从最贵的开始减。
  while (orderCost(s.value, order).pay > s.value.cash) {
    const index = order[2] ? 2 : order[1] ? 1 : 0;
    if (!order[index]) break;
    order[index] = Math.max(0, order[index] - LIFE_RULES.orderStep);
  }
}

function submitOrder() {
  if (act((target) => lifeOrder(target, [...order])).ok) dialog.value = null;
}

function changePrice(index: number, delta: number) {
  setPrice(state.value, index, s.value.prices[index] + delta);
  touch();
}

function pickChallenge(value: number) {
  if (challengePick.value !== null) return;
  challengePick.value = value;
  const result = answerChallenge(state.value, value);
  touch();
  tone(result.good ? 780 : 220, 0.14);
}

function openAlbum() {
  dialog.value = "album";
  nextTick(() => albumEls.value.forEach((canvas, index) => {
    const scene: LifeSceneState = { ...createLifeState(), day: index * LIFE_RULES.seasonDays + 1, hour: 12, scene: "campus" };
    drawLife(canvas, scene, actor, 4_000, { hideHero: true });
  }));
}

function chooseSave(choice: "cloud" | "local") {
  resolveConflict(choice);
  dialog.value = null;
  placeActor();
}

function confirmRestart() {
  restart();
  dialog.value = null;
  feedback.value = null;
  playing.value = false;
  tab.value = "act";
}

function openBoard(value: "ranking" | "achievements") {
  dialog.value = value;
  void loadBoard();
}

async function loadBoard() {
  if (boardLoading.value) return;
  boardLoading.value = true;
  boardError.value = "";
  try {
    await push();
    board.value = await cpuLifeApi.leaderboard();
  } catch {
    boardError.value = "没有连上服务器，稍后再试";
  } finally {
    boardLoading.value = false;
  }
}

function toggleSound() {
  soundEnabled.value = !soundEnabled.value;
  try {
    localStorage.setItem(SOUND_KEY, soundEnabled.value ? "1" : "0");
  } catch {
    // 存不下只影响下次打开。
  }
  tone(660, 0.08);
}

// ---------- 走路 ----------

function stopWalking() {
  window.clearTimeout(stepTimer);
  path = [];
  arrive = null;
  actor.moving = false;
  actor.target = null;
}

function walk(x: number, y: number, then: (() => void) | null = null) {
  stopWalking();
  path = lifePath(s.value.scene, actor.x, actor.y, x, y);
  if (!path.length && (actor.x !== x || actor.y !== y)) return;
  arrive = then;
  if (calm && path.length) path = [path[path.length - 1]];
  actor.target = path.length ? [x, y] : null;
  step();
}

function step() {
  const next = path.shift();
  if (!next) {
    const done = arrive;
    stopWalking();
    state.value.x = actor.x;
    state.value.y = actor.y;
    draw(performance.now());
    done?.();
    return;
  }
  [actor.x, actor.y] = next;
  actor.moving = true;
  if (calm) draw(performance.now());
  stepTimer = window.setTimeout(step, STEP_MS);
}

function enter(id: LifePlaceId) {
  stopWalking();
  state.value.scene = id;
  [actor.x, actor.y] = [11, 10];
  [state.value.x, state.value.y] = [11, 10];
  tab.value = "act";
  tone(500, 0.05);
  draw(performance.now());
}

function exitRoom() {
  const door = place.value?.door;
  if (!door) return;
  stopWalking();
  state.value.scene = "campus";
  [actor.x, actor.y] = door;
  [state.value.x, state.value.y] = door;
  draw(performance.now());
}

/** 去某个地方：先出门，再沿路走到门口进去。 */
function goTo(id: LifePlaceId) {
  tab.value = "act";
  if (s.value.scene === id) return;
  exitRoom();
  walk(...lifePlace(id).door, () => enter(id));
}

function clickMap(event: MouseEvent) {
  const bounds = mapEl.value!.getBoundingClientRect();
  const px = ((event.clientX - bounds.left) / bounds.width) * LIFE_MAP_WIDTH;
  const py = ((event.clientY - bounds.top) / bounds.height) * LIFE_MAP_HEIGHT;
  const [x, y] = lifeTileAt(px, py);
  if (s.value.scene !== "campus") {
    if (y >= 11) exitRoom();
    else if (lifeWalkable(s.value.scene, x, y)) walk(x, y);
    return;
  }
  const target = LIFE_PLACES.find((item) => x >= item.x && x < item.x + item.w && y >= item.y - 1 && y < item.y + item.h);
  if (target) goTo(target.id);
  else if (lifeWalkable("campus", x, y)) walk(x, y);
}

const KEYS: Record<string, readonly [number, number]> = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
};

function handleKeydown(event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (key === "Escape") {
    if (dialog.value) closeDialog();
    else if (playing.value && place.value) exitRoom();
    else if (playing.value) backToTitle();
    return;
  }
  if (dialog.value === "quiz" && !feedback.value) {
    const pick = ["1", "2", "3"].indexOf(key) >= 0 ? Number(key) - 1 : ["a", "b", "c"].indexOf(key);
    if (pick >= 0) answer(pick);
    return;
  }
  if (!playing.value || dialog.value) return;
  const move = KEYS[key];
  if (move) {
    event.preventDefault();
    const [x, y] = [actor.x + move[0], actor.y + move[1]];
    if (place.value && y >= 11 && move[1] > 0) exitRoom();
    else if (lifeWalkable(s.value.scene, x, y)) {
      stopWalking();
      [actor.x, actor.y] = [x, y];
      [state.value.x, state.value.y] = [x, y];
      draw(performance.now());
    } else {
      const door = doorAt(actor.x, actor.y);
      if (door && move[1] === (door.y > door.door[1] ? 1 : -1)) enter(door.id);
    }
  } else if (key === "e") {
    const door = doorAt(actor.x, actor.y);
    if (door) enter(door.id);
  }
}

function doorAt(x: number, y: number) {
  return s.value.scene === "campus" ? LIFE_PLACES.find((item) => item.door[0] === x && item.door[1] === y) : undefined;
}

// ---------- 画面 ----------

function draw(time: number) {
  if (!mapEl.value) return;
  drawLife(mapEl.value, playing.value ? s.value : { ...s.value, scene: "campus" }, actor, calm ? 4_000 : time, {
    labelScale,
    goal: playing.value ? quest.value?.place ?? null : null,
    hideHero: !playing.value,
  });
}

let drawnAt = 0;
/** 弹窗开着、页面在后台时停下；系统要求减少动态效果时只画静止的。 */
function runLoop() {
  cancelAnimationFrame(frame);
  if (unmounted || dialog.value || document.hidden) return;
  if (calm) {
    draw(4_000);
    return;
  }
  frame = requestAnimationFrame(function tick(now) {
    if (now - drawnAt >= 40) {
      drawnAt = now;
      draw(now);
    }
    frame = requestAnimationFrame(tick);
  });
}

function tone(frequency: number, duration: number) {
  if (!soundEnabled.value) return;
  audioContext ??= new AudioContext();
  if (audioContext.state === "suspended") void audioContext.resume();
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = "square";
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.03, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + duration);
  oscillator.connect(gain).connect(audioContext.destination);
  oscillator.start();
  oscillator.stop(audioContext.currentTime + duration);
}

const money = (value: number) => `${value < 0 ? "−" : ""}¥${Math.abs(value).toLocaleString("zh-CN")}`;
const percent = (value: number) => `${Math.round(value * 100)}%`;
const saveLine = (value: LifeState) => `第 ${value.day} 天 · ${credits(value)} 学分 · ${money(value.cash)} · 成长值 ${lifeScore(value)}`;
const scoreText = (value: number) => (value < 0 ? "未考" : `${value} 分`);
function formatTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
}
</script>

<template>
  <main class="cl-shell" :class="{ 'is-title': !playing }">
    <header v-if="playing" class="cl-head">
      <button data-cpu-button="surface" type="button" class="cl-square" aria-label="返回标题页" @click="backToTitle">←</button>
      <div class="cl-clock">
        <b>第 {{ s.day }} 天 {{ String(s.hour).padStart(2, "0") }}:00</b>
        <small>{{ SEASONS[season] }} · {{ WEATHERS[s.weather] }} · {{ gradeName(creditCount) }}</small>
      </div>
      <span class="cl-sync" :class="status" role="status">{{ statusText }}</span>
      <button data-cpu-button="surface" type="button" class="cl-square" aria-label="玩法" @click="dialog = 'help'">?</button>
      <button data-cpu-button="surface" type="button" class="cl-square" aria-label="设置" @click="dialog = 'settings'">⚙</button>
    </header>

    <dl v-if="playing" class="cl-stats">
      <div><dt><img :src="lifeIcon('coin')" alt="" />资金</dt><dd>{{ money(s.cash) }}</dd></div>
      <div :class="{ low: s.energy < 20 }"><dt><img :src="lifeIcon('energy')" alt="" />体力</dt><dd>{{ s.energy }}</dd></div>
      <div><dt><img :src="lifeIcon('credit')" alt="" />学分</dt><dd>{{ creditCount }}</dd></div>
      <div><dt><img :src="lifeIcon('star')" alt="" />声誉</dt><dd>{{ s.rep }}</dd></div>
    </dl>

    <div class="cl-body">
      <section class="cl-stage" :class="{ indoor: playing && place }">
        <canvas
          ref="mapEl"
          class="cl-map"
          :width="LIFE_MAP_WIDTH"
          :height="LIFE_MAP_HEIGHT"
          role="img"
          :aria-label="place ? place.name : '校园地图'"
          @click="playing && clickMap($event)"
        ></canvas>
        <button v-if="playing && place" data-cpu-button="surface" type="button" class="cl-exit" @click="exitRoom">回校园</button>
      </section>

      <section v-if="playing" class="cl-panel">
        <nav class="cl-tabs" role="tablist">
          <button
            v-for="item in TABS"
            :key="item.id"
            data-cpu-button="surface"
            type="button"
            role="tab"
            :aria-selected="tab === item.id"
            :class="{ active: tab === item.id }"
            @click="tab = item.id"
          >{{ item.name }}</button>
        </nav>

        <div ref="panelEl" class="cl-scroll">
          <template v-if="tab === 'act'">
            <div v-if="quest" class="cl-quest">
              <img :src="lifeIcon('star')" alt="" />
              <div>
                <b>{{ quest.title }}</b>
                <p>{{ quest.text }}</p>
                <i class="cl-bar"><em :style="{ width: quest.percent + '%' }"></em></i>
              </div>
              <button v-if="s.scene !== quest.place" data-cpu-button="surface" type="button" class="cl-button" @click="goTo(quest.place)">去{{ lifePlace(quest.place).name }}</button>
              <span v-else>{{ quest.progress }}/{{ quest.target }}</span>
            </div>

            <template v-if="place">
              <h2 class="cl-title">{{ place.name }}</h2>
              <div v-if="s.scene === 'class' || s.scene === 'library'" class="cl-courses" role="radiogroup" aria-label="选择课程">
                <button
                  v-for="(name, index) in LIFE_COURSES"
                  :key="name"
                  data-cpu-button="surface"
                  type="button"
                  role="radio"
                  :aria-checked="course === index"
                  :class="{ active: course === index }"
                  @click="course = index"
                >{{ name }}<small>{{ s.units[index] }}/20</small></button>
              </div>
              <ul class="cl-actions">
                <li v-for="action in actions" :key="action.key">
                  <button data-cpu-button="surface" type="button" :class="{ primary: action.primary && !shortage(action) }" :disabled="Boolean(shortage(action))" @click="action.run()">
                    <span class="cl-action-copy"><b>{{ action.title }}</b><small>{{ action.text }}</small></span>
                    <span class="cl-cost">
                      <em v-if="shortage(action)">{{ shortage(action) }}</em>
                      <template v-else>
                        <i v-if="action.cash">¥{{ action.cash }}</i>
                        <i v-if="action.hours">{{ action.hours }} 小时</i>
                        <i v-if="action.energy">体力 {{ action.energy }}</i>
                      </template>
                    </span>
                  </button>
                </li>
              </ul>
            </template>

            <h2 class="cl-title">{{ place ? "去别处" : "去哪儿" }}</h2>
            <div class="cl-places">
              <button v-for="item in LIFE_PLACES" :key="item.id" data-cpu-button="surface" type="button" :disabled="s.scene === item.id" @click="goTo(item.id)">
                <img :src="lifeIcon(item.id)" alt="" />
                <b>{{ item.name }}</b>
                <small v-if="!place">{{ item.summary }}</small>
              </button>
            </div>
          </template>

          <template v-else-if="tab === 'study'">
            <div class="cl-summary">
              <span><small>学分</small><b>{{ creditCount }}/{{ LIFE_RULES.graduateCredits }}</b></span>
              <span><small>平均绩点</small><b>{{ gpa === null ? "—" : gpa.toFixed(2) }}</b></span>
              <span><small>答对率</small><b>{{ s.attempts ? percent(s.correct / s.attempts) : "—" }}</b></span>
              <span><small>错题</small><b>{{ s.wrong.length }}</b></span>
            </div>
            <article v-for="(name, index) in LIFE_COURSES" :key="name" class="cl-course">
              <header><b>{{ name }}</b><button data-cpu-button="surface" type="button" class="cl-link" @click="course = index; dialog = 'catalog'">目录</button></header>
              <i class="cl-bar"><em :style="{ width: s.units[index] * 5 + '%' }"></em></i>
              <p>
                <span>{{ s.units[index] }}/20 节</span>
                <span>知识 {{ s.knowledge[index] }}</span>
                <span>期中 {{ scoreText(s.scores[index][0]) }}</span>
                <span>期末 {{ scoreText(s.scores[index][1]) }}</span>
                <span v-if="courseTotal(s, index) !== null">总评 {{ courseTotal(s, index) }}</span>
              </p>
            </article>
          </template>

          <template v-else-if="tab === 'shop'">
            <div v-if="!s.open" class="cl-empty">
              <img :src="lifeIcon('shop')" alt="" />
              <p>拿到 {{ LIFE_RULES.openCredits }} 个学分、攒够 ¥{{ LIFE_RULES.openCash }}，就能去创业中心申请开店。</p>
              <button data-cpu-button="surface" type="button" class="cl-button" @click="goTo('startup')">去创业中心</button>
            </div>
            <template v-else>
              <div class="cl-summary">
                <span><small>等级</small><b>{{ s.shopLevel }}/5</b></span>
                <span><small>库存</small><b>{{ stockTotal }}</b></span>
                <span><small>累计利润</small><b>{{ money(s.profit) }}</b></span>
                <span><small>市场热度</small><b>{{ s.market }}%</b></span>
              </div>
              <article v-for="(good, index) in LIFE_GOODS" :key="good.name" class="cl-good" :class="{ locked: index >= s.shopLevel }">
                <div>
                  <b>{{ good.name }}</b>
                  <small v-if="index < s.shopLevel">进价 ¥{{ good.cost }} · 库存 {{ s.stock[index] }} · 下次约 {{ Math.round(lifeDemand(s, index)) }} 人买</small>
                  <small v-else>药店 {{ index + 1 }} 级解锁</small>
                </div>
                <div v-if="index < s.shopLevel" class="cl-stepper">
                  <button data-cpu-button="surface" type="button" :aria-label="`${good.name}降价`" :disabled="s.prices[index] <= good.cost" @click="changePrice(index, -1)">−</button>
                  <b>¥{{ s.prices[index] }}</b>
                  <button data-cpu-button="surface" type="button" :aria-label="`${good.name}涨价`" :disabled="s.prices[index] >= good.cost * 3" @click="changePrice(index, 1)">＋</button>
                </div>
              </article>
              <button v-if="s.scene !== 'shop'" data-cpu-button="surface" type="button" class="cl-button wide" @click="goTo('shop')">去药店</button>
              <h2 class="cl-title">学以致用</h2>
              <ul class="cl-perks">
                <li><span>市场营销、医药商业</span><b>客流 +{{ percent(perks.traffic) }}</b></li>
                <li><span>管理学、会计学</span><b>进货便宜 {{ percent(perks.discount) }}</b></li>
                <li><span>微观经济学</span><b>涨价少流失 {{ percent(perks.pricing) }}</b></li>
              </ul>
            </template>
          </template>

          <template v-else>
            <div class="cl-row cl-wrap">
              <button data-cpu-button="surface" type="button" class="cl-button light" @click="dialog = 'score'">成长值 {{ score }}</button>
              <button data-cpu-button="surface" type="button" class="cl-button light" @click="dialog = 'goals'">目标 {{ s.quest }}/{{ LIFE_QUESTS.length }}</button>
              <button data-cpu-button="surface" type="button" class="cl-button light" @click="openAlbum">四季画册</button>
              <button v-if="s.graduatedDay" data-cpu-button="surface" type="button" class="cl-button light" @click="dialog = 'graduate'">毕业照</button>
            </div>
            <ol class="cl-diary">
              <li v-for="(item, index) in s.logs" :key="s.logs.length - index">
                <small>第 {{ item.day }} 天 {{ String(item.hour).padStart(2, "0") }}:00</small>
                <p>{{ item.text }}</p>
              </li>
            </ol>
          </template>
        </div>
      </section>

      <section v-else class="cl-menu">
        <button data-cpu-button="surface" type="button" class="cl-square cl-menu-back" aria-label="返回小游戏" @click="leave">←</button>
        <img class="cl-logo" :src="lifeIcon('logo')" alt="" />
        <h1>{{ st("药大人生") }}</h1>
        <p>上课攒学分，开家药店，读完大学</p>
        <p v-if="started" class="cl-menu-save">{{ saveLine(s) }}</p>
        <button data-cpu-button="surface" type="button" class="cl-button big" :disabled="status === 'loading'" @click="begin">
          {{ status === "loading" ? "正在读取进度" : started ? `继续第 ${s.day} 天` : "开始校园生活" }}
        </button>
        <div class="cl-row">
          <button data-cpu-button="surface" type="button" class="cl-button light" @click="openBoard('ranking')">全校排行</button>
          <button data-cpu-button="surface" type="button" class="cl-button light" @click="openBoard('achievements')">成就</button>
          <button data-cpu-button="surface" type="button" class="cl-button light" @click="dialog = 'help'">玩法</button>
        </div>
        <button v-if="status === 'guest'" data-cpu-button="surface" type="button" class="cl-link" @click="goToLogin">登录后存云端、上排行</button>
        <small v-else-if="started || status !== 'saved'" class="cl-menu-status">{{ statusText }}</small>
        <small class="cl-menu-note">同学原创的校园模拟，不代表学校；商品和账目都是虚构的</small>
      </section>
    </div>

    <Transition name="cl-toast">
      <p v-if="toast" :key="toast.id" class="cl-toast" :class="toast.tone" role="status">{{ toast.text }}</p>
    </Transition>

    <div v-if="dialog" class="cl-shade" @click.self="clickShade">
      <section ref="dialogEl" class="cl-dialog" role="dialog" aria-modal="true" :aria-label="dialogTitle" tabindex="-1">
        <header>
          <h2>{{ dialogTitle }}</h2>
          <button v-if="!dialogLocked" data-cpu-button="surface" type="button" class="cl-square" aria-label="关闭" @click="closeDialog">×</button>
        </header>

        <div v-if="dialog === 'lesson' && lessonUnit" class="cl-content">
          <div class="cl-teacher">
            <img :src="xiaomanImage" alt="" />
            <div><b>{{ lessonUnit.name }}</b><p>{{ lessonUnit.definition }}</p></div>
          </div>
          <dl class="cl-notes">
            <dt>情境</dt><dd>{{ lessonUnit.scene }}</dd>
            <dt>怎么做</dt><dd>{{ lessonUnit.advice }}</dd>
            <dt>为什么</dt><dd>{{ lessonUnit.reason }}</dd>
          </dl>
          <blockquote v-if="lessonStory" class="cl-story">
            <b>真实案例：{{ lessonStory.title }}</b>
            <p>{{ lessonStory.text }}</p>
            <a :href="lessonStory.url" target="_blank" rel="noopener noreferrer">{{ lessonStory.source }}</a>
          </blockquote>
          <div class="cl-row">
            <button v-if="lesson?.fresh" data-cpu-button="surface" type="button" class="cl-button" @click="practiceNow">{{ s.scene === "class" ? "练几道题" : "去教学楼练题" }}</button>
            <button data-cpu-button="surface" type="button" class="cl-button light" @click="closeDialog">{{ lesson?.fresh ? "先不练" : "回目录" }}</button>
          </div>
        </div>

        <div v-else-if="dialog === 'quiz' && session" class="cl-content">
          <template v-if="showPaper && feedback">
            <div class="cl-result">
              <strong>{{ feedback.score === null ? `答对 ${sessionScore(session)}/${session.picks.length}` : `${feedback.score} 分` }}</strong>
              <span v-if="session.earned">学分 +{{ session.earned }}，奖学金 ¥{{ session.earned * LIFE_RULES.creditCash }}</span>
              <span v-else>这一组没有新的学分</span>
            </div>
            <ol v-if="session.kind === 'paper'" class="cl-paper">
              <li v-for="row in paperRows" :key="row.question.id" :class="{ good: row.pick === row.question.correct }">
                <b>{{ row.question.text }}</b>
                <p v-if="row.pick !== row.question.correct">你选了：{{ row.question.options[row.pick] }}</p>
                <p>正确答案：{{ row.question.options[row.question.correct] }}</p>
                <small>{{ row.question.reason }}</small>
              </li>
            </ol>
            <button data-cpu-button="surface" type="button" class="cl-button wide" @click="closeDialog">完成</button>
          </template>
          <template v-else-if="question">
            <p class="cl-progress">第 {{ questionNumber }}/{{ session.ids.length }} 题<span>{{ LIFE_UNITS[question.unit].name }}</span></p>
            <h3>{{ question.text }}</h3>
            <div class="cl-options">
              <button
                v-for="(option, index) in question.options"
                :key="index"
                data-cpu-button="surface"
                type="button"
                :disabled="Boolean(feedback)"
                :class="feedback ? { good: index === question.correct, bad: index === feedback.pick && !feedback.good } : null"
                @click="answer(index)"
              ><b>{{ LETTERS[index] }}</b>{{ option }}</button>
            </div>
            <div v-if="feedback" class="cl-explain" :class="{ good: feedback.good }" role="status">
              <b>{{ feedback.good ? (feedback.fresh ? `答对了，学分 +1，奖 ¥${LIFE_RULES.creditCash}` : "答对了") : "答错了，已记进错题本" }}</b>
              <p>{{ question.reason }}</p>
            </div>
            <button v-if="feedback" data-cpu-button="surface" type="button" class="cl-button wide" @click="nextQuestion">{{ feedback.done ? "看结果" : "下一题" }}</button>
            <p v-else-if="session.kind !== 'paper'" class="cl-hint">关掉就提前结束，没答的题不算</p>
            <p v-else class="cl-hint">考试中途不能关，退出页面后回来接着答</p>
          </template>
        </div>

        <div v-else-if="dialog === 'catalog'" class="cl-content">
          <div class="cl-courses">
            <button v-for="(name, index) in LIFE_COURSES" :key="name" data-cpu-button="surface" type="button" :class="{ active: course === index }" @click="course = index">{{ name }}</button>
          </div>
          <ol class="cl-units">
            <li v-for="unit in LIFE_UNITS.slice(course * 20, course * 20 + 20)" :key="unit.id">
              <button data-cpu-button="surface" type="button" :disabled="unit.order > s.units[course]" @click="openLesson(unit.id)">
                <span>{{ unit.order }}</span><b>{{ unit.name }}</b><small>{{ unit.order > s.units[course] ? "未学" : "看笔记" }}</small>
              </button>
            </li>
          </ol>
        </div>

        <div v-else-if="dialog === 'order'" class="cl-content">
          <article v-for="(good, index) in LIFE_GOODS" :key="good.name" class="cl-good" :class="{ locked: index >= s.shopLevel }">
            <div>
              <b>{{ good.name }}</b>
              <small v-if="index < s.shopLevel">进价 ¥{{ good.cost }} · 库存 {{ s.stock[index] }} · 每次约卖 {{ Math.round(lifeDemand({ ...s, sellsToday: 0 }, index)) }} 件</small>
              <small v-else>药店 {{ index + 1 }} 级解锁</small>
            </div>
            <div v-if="index < s.shopLevel" class="cl-stepper">
              <button data-cpu-button="surface" type="button" :aria-label="`少进${good.name}`" :disabled="!order[index]" @click="changeOrder(index, -LIFE_RULES.orderStep)">−</button>
              <b>{{ order[index] }}</b>
              <button data-cpu-button="surface" type="button" :aria-label="`多进${good.name}`" :disabled="order[index] >= LIFE_RULES.orderMax" @click="changeOrder(index, LIFE_RULES.orderStep)">＋</button>
            </div>
          </article>
          <p class="cl-bill">
            <span>1 小时 · 体力 6<template v-if="orderBill.discount"> · 省 ¥{{ orderBill.discount }}</template></span>
            <b :class="{ over: orderBill.pay > s.cash }">¥{{ orderBill.pay }}</b>
          </p>
          <div class="cl-row">
            <button data-cpu-button="surface" type="button" class="cl-button light" @click="suggestOrder">按销量补货</button>
            <button data-cpu-button="surface" type="button" class="cl-button" :disabled="!orderBill.total || orderBill.pay > s.cash" @click="submitOrder">{{ orderBill.pay > s.cash ? "钱不够" : "进货" }}</button>
          </div>
        </div>

        <div v-else-if="dialog === 'sale' && sale" class="cl-content">
          <div class="cl-result"><strong>{{ money(sale.revenue ?? 0) }}</strong><span>毛利 {{ money(sale.margin ?? 0) }}</span></div>
          <ul class="cl-perks">
            <li v-for="line in sale.lines" :key="line.index">
              <span>{{ LIFE_GOODS[line.index].name }}<small v-if="line.wanted > line.count">还有 {{ line.wanted - line.count }} 人想买，缺货</small></span>
              <b>卖出 {{ line.count }}</b>
            </li>
          </ul>
          <button data-cpu-button="surface" type="button" class="cl-button wide" @click="closeDialog">收摊</button>
        </div>

        <div v-else-if="dialog === 'morning' && morning" class="cl-content">
          <div class="cl-teacher">
            <img :src="meImage" alt="" />
            <div><b>{{ SEASONS[season] }} · {{ WEATHERS[s.weather] }}</b><p v-if="s.open">今天的市场热度 {{ s.market }}%。</p><p v-else>体力回满了。</p></div>
          </div>
          <ul v-if="morning.logs.length" class="cl-lines"><li v-for="line in morning.logs" :key="line">{{ line }}</li></ul>
          <button data-cpu-button="surface" type="button" class="cl-button wide" @click="closeDialog">出门</button>
        </div>

        <div v-else-if="dialog === 'challenge'" class="cl-content">
          <h3>校园市集的摊位费是 ¥{{ challenge.fee }}。一件商品进价 ¥{{ challenge.cost }}，卖 ¥{{ challenge.price }}。至少卖出多少件才不亏？</h3>
          <div class="cl-options">
            <button
              v-for="option in challenge.options"
              :key="option"
              data-cpu-button="surface"
              type="button"
              :disabled="challengePick !== null"
              :class="challengePick !== null ? { good: option === challenge.answer, bad: option === challengePick && option !== challenge.answer } : null"
              @click="pickChallenge(option)"
            >{{ option }} 件</button>
          </div>
          <div v-if="challengePick !== null" class="cl-explain" :class="{ good: challengePick === challenge.answer }" role="status">
            <b>{{ challengePick === challenge.answer ? "答对了，奖金 ¥60" : "没答对" }}</b>
            <p>每件赚 {{ challenge.price }} − {{ challenge.cost }} = {{ challenge.unit }} 元，{{ challenge.fee }} ÷ {{ challenge.unit }} = {{ challenge.answer }} 件。</p>
          </div>
          <button v-if="challengePick !== null" data-cpu-button="surface" type="button" class="cl-button wide" @click="closeDialog">知道了</button>
        </div>

        <div v-else-if="dialog === 'album'" class="cl-content cl-album">
          <figure v-for="(name, index) in SEASONS" :key="name">
            <canvas ref="albumEls" :width="LIFE_MAP_WIDTH" :height="LIFE_MAP_HEIGHT" :class="{ locked: s.day <= index * LIFE_RULES.seasonDays }"></canvas>
            <figcaption>{{ name }}<small v-if="s.day <= index * LIFE_RULES.seasonDays">第 {{ index * LIFE_RULES.seasonDays + 1 }} 天解锁</small></figcaption>
          </figure>
        </div>

        <div v-else-if="dialog === 'graduate'" class="cl-content">
          <img class="cl-photo" :src="graduationImage" alt="毕业照" />
          <div class="cl-summary">
            <span><small>毕业</small><b>第 {{ s.graduatedDay }} 天</b></span>
            <span><small>绩点</small><b>{{ gpa === null ? "—" : gpa.toFixed(2) }}</b></span>
            <span><small>利润</small><b>{{ money(s.profit) }}</b></span>
            <span><small>成长值</small><b>{{ score }}</b></span>
          </div>
          <p class="cl-hint">毕业后还能接着玩，把没考的试考完，把药店做大。</p>
          <button data-cpu-button="surface" type="button" class="cl-button wide" @click="closeDialog">接着玩</button>
        </div>

        <ol v-else-if="dialog === 'goals'" class="cl-content cl-goals">
          <li v-for="(item, index) in LIFE_QUESTS" :key="item.title" :class="{ done: index < s.quest, now: index === s.quest }">
            <span>{{ index < s.quest ? "✓" : index + 1 }}</span>
            <div><b>{{ item.title }}</b><small>{{ item.text }}</small></div>
            <i>¥{{ questReward(index) }}</i>
          </li>
        </ol>

        <div v-else-if="dialog === 'help'" class="cl-content">
          <ol class="cl-lines">
            <li>去教学楼上课，再做随堂练习。第一次答对一道题得 1 个学分。</li>
            <li>拿到 {{ LIFE_RULES.openCredits }} 个学分、攒够 ¥{{ LIFE_RULES.openCash }}，去创业中心开药店。</li>
            <li>进货、定价、开门营业。学到的知识会让客人更多、进货更便宜。</li>
            <li>每件事都花时间和体力。吃饭、小憩能恢复，回宿舍睡觉到第二天。</li>
            <li>每门课学到第 10 节考期中，第 20 节考期末。{{ LIFE_RULES.graduateCredits }} 个学分毕业。</li>
          </ol>
          <p class="cl-hint">点地图上的楼就走过去。电脑上可以用方向键或 WASD 走路，E 进门，Esc 返回。</p>
          <button data-cpu-button="surface" type="button" class="cl-button wide" @click="closeDialog">知道了</button>
        </div>

        <div v-else-if="dialog === 'score'" class="cl-content">
          <p class="cl-hint">全校排行按成长值排，满分 10000。</p>
          <ul class="cl-perks">
            <li v-for="row in scoreRows" :key="row.name"><span>{{ row.name }}<small>{{ row.rule }}</small></span><b>{{ row.value }}</b></li>
            <li class="total"><span>合计</span><b>{{ score }}</b></li>
          </ul>
        </div>

        <div v-else-if="dialog === 'settings'" class="cl-content">
          <ul class="cl-perks">
            <li><span>音效</span><button data-cpu-button="surface" type="button" class="cl-button light" @click="toggleSound">{{ soundEnabled ? "开着" : "关着" }}</button></li>
            <li>
              <span>进度<small>{{ statusText }}</small></span>
              <button v-if="status === 'guest'" data-cpu-button="surface" type="button" class="cl-button light" @click="goToLogin">登录</button>
              <button v-else data-cpu-button="surface" type="button" class="cl-button light" :disabled="status === 'syncing'" @click="push">现在同步</button>
            </li>
            <li><span>排行和成就</span><button data-cpu-button="surface" type="button" class="cl-button light" @click="openBoard('ranking')">查看</button></li>
            <li><span>重新开始<small>最高成长值和成就会保留</small></span><button data-cpu-button="surface" type="button" class="cl-button danger" @click="dialog = 'restart'">重开</button></li>
          </ul>
        </div>

        <div v-else-if="dialog === 'restart'" class="cl-content">
          <h3>从第 1 天重新开始？</h3>
          <p>现在这份进度（{{ saveLine(s) }}）会被删掉，找不回来。</p>
          <div class="cl-row">
            <button data-cpu-button="surface" type="button" class="cl-button light" @click="dialog = 'settings'">不重开</button>
            <button data-cpu-button="surface" type="button" class="cl-button danger" @click="confirmRestart">重新开始</button>
          </div>
        </div>

        <div v-else-if="dialog === 'conflict' && conflict" class="cl-content">
          <p>{{ conflict.from === "guest" ? "你登录前也玩过，两份进度只能留一份。" : "你在别的设备上也玩过，两份进度只能留一份。" }}没选的那份会被覆盖。</p>
          <div class="cl-saves">
            <button data-cpu-button="surface" type="button" @click="chooseSave('cloud')"><b>云端的进度</b><span>{{ saveLine(conflict.cloud) }}</span><small>{{ formatTime(conflict.savedAt) }} 保存</small></button>
            <button data-cpu-button="surface" type="button" @click="chooseSave('local')"><b>{{ conflict.from === "guest" ? "登录前的进度" : "这台设备的进度" }}</b><span>{{ saveLine(s) }}</span></button>
          </div>
        </div>

        <div v-else-if="dialog === 'ranking'" class="cl-content">
          <p v-if="board" class="cl-hint">{{ board.totalPlayers }} 人上榜<template v-if="board.me">，你排第 {{ board.me.rank }}</template>。同分时用的天数少的排前面。</p>
          <ol v-if="board?.leaderboard.length" class="cl-ranking">
            <li v-for="entry in board.leaderboard" :key="entry.userId" :class="{ me: board.me?.userId === entry.userId }">
              <span>{{ entry.rank }}</span>
              <UserAvatar :size="36" :src="entry.avatar" :name="entry.name" :seed="entry.userId" :alt="entry.name + '的头像'" />
              <div><b>{{ entry.name }}</b><small>{{ gradeName(entry.bestCredits) }} · {{ entry.bestCredits }} 学分 · 第 {{ entry.bestDay }} 天</small></div>
              <strong>{{ entry.bestScore }}</strong>
            </li>
          </ol>
          <p v-else class="cl-hint">{{ boardError || (boardLoading ? "正在读取" : "还没有人上榜") }}</p>
          <button v-if="status === 'guest'" data-cpu-button="surface" type="button" class="cl-button wide" @click="goToLogin">登录后上排行</button>
        </div>

        <div v-else-if="dialog === 'achievements'" class="cl-content">
          <ul v-if="board" class="cl-badges">
            <li v-for="item in board.achievements" :key="item.code" :class="{ unlocked: item.unlocked }">
              <span>{{ item.icon }}</span>
              <div><b>{{ st(item.title) }}</b><small>{{ st(item.description) }}</small></div>
              <i>{{ item.unlocked ? "已达成" : `${item.progress}/${item.target}` }}</i>
            </li>
          </ul>
          <p v-else class="cl-hint">{{ boardError || "正在读取" }}</p>
          <button v-if="status === 'guest'" data-cpu-button="surface" type="button" class="cl-button wide" @click="goToLogin">登录后记录成就</button>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped src="./cpuLife.css"></style>
