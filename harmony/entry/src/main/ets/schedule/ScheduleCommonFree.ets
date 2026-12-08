import { NativeCalendarWeek, NativeCourseBlock, NativeScheduleStore } from './NativeScheduleStore';

// 找共同空闲 (iOS ScheduleCommonFree): the times on each day when nobody of the chosen timetables has
// a class. Each timetable keeps its own bells and calendar (days off, make-up days, single meetings
// moved or cancelled), so people at different schools compare by clock time.

export interface CommonFreeWindow {
  date: string;
  // Minutes since midnight.
  start: number;
  end: number;
}

export interface CommonFreeDay {
  date: string;
  windows: CommonFreeWindow[];
  // Everybody's classes as [start, end] minute ranges, merged, for the bar that draws the day.
  busy: number[][];
}

/** 上午, 下午 and 晚上, which can be combined; the evening runs to 22:30, when the last class is long over. */
export const COMMON_FREE_PERIODS: string[] = ['morning', 'afternoon', 'evening'];

export function commonFreePeriodTitle(period: string): string {
  return period === 'morning' ? '上午' : period === 'afternoon' ? '下午' : '晚上';
}

export function commonFreePeriodRange(period: string): number[] {
  if (period === 'morning') return [8 * 60, 12 * 60];
  if (period === 'afternoon') return [12 * 60, 18 * 60];
  return [18 * 60, 22 * 60 + 30];
}

/** The chosen parts of the day in order, those that touch joined into one span (上午 + 下午 is 08:00–18:00). */
export function commonFreeSpans(periods: string[]): number[][] {
  return commonFreeMerge(COMMON_FREE_PERIODS.filter((period: string) => periods.includes(period))
    .map((period: string) => commonFreePeriodRange(period)));
}

function clockMinutes(value: string): number {
  const match = /^(\d{1,2}):(\d{2})/.exec(value ?? '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : -1;
}

/** Overlapping or touching ranges joined, in order. */
export function commonFreeMerge(ranges: number[][]): number[][] {
  const merged: number[][] = [];
  ranges.slice().sort((left: number[], right: number[]) => left[0] - right[0]).forEach((range: number[]) => {
    const last = merged.length ? merged[merged.length - 1] : undefined;
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([range[0], range[1]]);
  });
  return merged;
}

/** Every date of a term's calendar, in order. */
export function commonFreeTermDates(weeks: NativeCalendarWeek[]): string[] {
  const dates: string[] = [];
  weeks.forEach((week: NativeCalendarWeek) => (week.days ?? []).forEach((date: string) => {
    if (date.length === 10 && !dates.includes(date)) dates.push(date);
  }));
  return dates.sort();
}

/** One timetable's classes on a date as minute ranges, read with its own bells. */
export function commonFreeBusy(store: NativeScheduleStore, date: string): number[][] {
  const ranges: number[][] = [];
  store.blocksOnDate(date).forEach((block: NativeCourseBlock) => {
    const start = clockMinutes(store.blockStart(block));
    const end = clockMinutes(store.blockEnd(block));
    if (start >= 0 && end > start) ranges.push([start, end]);
  });
  return ranges;
}

/**
 * The days from `from` to `to` (both included) that every timetable's term covers, with the windows
 * of at least `minimum` minutes inside each of `spans` ([start, end] minutes; spans that touch count
 * as one, so a window is not cut at 12:00 or 18:00). Days before `today` are left out; on `today`
 * nothing before `nowMinute`, rounded up to the quarter hour, counts.
 */
export function commonFreeDays(terms: string[][], busy: (date: string) => number[][], from: string, to: string,
  spans: number[][], minimum: number, today: string, nowMinute: number): CommonFreeDay[] {
  const parts = commonFreeMerge(spans.filter((span: number[]) => span.length === 2 && span[0] < span[1]));
  if (!terms.length || from > to || !parts.length || minimum <= 0) return [];
  let first = from;
  let last = to;
  for (const dates of terms) {
    if (!dates.length) return [];
    if (dates[0] > first) first = dates[0];
    if (dates[dates.length - 1] < last) last = dates[dates.length - 1];
  }
  if (first > last) return [];
  const result: CommonFreeDay[] = [];
  let date = first;
  let guard = 0;
  while (date <= last && guard < 366) {
    guard += 1;
    if (date >= today) {
      const merged = commonFreeMerge(busy(date));
      const windows: CommonFreeWindow[] = [];
      parts.forEach((span: number[]) => {
        let cursor = span[0];
        const latest = span[1];
        if (date === today) cursor = Math.max(cursor, Math.ceil(nowMinute / 15) * 15);
        merged.forEach((range: number[]) => {
          if (range[1] <= cursor || range[0] >= latest) return;
          if (range[0] - cursor >= minimum) windows.push({ date, start: cursor, end: range[0] });
          cursor = Math.max(cursor, range[1]);
        });
        if (latest - cursor >= minimum) windows.push({ date, start: cursor, end: latest });
      });
      result.push({ date, windows, busy: merged });
    }
    date = new Date(Date.UTC(Number(date.substring(0, 4)), Number(date.substring(5, 7)) - 1, Number(date.substring(8, 10)) + 1))
      .toISOString().substring(0, 10);
  }
  return result;
}

/** "1 小时 45 分钟". */
export function commonFreeDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} 分钟`;
  return rest === 0 ? `${hours} 小时` : `${hours} 小时 ${rest} 分钟`;
}

export function commonFreeClock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}
