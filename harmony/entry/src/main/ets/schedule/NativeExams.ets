import { NativeAgendaItem, NativeScheduleStore } from './NativeScheduleStore';

// 考试安排 in the HarmonyOS app (iOS NativeExamRules): the list the site's 考试 tab shows, read through
// the page's bridge `CPUTimeNativeExams` (web/src/utils/nativeExamsBridge.ts; this shell's own copy is
// harmony/bridge/exams.ts), kept on the device and turned into read-only 日程 so the week, day and
// month views, the 日程 card and the reminders show the exams still ahead. They are never saved as
// 日程: `examIsNative` tells them apart, and they can be neither edited nor ticked.

/** One exam as 教务 lists it. Only the course name is certain; the time is 教务's own text. */
export interface NativeExam {
  courseName: string;
  // e.g. "2026-07-08(09:00-12:00)" (南医) or "2027-01-05 09:30~11:30" (南中医); may be empty.
  examTime: string;
  location: string;
  seat: string;
  examType: string;
  examName: string;
  courseCode: string;
  semester: string;
}

/** What an exam's time text says: a day, and a start and end when it gives clocks. */
export interface NativeExamTime {
  date: string;
  start: string;
  end: string;
}

interface ExamReply {
  missing?: boolean;
  supported?: boolean;
  authenticated?: boolean;
  account?: string;
  semester?: string;
  list?: NativeExam[];
  error?: string;
}

interface ExamRequest {
  semester?: string;
}

/** What is kept on the device: one account's list. */
interface ExamCache {
  version: number;
  account: string;
  supported: boolean;
  semester: string;
  savedAt: number;
  list: NativeExam[];
}

const CACHE_VERSION = 1;
const REFRESH_MS = 10 * 60000;
const DAY_MS = 86400000;

function pad(value: number): string { return String(value).padStart(2, '0'); }

/**
 * Reads 教务's time text the way the Web's 考试 tab does (`parseExamTime` in
 * web/src/components/jwxt/examSchedule.ts): the first real date, then the clocks after it. The first
 * clock is the start; the second is the end only when it is later.
 */
export function examTimeOf(text: string): NativeExamTime | null {
  const value = (text ?? '').trim();
  const day = /(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?/.exec(value);
  if (!day) return null;
  const year = Number(day[1]);
  const month = Number(day[2]);
  const date = Number(day[3]);
  const check = new Date(Date.UTC(year, month - 1, date));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== date) return null;
  const rest = value.substring(day.index + day[0].length);
  const clocks: number[] = [];
  const pattern = /(\d{1,2})\s*[:：]\s*(\d{2})(?:\s*[:：]\s*\d{2})?/g;
  let match = pattern.exec(rest);
  while (match) {
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour < 24 && minute < 60) clocks.push(hour * 60 + minute);
    match = pattern.exec(rest);
  }
  const clock = (minutes: number): string => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
  const start = clocks.length ? clocks[0] : -1;
  const end = clocks.length > 1 && clocks[1] > start ? clocks[1] : -1;
  return { date: `${year}-${pad(month)}-${pad(date)}`, start: start >= 0 ? clock(start) : '', end: end >= 0 ? clock(end) : '' };
}

/** FNV-1a over UTF-16 units, twice with different seeds: stable across launches. */
function examHash(text: string): string {
  const run = (seed: number): string => {
    let value = seed >>> 0;
    for (let index = 0; index < text.length; index += 1) {
      value ^= text.charCodeAt(index);
      value = Math.imul(value, 0x01000193) >>> 0;
    }
    return value.toString(36).padStart(7, '0');
  };
  return run(0x811c9dc5) + run(0x01234567);
}

/** 教务 gives no identity: the same course at the same time is the same exam, a moved exam a new one. */
export function examId(exam: NativeExam): string {
  return 'exam:' + examHash(`${exam.semester}|${exam.courseName}|${exam.examTime}`);
}

export function examIsNative(id: string): boolean { return (id ?? '').startsWith('exam:'); }

/** The kind of exam, when it says more than 教务's long title does (期末考试, 重修). */
export function examKindText(exam: NativeExam): string {
  const type = exam.examType || exam.examName;
  // 南医 writes the whole 「2025-2026学年第二学期期末考试」 into both.
  const index = type.indexOf('学期');
  return index >= 0 ? type.substring(index + 2).trim() : type;
}

export function examPlace(exam: NativeExam): string {
  return [exam.location, exam.seat ? `座位 ${exam.seat}` : ''].filter((part: string) => !!part).join(' · ');
}

function dayNumber(date: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '');
  return match ? Math.round(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / DAY_MS) : NaN;
}

/** Days from `today` to the exam; negative once it is past, NaN when either is no date. */
export function examDaysUntil(date: string, today: string): number {
  return dayNumber(date) - dayNumber(today);
}

/** 「今天」「明天」「后天」「N 天后」「已结束」. */
export function examCountdown(date: string, today: string): string {
  const days = examDaysUntil(date, today);
  if (!Number.isFinite(days)) return '';
  if (days < 0) return '已结束';
  if (days === 0) return '今天';
  if (days === 1) return '明天';
  if (days === 2) return '后天';
  return `${days} 天后`;
}

/** Exams with a day, soonest first, then those 教务 has not dated; the past ones last, newest first. */
export function examsOrdered(exams: NativeExam[], today: string): NativeExam[] {
  const rank = (exam: NativeExam): number => {
    const time = examTimeOf(exam.examTime);
    if (!time) return 1;
    return time.date >= today ? 0 : 2;
  };
  const moment = (exam: NativeExam): string => {
    const time = examTimeOf(exam.examTime);
    return time ? time.date + time.start : '';
  };
  return exams.slice().sort((first: NativeExam, second: NativeExam) => {
    const ranks = [rank(first), rank(second)];
    if (ranks[0] !== ranks[1]) return ranks[0] - ranks[1];
    const moments = [moment(first), moment(second)];
    if (moments[0] === moments[1]) return first.courseName < second.courseName ? -1 : first.courseName > second.courseName ? 1 : 0;
    const later = moments[0] > moments[1];
    return ranks[0] === 2 ? (later ? -1 : 1) : (later ? 1 : -1);
  });
}

/**
 * The exams still ahead (or today) as 日程. They are made from 教务's list each time and never saved.
 * Reminded a day ahead; `agendaReminders` adds one 30 minutes before the start.
 */
export function examAgendaItems(exams: NativeExam[], today: string): NativeAgendaItem[] {
  const seen: string[] = [];
  const result: NativeAgendaItem[] = [];
  exams.forEach((exam: NativeExam) => {
    const time = examTimeOf(exam.examTime);
    const id = examId(exam);
    if (!time || time.date < today || seen.includes(id)) return;
    seen.push(id);
    result.push({ id, kind: 'event', title: `考试 · ${exam.courseName}`, date: time.date, start: time.start, end: time.end,
      location: examPlace(exam), note: examKindText(exam), remind: 1440, repeat: 'none', until: '', done: false,
      doneDates: [], createdAt: 0 });
  });
  return result.sort((a: NativeAgendaItem, b: NativeAgendaItem) => (a.date + (a.start || '99')).localeCompare(b.date + (b.start || '99')));
}

function text(value: string | undefined, limit: number = 120): string {
  return typeof value === 'string' ? value.trim().substring(0, limit) : '';
}

/** A row from the bridge made safe; null without a course name. */
export function examSanitize(raw: NativeExam): NativeExam | null {
  if (!raw || typeof raw !== 'object') return null;
  const courseName = text(raw.courseName);
  if (!courseName) return null;
  return { courseName, examTime: text(raw.examTime), location: text(raw.location), seat: text(raw.seat, 40),
    examType: text(raw.examType, 60), examName: text(raw.examName), courseCode: text(raw.courseCode, 60),
    semester: text(raw.semester, 40) };
}

/**
 * Reads the exams through the page and keeps them on the timetable store (`examItems`,
 * `examsSupported`), with a copy on the device for the first frame and for when 教务 is out of reach.
 */
@Observed
export class NativeExamsModel {
  private store?: NativeScheduleStore;
  private requester?: (id: string, payload: string) => void;
  private persist?: (raw: string) => void;
  private changed?: () => void;
  private pending: string = '';
  private sequence: number = 0;
  private lastLoaded: number = 0;
  private account: string = '';
  /** 教务's list as last read, past exams included (考试安排 lists them too). */
  list: NativeExam[] = [];
  semester: string = '';
  supported: boolean = false;
  savedAt: number = 0;
  error: string = '';

  /** The timetable whose 日程 the exams join. */
  bind(store: NativeScheduleStore): void {
    this.store = store;
  }

  attach(requester: (id: string, payload: string) => void, persist: (raw: string) => void, changed: () => void): void {
    this.requester = requester;
    this.persist = persist;
    this.changed = changed;
  }

  /** The copy saved last time; shown until the page answers for the same account. */
  restore(raw: string): void {
    try {
      const saved = JSON.parse(raw || '{}') as ExamCache;
      if (saved.version !== CACHE_VERSION || !Array.isArray(saved.list)) return;
      this.account = text(saved.account, 200);
      this.semester = text(saved.semester, 40);
      this.savedAt = typeof saved.savedAt === 'number' ? saved.savedAt : 0;
      this.apply(saved.supported === true, this.clean(saved.list));
    } catch (_) {
      // A broken copy is read again from the page.
    }
  }

  /** Reads the list again; without `force` at most every ten minutes. */
  refresh(force: boolean = false): void {
    const now = Date.now();
    if (!this.requester || this.pending || (!force && now - this.lastLoaded < REFRESH_MS)) return;
    this.lastLoaded = now;
    this.sequence += 1;
    this.pending = `exams-${this.sequence}`;
    const request: ExamRequest = {};
    this.requester(this.pending, JSON.stringify(request));
  }

  /** The page's answer to `refresh`. */
  accept(id: string, raw: string): void {
    if (id !== this.pending) return;
    this.pending = '';
    let reply: ExamReply | undefined;
    try { reply = JSON.parse(raw) as ExamReply; } catch (_) { reply = undefined; }
    // A page without the bridge, or one still settling: keep what is shown and try again later.
    if (!reply || reply.missing) { this.lastLoaded = 0; return; }
    if (reply.supported !== true) { this.save('', false, '', []); return; }
    if (reply.authenticated !== true) { this.save('', true, '', []); return; }
    const account = text(reply.account, 200);
    if (reply.error) {
      this.error = reply.error;
      // 教务 out of reach: another account's copy goes, this account's stays.
      if (account && this.account && account !== this.account) this.save(account, true, '', []);
      else this.changed?.();
      return;
    }
    this.error = '';
    this.save(account, true, text(reply.semester, 40), this.clean(Array.isArray(reply.list) ? reply.list : []));
  }

  /** Signed out of the site or of 教务: nothing of the old account stays. */
  clear(): void {
    this.pending = '';
    this.lastLoaded = 0;
    this.save('', this.store?.examsSupported ?? false, '', []);
  }

  private clean(list: NativeExam[]): NativeExam[] {
    return list.slice(0, 200).map((row: NativeExam) => examSanitize(row))
      .filter((row: NativeExam | null) => row !== null) as NativeExam[];
  }

  private save(account: string, supported: boolean, semester: string, list: NativeExam[]): void {
    this.account = account;
    this.semester = semester;
    this.savedAt = list.length ? Date.now() : 0;
    this.apply(supported, list);
    const cache: ExamCache = { version: CACHE_VERSION, account, supported, semester, savedAt: this.savedAt, list };
    this.persist?.(JSON.stringify(cache));
    this.changed?.();
  }

  private apply(supported: boolean, list: NativeExam[]): void {
    this.list = list;
    this.supported = supported;
    if (!this.store) return;
    this.store.examsSupported = supported;
    this.store.examItems = examAgendaItems(list, new Date(Date.now() + 8 * 3600000).toISOString().substring(0, 10));
  }
}
