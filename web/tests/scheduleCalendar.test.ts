import assert from "node:assert/strict";
import test from "node:test";
import { extendCalendarWeeks, resolveScheduleCurrentWeek } from "../src/views/schedule/calendar";
import { compactSemesterLabel } from "../src/views/schedule/semesterDisplay";
import type { CalendarResult, ScheduleResult } from "../src/views/schedule/types";

test("short semester labels show the correct year on either side of winter break", () => {
  assert.equal(compactSemesterLabel("2026-2027-1"), "2026秋");
  assert.equal(compactSemesterLabel("2026-2027 第二学期"), "2027春");
  assert.equal(compactSemesterLabel("2026-2027学年一学期"), "2026秋");
  assert.equal(compactSemesterLabel("2026-2027学年暑期"), "2026-2027学年暑期");
  assert.equal(compactSemesterLabel("实践学期"), "实践学期");
});

function schedule(selectedWeek = "2"): ScheduleResult {
  return {
    currentSemester: "2026-2027-1",
    currentWeek: selectedWeek,
    semesters: [{ value: "2026-2027-1", label: "2026-2027-1", current: true }],
    weeks: Array.from({ length: 20 }, (_, index) => ({
      value: String(index + 1),
      label: `第 ${index + 1} 周`,
      current: String(index + 1) === selectedWeek,
    })),
    cells: [],
  };
}

test("finds today from the semester fallback when the school calendar is empty", () => {
  const emptyCalendar: CalendarResult = {
    currentSemester: "",
    semesterStart: "",
    semesterEnd: "",
    weeks: [],
    currentWeek: 0,
  };

  assert.equal(resolveScheduleCurrentWeek(emptyCalendar, schedule("2"), "2026-09-06"), 1);
});

test("prefers a dated school-calendar match over the inferred semester calendar", () => {
  const schoolCalendar: CalendarResult = {
    currentSemester: "2026-2027-1",
    semesterStart: "2026-08-17",
    semesterEnd: "2027-01-17",
    currentWeek: 4,
    weeks: [{
      week: 4,
      monday: "2026-09-07",
      sunday: "2026-09-13",
      days: [
        "2026-09-07",
        "2026-09-08",
        "2026-09-09",
        "2026-09-10",
        "2026-09-11",
        "2026-09-12",
        "2026-09-13",
      ],
    }],
  };

  assert.equal(resolveScheduleCurrentWeek(schoolCalendar, schedule("2"), "2026-09-10"), 4);
});

test("weeks past the end of the school calendar get dates following on from the last week", () => {
  const week = (number: number, monday: string): CalendarResult["weeks"][number] => {
    const start = new Date(`${monday}T00:00:00Z`);
    const days = Array.from({ length: 7 }, (_, offset) => new Date(start.getTime() + offset * 86_400_000).toISOString().slice(0, 10));
    return { week: number, days, monday: days[0], sunday: days[6] };
  };
  const source = {
    currentWeek: 15,
    semesterStart: "2026-08-31",
    semesterEnd: "2027-01-03",
    weeks: [week(17, "2026-12-21"), week(18, "2026-12-28")],
  } as CalendarResult;
  const extended = extendCalendarWeeks(source, 20)!;
  const byNumber = new Map(extended.weeks.map((item) => [item.week, item]));
  assert.deepEqual(byNumber.get(19)?.days, week(19, "2027-01-04").days);
  assert.equal(byNumber.get(20)?.sunday, "2027-01-17");
  // Earlier missing weeks are filled too, and the known weeks and the rest of the calendar are untouched.
  assert.equal(byNumber.get(1)?.monday, "2026-08-31");
  assert.deepEqual(extended.weeks.map((item) => item.week), Array.from({ length: 20 }, (_, index) => index + 1));
  assert.equal(byNumber.get(18), source.weeks[1]);
  assert.equal(extended.currentWeek, 15);
  assert.equal(extended.semesterEnd, "2027-01-03");
  assert.equal(extendCalendarWeeks(extended, 20), extended);
  assert.equal(extendCalendarWeeks(null, 20), null);
});
