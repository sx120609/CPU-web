import {
  courseEditKey,
  courseWeeksOverlap,
  scheduleCourseEditLabel,
  type ScheduleEditState,
} from "@/utils/scheduleEdits";
import { editedScheduleCells } from "@/utils/buildingBells";
import { courseMatchesWeek } from "@/utils/scheduleWeeks";
import {
  buildGraduateFallbackCalendar,
  calendarWeekForNumber,
  normalizeCalendarWeekDays,
  shortDate,
  todayKey,
} from "./calendar";
import { classroomOnly } from "./nowIndicator";
import { mergeContinuousCourseBlocks, normalizeSlotRange, normalizeSlotRangeForTablePosition } from "./slots";
import type {
  CalendarResult,
  FlatCourse,
  ScheduleCourse,
  ScheduleCell,
  SchedulePageModel,
  ScheduleResult,
  WeekCourseBlock,
} from "./types";

export interface ScheduleViewModelContext {
  calendar: () => CalendarResult | null;
  parsed: () => ScheduleResult | null;
  weeks: () => Array<{ value: string | number }>;
  scheduleEdits: () => ScheduleEditState;
  activeDay: () => number;
  currentWeekValue: () => string;
  scheduleForWeek: (weekValue: string | number) => ScheduleResult | null;
  allKnownScheduleSources: () => ScheduleResult[];
}

export function createScheduleViewModelHelpers(context: ScheduleViewModelContext) {
  function weekInfoFor(value: string | number) {
    const primary = context.calendar();
    const fallback = buildGraduateFallbackCalendar(context.parsed());
    const target = Number(value || primary?.currentWeek || fallback?.currentWeek || context.parsed()?.currentWeek || 0);
    if (!Number.isFinite(target) || target <= 0) return null;
    return calendarWeekForNumber(primary, target)
      ?? calendarWeekForNumber(fallback, target)
      ?? null;
  }

  function weekRangeFor(value: string | number) {
    const w = weekInfoFor(value);
    if (!w || w.days.length < 7) return "";
    const dates = normalizeCalendarWeekDays(w.days);
    const monday = dates[0];
    const sunday = dates[6];
    return `${shortDate(monday)} - ${shortDate(sunday)}`;
  }

  function dayTabsForWeek(value: string | number) {
    const labels = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
    const dates = normalizeCalendarWeekDays(weekInfoFor(value)?.days ?? []);
    const today = todayKey();
    return labels.map((label, i) => ({
      day: i + 1,
      label,
      date: shortDate(dates[i] ?? ""),
      isToday: dates[i] === today,
    }));
  }

  function cellsForWeek(wk: number, source: ScheduleResult | null = context.parsed()) {
    const calendar = context.calendar();
    const week = calendarWeekForNumber(calendar, wk);
    const adjustments = calendar?.adjustments ?? [];
    const sourceCandidates = [source, ...context.allKnownScheduleSources()]
      .filter((item, index, items): item is ScheduleResult => Boolean(item) && items.indexOf(item) === index);
    const editedSources = sourceCandidates.map((item) => editedScheduleCells(item, context.scheduleEdits(), calendar));
    const courseCells = (sourceWeek: number, sourceDay: number) => {
      for (const edited of editedSources) {
        const cells = edited
          .filter((cell) => cell.day === sourceDay)
          .map((cell) => ({
            ...cell,
            courses: sourceWeek ? cell.courses.filter((course) => courseMatchesWeek(course, sourceWeek)) : cell.courses,
          }))
          .filter((cell) => cell.courses.length);
        if (cells.length) return cells;
      }
      return [];
    };

    // 调休按真实日期覆盖，而不是把课程永久挪到周六/周日。swap 允许跨周，
    // 因此先从来源日期解析教学周，再把来源课程放回目标日期。
    if (wk > 0 && week?.days?.length === 7 && adjustments.some((item) => item.kind === "swap")) {
      const result: ScheduleCell[] = [];
      for (let day = 1; day <= 7; day += 1) {
        const date = normalizeCalendarWeekDays(week.days)[day - 1] || "";
        const adjustment = date ? adjustments.find((item) => item.date === date) : undefined;
        if (adjustment?.kind === "off") continue;
        let sourceWeek = wk;
        let sourceDay = day;
        if (adjustment?.kind === "swap" && adjustment.source) {
          const sourceDate = adjustment.source;
          const sourceIndex = calendar?.weeks.find((candidate) => candidate.days.includes(sourceDate));
          if (!sourceIndex) continue;
          sourceWeek = sourceIndex.week;
          sourceDay = normalizeCalendarWeekDays(sourceIndex.days).indexOf(sourceDate) + 1;
        }
        for (const cell of courseCells(sourceWeek, sourceDay)) {
          result.push({ ...cell, day });
        }
      }
      return result.filter((cell) => cell.courses.length);
    }
    const edited = editedSources[0] ?? editedScheduleCells(source, context.scheduleEdits(), calendar);
    const dates = normalizeCalendarWeekDays(week?.days ?? []);
    const offDays = new Set(adjustments.filter((item) => item.kind === "off").map((item) => item.date));
    return edited
      .filter((cell) => !offDays.has(dates[cell.day - 1]))
      .map((cell) => ({ ...cell, courses: wk ? cell.courses.filter((course) => courseMatchesWeek(course, wk)) : cell.courses }))
      .filter((cell) => cell.courses.length);
  }

  function dayCoursesFor(wk: number, day: number, source: ScheduleResult | null = context.parsed()) {
    const list: FlatCourse[] = [];
    for (const cell of cellsForWeek(wk, source)) {
      if (cell.day !== day) continue;
      cell.courses.forEach((course, index) => list.push({ bigSlot: cell.bigSlot, index, course }));
    }
    return list.sort((a, b) => a.bigSlot - b.bigSlot);
  }

  function weekCourseBlocksFor(wk: number, source: ScheduleResult | null = context.parsed()) {
    const byCourse = new Map<string, WeekCourseBlock[]>();
    for (const cell of cellsForWeek(wk, source)) {
      cell.courses.forEach((course, index) => {
        const range = normalizeSlotRangeForTablePosition(cell.bigSlot, course);
        const key = [
          cell.day,
          course.customId ?? "",
          normalizeScheduleKeyPart(course.name),
          normalizeScheduleKeyPart(course.teacher),
          normalizeScheduleKeyPart(course.location),
          normalizeScheduleKeyPart(course.weeks),
        ].join("|");
        const list = byCourse.get(key) ?? [];
        list.push({ day: cell.day, bigSlot: cell.bigSlot, startSlot: range.start, endSlot: range.end, index, course });
        byCourse.set(key, list);
      });
    }
    const blocks: WeekCourseBlock[] = [];
    for (const list of byCourse.values()) {
      for (const block of mergeContinuousCourseBlocks(list)) blocks.push(block);
    }
    return blocks.sort((a, b) => a.startSlot - b.startSlot || a.day - b.day || a.index - b.index);
  }

  function dayCourseBlocksFor(wk: number, day: number, source: ScheduleResult | null = context.parsed()) {
    return weekCourseBlocksFor(wk, source).filter((block) => block.day === day);
  }

  function weekPageModel(delta: number): SchedulePageModel {
    const weekValue = delta === 0 ? context.currentWeekValue() : nextWeekValueFrom(context.currentWeekValue(), delta) || context.currentWeekValue();
    const weekNo = Number(weekValue || 0);
    const source = context.scheduleForWeek(weekValue);
    const blocks = weekCourseBlocksFor(weekNo, source);
    return {
      delta,
      key: `week-${delta}`,
      weekValue,
      day: context.activeDay(),
      title: "整周",
      dayTabs: dayTabsForWeek(weekValue),
      courseCount: blocks.length,
      dayCourseBlocks: dayCourseBlocksFor(weekNo, context.activeDay(), source),
      weekCourseBlocks: blocks,
    };
  }

  function dayPageModel(delta: number): SchedulePageModel {
    const target = dayTarget(delta);
    const weekNo = Number(target.weekValue || 0);
    const source = context.scheduleForWeek(target.weekValue);
    const blocks = dayCourseBlocksFor(weekNo, target.day, source);
    const tabs = dayTabsForWeek(target.weekValue);
    return {
      delta,
      key: `day-${delta}`,
      weekValue: target.weekValue,
      day: target.day,
      title: tabs.find((d) => d.day === target.day)?.label ?? "今日",
      courseCount: blocks.length,
      dayCourseBlocks: blocks,
      weekCourseBlocks: weekCourseBlocksFor(weekNo, source),
      dayTabs: tabs,
    };
  }

  function dayTarget(delta: number) {
    if (delta === 0) return { weekValue: context.currentWeekValue(), day: context.activeDay() };
    if (delta < 0) {
      if (context.activeDay() > 1) return { weekValue: context.currentWeekValue(), day: context.activeDay() - 1 };
      return { weekValue: nextWeekValueFrom(context.currentWeekValue(), -1) || context.currentWeekValue(), day: 7 };
    }
    if (context.activeDay() < 7) return { weekValue: context.currentWeekValue(), day: context.activeDay() + 1 };
    return { weekValue: nextWeekValueFrom(context.currentWeekValue(), 1) || context.currentWeekValue(), day: 1 };
  }

  function nextWeekValueFrom(current: string, delta: number) {
    const values = context.weeks().map((w) => String(w.value)).filter(Boolean);
    const index = values.indexOf(current);
    if (index >= 0) return values[index + delta] || "";
    const next = Number(current) + delta;
    if (!Number.isFinite(next) || next < 1) return "";
    if (context.calendar()?.weeks.length && next > context.calendar()!.weeks.length) return "";
    return String(next);
  }

  function courseFamilySourceKeys(
    day: number,
    bigSlot: number,
    course: ScheduleCourse,
    options: { overlappingWeeksOnly?: boolean } = {},
  ) {
    const targetFamilyKey = buildCourseFamilyKey(day, bigSlot, course);
    const keys = new Set<string>();
    for (const source of context.allKnownScheduleSources()) {
      for (const cell of source.cells ?? []) {
        for (const sourceCourse of cell.courses ?? []) {
          if (buildCourseFamilyKey(cell.day, cell.bigSlot, sourceCourse) !== targetFamilyKey) continue;
          if (options.overlappingWeeksOnly && !courseWeeksOverlap(sourceCourse, course)) continue;
          keys.add(courseEditKey(cell.day, cell.bigSlot, sourceCourse));
        }
      }
    }
    return keys;
  }

  return {
    weekInfoFor,
    weekRangeFor,
    dayTabsForWeek,
    cellsForWeek,
    dayCoursesFor,
    weekCourseBlocksFor,
    dayCourseBlocksFor,
    weekPageModel,
    dayPageModel,
    dayTarget,
    nextWeekValueFrom,
    courseTitle,
    courseFamilyKey: buildCourseFamilyKey,
    courseFamilySourceKeys,
    dayLabel,
  };
}

export function courseTitle(course: ScheduleCourse) {
  return [
    course.name,
    scheduleCourseEditLabel(course),
    course.teacher ? `教师：${course.teacher}` : "",
    course.location ? `地点：${classroomOnly(course.location)}` : "",
    course.weeks,
    course.slotNote,
  ].filter(Boolean).join("\n");
}

export function buildCourseFamilyKey(day: number, bigSlot: number, course: ScheduleCourse) {
  const range = normalizeSlotRange(bigSlot, course);
  return [
    "jwxt-family",
    day,
    range.start,
    range.end,
    normalizeScheduleKeyPart(course.name),
    normalizeScheduleKeyPart(course.teacher),
    normalizeScheduleKeyPart(course.location),
  ].join("|");
}

export function dayLabel(day: number) {
  return ["周一", "周二", "周三", "周四", "周五", "周六", "周日"][day - 1] ?? `周${day}`;
}

function normalizeScheduleKeyPart(value?: string) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}
