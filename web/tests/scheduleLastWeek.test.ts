import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { isLastStateFromToday, readStoredLastState, writeStoredLastState } from "../src/views/schedule/cache";
import { findCurrentWeekView, todayKey } from "../src/views/schedule/calendar";
import type { CalendarResult } from "../src/views/schedule/types";

function days(monday: string) {
  return Array.from({ length: 7 }, (_, index) => new Date(Date.parse(`${monday}T00:00:00Z`) + index * 86_400_000).toISOString().slice(0, 10));
}

function calendar(currentSemester: string, weeks: Array<[number, string]>): CalendarResult {
  return {
    currentSemester,
    semesterStart: "",
    semesterEnd: "",
    currentWeek: 14,
    weeks: weeks.map(([week, monday]) => ({ week, days: days(monday) })),
  } as CalendarResult;
}

const autumn = calendar("2026-2027-1", [[14, "2026-11-30"], [17, "2026-12-21"]]);
const spring = calendar("2025-2026-2", [[4, "2026-03-23"]]);

test("finds this week by date and ignores calendars that do not contain today", () => {
  assert.deepEqual(findCurrentWeekView([null, spring, autumn], "2026-12-23"), { semester: "2026-2027-1", week: "17" });
  assert.equal(findCurrentWeekView([spring, autumn], "2027-02-10"), null);
});

test("the last viewed week only counts on the day it was saved", () => {
  const stored = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => { stored.set(key, value); },
  };
  try {
    writeStoredLastState("k", { semester: "2026-2027-1", week: "14", activeDay: 3, viewMode: "week" });
    const state = readStoredLastState("k")!;
    assert.equal(state.week, "14");
    assert.equal(isLastStateFromToday(state), true);
    assert.equal(isLastStateFromToday({ ...state, day: "2026-01-01" }, todayKey()), false);
    // 改版前保存的记录没有日期。
    assert.equal(isLastStateFromToday({ semester: "", week: "14", activeDay: 3 }), false);
  } finally {
    delete (globalThis as any).localStorage;
  }
});

function offlineSummary(state: object, now: string) {
  const source = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
  const start = source.indexOf("(() => {", source.indexOf('id="schedule-list"'));
  const script = source.slice(start, source.indexOf("</script>", start));
  const scope = "browser-session:undergraduate";
  const scheduleKey = `cpu-schedule-cache-v3:${scope}:2026-2027-1:all`;
  const entries = new Map<string, string>([
    [`cpu-schedule-last-cache-key-v1:${scope}`, scheduleKey],
    [scheduleKey, JSON.stringify({ savedAt: 1, data: { currentSemester: "2026-2027-1", currentWeek: "14", cells: [] } })],
    [`cpu-schedule-calendar-v2:${scope}:2026-2027-1`, JSON.stringify({ savedAt: 1, data: autumn })],
    [`cpu-schedule-last-state-v1:${scope}`, JSON.stringify(state)],
  ]);
  const elements: Record<string, any> = {};
  runInNewContext(script, {
    Date: class extends Date {
      constructor(...args: any[]) { super(...(args.length ? args : [now]) as [string]); }
      static now() { return Date.parse(now); }
    },
    document: { getElementById: (id: string) => (elements[id] ??= {}) },
    localStorage: {
      get length() { return entries.size; },
      key: (index: number) => [...entries.keys()][index],
      getItem: (key: string) => entries.get(key) ?? null,
    },
  });
  return String(elements.summary.textContent);
}

test("the offline page also returns to this week the next day", () => {
  const state = { semester: "2026-2027-1", week: "14", day: "2026-12-23" };
  assert.match(offlineSummary(state, "2026-12-23T12:00:00+08:00"), /第 14 周/u);
  assert.match(offlineSummary({ ...state, day: "2026-12-22" }, "2026-12-23T00:30:00+08:00"), /第 17 周/u);
  assert.match(offlineSummary({ ...state, day: "2026-12-22" }, "2027-02-10T12:00:00+08:00"), /第 14 周/u);
});
