import crypto from "node:crypto";
import { prisma } from "../prisma";
import { decryptJwxtSensitiveJson, encryptJwxtSensitiveJson } from "./jwxtSessionCrypto";
import { getHarmonyLiveViewConfig, sendLiveViewMessage, type HarmonyLiveViewConfig, type HarmonyPushResult } from "./harmonyPush";
import {
  LIVE_VIEW_KEEP_SECONDS, liveActivityId, liveClock, liveEndedText, liveFrameAt, liveNextChange, liveSegmentAt, liveSegments,
  liveSequence, liveText, type LiveCourse, type LiveFrame, type LiveText,
} from "./harmonyLiveViewTimeline";

/**
 * 鸿蒙课程实况窗的云端一半：端侧交来之后几周的课程，这里到点发 Push Kit 消息创建、更新、结束实况窗，
 * App 不必在运行。按“此刻该显示什么”推进（step），不排消息队列：漏掉的一拍在下一次自己补上。
 */
const TOKEN_PURPOSE = "harmony-live-view-token";
const PLAN_PURPOSE = "harmony-live-view-plan";
const REVOKE_PURPOSE = "harmony-live-view-revoke";
const DAY_MS = 86_400_000;
export const PLAN_DAYS = 28;
const MAX_COURSES = 600;
const TICK_MS = 5_000;
const BATCH = 200;
const CONCURRENCY = 6;
const CLAIM_MS = 60_000;
const MAX_ATTEMPTS = 5;
const COLOR = "#FF0F8F7F";
const UNDERLINE = "#FFF59E0B";
// Files in the app's rawfile, drawn in harmony/art/live-view.
const CAPSULE_ICON = "live_capsule.png";
const DOOR = "live_door.png";
const CUP = "live_cup.png";
const ARROW = "live_arrow.png";
const NODE_ICONS = ["live_start.png", "live_end.png"];

export type LivePlan = { leadMinutes: 15 | 30; courses: LiveCourse[] };
/** The live view last sent. `frame` and `place` are digests: no course text is kept outside the plan. */
export type LiveActive = {
  segment: string; activityId: number; endAt: number; version: number;
  phase: string; startAt: number; frame: string; place: string;
  /** Not on the screen (refused, or taken down early): the rest of its segment is left alone. */
  dead?: boolean;
  /** A create whose answer never came. It is sent once more; refused then, the first one arrived. */
  unsure?: boolean;
};
export type LiveStep =
  | { kind: "none"; active: LiveActive | null; next?: number }
  | { kind: "create" | "update" | "end"; payload: Record<string, unknown>; ttlSeconds: number; active: LiveActive | null; next?: number };

const digest = (value: string) => crypto.createHash("sha256").update(value).digest("base64url").slice(0, 16);

function notification(text: LiveText, frame: LiveFrame | undefined, keepSeconds: number): Record<string, unknown> {
  const contentText = [
    ...(text.emphasis ? [{ text: text.emphasis, foregroundColor: COLOR }] : []),
    ...(text.detail ? [{ text: text.detail }] : []),
  ];
  const base = {
    contentTitle: text.title, contentText,
    clickAction: { actionType: 1, uri: "cpuweb://schedule" },
    extend: { type: 0 },
  };
  if (!frame || frame.phase === "inClass") {
    return { ...base, type: 3, richProgress: { type: 2, progress: frame?.progress ?? 100, color: COLOR, indicatorType: 0, nodeIcons: NODE_ICONS },
      ...(frame ? {} : { keepTime: keepSeconds }) };
  }
  if (text.big) {
    return { ...base, type: 4, singleTextBlock: { firstLine: text.label, secondLine: text.big, underlineColor: UNDERLINE },
      descPic: frame.phase === "break" ? CUP : DOOR };
  }
  return {
    ...base, type: 5,
    firstTextBlock: { firstLine: liveClock(frame.course.startAt), secondLine: "上课" },
    lastTextBlock: { firstLine: liveClock(frame.course.endAt), secondLine: "下课" },
    spaceType: 0, spaceIcon: ARROW,
  };
}

function capsule(text: LiveText, frame: LiveFrame | undefined, now: number): Record<string, unknown> {
  const base = { status: 1, icon: CAPSULE_ICON, bgColor: COLOR };
  // A countdown to the class or to its end, unless there is something to say.
  return frame && (frame.phase === "inClass" || !text.capsuleTitle)
    ? { ...base, type: 2, content: text.capsuleContent, capsuleTimer: { time: Math.max(0, frame.until - now), countDown: true, pause: false } }
    : { ...base, type: 1, title: text.capsuleTitle, content: text.capsuleContent };
}

function message(operation: 0 | 1 | 2, activityId: number, version: number, text: LiveText, frame: LiveFrame | undefined, alert: boolean, now: number, keepSeconds = 0) {
  return {
    activityId, operation, event: "SCHEDULE", version, mute: !alert,
    activityData: {
      notificationData: notification(text, frame, keepSeconds),
      capsuleData: { ...capsule(text, frame, now), ...(alert && operation === 1 ? { remind: "FLIP" } : {}) },
    },
  };
}

/** What has to be sent at `now`, and what is on the screen once it has been. */
export function liveStep(plan: LivePlan, active: LiveActive | null, generation: number, now: number): LiveStep {
  const segments = liveSegments(plan.courses, plan.leadMinutes * 60_000);
  const segment = liveSegmentAt(segments, now);
  const next = liveNextChange(segments, now);
  if (active && (!segment || segment.key !== active.segment || active.activityId !== liveActivityId(segment, generation))) {
    // It is over, cancelled, or another class took its place.
    const version = Math.max(active.version + 1, liveSequence(now));
    // Long past: the system has taken it down by itself, and an end for it would only be refused.
    if (active.dead || now - active.endAt > 10 * 60_000) return liveStep(plan, null, generation, now);
    const finished = segments.find((item) => item.key === active.segment)?.courses.at(-1);
    const text = liveEndedText(finished?.name ?? "课程");
    return { kind: "end", payload: message(2, active.activityId, version, text, undefined, false, now,
      // Over: it stays in the notification panel for a while. Cut short: it goes at once.
      now >= active.endAt ? LIVE_VIEW_KEEP_SECONDS : 0), ttlSeconds: 600, active: null,
      next: segment ? now : next };
  }
  if (!segment) return { kind: "none", active: null, next };
  if (active?.dead) return { kind: "none", active, next };
  const frame = liveFrameAt(segment, now);
  const key = digest(frame.key);
  const shown = active?.unsure ? null : active;
  if (shown && shown.frame === key) return { kind: "none", active, next };
  const place = digest(frame.course.location);
  // The same class in another room than the card says.
  const relocated = shown !== null && shown.startAt === frame.course.startAt && shown.phase === frame.phase && shown.place !== place;
  const moved = relocated && frame.phase !== "inClass";
  // It rings when it appears, when the next class is announced and when a room changes; a class starting does not.
  const alert = relocated || (frame.phase !== "inClass" && (shown === null || shown.phase !== frame.phase || shown.startAt !== frame.course.startAt));
  const version = Math.max((active?.version ?? 0) + 1, liveSequence(now));
  const activityId = liveActivityId(segment, generation);
  const sent: LiveActive = { segment: segment.key, activityId, endAt: segment.endAt, version, phase: frame.phase,
    startAt: frame.course.startAt, frame: key, place };
  return {
    kind: shown ? "update" : "create",
    payload: message(shown ? 1 : 0, activityId, version, liveText(frame, moved), frame, alert, now),
    ttlSeconds: Math.max(60, Math.floor(((next ?? segment.endAt) - now) / 1000)),
    active: sent, next,
  };
}

// ---- What the app sends ----

export function harmonyLiveViewAudience(config: HarmonyLiveViewConfig, user: { role?: string; userId: number }) {
  return config.mode === "on" || (config.mode === "admin" && (user.role === "admin" || config.testers.includes(user.userId)));
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");

export function parseLivePlan(input: unknown, now = Date.now()) {
  const value = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  if (typeof value.installationId !== "string" || !/^[A-Za-z0-9_-]{16,64}$/.test(value.installationId)) throw new Error("设备标识无效");
  if (typeof value.token !== "string" || !/^[\x21-\x7e]{16,1024}$/.test(value.token)) throw new Error("推送令牌无效");
  if (value.leadMinutes !== 15 && value.leadMinutes !== 30) throw new Error("提前量只能是 15 或 30 分钟");
  const from = Number(value.from), to = Number(value.to);
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from >= to || to - from > PLAN_DAYS * DAY_MS
    || from < now - 2 * DAY_MS || to > now + (PLAN_DAYS + 2) * DAY_MS) throw new Error("课程范围无效");
  if (!Array.isArray(value.courses) || value.courses.length > MAX_COURSES) throw new Error(`课程最多 ${MAX_COURSES} 节`);
  const courses = value.courses.map((item: unknown): LiveCourse => {
    const raw = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const startAt = Number(raw.startAt), endAt = Number(raw.endAt), name = text(raw.name, 40);
    if (!name || !Number.isSafeInteger(startAt) || !Number.isSafeInteger(endAt) || endAt <= startAt
      || startAt < from || startAt >= to || endAt - startAt > DAY_MS / 2) throw new Error("课程时间无效");
    return { name, location: text(raw.location, 40), teacher: text(raw.teacher, 24), startAt, endAt };
  });
  return { installationId: value.installationId, token: value.token, leadMinutes: value.leadMinutes as 15 | 30, from, to, courses };
}

const context = (userId: number, installationId: string) => `${userId}:${installationId}`;
const tokenDigest = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

function readPlan(device: { userId: number; installationId: string; planCiphertext: string | null }): LivePlan | null {
  if (!device.planCiphertext) return null;
  try { return decryptJwxtSensitiveJson<LivePlan>(PLAN_PURPOSE, context(device.userId, device.installationId), device.planCiphertext).value; }
  catch { return null; }
}

function readActive(raw: string | null): LiveActive | null {
  if (!raw) return null;
  try { return JSON.parse(raw) as LiveActive; } catch { return null; }
}

/** The days sent replace those days; days outside them are kept, and past ones dropped. */
export function mergeCourses(existing: LiveCourse[], incoming: LiveCourse[], from: number, to: number, now: number) {
  return [...existing.filter((item) => item.endAt > now - DAY_MS && (item.startAt < from || item.startAt >= to)), ...incoming]
    .sort((a, b) => a.startAt - b.startAt || a.endAt - b.endAt);
}

export async function syncHarmonyLiveView(userId: number, input: unknown, now = Date.now()) {
  const plan = parseLivePlan(input, now);
  const identity = { userId, installationId: plan.installationId };
  const tokenHash = tokenDigest(plan.token);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${context(userId, plan.installationId)}, 7431))::text`;
    // A phone belongs to the account signed in on it now.
    await tx.harmonyLiveViewDevice.updateMany({
      where: { OR: [{ tokenHash }, { installationId: plan.installationId }], NOT: identity },
      data: { enabled: false, tokenHash: null, tokenCiphertext: null, planCiphertext: null, active: null, nextAt: null },
    });
    const known = await tx.harmonyLiveViewDevice.findUnique({ where: { userId_installationId: identity } });
    const previous = known?.enabled ? readPlan(known)?.courses ?? [] : [];
    const courses = mergeCourses(previous, plan.courses, plan.from, plan.to, now);
    const through = courses.at(-1)?.endAt ?? now;
    const data = {
      enabled: true, leadMinutes: plan.leadMinutes, tokenHash,
      tokenCiphertext: encryptJwxtSensitiveJson(TOKEN_PURPOSE, context(userId, plan.installationId), { token: plan.token }),
      planCiphertext: encryptJwxtSensitiveJson(PLAN_PURPOSE, context(userId, plan.installationId), { leadMinutes: plan.leadMinutes, courses } satisfies LivePlan),
      planThrough: new Date(through), nextAt: new Date(now), attempts: 0, lastError: null,
    };
    const device = await tx.harmonyLiveViewDevice.upsert({
      where: { userId_installationId: identity },
      // Anywhere in the 32: an account signing in on a phone must not reuse the ids of the one before it.
      create: { ...identity, ...data, generation: crypto.randomInt(32) },
      // Switched on again: the live views of the last time are gone for good, so these are new ones.
      update: { ...data, revision: { increment: 1 }, ...(known && !known.enabled ? { generation: { increment: 1 }, active: null } : {}) },
    });
    return { generation: device.generation, revoke: encryptJwxtSensitiveJson(REVOKE_PURPOSE, "v1", { id: device.id, userId }) };
  });
}

/** With the capability handed out by a sync, so that a sign-out can still end it. */
export async function revokeHarmonyLiveView(value: unknown) {
  if (typeof value !== "string" || value.length > 2048) throw new Error("撤销凭据无效");
  const { value: device } = decryptJwxtSensitiveJson<{ id: string; userId: number }>(REVOKE_PURPOSE, "v1", value);
  await prisma.harmonyLiveViewDevice.updateMany({
    where: { id: device.id, userId: device.userId },
    data: { enabled: false, tokenHash: null, tokenCiphertext: null, planCiphertext: null, active: null, nextAt: null, revision: { increment: 1 } },
  });
}

// ---- Sending ----

type Sender = (config: HarmonyLiveViewConfig, token: string, payload: unknown, ttlSeconds: number) => Promise<HarmonyPushResult>;

async function advance(device: Awaited<ReturnType<typeof due>>[number], config: HarmonyLiveViewConfig, send: Sender) {
  const claimed = await prisma.harmonyLiveViewDevice.updateMany({
    where: { id: device.id, enabled: true, revision: device.revision, OR: [{ claimedUntil: null }, { claimedUntil: { lt: new Date() } }] },
    data: { claimedUntil: new Date(Date.now() + CLAIM_MS) },
  });
  if (!claimed.count) return;
  const plan = readPlan(device);
  if (!plan || !device.tokenCiphertext) {
    await prisma.harmonyLiveViewDevice.updateMany({ where: { id: device.id, revision: device.revision }, data: { nextAt: null, claimedUntil: null } });
    return;
  }
  const now = Date.now();
  const before = readActive(device.active);
  const step = liveStep(plan, before, device.generation, now);
  let active = step.active;
  let next = step.next;
  let attempts = 0;
  let lastError: string | null = null;
  if (step.kind !== "none") {
    const token = decryptJwxtSensitiveJson<{ token: string }>(TOKEN_PURPOSE, context(device.userId, device.installationId), device.tokenCiphertext).value.token;
    const result = await send(config, token, step.payload, step.ttlSeconds);
    if (!result.ok) {
      lastError = result.detail;
      if (result.tokenInvalid) {
        await prisma.harmonyLiveViewDevice.updateMany({ where: { id: device.id, tokenHash: device.tokenHash },
          data: { enabled: false, tokenHash: null, tokenCiphertext: null, planCiphertext: null, active: null, nextAt: null, claimedUntil: null, lastError } });
        return;
      }
      const unsure = before?.unsure === true;
      if (result.retry && device.attempts + 1 < MAX_ATTEMPTS) {
        attempts = device.attempts + 1;
        next = now + Math.min(60_000, 5_000 * 2 ** device.attempts);
        active = step.kind === "create" && step.active && (unsure || result.unknown) ? { ...step.active, unsure: true } : before;
      } else if (step.kind === "create" && step.active && !unsure) {
        active = { ...step.active, dead: true };
      }
    }
  }
  // What was sent has been sent, even when a new plan landed meanwhile; only the timing is the plan's.
  await prisma.harmonyLiveViewDevice.updateMany({ where: { id: device.id, enabled: true }, data: { active: active ? JSON.stringify(active) : null, claimedUntil: null, lastError } });
  await prisma.harmonyLiveViewDevice.updateMany({ where: { id: device.id, enabled: true, revision: device.revision },
    data: { nextAt: next === undefined ? null : new Date(next), attempts } });
}

function due(now: Date) {
  return prisma.harmonyLiveViewDevice.findMany({
    where: { enabled: true, nextAt: { lte: now }, OR: [{ claimedUntil: null }, { claimedUntil: { lt: now } }] },
    orderBy: { nextAt: "asc" }, take: BATCH,
  });
}

export async function tickHarmonyLiveViews(send: Sender = sendLiveViewMessage) {
  const config = await getHarmonyLiveViewConfig();
  if (config.mode === "off" || !config.configured) return 0;
  const rows = await due(new Date());
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, rows.length) }, async () => {
    while (index < rows.length) {
      const device = rows[index++];
      try { await advance(device, config, send); }
      catch (error) { console.warn("[harmony-live-view] 发送失败:", (error as Error)?.message ?? error); }
    }
  }));
  return rows.length;
}

/** Course text is not kept past its use: a plan goes a day after its last class, an idle device after 90 days. */
export async function pruneHarmonyLiveViews(now = Date.now()) {
  await prisma.harmonyLiveViewDevice.updateMany({ where: { planCiphertext: { not: null }, planThrough: { lt: new Date(now - DAY_MS) } },
    data: { planCiphertext: null, active: null, nextAt: null } });
  await prisma.harmonyLiveViewDevice.deleteMany({ where: { updatedAt: { lt: new Date(now - 90 * DAY_MS) } } });
}

let started = false;
export function startHarmonyLiveViewScheduler() {
  if (started) return;
  started = true;
  let prunedAt = 0;
  const tick = async () => {
    let backlog = false;
    try {
      backlog = await tickHarmonyLiveViews() === BATCH;
      if (Date.now() - prunedAt > 6 * 3600_000) { prunedAt = Date.now(); await pruneHarmonyLiveViews(); }
    } catch (error) { console.warn("[harmony-live-view] 调度失败:", (error as Error)?.message ?? error); }
    setTimeout(() => void tick(), backlog ? 500 : TICK_MS).unref?.();
  };
  void tick();
}
