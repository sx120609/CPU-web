/**
 * 定时任务的时间计算。时间一律按北京时间（UTC+8，不实行夏令时）。
 */

export type ScheduleKind = "daily" | "weekly";

export interface ScheduleRule {
  kind: ScheduleKind;
  /** HH:mm，北京时间。 */
  timeOfDay: string;
  /** 每周哪几天：1 = 周一 … 7 = 周日。daily 时不看。 */
  weekdays: number[];
}

const BEIJING_OFFSET_MS = 8 * 60 * 60_000;
const WEEKDAY_NAMES = ["", "一", "二", "三", "四", "五", "六", "日"];

export function parseScheduleWeekdays(raw: string | number[]): number[] {
  const list = Array.isArray(raw) ? raw : String(raw || "").split(",");
  return [...new Set(list.map((item) => Number(item)).filter((day) => Number.isInteger(day) && day >= 1 && day <= 7))].sort((a, b) => a - b);
}

export function isScheduleTime(value: string) {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(value);
}

/** after 之后（不含）第一次该跑的时刻。 */
export function nextScheduleRun(rule: ScheduleRule, after: Date): Date {
  const [hour, minute] = isScheduleTime(rule.timeOfDay) ? rule.timeOfDay.split(":").map(Number) : [8, 0];
  const weekdays = rule.kind === "weekly" ? parseScheduleWeekdays(rule.weekdays) : [];
  const local = new Date(after.getTime() + BEIJING_OFFSET_MS);
  for (let offset = 0; offset <= 7; offset += 1) {
    const dayStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + offset);
    const candidate = new Date(dayStart + hour * 3_600_000 + minute * 60_000 - BEIJING_OFFSET_MS);
    if (candidate.getTime() <= after.getTime()) continue;
    const weekday = new Date(dayStart).getUTCDay() || 7;
    if (!weekdays.length || weekdays.includes(weekday)) return candidate;
  }
  // 走不到这里：八天里一定有符合的一天
  return new Date(after.getTime() + 86_400_000);
}

export function describeSchedule(rule: ScheduleRule) {
  const weekdays = rule.kind === "weekly" ? parseScheduleWeekdays(rule.weekdays) : [];
  if (!weekdays.length || weekdays.length === 7) return `每天 ${rule.timeOfDay}`;
  if (weekdays.join(",") === "1,2,3,4,5") return `工作日 ${rule.timeOfDay}`;
  return `每周${weekdays.map((day) => WEEKDAY_NAMES[day]).join("、")} ${rule.timeOfDay}`;
}
