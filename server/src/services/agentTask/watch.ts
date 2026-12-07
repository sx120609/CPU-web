import { prisma } from "../../prisma";
import { isPendingFinalGrade } from "../../shared/jwxtGradeStats";
import type { GradeRow } from "../jwxtParser";
import { readAllGradeRows } from "../personalAgent/academicTools";
import { ALL_PERSONAL_AGENT_TOOLS } from "../personalAgent/engine";
import { shanghaiNowParts, type PersonalAgentToolContext } from "../personalAgent/types";
import { TOOL_NOTIFICATION_CATEGORY } from "../toolReminders";
import { dispatchRecentWechatNotifications } from "../wechatService";
import { AGENT_TASK_NOTICE_SOURCE } from "./assistantTools";
import { getAgentTaskConfig } from "./config";
import { buildAgentPersonalContext } from "./personalContext";

/**
 * “主动找我”的事件提醒：成绩出了、明天有考试、电费快没了、借的书快到期，
 * 不等每天那一次，白天每隔几小时用代码看一眼，有新情况当场发一条。
 * 只比对数据、不调模型，不花用户的中转站额度。
 */

/** 同一个人两次检查至少隔多久。 */
export const WATCH_INTERVAL_MS = 3 * 60 * 60_000;
/** 北京时间几点到几点之间才查、才发：夜里不打扰。 */
const WATCH_HOURS = { from: 8, to: 22 };
/** 一轮最多查几个人，查完下一轮再接着。 */
const WATCH_BATCH = 10;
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
};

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

/** 查一个人：返回要发的提醒和新的状态。 */
export async function checkUserEvents(userId: number, schoolId: string, state: WatchState, now = new Date()) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60_000);
  try {
    const built = await buildAgentPersonalContext(userId, schoolId, controller.signal);
    if (!built) return null;
    const ctx = built.personal;
    ctx.now = now;
    const today = shanghaiNowParts(now).date;
    const [grades, exams, electric, library] = await Promise.all([
      ctx.jwxtToken ? readAllGradeRows(ctx).catch(() => null) : Promise.resolve(null),
      ctx.jwxtToken ? runTool("academic_exams_and_midterm", { includeMidterm: false }, ctx) : Promise.resolve(null),
      runTool("life_dorm_electric", {}, ctx),
      ctx.jwxtToken ? runTool("life_library_status", {}, ctx) : Promise.resolve(null),
    ]);

    const findings: WatchFinding[] = [];
    const next: WatchState = { ...state };
    if (grades?.ok) {
      const diff = diffGrades(grades.data, state);
      findings.push(...diff.findings);
      next.grades = diff.keys;
      next.gradesSeeded = true;
    }
    if (exams?.ok && Array.isArray(exams.upcomingExams)) findings.push(...examFindings(exams.upcomingExams, shanghaiNowParts(now).time.slice(0, 5)));
    const low = electricFinding(electric as ElectricResult | null);
    if (low) findings.push(low);
    const sentBefore = { ...(state.sent ?? {}) };
    // 电费回到正常了：忘掉提醒过，下次再低就再说
    if (electric?.ok && !low) delete sentBefore["electric:low"];
    const loans = Array.isArray(library?.overview?.loans) ? library.overview.loans as Loan[] : [];
    if (library?.ok) findings.push(...libraryFindings(loans, today));

    const { fresh, sent } = pickUnsent(findings, { ...state, sent: sentBefore }, now.getTime());
    for (const finding of fresh) sent[finding.key] = now.getTime();
    next.sent = sent;
    return { fresh, state: next };
  } finally {
    clearTimeout(timer);
  }
}

async function sendNotice(userId: number, findings: WatchFinding[]) {
  const notice = composeNotice(findings);
  await prisma.notification.create({
    data: {
      userId,
      category: TOOL_NOTIFICATION_CATEGORY,
      level: "normal",
      title: notice.title.slice(0, 60),
      content: notice.content.slice(0, 2_000),
      link: notice.link,
      source: AGENT_TASK_NOTICE_SOURCE,
      // proactive：每天那次“主动找我”看得到这些已经说过，不再重复
      payload: JSON.stringify({ type: "agent-event", proactive: true, kinds: [...new Set(findings.map((item) => item.kind))] }),
    },
  });
  void dispatchRecentWechatNotifications().catch((error) => console.warn("[agent-watch] wechat dispatch failed", error instanceof Error ? error.message : error));
}

/** 认领并查一条“主动找我”。被别的进程抢先了就跳过。 */
async function watchOne(row: { id: string; userId: number; schoolId: string; watchState: string; watchedAt: Date | null }, now: Date) {
  const claimed = await prisma.agentTaskSchedule.updateMany({
    where: { id: row.id, watchedAt: row.watchedAt },
    data: { watchedAt: now },
  });
  if (claimed.count !== 1) return;
  const result = await checkUserEvents(row.userId, row.schoolId, parseWatchState(row.watchState), now);
  if (!result) return;
  if (result.fresh.length) await sendNotice(row.userId, result.fresh);
  await prisma.agentTaskSchedule.update({ where: { id: row.id }, data: { watchState: JSON.stringify(result.state) } }).catch(() => undefined);
}

let ticking = false;

export async function runProactiveWatch(now = new Date(), isStopping: () => boolean = () => false) {
  if (ticking) return 0;
  const hour = Number(shanghaiNowParts(now).time.slice(0, 2));
  if (hour < WATCH_HOURS.from || hour >= WATCH_HOURS.to) return 0;
  ticking = true;
  let done = 0;
  try {
    const config = await getAgentTaskConfig();
    if (config.audience === "off") return 0;
    const rows = await prisma.agentTaskSchedule.findMany({
      where: {
        proactive: true,
        enabled: true,
        OR: [{ watchedAt: null }, { watchedAt: { lt: new Date(now.getTime() - WATCH_INTERVAL_MS) } }],
      },
      orderBy: { watchedAt: { sort: "asc", nulls: "first" } },
      take: WATCH_BATCH,
      select: { id: true, userId: true, schoolId: true, watchState: true, watchedAt: true },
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

export function startProactiveWatch(isStopping: () => boolean) {
  const timer = setInterval(() => {
    void runProactiveWatch(new Date(), isStopping).catch((error) => console.warn("[agent-watch] tick failed", error instanceof Error ? error.message : error));
  }, TICK_MS);
  timer.unref?.();
}
