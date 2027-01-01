import { normalizedCourseWeekList } from "./scheduleWeeks";
import { courseCustomTime } from "./scheduleCustomTime";
import { normalizeOccurrenceChanges, type ScheduleOccurrenceChange } from "./scheduleOccurrences";

export interface EditableScheduleCourse {
  name: string;
  teacher?: string;
  weeks: string;
  weekList: number[];
  location?: string;
  slotNote?: string;
  startSlot?: number;
  endSlot?: number;
  /** 不按节次上的课自己的上下课时间（HH:MM），见 scheduleCustomTime.ts。两个要么都有，要么都没有。 */
  customStartTime?: string;
  customEndTime?: string;
  /** 上面的时间是按所在教学楼的作息算出来的时，每一节的实际时间，见 buildingBells.ts。 */
  bells?: Array<{ id: number; start: string; end: string }>;
  sourceKey?: string;
  customId?: string;
  custom?: boolean;
  orphaned?: boolean;
  /**
   * The week text the course came with, kept when a single cancelled or moved
   * meeting (scheduleOccurrences.ts) rewrote `weeks`: its edit key stays the same.
   */
  sourceWeeks?: string;
}

export interface EditableScheduleCell {
  day: number;
  bigSlot: number;
  courses: EditableScheduleCourse[];
}

export interface CustomScheduleItem {
  id: string;
  sourceKey?: string;
  day: number;
  bigSlot: number;
  course: EditableScheduleCourse;
}

export interface ScheduleEditState {
  hidden: string[];
  custom: CustomScheduleItem[];
  /**
   * Single meetings cancelled or moved (scheduleOccurrences.ts). Absent from
   * clients that predate them; the server then keeps what it has saved.
   */
  occurrences?: ScheduleOccurrenceChange[];
}


export function emptyScheduleEdits(): ScheduleEditState {
  return { hidden: [], custom: [] };
}

export function normalizeScheduleEditsState(input: ScheduleEditState | null | undefined): ScheduleEditState {
  const hidden = Array.isArray(input?.hidden)
    ? [...new Set(input.hidden.filter((item) => typeof item === "string" && item.trim()).map((item) => item.trim()))]
    : [];
  const custom = Array.isArray(input?.custom)
    ? input.custom
      .filter((item) => Boolean(
        item &&
        typeof item.id === "string" &&
        Number.isFinite(item.day) &&
        Number.isFinite(item.bigSlot) &&
        item.course &&
        typeof item.course.name === "string" &&
        Array.isArray(item.course.weekList)
      ))
      .map((item) => ({
        ...item,
        id: String(item.id).trim(),
        sourceKey: officialCourseSourceKey(item.sourceKey),
        course: {
          ...item.course,
          name: String(item.course.name || "").trim(),
          teacher: item.course.teacher?.trim() || undefined,
          location: item.course.location?.trim() || undefined,
          weeks: String(item.course.weeks || "").trim() || "全部周",
          weekList: [...new Set(item.course.weekList.map((w) => Number(w)).filter((w) => Number.isFinite(w) && w > 0))].sort((a, b) => a - b),
          slotNote: item.course.slotNote?.trim() || undefined,
          startSlot: Number.isFinite(item.course.startSlot) ? Number(item.course.startSlot) : undefined,
          endSlot: Number.isFinite(item.course.endSlot) ? Number(item.course.endSlot) : undefined,
          ...customTimeFields(item.course),
        },
      }))
    : [];
  // Kept only when it was there, so a client that never sends the list does not clear it.
  return Array.isArray(input?.occurrences)
    ? { hidden, custom, occurrences: normalizeOccurrenceChanges(input.occurrences) }
    : { hidden, custom };
}

/** 合法的一对时间原样补齐；只有一个、写错了或结束不晚于开始时两个都去掉。 */
function customTimeFields(course: EditableScheduleCourse) {
  const time = courseCustomTime(course);
  return { customStartTime: time?.start, customEndTime: time?.end };
}

export function customCourseWeeksLabel(weekList: number[]) {
  if (!weekList.length) return "全部周";
  if (weekList.length === 1) return `第 ${weekList[0]} 周`;
  const sorted = [...weekList].sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (const value of sorted.slice(1)) {
    if (value === prev + 1) {
      prev = value;
      continue;
    }
    ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
    start = value;
    prev = value;
  }
  ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
  return `第 ${ranges.join("、")} 周`;
}

export function customCourseWeeksText(weekList: number[]) {
  return [...new Set(weekList.map(Number).filter(Boolean))].sort((a, b) => a - b).join(",");
}

export function noteFromCourse(course: EditableScheduleCourse) {
  const note = course.slotNote?.trim() || "";
  return /^第\s*\d+\s*-\s*\d+\s*节$/.test(note) ? "" : note;
}

/**
 * Whether two courses meet in at least one common week. A course without a week list meets every week.
 *
 * JWXT can list one course in the same periods as several rows with different week ranges
 * (weeks 1-5 and 7-16, say). Hiding or editing the block on screen must leave the other rows alone.
 */
export function courseWeeksOverlap(
  left: Pick<EditableScheduleCourse, "weeks" | "weekList">,
  right: Pick<EditableScheduleCourse, "weeks" | "weekList">,
) {
  const leftWeeks = normalizedCourseWeekList(left);
  const rightWeeks = normalizedCourseWeekList(right);
  if (!leftWeeks.length || !rightWeeks.length) return true;
  return rightWeeks.some((week) => leftWeeks.includes(week));
}

export function courseEditKey(day: number, bigSlot: number, course: EditableScheduleCourse) {
  if (course.customId) return `custom:${course.customId}`;
  return [
    "jwxt",
    day,
    bigSlot,
    course.startSlot ?? "",
    course.endSlot ?? "",
    normalizeKeyPart(course.name),
    normalizeKeyPart(course.teacher),
    normalizeKeyPart(course.location),
    normalizeKeyPart(course.sourceWeeks ?? course.weeks),
  ].join("|");
}

/** The day, table cell and course fields a `jwxt|…` edit key was built from; null for any other key. */
export function courseFromEditKey(key: string) {
  const parts = key.split("|");
  if (parts.length !== 9 || parts[0] !== "jwxt") return null;
  const [, day, bigSlot, start, end, name, teacher, location, weeks] = parts;
  return {
    day: Number(day),
    bigSlot: Number(bigSlot),
    course: {
      name, teacher, location, weeks, weekList: [] as number[],
      startSlot: start ? Number(start) : undefined,
      endSlot: end ? Number(end) : undefined,
    },
  };
}

export function applyScheduleEditsToCells<T extends EditableScheduleCell>(
  cells: T[] | null,
  edits: ScheduleEditState,
) {
  const hidden = new Set(edits.hidden);
  const sources = (cells ?? []).flatMap((cell) => cell.courses.map((course) => ({
    key: courseEditKey(cell.day, cell.bigSlot, course),
    day: cell.day,
    range: courseSourceRange(cell.bigSlot, course),
    course,
  })));
  const byCell = new Map<string, EditableScheduleCourse[]>();
  for (const item of edits.custom) {
    const sourceKey = officialCourseSourceKey(item.sourceKey);
    const matches = sourceKey ? equivalentSourceKeys(sourceKey, sources) : [];
    // An edited copy always stands in for the course it was made from, also when the hidden list
    // has lost that key: restoring a hidden course used to drop the key and keep the copy, which
    // put the original and an identical copy side by side. Equivalent formatting and split table
    // cells hide the same original as the saved key.
    matches.forEach((key) => hidden.add(key));
    const key = cellKey(item.day, item.bigSlot);
    const list = byCell.get(key) ?? [];
    list.push({
      ...item.course,
      sourceKey,
      custom: true,
      customId: item.id,
      orphaned: sourceKey && cells !== null ? matches.length === 0 : undefined,
    });
    byCell.set(key, list);
  }

  const merged = (cells ?? []).map((cell) => {
    const courses = cell.courses.filter((course) => !hidden.has(courseEditKey(cell.day, cell.bigSlot, course)));
    const custom = byCell.get(cellKey(cell.day, cell.bigSlot)) ?? [];
    return { ...cell, courses: [...courses, ...custom] };
  });

  for (const [key, courses] of byCell.entries()) {
    const exists = merged.some((cell) => cellKey(cell.day, cell.bigSlot) === key);
    if (exists) continue;
    const [day, bigSlot] = key.split(":").map(Number);
    merged.push({ day, bigSlot, courses } as T);
  }

  return merged.filter((cell) => cell.courses.length);
}

export function officialCourseSourceKey(key?: string) {
  const value = key?.trim();
  return value && !value.startsWith("custom:") ? value : undefined;
}

export function keepScheduleCourseAsCustom(edits: ScheduleEditState, customId: string): ScheduleEditState {
  const target = edits.custom.find((item) => item.id === customId);
  if (!target) return edits;
  return {
    hidden: edits.hidden.filter((key) => key !== target.sourceKey),
    custom: edits.custom.map((item) => item.id === customId ? {
      ...item,
      sourceKey: undefined,
      course: { ...item.course, sourceKey: undefined, orphaned: undefined },
    } : item),
  };
}

export function scheduleCourseEditLabel(course: EditableScheduleCourse) {
  if (!course.customId && !course.custom) return "";
  if (course.orphaned) return "待核对";
  return officialCourseSourceKey(course.sourceKey) ? "已编辑" : "自定义";
}

/**
 * Puts hidden official courses back. An edited copy made from one of them goes too: it would
 * otherwise keep standing in for the course being restored.
 */
export function restoreHiddenScheduleCourses<T extends ScheduleEditState>(edits: T, keys: Iterable<string>): T {
  const restore = new Set(keys);
  return {
    ...edits,
    hidden: edits.hidden.filter((key) => !restore.has(key)),
    custom: edits.custom.filter((item) => !item.sourceKey || !restore.has(item.sourceKey)),
  };
}

/**
 * Finishes a restore saved by an older client, which dropped the hidden key and kept the edited
 * copy. A copy whose source was hidden before the save and no longer is goes with it.
 */
export function dropCopiesOfRestoredCourses<T extends ScheduleEditState>(
  incoming: T,
  stored: Pick<ScheduleEditState, "hidden"> | null | undefined,
): T {
  const hidden = new Set(incoming.hidden);
  const restored = new Set((stored?.hidden ?? []).filter((key) => !hidden.has(key)));
  if (!restored.size) return incoming;
  return { ...incoming, custom: incoming.custom.filter((item) => !item.sourceKey || !restored.has(item.sourceKey)) };
}

/**
 * Whether a course from the current timetable is the one a saved edit key describes. The
 * academic system changes formatting between fetches (a title after the teacher's name, the
 * building before the room, full-width punctuation); that does not make it another course.
 */
function sameSourceCourse(left: EditableScheduleCourse, right: EditableScheduleCourse) {
  const leftWeeks = normalizedCourseWeekList(left);
  const rightWeeks = normalizedCourseWeekList(right);
  return identityText(left.name) === identityText(right.name)
    && teacherIdentity(left.teacher) === teacherIdentity(right.teacher)
    && locationIdentity(left.location) === locationIdentity(right.location)
    && leftWeeks.length === rightWeeks.length
    && leftWeeks.every((week, index) => week === rightWeeks[index]);
}

function identityText(value?: string) {
  return String(value ?? "").normalize("NFKC").replace(/[\u200B-\u200D\uFEFF\s]/g, "").toLocaleLowerCase();
}

function teacherIdentity(value?: string) {
  return identityText(value)
    .split(/[、,，;；/&+]+/u)
    .map((name) => name.replace(
      /(?:其他正高级|其他副高级|正高级|副高级|副主任医师|主任医师|高级实验师|副研究员|实验师|研究员|副教授|教授|讲师|助教|未评级|老师)$/u,
      "",
    ))
    .filter(Boolean)
    .sort()
    .join("、");
}

function locationIdentity(value?: string) {
  const compact = identityText(value).replace(/[.,，。:：;；/\\()[\]{}【】_—–~～-]+/g, "");
  return compact.match(/(?:^|[^a-z0-9])([a-z]?\d{2,4}[a-z]?)$/)?.[1] ?? compact;
}

function courseSourceRange(bigSlot: number, course: Pick<EditableScheduleCourse, "startSlot" | "endSlot">) {
  const start = course.startSlot ?? bigSlot * 2 - 1;
  return { start, end: course.endSlot ?? bigSlot * 2 };
}

function equivalentSourceKeys(
  key: string,
  sources: Array<{ key: string; day: number; range: { start: number; end: number }; course: EditableScheduleCourse }>,
) {
  const exact = sources.filter((source) => source.key === key);
  if (exact.length) return exact.map((source) => source.key);
  const parsed = courseFromEditKey(key);
  if (!parsed) return [];
  const { day, course: original } = parsed;
  const range = courseSourceRange(parsed.bigSlot, original);
  if (!Number.isInteger(range.start) || !Number.isInteger(range.end) || range.start < 1 || range.end < range.start) return [];
  const candidates = sources.filter((source) => (
    source.day === day && sameSourceCourse(source.course, original)
    && source.range.start >= range.start && source.range.end <= range.end
  )).sort((a, b) => a.range.start - b.range.start);
  let coveredEnd = range.start - 1;
  for (const source of candidates) {
    if (source.range.start > coveredEnd + 1) return [];
    coveredEnd = Math.max(coveredEnd, source.range.end);
  }
  return coveredEnd === range.end ? candidates.map((source) => source.key) : [];
}

export function createCustomCourseId() {
  return `custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function cellKey(day: number, bigSlot: number) {
  return `${day}:${bigSlot}`;
}

function normalizeKeyPart(value?: string) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}
