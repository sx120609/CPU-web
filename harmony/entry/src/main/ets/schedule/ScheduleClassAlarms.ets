import { NativeCourseBlock, NativeScheduleStore } from './NativeScheduleStore';

// 上课闹钟 (NapTable's 作息响铃, iOS NativeRoutineAlarms): an alarm before the first class of a
// morning and one before the first class after the noon break, for the next seven days. Days off,
// make-up days and single meetings moved or cancelled are already in the timetable it reads.

export const ALARM_MORNING_LEADS: number[] = [30, 45, 60, 90];
export const ALARM_NAP_LEADS: number[] = [10, 15, 20, 30];
// 「没课」: when each alarm rings on a day with no class in its half of the day (minutes since midnight).
export const ALARM_MORNING_FREE_TIMES: number[] = [7 * 60 + 30, 8 * 60, 8 * 60 + 30, 9 * 60, 9 * 60 + 30];
export const ALARM_NAP_FREE_TIMES: number[] = [13 * 60 + 30, 14 * 60, 14 * 60 + 30];
export const ALARM_MORNING_FREE_DEFAULT: number = 8 * 60 + 30;
export const ALARM_NAP_FREE_DEFAULT: number = 14 * 60;
// A class beginning before this (minutes) is a morning class.
const MORNING_ENDS: number = 12 * 60;
// From here on a class is an evening class, which is not what a nap ends for.
const AFTERNOON_ENDS: number = 18 * 60;

/**
 * iOS 4.22's additions: the 「没课」 time of each alarm (-1: a day without class stays quiet), and
 * whether a date rings at all (节假日响铃 off, and dates outside the term).
 */
export interface ClassAlarmOptions {
  morningFree: number;
  napFree: number;
  rings: (date: string) => boolean;
}

/**
 * 节假日响铃 off: a make-up day rings, a day off does not, and of the rest Saturday and Sunday are
 * skipped, with or without a class (iOS NativeRoutineAlarms.rings). `kind` is the date's
 * adjustment in the timetable: off, swap or ''.
 */
export function alarmRingsOn(date: string, kind: string, holidays: boolean): boolean {
  if (holidays || kind === 'swap') return true;
  if (kind === 'off') return false;
  const weekday = new Date(Date.UTC(Number(date.substring(0, 4)), Number(date.substring(5, 7)) - 1, Number(date.substring(8, 10)))).getUTCDay();
  return weekday !== 0 && weekday !== 6;
}
export const ALARM_DAYS: number = 7;

/** One day's classes as clock minutes, in order. */
export interface AlarmMeeting {
  start: number;
  end: number;
  name: string;
}

export interface ClassAlarm {
  // morning | nap
  kind: string;
  date: string;
  // Epoch milliseconds, in the timetable's time zone (UTC+8).
  at: number;
  title: string;
}

function clockMinutes(value: string): number {
  const match = /^(\d{1,2}):(\d{2})/.exec(value ?? '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : -1;
}

function clockText(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** The epoch time of `minute` on `date` in Beijing time. */
export function alarmMoment(date: string, minute: number): number {
  return Date.UTC(Number(date.substring(0, 4)), Number(date.substring(5, 7)) - 1, Number(date.substring(8, 10)), 0, minute) - 8 * 3600000;
}

/**
 * The alarms the timetable calls for, from `now` to seven days ahead. `morning` and `nap` are the
 * leads in minutes, 0 for off. An afternoon class that follows on from a morning one without a
 * break of half an hour gets no alarm of its own.
 */
export function planClassAlarms(meetings: (date: string) => AlarmMeeting[], today: string, morning: number, nap: number,
  now: number, options?: ClassAlarmOptions): ClassAlarm[] {
  const result: ClassAlarm[] = [];
  if (!morning && !nap) return result;
  const push = (kind: string, date: string, minute: number, title: string): void => {
    if (minute < 0) return;
    const at = alarmMoment(date, minute);
    if (at > now) result.push({ kind, date, at, title });
  };
  // A set time of day never rings in the middle of a class.
  const free = (minute: number, list: AlarmMeeting[]): boolean =>
    minute >= 0 && !list.some((item: AlarmMeeting) => item.start <= minute && minute < item.end);
  for (let offset = 0; offset < ALARM_DAYS; offset += 1) {
    const date = new Date(Date.UTC(Number(today.substring(0, 4)), Number(today.substring(5, 7)) - 1, Number(today.substring(8, 10)) + offset))
      .toISOString().substring(0, 10);
    if (options && !options.rings(date)) continue;
    const list = meetings(date).slice().sort((left: AlarmMeeting, right: AlarmMeeting) => left.start - right.start);
    if (!list.length && !options) continue;
    const first = list.length ? list[0] : undefined;
    if (morning > 0) {
      if (first && first.start < MORNING_ENDS) {
        push('morning', date, first.start - morning, `早课：${clockText(first.start)}「${first.name}」`);
      } else if (options && free(options.morningFree, list)) {
        push('morning', date, options.morningFree, '早安，该起床了');
      }
    }
    // Without the options (older callers) an evening class still counts as the afternoon's.
    const afternoon = list.find((item: AlarmMeeting) => item.start >= MORNING_ENDS && (!options || item.start < AFTERNOON_ENDS));
    if (nap > 0) {
      if (afternoon) {
        if (!list.some((item: AlarmMeeting) => item.start < MORNING_ENDS && item.end > afternoon.start - 30)) {
          push('nap', date, afternoon.start - nap, `午休结束：${clockText(afternoon.start)}「${afternoon.name}」`);
        }
      } else if (options && free(options.napFree, list)) {
        push('nap', date, options.napFree, '午休结束，该醒啦');
      }
    }
  }
  return result;
}

/** 「8:30」 on the 没课 picker. */
export function alarmClockText(minutes: number): string { return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`; }

/** The meetings of a date from a store holding the whole term. */
export function alarmMeetings(store: NativeScheduleStore, date: string): AlarmMeeting[] {
  const list: AlarmMeeting[] = [];
  store.blocksOnDate(date).forEach((block: NativeCourseBlock) => {
    const start = clockMinutes(store.blockStart(block));
    const end = clockMinutes(store.blockEnd(block));
    if (start >= 0 && end > start) list.push({ start, end, name: block.course.name });
  });
  return list;
}

/** "45 分钟", "1 小时 30 分". */
/** The lead on a segment of the 上课闹钟 picker: 「30分」「1小时」「1.5小时」, one line at a fifth of a phone's width. */
export function alarmSegmentText(minutes: number): string {
  if (minutes < 60) return `${minutes}分`;
  return `${Math.round(minutes / 6) / 10}小时`;
}

export function alarmLeadText(minutes: number): string {
  if (minutes < 60) return `${minutes} 分钟`;
  return minutes % 60 === 0 ? `${minutes / 60} 小时` : `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分`;
}
