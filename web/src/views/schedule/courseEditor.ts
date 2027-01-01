import {
  courseEditKey,
  courseFromEditKey,
  courseWeeksOverlap,
  createCustomCourseId,
  customCourseWeeksLabel,
  customCourseWeeksText,
  noteFromCourse,
  officialCourseSourceKey,
  restoreHiddenScheduleCourses,
  type CustomScheduleItem,
  type ScheduleEditState,
} from "@/utils/scheduleEdits";
import { normalizedCourseWeekList } from "@/utils/scheduleWeeks";
import { courseCustomTime, normalizeCustomTimeRange } from "@/utils/scheduleCustomTime";
import { MAX_SMALL_SLOT, clampSlot } from "@/views/schedule/slots";
import type { ScheduleCourse, ScheduleResult, WeekCourseBlock } from "@/views/schedule/types";

export type CourseEditAction = "" | "save" | "delete" | "restore" | "restoreHidden";

export type CustomCourseForm = {
  name: string;
  day: number;
  startSlot: number;
  endSlot: number;
  weekMode: "current" | "all" | "custom";
  weekList: number[];
  weekText: string;
  location: string;
  teacher: string;
  note: string;
  /** 不按节次上的课自己的时间（HH:MM）；空字符串表示按节次。 */
  customStartTime: string;
  customEndTime: string;
};

export type CourseFamilyKeyResolver = (day: number, bigSlot: number, course: ScheduleCourse) => string;
/**
 * 同一时段、同名同教师同地点的教务课程的编辑键。`overlappingWeeksOnly` 只留下和这门课
 * 至少有一周同时上的那些：教务会把一门课按周次拆成几行，隐藏或编辑屏幕上这一块时不能
 * 连带隐藏其余周次。恢复时不带这个选项，把旧版本连带隐藏的也一并放回来。
 */
export type CourseFamilySourceKeysResolver = (
  day: number,
  bigSlot: number,
  course: ScheduleCourse,
  options?: { overlappingWeeksOnly?: boolean },
) => Set<string>;

export function createCustomCourseForm(defaultDay: number): CustomCourseForm {
  return {
    name: "",
    day: defaultDay,
    startSlot: 1,
    endSlot: 2,
    weekMode: "current",
    weekList: [],
    weekText: "",
    location: "",
    teacher: "",
    note: "",
    customStartTime: "",
    customEndTime: "",
  };
}

export function fillFormForNewCourse(
  form: CustomCourseForm,
  input: {
    day: number;
    slot: number;
    targetWeek: string | number;
    activeWeekNumber: number;
    currentWeek: string | number;
  },
) {
  const startSlot = clampSlot(input.slot);
  form.name = "";
  form.day = input.day;
  form.startSlot = startSlot;
  form.endSlot = Math.min(MAX_SMALL_SLOT, startSlot + 1);
  form.weekMode = "current";
  form.weekList = [Number(input.targetWeek || input.activeWeekNumber || input.currentWeek || 1)].filter(Boolean);
  form.weekText = customCourseWeeksText(form.weekList);
  form.location = "";
  form.teacher = "";
  form.note = "";
  form.customStartTime = "";
  form.customEndTime = "";
}

export function fillFormForExistingCourse(
  form: CustomCourseForm,
  block: WeekCourseBlock,
  input: {
    editingWeekValue: string | number;
    activeWeekNumber: number;
    currentWeek: string | number;
    weekNumberOptions: number[];
  },
) {
  form.name = block.course.name;
  form.day = block.day;
  form.startSlot = block.startSlot;
  form.endSlot = block.endSlot;
  form.location = block.course.location || "";
  form.teacher = block.course.teacher || "";
  form.note = noteFromCourse(block.course);
  // 按教学楼作息算出来的时间不是自己填的：编辑器照节次打开，换了教室再重算。
  const time = block.course.bells ? null : courseCustomTime(block.course);
  form.customStartTime = time?.start ?? "";
  form.customEndTime = time?.end ?? "";
  setFormWeeksFromCourse(form, block.course, input);
}

export function customCourseWeekList(
  form: CustomCourseForm,
  input: {
    editingWeekValue: string | number;
    activeWeekNumber: number;
    currentWeek: string | number;
    weekNumberOptions: number[];
  },
) {
  if (form.weekMode === "all") return input.weekNumberOptions;
  if (form.weekMode === "custom") {
    return [...new Set(form.weekList.map(Number).filter(Boolean))].sort((a, b) => a - b);
  }
  return [Number(input.editingWeekValue || input.activeWeekNumber || input.currentWeek) || 1];
}

export function toggleCustomCourseWeek(form: CustomCourseForm, weekNo: number) {
  const set = new Set(form.weekList);
  if (set.has(weekNo)) set.delete(weekNo);
  else set.add(weekNo);
  form.weekList = [...set].sort((a, b) => a - b);
  form.weekText = customCourseWeeksText(form.weekList);
}

export function buildCustomCourseItem(
  form: CustomCourseForm,
  input: {
    weekList: number[];
    existing?: CustomScheduleItem | null;
    editingCourseKey?: string;
  },
) {
  const name = form.name.trim();
  const startSlot = clampSlot(form.startSlot);
  const endSlot = Math.max(startSlot, clampSlot(form.endSlot));
  // 旧版原生壳不传这两个字段，照旧按节次保存。
  const time = normalizeCustomTimeRange(form.customStartTime, form.customEndTime);
  const item: CustomScheduleItem = {
    id: input.existing?.id || createCustomCourseId(),
    sourceKey: officialCourseSourceKey(input.existing ? input.existing.sourceKey : input.editingCourseKey),
    day: form.day,
    bigSlot: Math.ceil(startSlot / 2),
    course: {
      name,
      teacher: form.teacher.trim() || undefined,
      location: form.location.trim() || undefined,
      weeks: customCourseWeeksLabel(input.weekList),
      weekList: input.weekList,
      startSlot,
      endSlot,
      ...(time ? { customStartTime: time.start, customEndTime: time.end } : {}),
      slotNote: form.note.trim() || `第 ${startSlot}-${endSlot} 节`,
    },
  };
  return { item, startSlot, endSlot };
}

export function isOriginalCourseEditUnchanged(
  block: WeekCourseBlock,
  item: CustomScheduleItem,
  weekNumberOptions: number[],
) {
  if (block.course.customId) return false;
  const originalWeeks = normalizedCourseWeekList(block.course);
  const expectedWeeks = originalWeeks.length
    ? originalWeeks
    : normalizeWeekList(weekNumberOptions);
  const editedWeeks = normalizedCourseWeekList(item.course);
  return !courseCustomTime(item.course)
    && item.day === block.day
    && item.bigSlot === block.bigSlot
    && (item.course.startSlot ?? block.startSlot) === block.startSlot
    && (item.course.endSlot ?? block.endSlot) === block.endSlot
    && normalizeComparableText(item.course.name) === normalizeComparableText(block.course.name)
    && normalizeComparableText(item.course.teacher) === normalizeComparableText(block.course.teacher)
    && normalizeComparableText(item.course.location) === normalizeComparableText(block.course.location)
    && normalizeComparableText(noteFromCourse(item.course)) === normalizeComparableText(noteFromCourse(block.course))
    && numberListsEqual(editedWeeks, expectedWeeks);
}

export function saveCustomCourseEdit(
  edits: ScheduleEditState,
  item: CustomScheduleItem,
  input: {
    editingBlock: WeekCourseBlock | null;
    editingCourseKey: string;
    courseFamilyKey: CourseFamilyKeyResolver;
    courseFamilySourceKeys: CourseFamilySourceKeysResolver;
  },
): ScheduleEditState {
  const editingBlock = input.editingBlock;
  const editingFamilyKey = editingBlock ? input.courseFamilyKey(editingBlock.day, editingBlock.bigSlot, editingBlock.course) : "";
  const hiddenSourceKeys = new Set<string>();
  if (editingBlock && !editingBlock.course.customId) {
    for (const key of input.courseFamilySourceKeys(editingBlock.day, editingBlock.bigSlot, editingBlock.course, { overlappingWeeksOnly: true })) {
      hiddenSourceKeys.add(key);
    }
    if (item.sourceKey) hiddenSourceKeys.add(item.sourceKey);
    if (input.editingCourseKey) hiddenSourceKeys.add(input.editingCourseKey);
  }
  const custom = edits.custom.filter((entry) => {
    if (entry.id === item.id) return false;
    if (Boolean(item.sourceKey) && entry.sourceKey === item.sourceKey) return false;
    if (editingBlock && isSameBlockFamily(entry, editingBlock, editingFamilyKey, input.courseFamilyKey)) return false;
    return true;
  });
  const hidden = [...new Set([...edits.hidden, ...hiddenSourceKeys])];
  return { hidden, custom: [...custom, item] };
}

export function deleteCourseEdit(
  edits: ScheduleEditState,
  block: WeekCourseBlock,
  input: {
    editingCourseKey: string;
    courseFamilyKey: CourseFamilyKeyResolver;
    courseFamilySourceKeys: CourseFamilySourceKeysResolver;
  },
): ScheduleEditState {
  const targetFamilyKey = input.courseFamilyKey(block.day, block.bigSlot, block.course);
  const custom = edits.custom.filter((item) => (
    item.id !== block.course.customId && !isSameBlockFamily(item, block, targetFamilyKey, input.courseFamilyKey)
  ));
  if (block.course.customId) return { ...edits, custom };
  const hiddenKeysToRemove = input.courseFamilySourceKeys(block.day, block.bigSlot, block.course, { overlappingWeeksOnly: true });
  hiddenKeysToRemove.add(input.editingCourseKey || courseEditKey(block.day, block.bigSlot, block.course));
  return {
    hidden: [...new Set([...edits.hidden, ...hiddenKeysToRemove])],
    custom,
  };
}

/** 和这一块同一时段、同名同教师同地点，并且至少有一周同时上的个人课程。 */
function isSameBlockFamily(
  item: CustomScheduleItem,
  block: WeekCourseBlock,
  blockFamilyKey: string,
  courseFamilyKey: CourseFamilyKeyResolver,
) {
  return Boolean(blockFamilyKey)
    && courseFamilyKey(item.day, item.bigSlot, item.course) === blockFamilyKey
    && courseWeeksOverlap(item.course, block.course);
}

export function restoreOriginalCourseEdit(
  edits: ScheduleEditState,
  block: WeekCourseBlock,
  input: {
    sourceKey: string;
    customId?: string;
    courseFamilyKey: CourseFamilyKeyResolver;
    courseFamilySourceKeys: CourseFamilySourceKeysResolver;
  },
): ScheduleEditState {
  const keysToRestore = input.courseFamilySourceKeys(block.day, block.bigSlot, block.course);
  keysToRestore.add(input.sourceKey);
  // 个人副本可能改过名称或地点，按被替换的教务课程再找一遍；旧版本连带隐藏的其他周次也一起放回来。
  const origin = courseFromEditKey(input.sourceKey);
  if (origin) {
    for (const key of input.courseFamilySourceKeys(origin.day, origin.bigSlot, origin.course)) keysToRestore.add(key);
  }
  const familyKey = input.courseFamilyKey(block.day, block.bigSlot, block.course);
  return {
    hidden: edits.hidden.filter((key) => !keysToRestore.has(key)),
    custom: edits.custom.filter((item) => (
      item.id !== input.customId &&
      item.sourceKey !== input.sourceKey &&
      (!familyKey || input.courseFamilyKey(item.day, item.bigSlot, item.course) !== familyKey)
    )),
  };
}

export function restoreHiddenCourseEdit(
  edits: ScheduleEditState,
  input: {
    key: string;
    sources: ScheduleResult[];
    courseFamilyKey: CourseFamilyKeyResolver;
  },
): ScheduleEditState {
  const keysToRestore = new Set<string>();
  for (const source of input.sources) {
    for (const cell of source.cells ?? []) {
      for (const course of cell.courses ?? []) {
        const sourceKey = courseEditKey(cell.day, cell.bigSlot, course);
        if (sourceKey === input.key || input.courseFamilyKey(cell.day, cell.bigSlot, course) === input.key) {
          keysToRestore.add(sourceKey);
        }
      }
    }
  }
  keysToRestore.add(input.key);
  return restoreHiddenScheduleCourses(edits, keysToRestore);
}

function setFormWeeksFromCourse(
  form: CustomCourseForm,
  course: ScheduleCourse,
  input: {
    editingWeekValue: string | number;
    activeWeekNumber: number;
    currentWeek: string | number;
    weekNumberOptions: number[];
  },
) {
  const list = normalizedCourseWeekList(course);
  const all = input.weekNumberOptions;
  const current = Number(input.editingWeekValue || input.activeWeekNumber || input.currentWeek || 1);
  if (!list.length || (all.length > 0 && list.length === all.length && all.every((w) => list.includes(w)))) {
    form.weekMode = "all";
    form.weekList = [...all];
    form.weekText = customCourseWeeksText(form.weekList);
    return;
  }
  if (list.length === 1 && list[0] === current) {
    form.weekMode = "current";
    form.weekList = list;
    form.weekText = customCourseWeeksText(list);
    return;
  }
  form.weekMode = "custom";
  form.weekList = list;
  form.weekText = customCourseWeeksText(list);
}

function normalizeWeekList(input: number[]) {
  return [...new Set(input.map(Number).filter((week) => Number.isFinite(week) && week > 0))]
    .sort((a, b) => a - b);
}

function numberListsEqual(left: number[], right: number[]) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function normalizeComparableText(value?: string) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}
