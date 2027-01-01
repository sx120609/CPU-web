// 同一所学校里，有的教学楼个别节次的上下课时间和全校作息不同（药大 2026—2027 学年第二学期起错峰上下课：
// A、B、C 楼第 3、4 节晚 5 分钟）。规则写在学校档案的 buildingBells，按学期随课表下发（`buildingBells`）。
//
// 课表网格仍按全校作息画，受影响的课带上自己的 `customStartTime`／`customEndTime`：各端早就认识这两个字段，
// 装好的 App 不用更新就显示对的时间。`bells` 是这门课每一节的实际时间，也表示这段时间是按教室算出来的，
// 不是用户自己填的：改了教室或节次要重算，编辑器仍按节次打开。
import { courseCustomTime, normalizeCustomTimeRange } from "./scheduleCustomTime";
import {
  applyScheduleEditsToCells,
  officialCourseSourceKey,
  type EditableScheduleCell,
  type EditableScheduleCourse,
  type ScheduleEditState,
} from "./scheduleEdits";

export interface BellPeriod {
  id: number;
  start: string;
  end: string;
}

/** 一批教学楼这个学期的完整作息。 */
export interface BuildingBells {
  /** 认教室的正则，对着 `roomKey` 整理过的地点匹配。 */
  rooms: string;
  /** 完整作息表，第 1 节起。 */
  periods: BellPeriod[];
  /** 和全校作息不同的是哪几节。 */
  shifted: number[];
  /** 给人和模型看的一句说明。 */
  note?: string;
}

type BellCourse = Pick<EditableScheduleCourse, "location" | "startSlot" | "endSlot" | "customStartTime" | "customEndTime" | "bells" | "customId" | "sourceKey">;

const patterns = new Map<string, RegExp | null>();

function roomPattern(source: string) {
  let pattern = patterns.get(source);
  if (pattern === undefined) {
    try { pattern = new RegExp(source); } catch { pattern = null; }
    patterns.set(source, pattern);
  }
  return pattern;
}

/** 「江宁校区教学楼（b 211）」→「江宁校区教学楼(B211」式的比较写法：半角、大写、去空白。 */
export function roomKey(location?: string) {
  return String(location ?? "").normalize("NFKC").replace(/[\u200B-\u200D\uFEFF\s]/g, "").toUpperCase();
}

function withoutBells<T extends BellCourse>(course: T): T {
  const next = { ...course };
  delete next.customStartTime;
  delete next.customEndTime;
  delete next.bells;
  return next;
}

/**
 * 已装的安卓、鸿蒙编辑器不认识 `bells`，改一门教务的课会把算出来的时间当成自己填的存下来。这样的时间正好是
 * 某张分楼作息里这几节的起止，仍按教室算；否则换到别的楼以后时间不会跟着变。
 */
function savedFromBells(course: BellCourse, start: number, end: number, tables: readonly BuildingBells[]) {
  if (!course.customId || !officialCourseSourceKey(course.sourceKey)) return false;
  const time = courseCustomTime(course);
  return Boolean(time) && tables.some((table) => {
    if (!table.shifted.includes(start) && !table.shifted.includes(end)) return false;
    const bells = normalizeCustomTimeRange(
      table.periods.find((period) => period.id === start)?.start,
      table.periods.find((period) => period.id === end)?.end,
    );
    return bells?.start === time!.start && bells.end === time!.end;
  });
}

/** 按教室算出这门课的实际时间；自己填了时间的课、不受影响的课原样返回。可以反复调用。 */
export function courseWithBuildingBells<T extends BellCourse>(
  bigSlot: number,
  course: T,
  tables: readonly BuildingBells[] | null | undefined,
): T {
  if (!tables?.length) return course;
  const start = course.startSlot ?? bigSlot * 2 - 1;
  const end = Math.max(start, course.endSlot ?? bigSlot * 2);
  const plain = course.bells || savedFromBells(course, start, end, tables) ? withoutBells(course) : course;
  if (courseCustomTime(plain)) return plain;
  const room = roomKey(plain.location);
  const table = room ? tables.find((item) => roomPattern(item.rooms)?.test(room)) : undefined;
  if (!table) return plain;
  // 只有上课或下课那一节变了，这门课的起止时间才和全校作息不同。
  if (!table.shifted.includes(start) && !table.shifted.includes(end)) return plain;
  const bells = table.periods.filter((period) => period.id >= start && period.id <= end);
  if (bells.length !== end - start + 1) return plain;
  return { ...plain, customStartTime: bells[0].start, customEndTime: bells[bells.length - 1].end, bells };
}

export function withBuildingBells<T extends EditableScheduleCell>(
  cells: T[],
  tables: readonly BuildingBells[] | null | undefined,
): T[] {
  if (!tables?.length) return cells;
  return cells.map((cell) => ({
    ...cell,
    courses: cell.courses.map((course) => courseWithBuildingBells(cell.bigSlot, course, tables)),
  }));
}

/** 课表并入改课之后的格子：个人课程和改过教室的课也按所在教学楼的作息算时间。课表没带规则时用同一学期校历里的。 */
export function editedScheduleCells<T extends EditableScheduleCell>(
  schedule: { cells?: T[] | null; currentSemester?: string; buildingBells?: readonly BuildingBells[] } | null | undefined,
  edits: ScheduleEditState,
  calendar?: { currentSemester?: string; buildingBells?: readonly BuildingBells[] } | null,
): T[] {
  const sameTerm = calendar?.currentSemester && calendar.currentSemester === schedule?.currentSemester;
  return withBuildingBells(
    applyScheduleEditsToCells(schedule?.cells ?? null, edits),
    schedule?.buildingBells ?? (sameTerm ? calendar.buildingBells : undefined),
  );
}

/** 去掉按教学楼算出来的时间，给还不能照它安排实时活动的客户端。 */
export function withoutBuildingBells<T extends { cells?: EditableScheduleCell[]; buildingBells?: readonly BuildingBells[] }>(schedule: T): T {
  if (!schedule?.buildingBells) return schedule;
  const next = {
    ...schedule,
    cells: schedule.cells?.map((cell) => ({
      ...cell,
      courses: cell.courses.map((course) => (course.bells ? withoutBells(course) : course)),
    })),
  };
  delete next.buildingBells;
  return next;
}
