import assert from "node:assert/strict";
import test from "node:test";
import { timetableBlocks, timetableWeekDays } from "../src/components/jwxt/records/timetableGrid";
import { withBuildingBells, type BuildingBells } from "../src/utils/buildingBells";
import { withJoinedBells } from "../src/utils/nativeJoinedBells";
import { emptyScheduleEdits } from "../src/utils/scheduleEdits";
import { createCustomCourseForm, buildCustomCourseItem, fillFormForExistingCourse } from "../src/views/schedule/courseEditor";
import { blockScheduleLine, courseCardNote } from "../src/views/schedule/nowIndicator";
import { buildSharePublishBody, readSharedSchedule } from "../src/views/schedule/sharedSchedules";
import { smallSlots } from "../src/views/schedule/slots";
import type { CalendarResult, ScheduleCourse, ScheduleResult } from "../src/views/schedule/types";
import { createScheduleViewModelHelpers } from "../src/views/schedule/viewModels";

const moved: Record<number, [string, string]> = { 3: ["10:00", "10:45"], 4: ["10:55", "11:40"] };
const buildingBells: BuildingBells[] = [{
  rooms: "^(?:教学楼)?[A-C]\\d{3}(?!\\d)",
  periods: smallSlots.map((slot) => ({ id: slot.no, start: moved[slot.no]?.[0] ?? slot.start, end: moved[slot.no]?.[1] ?? slot.end })),
  shifted: [3, 4],
}];
const semester = "2026-2027-2";
const days = ["2027-03-01", "2027-03-02", "2027-03-03", "2027-03-04", "2027-03-05", "2027-03-06", "2027-03-07"];
const calendar: CalendarResult = {
  currentSemester: semester, currentWeek: 1, semesterStart: days[0], semesterEnd: days[6],
  weeks: [{ week: 1, days, monday: days[0], sunday: days[6] }], buildingBells,
};
const course = (startSlot: number, endSlot: number, location = "教学楼B211"): ScheduleCourse =>
  ({ name: "药物化学", weeks: "1周", weekList: [1], startSlot, endSlot, location });
const schedule = (...rows: Array<[number, number, string?]>): ScheduleResult => ({
  semesters: [], weeks: [], currentSemester: semester, currentWeek: "1", scope: "semester", buildingBells,
  cells: rows.map(([start, end, location]) => ({ day: 1, bigSlot: Math.ceil(start / 2), courses: [course(start, end, location)] })),
});
const blocksOf = (source: ScheduleResult, cal: CalendarResult | null = calendar) => createScheduleViewModelHelpers({
  calendar: () => cal, parsed: () => source, weeks: () => [{ value: 1 }], scheduleEdits: emptyScheduleEdits,
  activeDay: () => 1, currentWeekValue: () => "1", scheduleForWeek: () => source, allKnownScheduleSources: () => [source],
}).weekCourseBlocksFor(1, source);

test("the web timetable shows the building's time and still names the periods", () => {
  const [block] = blocksOf(schedule([3, 4]));
  assert.equal(courseCardNote(block.course), "10:00–11:40");
  assert.equal(blockScheduleLine(block, smallSlots), "周一 · 第 3–4 节 · 10:00–11:40");
  const [other] = blocksOf(schedule([3, 4, "教学楼D109"]));
  assert.equal(blockScheduleLine(other, smallSlots), "周一 · 第 3–4 节 · 09:55–11:35");
});

test("rows joined into one block take the start of the first and the end of the last", () => {
  const line = (...rows: Array<[number, number]>) => {
    const blocks = blocksOf(schedule(...rows));
    assert.equal(blocks.length, 1);
    return blockScheduleLine(blocks[0], smallSlots);
  };
  assert.equal(line([1, 2], [3, 4]), "周一 · 第 1–4 节 · 08:00–11:40");
  assert.equal(line([3, 4], [5, 6]), `周一 · 第 3–6 节 · 10:00–${smallSlots[5].end}`);
  assert.equal(line([3, 3], [4, 4]), "周一 · 第 3–4 节 · 10:00–11:40");
});

test("the editor opens such a class by period and does not save the computed time", () => {
  const [block] = blocksOf(schedule([3, 4]));
  const form = createCustomCourseForm();
  fillFormForExistingCourse(form, block, { editingWeekValue: 1, activeWeekNumber: 1, currentWeek: 1, weekNumberOptions: [1] });
  assert.equal(form.customStartTime, "");
  const { item } = buildCustomCourseItem(form, { weekList: [1] });
  assert.equal("customStartTime" in item.course, false);
  assert.equal("bells" in item.course, false);
});

test("a published timetable keeps the times, without the matching rule", () => {
  const source = schedule([1, 2], [3, 4]);
  source.cells = source.cells.map((cell) => cell);
  const baked = { ...source, cells: [
    source.cells[0],
    { ...source.cells[1], courses: [{ ...source.cells[1].courses[0], customStartTime: "10:00", customEndTime: "11:40", bells: buildingBells[0].periods.slice(2, 4) }] },
  ] };
  const body = buildSharePublishBody({ semester, schedule: baked, calendar });
  assert.equal(JSON.stringify(body).includes("rooms"), false);
  const shared = readSharedSchedule({
    code: "ABC", owner: "", semester, courseCount: 2, createdAt: "", updatedAt: "", schedule: body.schedule, calendar: body.calendar,
  });
  const [block] = blocksOf(shared.schedule, shared.calendar);
  assert.equal(blockScheduleLine(block, smallSlots), "周一 · 第 1–4 节 · 08:00–11:40");
});

test("timetable search uses the room taught in that week", () => {
  const row = (room: string, weeks: string) => ({ courseName: "药剂学", room, weekday: "星期一", periods: "3-4", weeks });
  const both = timetableBlocks([row("B211", "1-8"), row("D109", "9-16")], { buildingBells }).blocks;
  assert.equal(both[0].course.customStartTime, undefined);
  const start = (week: number) => timetableWeekDays({ blocks: both, week, buildingBells })[0].pieces[0].block.course.customStartTime;
  assert.equal(start(1), "10:00");
  assert.equal(start(9), undefined);
  const same = timetableBlocks([row("B211", "1-8"), row("C204", "9-16")], { buildingBells }).blocks;
  assert.equal(same[0].course.customEndTime, "11:40");
  assert.equal(timetableBlocks([row("B211", "1-8")]).blocks[0].course.customStartTime, undefined);
});

test("shells that join adjacent rows themselves get the joined times on every row", () => {
  const at = (rows: Array<[number, number, Partial<ScheduleCourse>?]>) => {
    const cells = rows.map(([start, end, more]) => ({ day: 1, bigSlot: Math.ceil(start / 2), courses: [{ ...course(start, end), ...more }] }));
    return withJoinedBells(withBuildingBells(cells, buildingBells), buildingBells)
      .flatMap((cell) => cell.courses.map((item) => [item.customStartTime, item.customEndTime]));
  };
  const none = [undefined, undefined];
  assert.deepEqual(at([[1, 2], [3, 4]]), [["08:00", "11:40"], ["08:00", "11:40"]]);
  assert.deepEqual(at([[3, 4], [5, 6]]), [["10:00", smallSlots[5].end], ["10:00", smallSlots[5].end]]);
  assert.deepEqual(at([[2, 3], [4, 5]]), [none, none]);
  // Other courses, rooms and weeks are not joined; rows that share only some weeks fall back to the school's bells.
  assert.deepEqual(at([[1, 2, { name: "药剂学" }], [3, 4]]), [none, ["10:00", "11:40"]]);
  assert.deepEqual(at([[1, 2, { location: "C204" }], [3, 4]]), [none, ["10:00", "11:40"]]);
  assert.deepEqual(at([[1, 2, { weekList: [2] }], [3, 4]]), [none, ["10:00", "11:40"]]);
  assert.deepEqual(at([[1, 2, { weekList: [1, 2] }], [3, 4]]), [none, none]);
  assert.deepEqual(at([[3, 4]]), [["10:00", "11:40"]]);
});
