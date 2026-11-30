import { LocalScheduleCourse, LocalScheduleDay, LocalScheduleRecord } from './NativeWidgetLocalSchedule';

// 课程实况窗的时间线：什么时候显示哪一节、写什么字。和服务端 server/src/services/harmonyLiveViewTimeline.ts
// 是同一套规则，harmony/tests/course-live-view.test.mjs 用同一组课程对拍两份实现。改一处要改两处。

export interface LiveCourse {
  name: string;
  location: string;
  teacher: string;
  startAt: number;
  endAt: number;
}

/** Classes with breaks of at most half an hour share one live view. */
export interface LiveSegment {
  key: string;
  announceAt: number;
  startAt: number;
  endAt: number;
  courses: LiveCourse[];
}

export interface LiveFrame {
  key: string;
  // upcoming | inClass | break
  phase: string;
  course: LiveCourse;
  until: number;
  progress: number;
}

export interface LiveText {
  title: string;
  emphasis: string;
  detail: string;
  // The room in the card's large type and what stands over it; empty when it does not fit.
  label: string;
  big: string;
  capsuleTitle: string;
  capsuleContent: string;
}

/** The days a plan speaks for, [from, to), and their classes. */
export interface LivePlanWindow {
  from: number;
  to: number;
  courses: LiveCourse[];
}

export const LIVE_VIEW_LEADS: number[] = [15, 30];
export const LIVE_VIEW_BREAK_MS: number = 30 * 60000;
/** The system ends a live view after eight hours. */
export const LIVE_VIEW_MAX_MS: number = 8 * 3600000;
/** How often the progress of a class is refreshed. */
export const LIVE_VIEW_TICK_MS: number = 15 * 60000;
/** How long the last frame stays in the notification panel after class. */
export const LIVE_VIEW_KEEP_SECONDS: number = 300;
export const LIVE_VIEW_PLAN_DAYS: number = 14;
const DAY_MS: number = 86400000;
const EPOCH: number = Date.UTC(2026, 0, 1);

// School dates are China Standard Time even when the device is abroad.
export function courseTimestamp(date: string, time: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return NaN;
  const value = Date.parse(`${date}T${time}:00+08:00`);
  if (!Number.isFinite(value) || new Date(value + 8 * 3600000).toISOString().slice(0, 10) !== date) return NaN;
  return value;
}

export function liveDate(value: number): string {
  return new Date(value + 8 * 3600000).toISOString().slice(0, 10);
}

/** Today and the days after it that the timetable on this phone knows, without a gap. */
export function livePlanWindow(record: LocalScheduleRecord | undefined, now: number): LivePlanWindow | undefined {
  if (!record) return undefined;
  const known: Map<string, LocalScheduleDay> = new Map<string, LocalScheduleDay>();
  record.days.forEach((day: LocalScheduleDay) => { known.set(day.date, day); });
  const from = courseTimestamp(liveDate(now), '00:00');
  const courses: LiveCourse[] = [];
  let to = from;
  for (let index = 0; index < LIVE_VIEW_PLAN_DAYS; index += 1) {
    const day = known.get(liveDate(from + index * DAY_MS));
    if (!day) break;
    to = from + (index + 1) * DAY_MS;
    day.courses.forEach((course: LocalScheduleCourse) => {
      const startAt = courseTimestamp(day.date, course.startTime ?? '');
      const endAt = courseTimestamp(day.date, course.endTime ?? '');
      const name = course.name.trim();
      if (!name || !Number.isFinite(startAt) || !Number.isFinite(endAt) || endAt <= startAt) return;
      const item: LiveCourse = { name: name.slice(0, 40), location: (course.location ?? '').trim().slice(0, 40),
        teacher: (course.teacher ?? '').trim().slice(0, 24), startAt, endAt };
      if (courses.some((other: LiveCourse) => other.name === item.name && other.startAt === startAt && other.endAt === endAt)) return;
      courses.push(item);
    });
  }
  return to > from ? { from, to, courses } : undefined;
}

export function liveSegments(courses: LiveCourse[], leadMs: number): LiveSegment[] {
  const valid = courses.filter((item: LiveCourse) => item.name.trim() !== '' && Number.isFinite(item.startAt) && Number.isFinite(item.endAt)
    && item.endAt > item.startAt && item.endAt - item.startAt + leadMs <= LIVE_VIEW_MAX_MS)
    .sort((a: LiveCourse, b: LiveCourse) => a.startAt - b.startAt || a.endAt - b.endAt || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const segments: LiveSegment[] = [];
  valid.forEach((course: LiveCourse) => {
    const last: LiveSegment | undefined = segments.length ? segments[segments.length - 1] : undefined;
    if (last && course.startAt - last.endAt <= LIVE_VIEW_BREAK_MS
      && Math.max(last.endAt, course.endAt) - last.announceAt <= LIVE_VIEW_MAX_MS) {
      last.courses.push(course);
      last.endAt = Math.max(last.endAt, course.endAt);
      return;
    }
    const announceAt = Math.max(course.startAt - leadMs, last ? last.endAt : 0);
    if (announceAt >= course.endAt) return;
    segments.push({ key: String(course.startAt), announceAt, startAt: course.startAt, endAt: course.endAt, courses: [course] });
  });
  return segments;
}

export function liveSegmentAt(segments: LiveSegment[], now: number): LiveSegment | undefined {
  return segments.find((item: LiveSegment) => now >= item.announceAt && now < item.endAt);
}

function frameKey(phase: string, course: LiveCourse, tick: number): string {
  return [phase, String(tick), String(course.startAt), String(course.endAt), course.name, course.location, course.teacher].join('|');
}

/** What the segment shows at `now`, which must be inside it. */
export function liveFrameAt(segment: LiveSegment, now: number): LiveFrame {
  const current = segment.courses.find((item: LiveCourse) => now >= item.startAt && now < item.endAt);
  if (current) {
    const tick = Math.floor((now - current.startAt) / LIVE_VIEW_TICK_MS);
    const progress = Math.round((now - current.startAt) / (current.endAt - current.startAt) * 100);
    return { key: frameKey('inClass', current, tick), phase: 'inClass', course: current, until: current.endAt, progress };
  }
  const next = segment.courses.find((item: LiveCourse) => item.startAt > now) ?? segment.courses[segment.courses.length - 1];
  const phase = now < segment.startAt ? 'upcoming' : 'break';
  return { key: frameKey(phase, next, 0), phase, course: next, until: next.startAt, progress: 0 };
}

/** The next moment after `now` at which what is shown changes; 0 for none. */
export function liveNextChange(segments: LiveSegment[], now: number): number {
  let next = 0;
  const consider = (value: number) => { if (value > now && (next === 0 || value < next)) next = value; };
  segments.forEach((segment: LiveSegment) => {
    if (segment.endAt <= now) return;
    consider(segment.announceAt);
    if (segment.announceAt > now) return;
    consider(segment.endAt);
    segment.courses.forEach((course: LiveCourse) => {
      consider(course.startAt);
      consider(course.endAt);
      if (now >= course.startAt && now < course.endAt) {
        consider(course.startAt + (Math.floor((now - course.startAt) / LIVE_VIEW_TICK_MS) + 1) * LIVE_VIEW_TICK_MS);
      }
    });
  });
  return next;
}

/** Unique per segment; a new `generation` after the user turns the switch off and on again. */
export function liveActivityId(segment: LiveSegment, generation: number): number {
  return Math.floor((segment.startAt - EPOCH) / 60000) * 32 + (generation % 32);
}

/** Grows with time, as the system refuses a version that does not. */
export function liveSequence(now: number): number {
  return Math.max(1, Math.floor((now - EPOCH) / 1000));
}

export function liveClock(value: number): string {
  return new Date(value + 8 * 3600000).toISOString().slice(11, 16);
}

/** The card cuts a title at 16 characters: the course gives way, never what is happening to it. */
export function liveName(name: string, rest: number): string {
  const limit = 16 - rest;
  return name.length <= limit ? name : `${name.slice(0, limit - 1)}…`;
}

/** A location in two: the room by itself, and the building or campus before it. 「江宁 J3-110」 is J3-110 in 江宁. */
export function liveRoom(location: string): string {
  const parts = location.trim().split(/\s+/);
  const last = parts[parts.length - 1] ?? '';
  // 「体育馆 2 号场」 is one name with spaces in it, not a room called 号场.
  return /\d/.test(last) ? last : parts.join('');
}

export function liveBuilding(location: string): string {
  const room = liveRoom(location);
  const parts = location.trim().split(/\s+/);
  return parts.length > 1 && parts[parts.length - 1] === room ? parts.slice(0, -1).join('') : '';
}

/** Whether the card can show the room in its large type: eight letters wide, a Chinese character counting for two. */
export function liveRoomFits(room: string): boolean {
  let width = 0;
  for (let index = 0; index < room.length; index += 1) width += room.charCodeAt(index) > 255 ? 2 : 1;
  return width > 0 && width <= 8;
}

export function liveText(frame: LiveFrame, moved: boolean): LiveText {
  const course = frame.course;
  const teacher = course.teacher ? ` · ${course.teacher}` : '';
  const start = liveClock(course.startAt);
  const end = liveClock(course.endAt);
  const place = course.location || '地点待定';
  if (frame.phase === 'inClass') {
    return { title: `${liveName(course.name, 4)} 上课中`, emphasis: place, detail: ` · ${end} 下课`, label: '', big: '',
      capsuleTitle: '上课中', capsuleContent: '下课' };
  }
  const room = liveRoom(course.location);
  const large = liveRoomFits(room);
  const title = moved ? `${liveName(course.name, 4)} 换教室`
    : frame.phase === 'break' ? `下一节 ${liveName(course.name, 4)}` : `${liveName(course.name, 5)} 即将上课`;
  return { title, emphasis: large ? `${start}–${end}` : place, detail: large ? teacher : moved ? ` · ${start} 上课` : teacher,
    label: large ? liveBuilding(course.location) || '教室' : '', big: large ? room : '',
    capsuleTitle: moved ? '换教室' : '', capsuleContent: room.slice(0, 8) || '上课' };
}

export function liveEndedText(name: string): LiveText {
  return { title: `${liveName(name, 4)} 已下课`, emphasis: '', detail: '本时段课程已结束', label: '', big: '',
    capsuleTitle: '已下课', capsuleContent: liveName(name, 10) };
}

export function liveViewError(code: number): string {
  if (code === 1003500004) return '请在系统设置里打开药大拾间的实况窗开关';
  if (code === 1003500005) return '实况窗还没有获准使用，暂时显示不了';
  if (code === 1003500008) return '操作太频繁，请稍后再试';
  return '实况窗暂时更新不了，稍后会再试';
}

/** The user swiped it away, or the system has no such live view. */
export function liveViewGone(code: number): boolean {
  return code === 1003500009 || code === 1003500010;
}
