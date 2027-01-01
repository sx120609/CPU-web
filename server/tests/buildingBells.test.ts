import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { buildingBellsFor, semesterOrder } from "../src/schools/buildingBells";
import { cpuSchool } from "../src/schools/cpu";
import { completeSchoolPeriods } from "../src/schools/periods";
import { courseWithBuildingBells, editedScheduleCells, withBuildingBells, withoutBuildingBells } from "../src/shared/buildingBells";
import { courseEditKey, normalizeScheduleEditsState, type EditableScheduleCourse } from "../src/shared/scheduleEdits";
import { prepareScheduleCells } from "../src/services/personalAgent/scheduleTools";
import { needsSchoolWideBells } from "../src/utils/loginClient";

process.env.REDIS_ENABLED = "false";
process.env.DATABASE_URL = "";

const base = completeSchoolPeriods(undefined, cpuSchool.defaultPeriods);
const tables = buildingBellsFor(cpuSchool, "2026-2027-2", base);
const course = (startSlot: number, endSlot: number, location?: string, more: Partial<EditableScheduleCourse> = {}): EditableScheduleCourse => ({
  name: "药物化学", weeks: "1-16周", weekList: [], startSlot, endSlot, location, ...more,
});
const times = (item: EditableScheduleCourse) => [item.customStartTime, item.customEndTime];
const at = (startSlot: number, endSlot: number, location?: string) =>
  times(courseWithBuildingBells(Math.ceil(startSlot / 2), course(startSlot, endSlot, location), tables));

test("the rule starts in the second semester of 2026-2027, for both academic systems' semester names", () => {
  assert.equal(semesterOrder("2026-2027-2"), 20262);
  assert.equal(semesterOrder("2026-2027学年二学期"), 20262);
  assert.equal(semesterOrder("2026-2027学年第一学期"), 20261);
  assert.equal(semesterOrder("本学期"), 0);
  for (const semester of ["2026-2027-1", "2026-2027学年一学期", "2025-2026-2", "", undefined]) {
    assert.deepEqual(buildingBellsFor(cpuSchool, semester, base), []);
  }
  for (const semester of ["2026-2027-2", "2026-2027学年二学期", "2027-2028-1"]) {
    assert.equal(buildingBellsFor(cpuSchool, semester, base).length, 1);
  }
  assert.deepEqual(buildingBellsFor({}, "2026-2027-2", base), []);
});

test("only teaching buildings A, B and C move", () => {
  for (const room of [
    "B211", "b211", "教学楼A101", "教学楼 B305", "江宁校区教学楼(C204)", "江宁校区教学楼（C204）",
    "江宁校区教学楼A区201", "江宁 C101", "Ｂ２１１", "求知楼A101", "C楼", "A-101",
  ]) assert.deepEqual(at(3, 4, room), ["10:00", "11:40"], room);
  for (const room of [
    undefined, "", "D109", "E204", "教学楼D201", "江宁校区教学楼(E204)", "江宁校区教学楼D区201", "求新楼101", "求同楼101",
    "B4-503", "B11-209", "B2111", "江宁 A1", "实训楼 101", "实验楼(B201)", "药学楼 101", "体育馆", "玄武门校区A101",
  ]) assert.deepEqual(at(3, 4, room), [undefined, undefined], String(room));
});

test("a class starts and ends with the bells of its own first and last periods", () => {
  assert.deepEqual(at(3, 3, "B211"), ["10:00", "10:45"]);
  assert.deepEqual(at(4, 4, "B211"), ["10:55", "11:40"]);
  assert.deepEqual(at(1, 4, "B211"), ["08:00", "11:40"]);
  assert.deepEqual(at(2, 3, "B211"), ["08:55", "10:45"]);
  assert.deepEqual(at(3, 5, "B211"), ["10:00", base[4].end]);
  assert.deepEqual(at(1, 2, "B211"), [undefined, undefined]);
  assert.deepEqual(at(5, 8, "B211"), [undefined, undefined]);
  // Both ends are on the school-wide bells, so the outline of the class does not change.
  assert.deepEqual(at(2, 5, "B211"), [undefined, undefined]);
  assert.deepEqual(courseWithBuildingBells(2, course(3, 4, "B211"), tables).bells, [
    { id: 3, start: "10:00", end: "10:45" }, { id: 4, start: "10:55", end: "11:40" },
  ]);
  // No explicit periods: the big slot decides.
  const bare = courseWithBuildingBells(2, course(3, 4, "B211", { startSlot: undefined, endSlot: undefined }), tables);
  assert.deepEqual(times(bare), ["10:00", "11:40"]);
});

test("moving a class to another building recomputes its time, typed times are left alone", () => {
  const moved = { ...courseWithBuildingBells(2, course(3, 4, "B211"), tables), location: "D109" };
  assert.deepEqual(courseWithBuildingBells(2, moved, tables), course(3, 4, "D109"));
  const typed = course(3, 4, "B211", { customStartTime: "10:10", customEndTime: "11:30" });
  assert.deepEqual(courseWithBuildingBells(2, typed, tables), typed);

  // Installed Android and HarmonyOS editors save the computed time of an official class as a typed one.
  const saved = { customId: "c", sourceKey: "1|2|x", customStartTime: "10:00", customEndTime: "11:40" };
  assert.deepEqual(times(courseWithBuildingBells(2, course(3, 4, "D109", saved), tables)), [undefined, undefined]);
  assert.deepEqual(times(courseWithBuildingBells(2, course(3, 4, "B211", saved), tables)), ["10:00", "11:40"]);
  // A course of one's own at exactly that time is really at that time.
  const own = course(3, 4, "图书馆", { ...saved, sourceKey: undefined });
  assert.deepEqual(courseWithBuildingBells(2, own, tables), own);

  const schedule = { cells: withBuildingBells([{ day: 1, bigSlot: 2, courses: [course(3, 4, "B211")] }], tables), buildingBells: tables };
  const key = courseEditKey(1, 2, schedule.cells[0].courses[0]);
  // The computed time is not part of the identity, so edits saved before the change still find the class.
  assert.equal(key, courseEditKey(1, 2, course(3, 4, "B211")));
  const edits = normalizeScheduleEditsState({
    hidden: [key],
    custom: [
      { id: "a", sourceKey: key, day: 1, bigSlot: 2, course: course(3, 4, "E204") },
      { id: "b", day: 2, bigSlot: 2, course: course(3, 4, "A101") },
    ],
  });
  const edited = editedScheduleCells(schedule, edits).flatMap((cell) => cell.courses);
  assert.deepEqual(edited.map((item) => [item.location, ...times(item)]), [
    ["E204", undefined, undefined], ["A101", "10:00", "11:40"],
  ]);
  // The calendar's rules stand in only for the same semester.
  const plain = { currentSemester: "2026-2027-2", cells: [{ day: 1, bigSlot: 2, courses: [course(3, 4, "B211")] }] };
  const none = normalizeScheduleEditsState(null);
  const fallback = (currentSemester: string) => times(editedScheduleCells(plain, none, { currentSemester, buildingBells: tables })[0].courses[0]);
  assert.deepEqual(fallback("2026-2027-2"), ["10:00", "11:40"]);
  assert.deepEqual(fallback("2026-2027-1"), [undefined, undefined]);
});

test("the assistant uses the new room's bells for a single moved meeting", () => {
  const cells = [{ day: 1, bigSlot: 2, courses: [course(3, 4, "D109", { weekList: [1, 2, 3], weeks: "1-3周" })] }];
  const weeks = [1, 2, 3].map((week) => ({ week, monday: `2027-03-${String(week * 7 - 6).padStart(2, "0")}` }));
  const prepared = prepareScheduleCells(cells, normalizeScheduleEditsState({
    hidden: [], custom: [],
    occurrences: [{ key: courseEditKey(1, 2, cells[0].courses[0]), date: "2027-03-08", toDate: "2027-03-09", startSlot: 3, endSlot: 4, location: "C204" }],
  }), weeks, tables);
  const byRoom = prepared.flatMap((cell) => cell.courses.map((item) => [cell.day, item.location, ...times(item)]));
  assert.deepEqual(byRoom, [[1, "D109", undefined, undefined], [2, "C204", "10:00", "11:40"]]);
});

test("iOS builds that cannot schedule their own bells keep the school-wide times", () => {
  const schedule = { cells: withBuildingBells([{ day: 1, bigSlot: 2, courses: [
    course(3, 4, "B211"), course(3, 4, "B212", { customStartTime: "10:10", customEndTime: "11:30" }),
  ] }], tables), buildingBells: tables };
  const plain = withoutBuildingBells(schedule);
  assert.equal("buildingBells" in plain, false);
  assert.deepEqual(plain.cells[0].courses.map(times), [[undefined, undefined], ["10:10", "11:30"]]);
  assert.equal(schedule.cells[0].courses[0].customStartTime, "10:00");

  const native = "Mozilla/5.0 (iPhone) CPUWebIOSApp/1 CPUTimeApp/4.23 CPUTimeNative/1";
  assert.equal(needsSchoolWideBells(native), true);
  assert.equal(needsSchoolWideBells(`${native} CPUWebBuildingBells/1`), false);
  assert.equal(needsSchoolWideBells("Mozilla/5.0 (iPhone) CPUWebIOSApp/1 CPUTimeLegacy/1"), false);
  assert.equal(needsSchoolWideBells("Mozilla/5.0 CPUWebScheduleApp/1 CPUTimeNative/1"), false);
  assert.equal(needsSchoolWideBells("Mozilla/5.0 CPUWebHarmonyApp/1 CPUTimeNative/1"), false);
  assert.equal(needsSchoolWideBells(""), false);
});

test("undergraduate, graduate and widget reads all carry the building's times, cached raw", async () => {
  const { createScheduleDataService } = await import("../src/services/scheduleData");
  const { createGraduateScheduleDataService } = await import("../src/services/graduateScheduleData");
  const { loadScheduleWidgetData } = await import("../src/services/scheduleWidgetData");
  const now = () => new Date("2027-03-01T04:00:00Z");
  const days = ["2027-03-01", "2027-03-02", "2027-03-03", "2027-03-04", "2027-03-05", "2027-03-06", "2027-03-07"];
  const cells = [{ day: 1, bigSlot: 2, courses: [course(3, 4, "教学楼B211"), course(3, 4, "教学楼D109")] }];
  const read = (semester: string) => createScheduleDataService({
    now,
    getSchedule: async (_token, query = {}) => ({
      title: "课表", source: "modern" as const, pageRecognized: true, currentSemester: semester,
      currentWeek: query.week === "all" ? "" : "1", scope: "week" as const, semesters: [], weeks: [], cells,
    }),
    getCalendar: async () => ({
      source: "modern" as const, currentSemester: semester, semesters: [], semesterStart: days[0], semesterEnd: days[6],
      currentWeek: 1, today: days[0], weeks: [{ week: 1, monday: days[0], sunday: days[6], days }],
    }),
  });
  const next = read("2026-2027-2");
  const schedule = await next.readSchedule(randomUUID(), { week: "" });
  assert.deepEqual(schedule.parsed.cells[0].courses.map(times), [["10:00", "11:40"], [undefined, undefined]]);
  assert.equal(schedule.calendar?.buildingBells?.length, 1);
  assert.equal(schedule.calendar?.periods?.[2].start, "09:55");
  assert.equal(cells[0].courses[0].customStartTime, undefined);

  const thisTerm = await read("2026-2027-1").readSchedule(randomUUID(), { week: "" });
  assert.deepEqual(thisTerm.parsed.cells[0].courses.map(times), [[undefined, undefined], [undefined, undefined]]);
  assert.equal(thisTerm.parsed.buildingBells, undefined);

  const widget = JSON.stringify(await loadScheduleWidgetData(randomUUID(), "", async () => (value) => value, { service: next, now: now() }));
  assert.match(widget, /"10:00"/);
  assert.match(widget, /"09:55"/);

  const graduate = createGraduateScheduleDataService({
    getGraduateSchedule: async () => ({ parsed: { currentSemester: "2026-2027学年二学期", cells }, source: {} }) as any,
    cache: (async (_scope: unknown, _key: unknown, _ttl: unknown, load: () => unknown) => load()) as any,
    readLastGood: async () => null,
    writeLastGood: async () => {},
  });
  const result = await graduate.read(randomUUID());
  assert.deepEqual(result.parsed.cells[0].courses.map(times), [["10:00", "11:40"], [undefined, undefined]]);
});
