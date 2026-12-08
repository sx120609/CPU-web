import { NativeScheduleCell, NativeScheduleCourse } from './NativeScheduleStore';

// 已删除的课程 (iOS 4.22 ScheduleDeletedCoursesView, Android DeletedCourse): academic courses the user
// deleted this term, each with 恢复. The timetable has already left a deleted course out, so the list
// is read from the saved keys themselves. A course that was edited also hides its original, but its
// edited copy stands in for it and is put back with 恢复教务原始安排 in its own editor, so it is not
// listed here.

export interface DeletedCourse {
  key: string;
  name: string;
  // 1–7, or 0 when the key does not say.
  day: number;
  startSlot: number;
  endSlot: number;
  teacher: string;
  location: string;
  weeks: string;
}

const WEEKDAYS: string[] = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

function whole(value: string): number {
  return /^\d+$/.test(value) ? Number(value) : 0;
}

/** A saved key, `jwxt|day|bigSlot|start|end|name|teacher|room|weeks`; any other form is shown as it is. */
export function deletedCourseOf(key: string): DeletedCourse {
  const parts = key.split('|').map((part: string) => part.trim());
  if (parts.length < 9 || parts[0] !== 'jwxt') {
    return { key, name: key, day: 0, startSlot: 0, endSlot: 0, teacher: '', location: '', weeks: '' };
  }
  const day = whole(parts[1]);
  const bigSlot = whole(parts[2]);
  const start = whole(parts[3]) || (bigSlot ? bigSlot * 2 - 1 : 0);
  const end = whole(parts[4]) || (bigSlot ? bigSlot * 2 : start);
  return { key, name: parts[5] || '未命名课程', day: day >= 1 && day <= 7 ? day : 0, startSlot: start, endSlot: Math.max(start, end),
    teacher: parts[6], location: parts[7],
    // A name or room may hold "|" itself; the weeks are always last.
    weeks: parts[parts.length - 1] };
}

/** 「周三 第3-4节」. */
export function deletedCourseSlotText(course: DeletedCourse): string {
  const day = course.day ? WEEKDAYS[course.day - 1] : '';
  if (!course.startSlot) return day;
  const slots = course.endSlot > course.startSlot ? `第${course.startSlot}-${course.endSlot}节` : `第${course.startSlot}节`;
  return day ? `${day} ${slots}` : slots;
}

/** 「1-16周 · 王老师 · 药学楼 305」. */
export function deletedCourseDetails(course: DeletedCourse): string {
  return [course.weeks, course.teacher, course.location].filter((part: string) => !!part).join(' · ');
}

/** The hidden keys no edited copy on the timetable stands in for, once each, in the order they were deleted. */
export function deletedCourses(hidden: string[], cells: NativeScheduleCell[]): DeletedCourse[] {
  const replaced: string[] = [];
  cells.forEach((cell: NativeScheduleCell) => (cell.courses ?? []).forEach((course: NativeScheduleCourse) => {
    if (course.sourceKey) replaced.push(course.sourceKey);
  }));
  const seen: string[] = [];
  const list: DeletedCourse[] = [];
  hidden.forEach((key: string) => {
    if (!key || replaced.includes(key) || seen.includes(key)) return;
    seen.push(key);
    list.push(deletedCourseOf(key));
  });
  return list;
}
