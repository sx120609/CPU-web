import { prisma } from "../../prisma";
import { shanghaiNowParts } from "../personalAgent/types";
import { TOOL_NOTIFICATION_CATEGORY } from "../toolReminders";
import { dispatchRecentWechatNotifications } from "../wechatService";
import { recordAgentAction } from "./approvals";
import { AGENT_TASK_NOTICE_SOURCE } from "./assistantTools";

/**
 * 拾小间主动找用户的唯一出口：公告、论坛、出门、吃饭、事件提醒、模型自己醒来要说的话都从这里发。
 * - 每一类都能单独关；用户连着几条都没看，这一类自己停一周（记进操作记录）。
 * - 不紧急的每天有总量（少 1、适中 2、多 4 条）；当天考试、24 小时内截止、调课换教室这类紧急的不占额度。
 * - 夜里（23:00～06:30）和上课时间不发不紧急的，留到下次；同一时间要说的几件合成一条。
 */

export type ProactiveKind = "event" | "schedule" | "notice" | "forum" | "commute" | "meal" | "followup";

export const PROACTIVE_KINDS: ReadonlyArray<{ key: ProactiveKind; title: string; detail: string; default: boolean }> = [
  { key: "event", title: "成绩、考试、电费、借阅", detail: "出了新成绩、明天要考试、电费快用完、书快到期", default: true },
  { key: "schedule", title: "课程和日程", detail: "明早第一节在哪、日程和课撞了、交代过的事到时候", default: true },
  { key: "notice", title: "学校公告", detail: "你关注的部门发的、跟你的学院年级专业有关的：报名截止、奖助学金、调课考试通知", default: true },
  { key: "forum", title: "论坛新帖", detail: "跟你在上的课、你的学院有关的讨论", default: true },
  { key: "commute", title: "出门和换楼", detail: "连堂换楼来不及、下雨要早点走这类时候才说", default: true },
  { key: "meal", title: "吃饭", detail: "只在两节课之间来不及好好吃饭时说一句去哪吃，同一种情况不天天说", default: true },
  { key: "followup", title: "你让它盯着的事", detail: "你交代的跟进有了变化", default: true },
];

const KIND_KEYS = new Set<string>(PROACTIVE_KINDS.map((item) => item.key));
export const isProactiveKind = (value: unknown): value is ProactiveKind => typeof value === "string" && KIND_KEYS.has(value);

/** 不紧急的每天最多几条，按主动程度。 */
export const DAILY_CAP: Record<string, number> = { low: 1, normal: 2, high: 4 };
/** 连着几条没看就自己停这一类，停多久。 */
const IGNORE_STREAK = 3;
const IGNORE_PAUSE_MS = 7 * 86_400_000;
/** 发出去超过这么久还没看，才算“没看”。 */
const UNREAD_AFTER_MS = 24 * 60 * 60_000;

export type ProactivePrefs = {
  /** 每一类开没开；没写的按默认 */
  kinds?: Partial<Record<ProactiveKind, boolean>>;
  /** 用户自己定的每天上限；没写的按主动程度 */
  cap?: number;
  /** 因为连着没看自己停了的：到什么时候、为什么 */
  paused?: Partial<Record<ProactiveKind, { until: number; reason: string }>>;
  /** 今天发了几条不紧急的 */
  day?: { date: string; sent: number };
  /** 留到下次再说的（夜里、上课时） */
  held?: ProactiveItem[];
};

export type ProactiveItem = {
  kind: ProactiveKind;
  urgent?: boolean;
  title: string;
  content: string;
  link: string;
  /** 同一件事只说一次：带上它就记进发过的 */
  key?: string;
  /** 留到下次时记下的时间：留太久（过了 18 小时）就不说了 */
  heldAt?: number;
};

const HELD_KEEP_MS = 18 * 60 * 60_000;

export function parseProactivePrefs(raw: string | null | undefined): ProactivePrefs {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw);
    return value && typeof value === "object" ? value as ProactivePrefs : {};
  } catch {
    return {};
  }
}

export function kindEnabled(prefs: ProactivePrefs, kind: ProactiveKind, now = Date.now()) {
  const on = prefs.kinds?.[kind] ?? PROACTIVE_KINDS.find((item) => item.key === kind)?.default ?? true;
  const paused = prefs.paused?.[kind];
  return on && !(paused && paused.until > now);
}

export function dailyCap(prefs: ProactivePrefs, level: string) {
  return typeof prefs.cap === "number" && prefs.cap >= 0 ? Math.min(8, Math.floor(prefs.cap)) : (DAILY_CAP[level] ?? 2);
}

/** 设置页上每一类的样子。 */
export function describeProactiveKinds(prefs: ProactivePrefs, level: string, now = Date.now()) {
  return {
    cap: dailyCap(prefs, level),
    capDefault: DAILY_CAP[level] ?? 2,
    kinds: PROACTIVE_KINDS.map((item) => {
      const paused = prefs.paused?.[item.key];
      return {
        key: item.key,
        title: item.title,
        detail: item.detail,
        default: item.default,
        on: prefs.kinds?.[item.key] ?? item.default,
        pausedUntil: paused && paused.until > now ? new Date(paused.until).toISOString() : null,
        pausedReason: paused && paused.until > now ? paused.reason : "",
      };
    }),
  };
}

/** 给模型看的一句：哪些类关着、今天还能说几条。 */
export function describeProactiveForPrompt(prefs: ProactivePrefs, level: string, now = Date.now()) {
  const off = PROACTIVE_KINDS.filter((item) => !kindEnabled(prefs, item.key, now)).map((item) => item.title);
  const cap = dailyCap(prefs, level);
  const today = shanghaiNowParts(new Date(now)).date;
  const sent = prefs.day?.date === today ? prefs.day.sent : 0;
  return [
    `【打扰额度】不紧急的消息今天还能发 ${Math.max(0, cap - sent)} 条（每天最多 ${cap} 条）。紧急的不占额度：今天或明天的考试、24 小时内截止、调课和换教室。拿不准有没有用的就不发。`,
    off.length ? `【用户关掉的】${off.join("、")}：这几类不要说。` : "",
  ].filter(Boolean).join("\n");
}

const SHANGHAI_OFFSET_MS = 8 * 60 * 60_000;
const QUIET = { from: "06:30", to: "23:00" };

function clock(at: Date) {
  return new Date(at.getTime() + SHANGHAI_OFFSET_MS).toISOString().slice(11, 16);
}

export function isNight(at: Date) {
  const time = clock(at);
  return time < QUIET.from || time >= QUIET.to;
}

/** 课表里“08:00-09:35”这种时间，现在在不在某节课中间。 */
export function inClass(courses: Array<{ time: string }>, at: Date) {
  const now = clock(at);
  return courses.some((course) => {
    const match = /(\d{1,2}):(\d{2})\s*[-–~～至]\s*(\d{1,2}):(\d{2})/u.exec(course.time);
    if (!match) return false;
    const start = `${match[1].padStart(2, "0")}:${match[2]}`;
    const end = `${match[3].padStart(2, "0")}:${match[4]}`;
    return now >= start && now < end;
  });
}

/** 合成一条：一件就照它，几件就逐条列。 */
export function mergeItems(items: ProactiveItem[]) {
  if (items.length === 1) return { title: items[0].title, content: items[0].content, link: items[0].link };
  return {
    title: `${items[0].title}，还有 ${items.length - 1} 件`,
    content: items.map((item) => `【${item.title}】\n${item.content}`).join("\n\n"),
    link: items[0].link,
  };
}

/**
 * 算出这次能发哪些：关着的类扔掉；夜里、上课时不紧急的留着；不紧急的按额度。
 * 纯函数，方便测。
 */
export function planDelivery(items: ProactiveItem[], prefs: ProactivePrefs, level: string, now: Date, courses: Array<{ time: string }> = []) {
  const today = shanghaiNowParts(now).date;
  const sentToday = prefs.day?.date === today ? prefs.day.sent : 0;
  const cap = dailyCap(prefs, level);
  const quiet = isNight(now);
  const busy = inClass(courses, now);
  const send: ProactiveItem[] = [];
  const hold: ProactiveItem[] = [];
  const drop: ProactiveItem[] = [];
  // 不紧急的这一次合成一条，占一个名额，最多并 3 件
  const canSendNormal = cap - sentToday > 0;
  let merged = 0;
  for (const item of items) {
    if (!kindEnabled(prefs, item.kind, now.getTime())) { drop.push(item); continue; }
    if (item.urgent) {
      // 紧急的夜里也留到早上
      (quiet ? hold : send).push(item);
      continue;
    }
    if (quiet || busy) { hold.push(item); continue; }
    if (!canSendNormal || merged >= 3) { drop.push(item); continue; }
    send.push(item);
    merged += 1;
  }
  return { send, hold, drop, normalCount: merged ? 1 : 0, today };
}

/** 最近发的这一类连着几条超过一天没看：自己停一周。 */
async function pauseIgnoredKinds(userId: number, prefs: ProactivePrefs, now: Date) {
  const rows = await prisma.notification.findMany({
    where: { userId, source: AGENT_TASK_NOTICE_SOURCE, createdAt: { gte: new Date(now.getTime() - 30 * 86_400_000) } },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: { payload: true, readAt: true, createdAt: true },
  }).catch(() => []);
  const byKind = new Map<ProactiveKind, Array<{ read: boolean; old: boolean }>>();
  for (const row of rows) {
    let kinds: string[] = [];
    try {
      const payload = JSON.parse(row.payload || "{}");
      if (!payload.proactive) continue;
      kinds = Array.isArray(payload.kinds) ? payload.kinds : payload.kind ? [payload.kind] : [];
    } catch { continue; }
    for (const kind of kinds) {
      if (!isProactiveKind(kind)) continue;
      const list = byKind.get(kind) ?? [];
      list.push({ read: Boolean(row.readAt), old: now.getTime() - row.createdAt.getTime() > UNREAD_AFTER_MS });
      byKind.set(kind, list);
    }
  }
  const paused: ProactiveKind[] = [];
  for (const [kind, list] of byKind) {
    // 只看已经过了一天的；最近 3 条都没看
    const settled = list.filter((item) => item.old).slice(0, IGNORE_STREAK);
    if (settled.length < IGNORE_STREAK || settled.some((item) => item.read)) continue;
    if (kind === "event" || kind === "followup") continue; // 成绩考试和用户自己要盯的不自动停
    const current = prefs.paused?.[kind];
    if (current && current.until > now.getTime()) continue;
    prefs.paused = { ...(prefs.paused ?? {}), [kind]: { until: now.getTime() + IGNORE_PAUSE_MS, reason: `最近 ${IGNORE_STREAK} 条都没看，先停一周` } };
    paused.push(kind);
  }
  return paused;
}

/**
 * 发出去：按 planDelivery 算，几件合成一条，记今天发了几条、留下的下次再说，进操作记录。
 * 返回实际发了几件。用户没开拾小间也照样发（成绩这类固定提醒原来就这样）。
 */
export async function deliverProactive(userId: number, items: ProactiveItem[], options: { now?: Date; courses?: Array<{ time: string }>; source?: string } = {}) {
  const now = options.now ?? new Date();
  const row = await prisma.agentWatch.findUnique({ where: { userId }, select: { level: true, prefs: true } });
  const prefs = parseProactivePrefs(row?.prefs);
  const level = row?.level ?? "normal";
  const newlyPaused = await pauseIgnoredKinds(userId, prefs, now);
  // 上次留下的排在前面一起算
  const queue = [...(prefs.held ?? []).filter((item) => now.getTime() - (item.heldAt ?? now.getTime()) < HELD_KEEP_MS), ...items];
  const seen = new Set<string>();
  const unique = queue.filter((item) => {
    const key = item.key || `${item.kind}:${item.title}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const plan = planDelivery(unique, prefs, level, now, options.courses);
  const sentToday = prefs.day?.date === plan.today ? prefs.day.sent : 0;
  prefs.day = { date: plan.today, sent: sentToday + plan.normalCount };
  prefs.held = plan.hold.slice(-10).map((item) => ({ ...item, heldAt: item.heldAt ?? now.getTime() }));
  if (row) await prisma.agentWatch.update({ where: { userId }, data: { prefs: JSON.stringify(prefs) } }).catch(() => undefined);
  for (const kind of newlyPaused) {
    await recordAgentAction({ userId, taskId: "", source: "xiaojian", tool: "proactive_pause", category: "notify", label: `先不发“${PROACTIVE_KINDS.find((item) => item.key === kind)?.title}”`, status: "done", detail: "最近 3 条都没看，停一周；在设置里能重新打开" });
  }
  if (!plan.send.length) return 0;
  // 紧急的单独一条在前，不紧急的合成一条
  const urgent = plan.send.filter((item) => item.urgent);
  const normal = plan.send.filter((item) => !item.urgent);
  const groups = [urgent.length ? urgent : null, normal.length ? normal : null].filter((group): group is ProactiveItem[] => Boolean(group));
  for (const group of groups) {
    const notice = mergeItems(group);
    await prisma.notification.create({
      data: {
        userId,
        category: TOOL_NOTIFICATION_CATEGORY,
        level: "normal",
        title: notice.title.slice(0, 60),
        content: notice.content.slice(0, 2_000),
        link: notice.link,
        source: AGENT_TASK_NOTICE_SOURCE,
        payload: JSON.stringify({ type: options.source ?? "agent-proactive", proactive: true, kinds: [...new Set(group.map((item) => item.kind))], urgent: group[0].urgent ?? false }),
      },
    });
    await recordAgentAction({ userId, taskId: "", source: "xiaojian", tool: "notify_me", category: "notify", label: `主动找你「${notice.title.slice(0, 40)}」`, status: "done", detail: group.map((item) => PROACTIVE_KINDS.find((kind) => kind.key === item.kind)?.title).filter(Boolean).join("、") });
  }
  void dispatchRecentWechatNotifications().catch((error) => console.warn("[agent-proactive] wechat dispatch failed", error instanceof Error ? error.message : error));
  return plan.send.length;
}

/** 设置页改每一类开关、每天上限；重新打开自己停了的类。 */
export async function setProactivePrefs(userId: number, input: { kinds?: Partial<Record<string, boolean>>; cap?: number | null }) {
  const row = await prisma.agentWatch.findUnique({ where: { userId }, select: { prefs: true, level: true } });
  const prefs = parseProactivePrefs(row?.prefs);
  for (const [key, on] of Object.entries(input.kinds ?? {})) {
    if (!isProactiveKind(key) || typeof on !== "boolean") continue;
    prefs.kinds = { ...(prefs.kinds ?? {}), [key]: on };
    // 用户自己打开：清掉自动停
    if (on && prefs.paused?.[key]) {
      const { [key]: _drop, ...rest } = prefs.paused;
      prefs.paused = rest;
    }
  }
  if (input.cap === null) delete prefs.cap;
  else if (typeof input.cap === "number" && Number.isFinite(input.cap)) prefs.cap = Math.max(0, Math.min(8, Math.floor(input.cap)));
  if (row) await prisma.agentWatch.update({ where: { userId }, data: { prefs: JSON.stringify(prefs) } });
  else await prisma.agentWatch.create({ data: { userId, enabled: false, prefs: JSON.stringify(prefs) } });
  return describeProactiveKinds(prefs, row?.level ?? "normal");
}

export async function getProactivePrefs(userId: number) {
  const row = await prisma.agentWatch.findUnique({ where: { userId }, select: { prefs: true, level: true } }).catch(() => null);
  return { prefs: parseProactivePrefs(row?.prefs), level: row?.level ?? "normal" };
}
