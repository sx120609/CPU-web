import { prisma } from "../../prisma";
import { isPendingFinalGrade } from "../../shared/jwxtGradeStats";
import type { GradeRow } from "../jwxtParser";
import { readAllGradeRows } from "../personalAgent/academicTools";
import { ALL_PERSONAL_AGENT_TOOLS } from "../personalAgent/engine";
import { shanghaiNowParts, type PersonalAgentToolContext } from "../personalAgent/types";
import { AGENT_TASK_NOTICE_SOURCE } from "./assistantTools";
import { campusPlacesFor, campusWeather, planDayCommute, rainyOn, COMMUTE_MODE_NAMES } from "./campusRoute";
import { suggestCanteens } from "./canteenSuggest";
import { patrolFor } from "./patrol";
import { buildAgentPersonalContext } from "./personalContext";
import { recoverJwxtViaNode } from "./jwxtNodeRecovery";
import { deliverProactive, describeProactiveForPrompt, getProactivePrefs, kindEnabled, type ProactiveItem, type ProactiveKind } from "./proactive";
import { commuteModeOf, earlyMinutesOf, getAgentProfile, noteDormFromElectric } from "./profile";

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
  /** 今天醒了几次（按北京时间的日期算）；发了几条记在 AgentWatch.prefs 里 */
  day?: { date: string; wakes: number; messages?: number };
  /** 看过的公告和帖子 id：同一条只说一次 */
  seenTopics?: number[];
  /** 上次看公告和论坛看到什么时候 */
  patrolSince?: number;
};

export type WatchLevel = "low" | "normal" | "high";
export const WATCH_LEVELS: readonly WatchLevel[] = ["low", "normal", "high"];

export function normalizeWatchLevel(value: unknown): WatchLevel {
  return WATCH_LEVELS.includes(value as WatchLevel) ? value as WatchLevel : "normal";
}

export type WatchFinding = {
  key: string;
  kind: "grade" | "exam" | "electric" | "library" | "notice" | "forum" | "commute" | "meal";
  title: string;
  content: string;
  link: string;
  /** 不占每天的额度：今天明天考试、当天到期这类 */
  urgent?: boolean;
  /** 没有模型的人也直接发（代码有把握是要紧的）；否则只交给模型判断 */
  strong?: boolean;
};

const FINDING_KIND: Record<WatchFinding["kind"], ProactiveKind> = {
  grade: "event", exam: "event", electric: "event", library: "event", notice: "notice", forum: "forum", commute: "commute", meal: "meal",
};

export function findingToItem(finding: WatchFinding): ProactiveItem {
  return { kind: FINDING_KIND[finding.kind], urgent: finding.urgent, title: finding.title, content: finding.content, link: finding.link, key: finding.key };
}

const MAX_SEEN_TOPICS = 400;
/** 吃饭的建议隔几天才再说一次 */
const MEAL_REPEAT_MS = 3 * 86_400_000;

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
      strong: true,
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
        urgent: true,
        strong: true,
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
    strong: true,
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
    urgent: due.some(({ days }) => days <= 0),
    strong: true,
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
  /** 学校登录过期、课表或考试用的是上一次读到的：那份数据读到的时间。 */
  academicAsOf?: number | null;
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
  const asOf = [ctx.academicDataAsOf?.schedule, ctx.academicDataAsOf?.exams].filter((value): value is number => typeof value === "number");
  return { hasJwxt, grades, exams, electric, library, timetable, academicAsOf: asOf.length ? Math.min(...asOf) : null };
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
  /**
   * 教务数据的状态：fresh 刚读到；stale 学校登录过期，用的是上一次读到的（academicAsOf）；
   * expired 学校登录过期且没有备用；none 没连过教务。过期都不用找用户：打开 App 会自动续上。
   */
  jwxt?: "fresh" | "stale" | "expired" | "none";
  academicAsOf?: number;
  /** 出门、换楼、饭点（知道宿舍和教室在哪栋楼时才有），给模型看 */
  commute?: string[];
};

const text = (value: unknown) => (typeof value === "string" ? value : value == null ? "" : String(value));
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);

function startOf(time: string) {
  const match = time.match(/(\d{1,2}):(\d{2})/u);
  return match ? `${match[1].padStart(2, "0")}:${match[2]}` : "";
}

/** 教务数据读得怎么样（见 TodaySnapshot.jwxt）。 */
export function jwxtStatusOf(sources: WatchSources): NonNullable<TodaySnapshot["jwxt"]> {
  const plan = Array.isArray(sources.timetable?.dailyPlan) ? sources.timetable!.dailyPlan as Array<Record<string, any>> : [];
  const knowsCourses = plan.some((day) => Array.isArray(day.courses));
  if (!sources.hasJwxt) return "none";
  if (sources.academicAsOf) return "stale";
  return !knowsCourses || sources.timetable?.courseFetchNotice ? "expired" : "fresh";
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
  const jwxt = jwxtStatusOf(sources);
  const notes: string[] = [];
  if (jwxt === "none") notes.push("还没连上教务，课表、考试和成绩读不到。打开一次课表页登录教务就好。");
  else if (jwxt === "expired") notes.push("学校的登录过期了，课表和考试暂时读不到；打开一次课表页就会自动续上。");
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
    jwxt,
    ...(sources.academicAsOf ? { academicAsOf: sources.academicAsOf } : {}),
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

/** 今天的课（判断现在是不是在上课）。 */
function todaysCourses(snapshot: TodaySnapshot | null, now: Date) {
  const today = shanghaiNowParts(now).date;
  return snapshot?.days.find((day) => day.date === today)?.courses ?? [];
}

/** 不交给模型时：只发代码有把握的（strong），经过打扰额度、夜间、上课时间这一关。 */
async function sendFixed(userId: number, findings: WatchFinding[], snapshot: TodaySnapshot | null, now: Date) {
  return deliverProactive(userId, findings.filter((item) => item.strong).map(findingToItem), { now, courses: todaysCourses(snapshot, now), source: "agent-event" });
}

type LifeInput = {
  userId: number;
  schoolId: string;
  forumAccess: boolean;
  sources: WatchSources;
  snapshot: TodaySnapshot;
  state: WatchState;
  now: Date;
};

/**
 * 代码能先看出来的生活上的事：跟用户有关的新公告和帖子、换楼来不及、饭点被课夹得很紧。
 * 用户关掉的类别不看。返回新情况、给模型看的出行几行、看过的帖子。
 */
async function gatherLifeFindings(input: LifeInput) {
  const { userId, schoolId, sources, snapshot, state, now } = input;
  const { prefs } = await getProactivePrefs(userId);
  const on = (kind: ProactiveKind) => kindEnabled(prefs, kind, now.getTime());
  const findings: WatchFinding[] = [];
  const commuteLines: string[] = [];
  let seenTopics = state.seenTopics ?? [];
  let patrolSince = state.patrolSince;

  // 电费查询读到了宿舍：画像里还没有就先记下（标成没确认）
  const dormText = typeof sources.electric?.dorm === "string" ? sources.electric.dorm : "";
  if (sources.electric?.ok && dormText) await noteDormFromElectric(userId, schoolId, dormText).catch(() => undefined);

  if (on("notice") || on("forum")) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { college: true, enrollYear: true } });
    const profile = await getAgentProfile(userId);
    const plan = Array.isArray(sources.timetable?.dailyPlan) ? sources.timetable!.dailyPlan as Array<Record<string, any>> : [];
    const courses = [...new Set(plan.flatMap((day) => (Array.isArray(day.courses) ? day.courses : []).map((course: Record<string, any>) => text(course.name))).filter(Boolean))];
    const exams = (Array.isArray(sources.exams?.upcomingExams) ? sources.exams!.upcomingExams as Array<Record<string, any>> : []).map((exam) => text(exam.courseName)).filter(Boolean);
    const seen = new Set(seenTopics);
    const result = await patrolFor({
      userId,
      schoolId,
      college: user?.college ?? null,
      enrollYear: user?.enrollYear ?? null,
      major: profile.fields?.major?.value ?? "",
      courses,
      exams,
      forumAccess: input.forumAccess,
    }, seen, { now, since: patrolSince ?? null, notices: on("notice"), forum: on("forum") });
    for (const hit of result.hits) {
      findings.push({
        key: `topic:${hit.topicId}`,
        kind: hit.kind,
        title: hit.kind === "notice" ? `公告：${hit.title}` : `论坛：${hit.title}`,
        content: [
          hit.reason ? `为什么跟你有关：${hit.reason}` : "",
          hit.deadline && !hit.reason.includes("截止") ? `截止：${hit.deadline}` : "",
          `来自：${hit.board}`,
          hit.excerpt ? `原文开头：${hit.excerpt}` : "",
          hit.sourceUrl ? `原文链接：${hit.sourceUrl}` : "",
        ].filter(Boolean).join("\n"),
        link: hit.link,
        strong: hit.strong,
        urgent: Boolean(hit.deadline && hit.deadline <= shanghaiNowParts(new Date(now.getTime() + 86_400_000)).date && hit.strong),
      });
    }
    seenTopics = [...seenTopics, ...result.checked].slice(-MAX_SEEN_TOPICS);
    patrolSince = now.getTime();
  }

  const campus = campusPlacesFor(schoolId);
  if (campus && (on("commute") || on("meal"))) {
    const profile = await getAgentProfile(userId);
    const dormId = profile.fields?.dorm?.placeId;
    const dorm = dormId ? campus.places.find((place) => place.id === dormId) ?? null : null;
    const mode = commuteModeOf(profile);
    const early = earlyMinutesOf(profile);
    const nowMinutes = Number(shanghaiNowParts(now).time.slice(0, 2)) * 60 + Number(shanghaiNowParts(now).time.slice(3, 5));
    const days = snapshot.days.filter((day) => day.courses.length);
    const weather = days.length ? await campusWeather(campus, now.getTime()) : null;
    const lastMeal = Math.max(0, ...Object.entries(state.sent ?? {}).filter(([key]) => key.startsWith("meal:")).map(([, at]) => at));
    for (const [index, day] of days.entries()) {
      const isToday = day.label === "今天";
      const rain = rainyOn(weather, day.date);
      const notes = planDayCommute({ data: campus, date: `${day.label}（${day.date}）`, courses: day.courses, dorm, mode, early, rain, routes: profile.routes });
      for (const note of notes) {
        if (isToday && note.at < nowMinutes) continue;
        commuteLines.push(note.text);
        if (note.type === "switch" && note.tight && on("commute")) {
          findings.push({ key: `${note.key}:${day.date}`, kind: "commute", title: "换楼可能来不及", content: note.text, link: "/schedule", strong: true });
        }
        if (note.type === "first" && rain && mode !== "walk" && on("commute") && index <= 1) {
          findings.push({ key: `rain:${day.date}`, kind: "commute", title: `${day.label}可能下雨`, content: `${note.text}。${weather?.summary ?? ""}，${COMMUTE_MODE_NAMES[mode]}的话记得带雨具，或者早几分钟出门`, link: "/schedule" });
        }
        if (note.type === "meal" && note.tight && isToday && on("meal") && now.getTime() - lastMeal > MEAL_REPEAT_MS) {
          const suggested = await suggestCanteens({ schoolId, profile, campus, next: note.nextPlace ?? null, from: note.nextPlace ?? dorm, minutes: note.minutes ?? null, mode, rain }, 2).catch(() => null);
          const picks = suggested?.ok ? suggested.picks : [];
          if (!picks.length) continue;
          findings.push({
            key: `${note.key}:${day.date}`,
            kind: "meal",
            title: "中间吃饭时间很紧",
            content: `${note.text}。可以去：${picks.map((pick) => `${pick.canteen}${pick.floor}「${pick.shop}」${pick.takeaway ? "（买了带走）" : ""}${pick.why.length ? `，${pick.why.join("，")}` : ""}`).join("；")}`,
            link: "/services/tools/canteen_picker",
          });
        }
      }
    }
    if (weather && days.length) commuteLines.push(`天气：${weather.summary}`);
    if (!dorm && days.length) commuteLines.push("还不知道用户住哪栋楼：估不了出门时间，可以顺口问一句（问过一次就别再问）");
  }
  return { findings, commuteLines, seenTopics, patrolSince };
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
    let built = await buildAgentPersonalContext(row.userId, "", controller.signal);
    if (!built) return null;
    built.personal.now = now;
    let sources = await readWatchSources(built.personal);
    // 学校登录过期：电脑在线就让它续上，再读一遍
    if (jwxtStatusOf(sources) !== "fresh" && built.personal.studentSso && await recoverJwxtViaNode(row.userId, now)) {
      const retry = new AbortController();
      const retryTimer = setTimeout(() => retry.abort(), 60_000);
      try {
        const again = await buildAgentPersonalContext(row.userId, "", retry.signal);
        if (again) {
          again.personal.now = now;
          built = again;
          sources = await readWatchSources(again.personal);
        }
      } finally {
        clearTimeout(retryTimer);
      }
    }
    const previous = parseWatchState(row.watchState);
    const result = evaluateWatch(sources, previous, now);
    const snapshot = buildTodaySnapshot(sources, now);
    // 公告、论坛、换楼、饭点：出错不影响成绩考试这些
    const life = await gatherLifeFindings({ userId: row.userId, schoolId: built.schoolId, forumAccess: built.personal.forumAccessEnabled, sources, snapshot, state: previous, now })
      .catch((error) => {
        console.warn("[agent-watch] life findings failed", row.userId, error instanceof Error ? error.message : error);
        return null;
      });
    if (life?.commuteLines.length) snapshot.commute = life.commuteLines;
    const sent = { ...(result.state.sent ?? {}) };
    const lifeFresh = (life?.findings ?? []).filter((finding) => sent[finding.key] === undefined);
    for (const finding of lifeFresh) sent[finding.key] = now.getTime();
    const fresh = [...result.fresh, ...lifeFresh];
    const handOver = Boolean(row.useModel && wakeRunner && fresh.length);
    if (!handOver) await sendFixed(row.userId, fresh, snapshot, now);
    // 查的这一分钟里模型那边可能刚发过话：把它记下的也并进来
    const latest = parseWatchState((await prisma.agentWatch.findUnique({ where: { userId: row.userId }, select: { watchState: true } }))?.watchState);
    const merged: WatchState = {
      ...latest,
      ...result.state,
      sent: { ...(latest.sent ?? {}), ...sent },
      pending: handOver ? [...(latest.pending ?? []), ...fresh].slice(-12) : latest.pending,
      note: latest.note,
      day: latest.day,
      seenTopics: life?.seenTopics ?? latest.seenTopics,
      patrolSince: life?.patrolSince ?? latest.patrolSince,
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

export type WakeMessage = { title: string; content: string; link: string; kind: ProactiveKind; urgent: boolean };
export type WakeInput = {
  now: Date;
  level: WatchLevel;
  snapshot: TodaySnapshot | null;
  /** 代码比出来的新情况 */
  pending: WatchFinding[];
  /** 上次留给自己的备忘 */
  note: string;
  /** 打扰额度和用户关掉的类别，给模型看的几行（proactive.ts 的 describeProactiveForPrompt） */
  budget: string;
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
/** 一天最多醒几次。发几条由 proactive.ts 的打扰额度管。 */
const MAX_WAKES_PER_DAY = 30;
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
  const pending = state.pending ?? [];
  const { prefs } = await getProactivePrefs(row.userId);
  const snapshot = parseSnapshot(row.snapshot);
  let decision: WakeDecision | null = null;
  let failed = false;
  if (day.wakes >= MAX_WAKES_PER_DAY) {
    decision = { messages: [], nextCheckAt: outOfQuietHours(new Date(Date.parse(`${today}T23:59:00+08:00`))), note: state.note ?? "" };
  } else {
    try {
      decision = await wakeRunner(row.userId, {
        now,
        level,
        snapshot,
        // 用户刚关掉的类别别再交给模型
        pending: pending.filter((item) => kindEnabled(prefs, FINDING_KIND[item.kind] ?? "event", now.getTime())),
        note: state.note ?? "",
        budget: describeProactiveForPrompt(prefs, level, now.getTime()),
      });
    } catch (error) {
      failed = true;
      console.warn("[agent-watch] wake failed", row.userId, error instanceof Error ? error.message : error);
    }
  }
  // 用不了模型、或者模型这次没回好：代码有把握的新情况照固定格式发出去，不能因为模型丢了提醒
  if (!decision) await sendFixed(row.userId, pending, snapshot, now);
  // 模型要说的也要过打扰额度、夜间和上课这一关；没有要说的也走一遍，把上次留着的发出去
  else await deliverProactive(row.userId, decision.messages.map((message) => ({ kind: message.kind, urgent: message.urgent, title: message.title, content: message.content, link: message.link })), { now, courses: todaysCourses(snapshot, now), source: "agent-wake" });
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
    day: { date: today, wakes: day.wakes + 1 },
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
/** 网页刚把教务登录续上时要的“马上重查”，同一个人隔这么久才认一次。 */
const FORCED_REFRESH_GAP_MS = 2 * 60_000;
const forcedRefreshAt = new Map<number, number>();

export async function getAssistantToday(userId: number, now = new Date(), options: { refresh?: boolean } = {}) {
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
  const forced = Boolean(options.refresh) && now.getTime() - (forcedRefreshAt.get(userId) ?? 0) > FORCED_REFRESH_GAP_MS;
  if (forced) forcedRefreshAt.set(userId, now.getTime());
  if (row?.enabled && (forced || !row.watchedAt || now.getTime() - row.watchedAt.getTime() > PAGE_REFRESH_MS)) {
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
