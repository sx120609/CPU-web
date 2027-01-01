import type { ScheduleCourse, WeekCourseBlock } from "./types";

export const smallSlots = [
  { no: 1, start: "08:00", end: "08:45" },
  { no: 2, start: "08:55", end: "09:40" },
  { no: 3, start: "09:55", end: "10:40" },
  { no: 4, start: "10:50", end: "11:35" },
  { no: 5, start: "13:30", end: "14:15" },
  { no: 6, start: "14:25", end: "15:10" },
  { no: 7, start: "15:25", end: "16:10" },
  { no: 8, start: "16:20", end: "17:05" },
  { no: 9, start: "18:30", end: "19:15" },
  { no: 10, start: "19:25", end: "20:10" },
  { no: 11, start: "20:20", end: "21:05" },
  { no: 12, start: "21:15", end: "22:00" },
];

export let MAX_SMALL_SLOT = smallSlots[smallSlots.length - 1]?.no ?? 10;

/**
 * 换成所在学校的作息（南医一天 19 节）。在课表页渲染前调用一次；原生壳不调用，保持上面的默认作息。
 * smallSlots 原地替换、MAX_SMALL_SLOT 是活绑定，引用它们的模块都会看到新值。
 */
export function useSchoolSlots(periods: ReadonlyArray<{ no: number; start: string; end: string }>) {
  const next = periods
    .filter((item) => Number.isInteger(item.no) && item.no >= 1 && /^\d{2}:\d{2}$/.test(item.start) && /^\d{2}:\d{2}$/.test(item.end))
    .map((item) => ({ no: item.no, start: item.start, end: item.end }))
    .sort((a, b) => a.no - b.no);
  if (!next.length || next.some((item, index) => item.no !== index + 1)) return false;
  smallSlots.splice(0, smallSlots.length, ...next);
  MAX_SMALL_SLOT = next[next.length - 1].no;
  return true;
}

export function clampSlot(value: number) {
  return Math.max(1, Math.min(MAX_SMALL_SLOT, Number(value) || 1));
}

export function normalizeSlotRange(bigSlot: number, course: ScheduleCourse) {
  const fallbackStart = Math.max(1, Math.min(MAX_SMALL_SLOT, bigSlot * 2 - 1));
  const fallbackEnd = Math.max(fallbackStart, Math.min(MAX_SMALL_SLOT, bigSlot * 2));
  const start = Number.isFinite(course.startSlot) ? Number(course.startSlot) : fallbackStart;
  const end = Number.isFinite(course.endSlot) ? Number(course.endSlot) : fallbackEnd;
  const safeStart = Math.max(1, Math.min(MAX_SMALL_SLOT, start));
  const safeEnd = Math.max(safeStart, Math.min(MAX_SMALL_SLOT, end));
  return { start: safeStart, end: safeEnd };
}

export function normalizeSlotRangeForTablePosition(bigSlot: number, course: ScheduleCourse) {
  const range = normalizeSlotRange(bigSlot, course);
  const fallbackStart = Math.max(1, Math.min(MAX_SMALL_SLOT, bigSlot * 2 - 1));
  const fallbackEnd = Math.max(fallbackStart, Math.min(MAX_SMALL_SLOT, bigSlot * 2));
  const overlapsCurrentBigSlot = range.end >= fallbackStart && range.start <= fallbackEnd;
  return overlapsCurrentBigSlot ? range : { start: fallbackStart, end: fallbackEnd };
}

/**
 * 两段接起来之后的上下课时间：上课取前一段的，下课取结束更晚那一段的。只有一头带自己的时间时
 * （第 1–2 节照全校作息、第 3–4 节按教学楼错开），另一头留空，由作息表补。
 */
export function mergedBlockTimes(
  prev: Pick<WeekCourseBlock, "endSlot" | "course">,
  next: Pick<WeekCourseBlock, "endSlot" | "course">,
): Pick<ScheduleCourse, "customStartTime" | "customEndTime" | "bells"> {
  const last = next.endSlot > prev.endSlot ? next.course : prev.course;
  const bells = [...(prev.course.bells ?? []), ...(next.course.bells ?? [])]
    .filter((bell, index, all) => all.findIndex((other) => other.id === bell.id) === index);
  return {
    customStartTime: prev.course.customStartTime,
    customEndTime: last.customEndTime,
    bells: bells.length ? bells : undefined,
  };
}

export function mergeContinuousCourseBlocks(list: WeekCourseBlock[]) {
  const sorted = [...list].sort((a, b) => a.day - b.day || a.startSlot - b.startSlot || a.endSlot - b.endSlot);
  const merged: WeekCourseBlock[] = [];
  for (const block of sorted) {
    const prev = merged[merged.length - 1];
    if (prev && block.startSlot <= prev.endSlot + 1) {
      const times = mergedBlockTimes(prev, block);
      prev.startSlot = Math.min(prev.startSlot, block.startSlot);
      prev.endSlot = Math.max(prev.endSlot, block.endSlot);
      prev.bigSlot = Math.max(1, Math.ceil(prev.startSlot / 2));
      prev.course = {
        ...prev.course,
        ...times,
        startSlot: prev.startSlot,
        endSlot: prev.endSlot,
        slotNote: formatSlotNote(prev.startSlot, prev.endSlot),
      };
    } else {
      merged.push({
        ...block,
        bigSlot: Math.max(1, Math.ceil(block.startSlot / 2)),
        course: {
          ...block.course,
          startSlot: block.startSlot,
          endSlot: block.endSlot,
          slotNote: formatSlotNote(block.startSlot, block.endSlot),
        },
      });
    }
  }
  return merged;
}

export function formatSlotNote(start: number, end: number) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return start === end ? `${pad(start)}节` : `${pad(start)}-${pad(end)}节`;
}
