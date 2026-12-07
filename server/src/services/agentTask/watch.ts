import { prisma } from "../../prisma";
import { isPendingFinalGrade } from "../../shared/jwxtGradeStats";
import type { GradeRow } from "../jwxtParser";
import { readAllGradeRows } from "../personalAgent/academicTools";
import { ALL_PERSONAL_AGENT_TOOLS } from "../personalAgent/engine";
import { shanghaiNowParts, type PersonalAgentToolContext } from "../personalAgent/types";
import { TOOL_NOTIFICATION_CATEGORY } from "../toolReminders";
import { dispatchRecentWechatNotifications } from "../wechatService";
import { AGENT_TASK_NOTICE_SOURCE } from "./assistantTools";
import { buildAgentPersonalContext } from "./personalContext";

/**
 * “主动找我”（原“帮我盯着”）：全天候替用户留意。
 * - 代码白天每隔几小时把成绩、考试、电费、借阅、课表日程读一遍，比出新情况，存一份“今天”。
 * - 什么时候找用户、说什么，由模型自己定：它每次醒来看一眼这些数据、新情况和最近说过的话，
 *   决定现在要不要发消息、下次什么时候再醒（比如课前二十分钟）。代码只按它定的时间叫醒它。
 * - 用户没有自己的模型密钥、或者关了“交给 AI 判断”：只按代码比出的新情况发固定格式的提醒。
 */

/** 同一个人两次检查至少隔多久。 */
export const WATCH_INTERVAL_MS = 3 * 60 * 60_000;
/** 北京时间几点到几点之间才查数据：夜里不打扰教务。 */
const WATCH_HOURS = { from: 7, to: 22 };
/** 一轮最多查几个人，查完下一轮再接着。 */
const WATCH_BATCH = 30;
const TICK_MS = 10 * 60_000;
/** 电费低一直低着，隔两天再提醒一次。 */
const ELECTRIC_REPEAT_MS = 48 * 60 * 60_000;
/** 记着发过什么的，过了这么久就忘掉。 */
const SENT_KEEP_MS = 60 * 86_400_000;
const MAX_GRADE_KEYS = 600;

export type WatchState = {
  /** 已经见过的成绩（学期｜课程｜考试类型） */
  grades?: string[];
  /** 第一次只记下现有成绩，不当成新出的发 */
  gradesSeeded?: boolean;
  /** 发过的提醒：键 → 发出时间 */
  sent?: Record<string, number>;
  /** 代码比出来、还等着模型决定怎么说的新情况 */
  pending?: WatchFinding[];
  /** 模型留给下次自己的备忘 */
  note?: string;
  /** 今天醒了几次、发了几条（按北京时间的日期算） */
  day?: { date: string; wakes: number; messages: number };
};

export type WatchLevel = "low" | "normal" | "high";
export const WATCH_LEVELS: readonly WatchLevel[] = ["low", "normal", "high"];

export function normalizeWatchLevel(value: unknown): WatchLevel {
  return WATCH_LEVELS.includes(value as WatchLevel) ? value as WatchLevel : "normal";
}

export type WatchFinding = {
  key: string;
  kind: "grade" | "exam" | "electric" | "library";
  title: string;
  content: string;
  link: string;
};

export function parseWatchState(raw: string | null | undefined): WatchState {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw);
    return value && typeof value === "object" ? value as WatchState : {};
  } catch {
    return {};
  }
}

function gradeKey(row: Pick<GradeRow, "semester" | "courseCode" | "courseName" | "examType">) {
  return [row.semester, row.courseCode || row.courseName, row.examType || ""].map((part) => String(part ?? "").trim()).join("|");
}

/** 已经出分的成绩行：有总成绩、不是期末待出分。 */
function releasedGrades(rows: GradeRow[]) {
  return rows.filter((row) => String(row.score ?? "").trim() && !isPendingFinalGrade(row));
}

/** 跟上次见过的比，新出了哪些成绩。第一次只记下来。 */
export function diffGrades(rows: GradeRow[], state: WatchState) {
  const released = releasedGrades(rows);
  const seen = new Set(state.grades ?? []);
  const fresh = state.gradesSeeded ? released.filter((row) => !seen.has(gradeKey(row))) : [];
  const keys = [...new Set([...(state.grades ?? []), ...released.map(gradeKey)])].slice(-MAX_GRADE_KEYS);
  const findings: WatchFinding[] = [];
  if (fresh.length) {
    const lines = fresh.slice(0, 6).map((row) => {
      const point = typeof row.gpa === "number" ? `，绩点 ${row.gpa}` : "";
      return `${row.courseName}：${row.score}${point}`;
    });
    if (fresh.length > 6) lines.push(`还有 ${fresh.length - 6} 门`);
    findings.push({
      key: `grade:${fresh.map(gradeKey).sort().join(",")}`,
      kind: "grade",
      title: fresh.length === 1 ? `成绩出了：${fresh[0].courseName}` : `出了 ${fresh.length} 门成绩`,
      content: lines.join("\n"),
      link: "/jwxt",
    });
  }
  return { findings, keys };
}

type UpcomingExam = { courseName?: string; examTime?: string; location?: string; seat?: string; daysUntil?: number | null };

/** 考试时间里的开考时刻（HH:mm），认不出就是空。 */
function examStart(examTime: string | undefined) {
  const match = String(examTime ?? "").match(/(?:^|\D)(\d{1,2}):(\d{2})/u);
  return match ? `${match[1].padStart(2, "0")}:${match[2]}` : "";
}

/** 今天（还没开考的）、明天的考试。nowTime 是北京时间 HH:mm。 */
export function examFindings(exams: UpcomingExam[], nowTime = "00:00"): WatchFinding[] {
  return exams
    .filter((exam) => exam.courseName && (exam.daysUntil === 1 || (exam.daysUntil === 0 && (examStart(exam.examTime) || "23:59") > nowTime)))
    .map((exam) => {
      const when = exam.daysUntil === 0 ? "今天" : "明天";
      const where = [exam.location && exam.location !== "待定" ? exam.location : "", exam.seat ? `座位 ${exam.seat}` : ""].filter(Boolean).join("，");
      return {
        key: `exam:${exam.courseName}|${exam.examTime ?? ""}`,
        kind: "exam" as const,
        title: `${when}考 ${exam.courseName}`,
        content: [`时间：${exam.examTime || "待定"}`, where ? `地点：${where}` : ""].filter(Boolean).join("\n"),
        link: "/jwxt",
      };
    });
}

type ElectricResult = { ok?: boolean; lowElectricAlert?: boolean; balanceYuan?: number | null; remainKwh?: number | null; dorm?: string };

export function electricFinding(result: ElectricResult | null | undefined): WatchFinding | null {
  if (!result?.ok || !result.lowElectricAlert) return null;
  const parts = [
    typeof result.balanceYuan === "number" ? `余额 ${result.balanceYuan} 元` : "",
    typeof result.remainKwh === "number" ? `剩 ${result.remainKwh} 度` : "",
  ].filter(Boolean);
  return {
    key: "electric:low",
    kind: "electric",
    title: "宿舍电费快用完了",
    content: `${result.dorm ? `${result.dorm}：` : ""}${parts.join("，") || "余额不多了"}。记得充值，别半夜断电。`,
    link: "/services?open=electric",
  };
}

type Loan = { title?: string; dueDate?: string; renewLeft?: number };

function daysBetween(from: string, to: string) {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86_400_000) : null;
}

/** 3 天内到期（含已过期）的借阅，合成一条。 */
export function libraryFindings(loans: Loan[], today: string): WatchFinding[] {
  const due = loans
    .map((loan) => ({ loan, days: loan.title && loan.dueDate ? daysBetween(today, loan.dueDate.slice(0, 10)) : null }))
    .filter((item): item is { loan: Loan; days: number } => item.days !== null && item.days <= 3);
  if (!due.length) return [];
  const lines = due.slice(0, 6).map(({ loan, days }) => {
    const when = days < 0 ? `已过期 ${-days} 天` : days === 0 ? "今天到期" : `${days} 天后到期`;
    const renew = typeof loan.renewLeft === "number" && loan.renewLeft > 0 ? "，还能续借" : "";
    return `《${loan.title}》${when}${renew}`;
  });
  return [{
    key: `library:${due.map(({ loan }) => `${loan.title}|${loan.dueDate}`).sort().join(",")}`,
    kind: "library",
    title: due.length === 1 ? "借的书快到期了" : `${due.length} 本书快到期了`,
    content: lines.join("\n"),
    link: "/library",
  }];
}

/** 去掉发过的（电费隔两天可以再说），顺便清掉太旧的记录。 */
export function pickUnsent(findings: WatchFinding[], state: WatchState, now: number) {
  const sent = Object.fromEntries(Object.entries(state.sent ?? {}).filter(([, at]) => now - at < SENT_KEEP_MS));
  const fresh = findings.filter((finding) => {
    const at = sent[finding.key];
    if (at === undefined) return true;
    return finding.kind === "electric" && now - at >= ELECTRIC_REPEAT_MS;
  });
  return { fresh, sent };
}

/** 几件事合成一条消息：一件就照它，几件就逐条列。 */
export function composeNotice(findings: WatchFinding[]) {
  if (findings.length === 1) return { title: findings[0].title, content: findings[0].content, link: findings[0].link };
  return {
    title: `有 ${findings.length} 件事要留意`,
    content: findings.map((finding) => `【${finding.title}】\n${finding.content}`).join("\n\n"),
    link: findings[0].link,
  };
}

function toolByName(name: string) {
  return ALL_PERSONAL_AGENT_TOOLS.find((tool) => tool.name === name) ?? null;
}

async function runTool(name: string, args: Record<string, unknown>, ctx: PersonalAgentToolContext) {
  const tool = toolByName(name);
  if (!tool) return null;
  try {
    return await tool.execute(tool.schema.parse(args), ctx) as Record<string, any>;
  } catch {
    return null;
  }
}

export type WatchSources = {
  hasJwxt: boolean;
  grades: { ok: true; data: GradeRow[] } | { ok: false } | null;
  exams: Record<string, any> | null;
  electric: Record<string, any> | null;
  library: Record<string, any> | null;
  timetable: Record<string, any> | null;
};

/** 一次读齐：成绩、考试、电费、借阅，和接下来 7 天的课表日程。各项互不影响，读不到的是 null。 */
async function readWatchSources(ctx: PersonalAgentToolContext): Promise<WatchSources> {
  const hasJwxt = Boolean(ctx.jwxtToken);
  const [grades, exams, electric, library, timetable] = await Promise.all([
    hasJwxt ? readAllGradeRows(ctx).catch(() => null) : Promise.resolve(null),
    hasJwxt ? runTool("academic_exams_and_midterm", { includeMidterm: false }, ctx) : Promise.resolve(null),
    runTool("life_dorm_electric", {}, ctx),
    hasJwxt ? runTool("life_library_status", {}, ctx) : Promise.resolve(null),
    runTool("schedule_my_timetable_and_agenda", { days: 7 }, ctx),
  ]);
  return { hasJwxt, grades, exams, electric, library, timetable };
}

// ---------- 拾间AI 首页的“今天” ----------

export type TodaySnapshot = {
  at: number;
  date: string;
  days: Array<{
    date: string;
    weekday: string;
    label: string;
    courses: Array<{ time: string; name: string; location: string }>;
    agenda: Array<{ title: string; time: string; location: string; done: boolean }>;
  }>;
  /** 接下来 7 天：几门课、几次课、几天有早八 */
  week: { courses: number; sessions: number; earlyDays: number } | null;
  todos: { total: number; items: Array<{ title: string; date: string; overdue: boolean }> };
  exams: Array<{ courseName: string; examTime: string; location: string; seat: string; daysUntil: number }>;
  electric: { balance: number | null; remainKwh: number | null; low: boolean; dorm: string } | null;
  loans: Array<{ title: string; dueDate: string; days: number; renewLeft: number | null }>;
  /** 读不到的原因，给用户一句话 */
  notes: string[];
};

const text = (value: unknown) => (typeof value === "string" ? value : value == null ? "" : String(value));
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);

function startOf(time: string) {
  const match = time.match(/(\d{1,2}):(\d{2})/u);
  return match ? `${match[1].padStart(2, "0")}:${match[2]}` : "";
}

export function buildTodaySnapshot(sources: WatchSources, now: Date): TodaySnapshot {
  const today = shanghaiNowParts(now).date;
  const plan = Array.isArray(sources.timetable?.dailyPlan) ? sources.timetable!.dailyPlan as Array<Record<string, any>> : [];
  const days = plan.slice(0, 2).map((day, index) => ({
    date: text(day.date),
    weekday: text(day.weekday),
    label: index === 0 ? "今天" : "明天",
    courses: (Array.isArray(day.courses) ? day.courses : []).map((course: Record<string, any>) => ({
      time: text(course.time),
      name: text(course.name),
      location: text(course.location),
    })).filter((course: { name: string }) => course.name),
    agenda: (Array.isArray(day.agenda) ? day.agenda : []).map((item: Record<string, any>) => ({
      title: text(item.title),
      time: text(item.time),
      location: text(item.location),
      done: Boolean(item.done),
    })).filter((item: { title: string }) => item.title),
  }));
  const knowsCourses = plan.some((day) => Array.isArray(day.courses));
  const allCourses = plan.flatMap((day) => (Array.isArray(day.courses) ? day.courses as Array<Record<string, any>> : []));
  const week = knowsCourses
    ? {
      courses: new Set(allCourses.map((course) => text(course.name)).filter(Boolean)).size,
      sessions: allCourses.length,
      earlyDays: plan.filter((day) => (Array.isArray(day.courses) ? day.courses as Array<Record<string, any>> : [])
        .some((course) => { const start = startOf(text(course.time)); return Boolean(start) && start <= "08:30"; })).length,
    }
    : null;
  const todoItems = Array.isArray(sources.timetable?.openTodos) ? sources.timetable!.openTodos as Array<Record<string, any>> : [];
  const exams = (Array.isArray(sources.exams?.upcomingExams) ? sources.exams!.upcomingExams as Array<Record<string, any>> : [])
    .filter((exam) => typeof exam.daysUntil === "number" && exam.daysUntil >= 0 && exam.daysUntil <= 14 && exam.courseName)
    .slice(0, 4)
    .map((exam) => ({
      courseName: text(exam.courseName),
      examTime: text(exam.examTime),
      location: text(exam.location) === "待定" ? "" : text(exam.location),
      seat: text(exam.seat),
      daysUntil: exam.daysUntil as number,
    }));
  const electric = sources.electric?.ok
    ? { balance: num(sources.electric.balanceYuan), remainKwh: num(sources.electric.remainKwh), low: Boolean(sources.electric.lowElectricAlert), dorm: text(sources.electric.dorm) }
    : null;
  const loans = (Array.isArray(sources.library?.overview?.loans) ? sources.library!.overview.loans as Loan[] : [])
    .map((loan) => ({ loan, days: loan.title && loan.dueDate ? daysBetween(today, loan.dueDate.slice(0, 10)) : null }))
    .filter((item): item is { loan: Loan; days: number } => item.days !== null && item.days <= 7)
    .slice(0, 4)
    .map(({ loan, days }) => ({ title: text(loan.title), dueDate: text(loan.dueDate).slice(0, 10), days, renewLeft: typeof loan.renewLeft === "number" ? loan.renewLeft : null }));
  const notes: string[] = [];
  if (!sources.hasJwxt) notes.push("还没连上教务，课表、考试和成绩读不到。打开一次课表页登录教务就好。");
  else if (!knowsCourses || sources.timetable?.courseFetchNotice) notes.push("教务登录好像过期了，课表、考试和成绩读不到。去课表页重新登录一下。");
  return {
    at: now.getTime(),
    date: today,
    days,
    week,
    todos: {
      total: typeof sources.timetable?.openTodosTotal === "number" ? sources.timetable.openTodosTotal : todoItems.length,
      items: todoItems.slice(0, 3).map((item) => ({ title: text(item.title), date: text(item.date), overdue: Boolean(item.overdue) })),
    },
    exams,
    electric,
    loans,
    notes,
  };
}

/** 比对出要发的提醒，算出新的状态。 */
export function evaluateWatch(sources: WatchSources, state: WatchState, now: Date) {
  const today = shanghaiNowParts(now).date;
  const findings: WatchFinding[] = [];
  const next: WatchState = { ...state };
  if (sources.grades?.ok) {
    const diff = diffGrades(sources.grades.data, state);
    findings.push(...diff.findings);
    next.grades = diff.keys;
    next.gradesSeeded = true;
  }
  if (sources.exams?.ok && Array.isArray(sources.exams.upcomingExams)) {
    findings.push(...examFindings(sources.exams.upcomingExams, shanghaiNowParts(now).time.slice(0, 5)));
  }
  const low = electricFinding(sources.electric as ElectricResult | null);
  if (low) findings.push(low);
  const sentBefore = { ...(state.sent ?? {}) };
  // 电费回到正常了：忘掉提醒过，下次再低就再说
  if (sources.electric?.ok && !low) delete sentBefore["electric:low"];
  const loans = Array.isArray(sources.library?.overview?.loans) ? sources.library!.overview.loans as Loan[] : [];
  if (sources.library?.ok) findings.push(...libraryFindings(loans, today));

  const { fresh, sent } = pickUnsent(findings, { ...state, sent: sentBefore }, now.getTime());
  for (const finding of fresh) sent[finding.key] = now.getTime();
  next.sent = sent;
  return { fresh, state: next };
}

async function sendNotice(userId: number, findings: WatchFinding[]) {
  await createNotice(userId, composeNotice(findings), { type: "agent-event", proactive: true, kinds: [...new Set(findings.map((item) => item.kind))] });
}

async function createNotice(userId: number, notice: { title: string; content: string; link: string }, payload: Record<string, unknown>) {
  await prisma.notification.create({
    data: {
      userId,
      category: TOOL_NOTIFICATION_CATEGORY,
      level: "normal",
      title: notice.title.slice(0, 60),
      content: notice.content.slice(0, 2_000),
      link: notice.link,
      source: AGENT_TASK_NOTICE_SOURCE,
      payload: JSON.stringify(payload),
    },
  });
  void dispatchRecentWechatNotifications().catch((error) => console.warn("[agent-watch] wechat dispatch failed", error instanceof Error ? error.message : error));
}

type WatchRow = { userId: number; watchState: string; watchedAt: Date | null; useModel?: boolean };

/**
 * 认领并查一个人，存状态和“今天”。新情况交给模型时先存着、把它叫醒；不交给模型就当场按固定格式发。
 * 被别的进程抢先了就返回 null。
 */
async function watchOne(row: WatchRow, now: Date): Promise<TodaySnapshot | null> {
  const claimed = await prisma.agentWatch.updateMany({
    where: { userId: row.userId, enabled: true, watchedAt: row.watchedAt },
    data: { watchedAt: now },
  });
  if (claimed.count !== 1) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60_000);
  try {
    const built = await buildAgentPersonalContext(row.userId, "", controller.signal);
    if (!built) return null;
    built.personal.now = now;
    const sources = await readWatchSources(built.personal);
    const result = evaluateWatch(sources, parseWatchState(row.watchState), now);
    const snapshot = buildTodaySnapshot(sources, now);
    const handOver = Boolean(row.useModel && wakeRunner && result.fresh.length);
    if (result.fresh.length && !handOver) await sendNotice(row.userId, result.fresh);
    // 查的这一分钟里模型那边可能刚发过话：把它记下的也并进来
    const latest = parseWatchState((await prisma.agentWatch.findUnique({ where: { userId: row.userId }, select: { watchState: true } }))?.watchState);
    const merged: WatchState = {
      ...latest,
      ...result.state,
      sent: { ...(latest.sent ?? {}), ...(result.state.sent ?? {}) },
      pending: handOver ? [...(latest.pending ?? []), ...result.fresh].slice(-12) : latest.pending,
      note: latest.note,
      day: latest.day,
    };
    await prisma.agentWatch.updateMany({
      where: { userId: row.userId, enabled: true },
      data: {
        watchState: JSON.stringify(merged),
        snapshot: JSON.stringify(snapshot),
        // 有新情况：马上叫醒模型来决定怎么说
        ...(handOver ? { nextWakeAt: now } : {}),
      },
    });
    return snapshot;
  } finally {
    clearTimeout(timer);
  }
}

let ticking = false;

export async function runProactiveWatch(now = new Date(), isStopping: () => boolean = () => false) {
  if (ticking) return 0;
  const hour = Number(shanghaiNowParts(now).time.slice(0, 2));
  if (hour < WATCH_HOURS.from || hour >= WATCH_HOURS.to) return 0;
  ticking = true;
  let done = 0;
  try {
    const rows = await prisma.agentWatch.findMany({
      where: {
        enabled: true,
        OR: [{ watchedAt: null }, { watchedAt: { lt: new Date(now.getTime() - WATCH_INTERVAL_MS) } }],
      },
      orderBy: { watchedAt: { sort: "asc", nulls: "first" } },
      take: WATCH_BATCH,
      select: { userId: true, watchState: true, watchedAt: true, useModel: true },
    });
    for (const row of rows) {
      if (isStopping()) break;
      try {
        await watchOne(row, now);
        done += 1;
      } catch (error) {
        console.warn("[agent-watch] check failed", row.userId, error instanceof Error ? error.message : error);
      }
    }
  } finally {
    ticking = false;
  }
  return done;
}

// ---------- 模型自己决定什么时候找用户 ----------

export type WakeMessage = { title: string; content: string; link: string };
export type WakeInput = {
  now: Date;
  level: WatchLevel;
  snapshot: TodaySnapshot | null;
  /** 代码比出来的新情况 */
  pending: WatchFinding[];
  /** 上次留给自己的备忘 */
  note: string;
  /** 今天已经发了几条、最多还能发几条 */
  sentToday: number;
  maxMessages: number;
};
export type WakeDecision = { messages: WakeMessage[]; nextCheckAt: Date | null; note: string };
/** 返回 null 表示这个人现在用不了模型（没有密钥、功能关了），改用固定格式。 */
export type WakeRunner = (userId: number, input: WakeInput) => Promise<WakeDecision | null>;

let wakeRunner: WakeRunner | null = null;

/** 由 service.ts 在启动时接上（它管密钥和模型调用），免得互相引用。 */
export function setWakeRunner(runner: WakeRunner | null) {
  wakeRunner = runner;
}

/** 北京时间几点到几点之间模型才会醒、才会发消息。 */
export const WAKE_HOURS = { from: "06:30", to: "23:00" };
/** 下次醒来最早、最晚隔多久。 */
const WAKE_MIN_GAP_MS = 15 * 60_000;
const WAKE_MAX_GAP_MS = 16 * 60 * 60_000;
/** 模型没说下次什么时候醒：隔这么久。 */
const WAKE_DEFAULT_GAP_MS = 3 * 60 * 60_000;
/** 用不了模型的人隔这么久再试一次。 */
const WAKE_NO_MODEL_GAP_MS = 6 * 60 * 60_000;
/** 一天最多醒几次、按主动程度最多发几条。 */
const MAX_WAKES_PER_DAY = 30;
export const MAX_MESSAGES_PER_DAY: Record<WatchLevel, number> = { low: 3, normal: 6, high: 12 };
const WAKE_BATCH = 20;
const SHANGHAI_OFFSET_MS = 8 * 60 * 60_000;

function shanghaiClock(at: Date) {
  return new Date(at.getTime() + SHANGHAI_OFFSET_MS).toISOString().slice(11, 16);
}

/** 落在夜里（23:00～06:30）的时间挪到下一个 06:30。 */
export function outOfQuietHours(at: Date) {
  const clock = shanghaiClock(at);
  if (clock >= WAKE_HOURS.from && clock < WAKE_HOURS.to) return at;
  const local = new Date(at.getTime() + SHANGHAI_OFFSET_MS);
  const day = local.toISOString().slice(0, 10);
  const morning = Date.parse(`${day}T${WAKE_HOURS.from}:00Z`) - SHANGHAI_OFFSET_MS;
  return new Date(clock >= WAKE_HOURS.to ? morning + 86_400_000 : morning);
}

/** 模型定的下次醒来时间：夹在 15 分钟到 16 小时之间，避开夜里。 */
export function clampNextWake(wanted: Date | null, now: Date) {
  const base = wanted && Number.isFinite(wanted.getTime()) ? wanted.getTime() : now.getTime() + WAKE_DEFAULT_GAP_MS;
  const clamped = Math.min(now.getTime() + WAKE_MAX_GAP_MS, Math.max(now.getTime() + WAKE_MIN_GAP_MS, base));
  return outOfQuietHours(new Date(clamped));
}

function parseSnapshot(raw: string): TodaySnapshot | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as TodaySnapshot;
  } catch {
    return null;
  }
}

type WakeRow = { userId: number; level: string; watchState: string; snapshot: string; nextWakeAt: Date | null };

async function wakeOne(row: WakeRow, now: Date) {
  // 先把下次醒来往后挪一段当作“占住”：别的进程同时扫到时只有一个能改成功
  const claimed = await prisma.agentWatch.updateMany({
    where: { userId: row.userId, enabled: true, useModel: true, nextWakeAt: row.nextWakeAt },
    data: { nextWakeAt: new Date(now.getTime() + WAKE_MIN_GAP_MS) },
  });
  if (claimed.count !== 1 || !wakeRunner) return;
  const state = parseWatchState(row.watchState);
  const today = shanghaiNowParts(now).date;
  const day = state.day?.date === today ? state.day : { date: today, wakes: 0, messages: 0 };
  const level = normalizeWatchLevel(row.level);
  const maxMessages = MAX_MESSAGES_PER_DAY[level];
  const pending = state.pending ?? [];
  let decision: WakeDecision | null = null;
  let failed = false;
  if (day.wakes >= MAX_WAKES_PER_DAY) {
    decision = { messages: [], nextCheckAt: outOfQuietHours(new Date(Date.parse(`${today}T23:59:00+08:00`))), note: state.note ?? "" };
  } else {
    try {
      decision = await wakeRunner(row.userId, {
        now,
        level,
        snapshot: parseSnapshot(row.snapshot),
        pending,
        note: state.note ?? "",
        sentToday: day.messages,
        maxMessages,
      });
    } catch (error) {
      failed = true;
      console.warn("[agent-watch] wake failed", row.userId, error instanceof Error ? error.message : error);
    }
  }
  // 用不了模型、或者模型这次没回好：新情况照固定格式发出去，不能因为模型丢了提醒
  if (!decision && pending.length) await sendNotice(row.userId, pending);
  const allowed = decision ? decision.messages.slice(0, Math.max(0, maxMessages - day.messages)) : [];
  for (const message of allowed) {
    await createNotice(row.userId, message, { type: "agent-wake", proactive: true });
  }
  const nextWakeAt = decision
    ? clampNextWake(decision.nextCheckAt, now)
    : new Date(now.getTime() + (failed ? 60 * 60_000 : WAKE_NO_MODEL_GAP_MS));
  const latest = parseWatchState((await prisma.agentWatch.findUnique({ where: { userId: row.userId }, select: { watchState: true } }))?.watchState);
  // 醒着的这会儿又有新情况进来：留着下次说
  const arrived = (latest.pending ?? []).filter((item) => !pending.some((seen) => seen.key === item.key));
  const next: WatchState = {
    ...latest,
    pending: arrived,
    note: decision ? decision.note.slice(0, 600) : latest.note,
    day: { date: today, wakes: day.wakes + 1, messages: day.messages + allowed.length + (!decision && pending.length ? 1 : 0) },
  };
  await prisma.agentWatch.updateMany({
    where: { userId: row.userId, enabled: true },
    data: { watchState: JSON.stringify(next), nextWakeAt: arrived.length ? now : nextWakeAt },
  });
}

let waking = false;

/** 叫醒到点的：模型定的时间到了，或者有新情况等着它说。 */
export async function runWakes(now = new Date(), isStopping: () => boolean = () => false) {
  if (waking || !wakeRunner) return 0;
  const clock = shanghaiClock(now);
  if (clock < WAKE_HOURS.from || clock >= WAKE_HOURS.to) return 0;
  waking = true;
  let done = 0;
  try {
    const rows = await prisma.agentWatch.findMany({
      where: { enabled: true, useModel: true, OR: [{ nextWakeAt: null }, { nextWakeAt: { lte: now } }] },
      orderBy: { nextWakeAt: { sort: "asc", nulls: "first" } },
      take: WAKE_BATCH,
      select: { userId: true, level: true, watchState: true, snapshot: true, nextWakeAt: true },
    });
    for (const row of rows) {
      if (isStopping()) break;
      try {
        await wakeOne(row, now);
        done += 1;
      } catch (error) {
        console.warn("[agent-watch] wake failed", row.userId, error instanceof Error ? error.message : error);
      }
    }
  } finally {
    waking = false;
  }
  return done;
}

export function startProactiveWatch(isStopping: () => boolean) {
  const timer = setInterval(() => {
    const now = new Date();
    void runProactiveWatch(now, isStopping)
      .catch((error) => console.warn("[agent-watch] tick failed", error instanceof Error ? error.message : error))
      .then(() => runWakes(new Date(), isStopping))
      .catch((error) => console.warn("[agent-watch] wakes failed", error instanceof Error ? error.message : error));
  }, TICK_MS);
  timer.unref?.();
}

// ---------- 开关和首页 ----------

export type AgentWatchSettings = { enabled: boolean; level: WatchLevel; useModel: boolean };

/**
 * 打开、关掉“主动找我”，或者改主动程度、要不要交给模型判断什么时候找你。
 * 关掉时见过的成绩、发过的提醒和“今天”一并清掉；没给的设置保持原样。
 */
export async function setAgentWatch(userId: number, enabled: boolean, options: { level?: WatchLevel; useModel?: boolean } = {}): Promise<AgentWatchSettings> {
  const patch = {
    ...(options.level ? { level: normalizeWatchLevel(options.level) } : {}),
    ...(typeof options.useModel === "boolean" ? { useModel: options.useModel } : {}),
  };
  if (enabled) {
    const row = await prisma.agentWatch.upsert({
      where: { userId },
      create: { userId, enabled: true, ...patch },
      // 改了设置就让模型马上醒来按新的来
      update: { enabled: true, nextWakeAt: null, ...patch },
      select: { level: true, useModel: true },
    });
    return { enabled: true, level: normalizeWatchLevel(row.level), useModel: row.useModel };
  }
  await prisma.agentWatch.updateMany({ where: { userId }, data: { enabled: false, watchState: "", snapshot: "", watchedAt: null, nextWakeAt: null, ...patch } });
  const row = await prisma.agentWatch.findUnique({ where: { userId }, select: { level: true, useModel: true } });
  return { enabled: false, level: normalizeWatchLevel(row?.level), useModel: row?.useModel ?? true };
}

export async function getAgentWatchSettings(userId: number): Promise<AgentWatchSettings> {
  const row = await prisma.agentWatch.findUnique({ where: { userId }, select: { enabled: true, level: true, useModel: true } }).catch(() => null);
  return { enabled: Boolean(row?.enabled), level: normalizeWatchLevel(row?.level), useModel: row?.useModel ?? true };
}

/** 打开拾间AI 首页时：超过这么久没查就当场查一遍。 */
const PAGE_REFRESH_MS = 15 * 60_000;
/** 当场查最多等这么久，等不到先给上一份，后台接着查。 */
const PAGE_WAIT_MS = 9_000;


/** 拾间AI 首页要的：“主动找我”开没开、今天的快照、最近替你做的事。 */
export async function getAssistantToday(userId: number, now = new Date()) {
  const [row, recent] = await Promise.all([
    prisma.agentWatch.findUnique({ where: { userId }, select: { userId: true, enabled: true, watchState: true, watchedAt: true, snapshot: true, level: true, useModel: true } }),
    prisma.notification.findMany({
      where: { userId, source: AGENT_TASK_NOTICE_SOURCE, createdAt: { gte: new Date(now.getTime() - 7 * 86_400_000) } },
      orderBy: { createdAt: "desc" },
      take: 4,
      select: { id: true, title: true, content: true, link: true, createdAt: true, readAt: true },
    }).catch(() => []),
  ]);
  let snapshot = row?.enabled ? parseSnapshot(row.snapshot) : null;
  let refreshing = false;
  let checkedAt = row?.watchedAt ? row.watchedAt.getTime() : null;
  if (row?.enabled && (!row.watchedAt || now.getTime() - row.watchedAt.getTime() > PAGE_REFRESH_MS)) {
    const run = watchOne(row, now).catch((error) => {
      console.warn("[agent-watch] page refresh failed", userId, error instanceof Error ? error.message : error);
      return null;
    });
    const fresh = await Promise.race([run, new Promise<"slow">((resolve) => setTimeout(() => resolve("slow"), PAGE_WAIT_MS))]);
    if (fresh === "slow") refreshing = true;
    else if (fresh) {
      snapshot = fresh;
      checkedAt = fresh.at;
    }
  }
  return {
    watch: { enabled: Boolean(row?.enabled), checkedAt, refreshing, level: normalizeWatchLevel(row?.level), useModel: row?.useModel ?? true },
    snapshot,
    recent: recent.map((item) => ({
      id: item.id,
      title: item.title,
      content: item.content.split("\n")[0].slice(0, 80),
      link: item.link,
      at: item.createdAt.getTime(),
      read: Boolean(item.readAt),
    })),
  };
}
