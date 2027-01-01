import type { BuildingBells } from "@/utils/buildingBells";

export interface ScheduleCourse {
  name: string;
  /** Stable occurrence identity supplied by the native bridge when available. */
  nativeId?: string;
  customStartTime?: string;
  customEndTime?: string;
  /** 每一节的实际时间；有它时上面两个时间是按教学楼作息算出来的，不是自己填的。 */
  bells?: Array<{ id: number; start: string; end: string }>;
  teacher?: string;
  weeks: string;
  weekList: number[];
  location?: string;
  slotNote?: string;
  startSlot?: number;
  endSlot?: number;
  sourceKey?: string;
  customId?: string;
  custom?: boolean;
  orphaned?: boolean;
}

export interface ScheduleCell {
  day: number;
  bigSlot: number;
  courses: ScheduleCourse[];
}

export interface ScheduleResult {
  scope?: "semester" | "week" | "unknown";
  semesters: { value: string; label: string; current: boolean }[];
  weeks: { value: string; label: string; current: boolean }[];
  currentSemester: string;
  currentWeek: string;
  cells: ScheduleCell[];
  /** 教务里没有排到具体星期和节次的课（实践课、网课）；教务不给这份数据的学校没有。 */
  unscheduled?: { name: string; weeks?: string; note?: string; credits?: number }[];
  /** 这个学期和全校作息不同的教学楼。 */
  buildingBells?: BuildingBells[];
}

export interface CalendarWeek {
  week: number;
  days: string[];
  monday: string;
  sunday: string;
}

export interface CalendarResult {
  semesters?: { value: string; label: string; current: boolean }[];
  currentSemester?: string;
  currentWeek: number;
  semesterStart: string;
  semesterEnd: string;
  weeks: CalendarWeek[];
  periods?: Array<{ id: number; name: string; start: string; end: string }>;
  adjustments?: Array<{ date: string; kind: "off" | "swap"; source?: string; note?: string }>;
  termConfig?: unknown;
  buildingBells?: BuildingBells[];
}

export interface SemesterDescriptor {
  startYear: number;
  endYear: number;
  season: "first" | "second";
}

export interface OfficialSemesterCalendar {
  start: string;
  end: string;
  weeks: number;
}

export interface FlatCourse {
  bigSlot: number;
  index: number;
  course: ScheduleCourse;
}

export interface CacheEnvelope<T> {
  savedAt: number;
  data: T;
}

export type ViewMode = "day" | "week";

export const DEFAULT_SCHEDULE_VIEW_MODE: ViewMode = "week";

export function resolveScheduleViewMode(value: unknown): ViewMode {
  return value === "day" || value === "week" ? value : DEFAULT_SCHEDULE_VIEW_MODE;
}

export interface LastState {
  semester: string;
  week: string;
  activeDay: number;
  viewMode?: ViewMode;
  /** 最后一次看课表的日期（北京时间）；写入时自动带上，旧记录没有。 */
  day?: string;
}

export interface WeekCourseBlock {
  day: number;
  bigSlot: number;
  startSlot: number;
  endSlot: number;
  index: number;
  course: ScheduleCourse;
}

export interface ScheduleBackgroundSettings {
  imageDataUrl: string;
  overlayOpacity: number;
  blur: number;
}

export interface SchedulePageModel {
  delta: number;
  key: string;
  weekValue: string;
  day: number;
  title: string;
  dayTabs: Array<{ day: number; label: string; date: string; isToday: boolean }>;
  courseCount: number;
  dayCourseBlocks: WeekCourseBlock[];
  weekCourseBlocks: WeekCourseBlock[];
}
