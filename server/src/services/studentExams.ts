/**
 * 一个学生的考试安排：教务“考试安排查询”返回的，加上学校公布的按班级考试日程里对到他身上的。
 * 「考试」标签、拾间AI、考前提醒和原生课表都从这里取，结果一致。
 *
 * 按班级的那部分要知道学生的行政班：先看本次请求带的（客户端本地记着的选择），再看账号存过的选择，
 * 最后从教务“本学期课程”的上课班级里认。选择存在共享缓存里，考完一个月后自动过期。
 */
import { getSchool } from "../schools/registry";
import type { ClassExamSchedule } from "../schools/classExamTypes";
import { Errors, HttpError } from "../utils/response";
import { getCachedJson, setCachedJson, withCache } from "./cache";
import { classifyJwxtError, JWXT_AUTH_EXPIRED_CODE } from "./jwxtErrors";
import { classExamChoiceKey, JWXT_SOURCE_CACHE_REVISION, jwxtRecordsCacheKey, jwxtTokenCacheId } from "./jwxtCacheKeys";
import type { ExamRow, SemesterOption } from "./jwxtParser";
import type { TermCourseRow } from "./jwxtRecords";
import { getExams, getRecords } from "./jwxtTransport";
import {
  findClassExamSchedule,
  findScheduleClass,
  inferClassCandidates,
  isValidGroupChoice,
  matchClassExams,
  pickClassExamSchedule,
  type ClassExamItem,
  type ClassOption,
  type GroupChoiceInfo,
  type StudentCourseHint,
} from "./classExamSchedule";

const EXAMS_TTL_MS = 30 * 60_000;
const TERM_COURSES_TTL_MS = 30 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const CHOICE_KEEP_AFTER_EXAMS_MS = 30 * DAY_MS;
const CLASS_CODE = /^\d{8}$/;
const COURSE_CODE = /^[0-9A-Za-z]{1,20}$/;
const GROUP_LABEL = /^[A-Za-z]{1,2}\d{1,3}$/;

export type StudentExamRow = ExamRow & Partial<Pick<ClassExamItem, "arrangement" | "arrangedFor" | "department">>;

export type ClassDetection = "detected" | "ambiguous" | "none" | "unavailable";

export interface ClassScheduleSummary {
  id: string;
  semester: string;
  title: string;
  examType: string;
  publisher: string;
  publishedAt: string;
  sourceUrl: string;
  period: { start: string; end: string };
  notes: readonly string[];
  /** 用来排考试的班级。 */
  class: ClassOption | null;
  classSource: "chosen" | "detected" | null;
  /** 从教务课程里认班级的结果（和是否选过无关）。 */
  detection: ClassDetection;
  /** 认出来的班级（选过别的班时也给，方便改回自动识别时说清楚）。 */
  detected: ClassOption | null;
  /** 认不准时的几个候选。 */
  candidates: ClassOption[];
  groupChoices: GroupChoiceInfo[];
  /** 按班级日程排出的考试场数。 */
  count: number;
}

export interface StudentExamsResult {
  semesters: SemesterOption[];
  list: StudentExamRow[];
  currentSemester?: string;
  needSemester?: boolean;
  classSchedule?: ClassScheduleSummary;
  source?: unknown;
}

export interface ClassExamChoice {
  classCode: string | null;
  /** 课程编号 → 分级班。 */
  groups: Record<string, string>;
}

export interface StudentExamsArgs {
  token: string;
  schoolId: string;
  userId?: number | null;
  semester?: string;
  type?: string;
  /** 本次请求带的班级（客户端记着的选择），优先于账号存过的。 */
  classCode?: string | null;
  /** 本次请求带的分级班，按课程编号。 */
  groups?: Record<string, string>;
  refresh?: boolean;
}

function isAuthExpired(error: unknown) {
  const classified = classifyJwxtError(error);
  return classified instanceof HttpError && classified.code === JWXT_AUTH_EXPIRED_CODE;
}

function cleanGroups(schedule: ClassExamSchedule, groups: Record<string, unknown> | undefined | null) {
  const out: Record<string, string> = {};
  for (const [courseCode, value] of Object.entries(groups ?? {})) {
    const group = String(value ?? "").trim().toUpperCase();
    if (!COURSE_CODE.test(courseCode) || !GROUP_LABEL.test(group)) continue;
    if (isValidGroupChoice(schedule, courseCode, group)) out[courseCode] = group;
  }
  return out;
}

export async function readClassExamChoice(schoolId: string, userId: number, schedule: ClassExamSchedule): Promise<ClassExamChoice | null> {
  const stored = await getCachedJson<Partial<ClassExamChoice>>(classExamChoiceKey(schoolId, userId, schedule.id)).catch(() => null);
  if (!stored || typeof stored !== "object") return null;
  const classCode = typeof stored.classCode === "string" && findScheduleClass(schedule, stored.classCode) ? stored.classCode : null;
  return { classCode, groups: cleanGroups(schedule, stored.groups) };
}

/** 存学生选的班级和分级班；classCode 为 null 表示改回自动识别。 */
export async function saveClassExamChoice(args: {
  schoolId: string;
  userId: number;
  scheduleId: string;
  classCode: string | null;
  groups?: Record<string, unknown>;
  now?: Date;
}): Promise<ClassExamChoice> {
  const schedule = findClassExamSchedule(getSchool(args.schoolId).classExamSchedules, args.scheduleId);
  if (!schedule) throw Errors.notFound("这份考试安排已经下线");
  if (args.classCode !== null && !findScheduleClass(schedule, args.classCode)) throw Errors.badRequest("考试安排里没有这个班级");
  const choice: ClassExamChoice = { classCode: args.classCode, groups: cleanGroups(schedule, args.groups) };
  const keepUntil = Date.parse(`${schedule.period.end}T23:59:59+08:00`) + CHOICE_KEEP_AFTER_EXAMS_MS;
  const ttl = Math.max(DAY_MS, keepUntil - (args.now ?? new Date()).getTime());
  await setCachedJson(classExamChoiceKey(args.schoolId, args.userId, schedule.id), choice, ttl);
  return choice;
}

/** 解析请求里的分级班参数：“课程编号:分级班”，多个用逗号隔开（也接受重复的参数）。 */
export function parseGroupParams(value: unknown): Record<string, string> {
  const items = (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value])
    .flatMap((item) => String(item).split(","));
  const out: Record<string, string> = {};
  for (const raw of items.slice(0, 8)) {
    const [courseCode, group] = String(raw).split(":").map((part) => part.trim());
    if (courseCode && group && COURSE_CODE.test(courseCode) && GROUP_LABEL.test(group)) out[courseCode] = group.toUpperCase();
  }
  return out;
}

async function loadTermCourses(token: string, semester: string, refresh?: boolean): Promise<StudentCourseHint[]> {
  const args = { kind: "term-courses" as const, semester };
  const parsed = await withCache("jwxt-records", jwxtRecordsCacheKey(token, args), TERM_COURSES_TTL_MS, () => getRecords(token, args), { refresh });
  if (!parsed || parsed.kind !== "term-courses") return [];
  return (parsed.list as TermCourseRow[]).map((row) => ({
    courseCode: row.courseCode,
    courseName: row.courseName,
    className: row.className,
    group: row.group,
  }));
}

function semestersWith(semesters: SemesterOption[] | undefined, semester: string) {
  const list = [...(semesters ?? [])];
  if (!list.some((item) => item.value === semester)) list.push({ value: semester, label: semester, current: false });
  return list.sort((a, b) => b.value.localeCompare(a.value));
}

function sameCourse(a: { courseCode?: string; courseName: string }, b: { courseCode?: string; courseName: string }) {
  if (a.courseCode && b.courseCode) return a.courseCode === b.courseCode;
  return a.courseName === b.courseName;
}

export async function loadStudentExams(args: StudentExamsArgs): Promise<StudentExamsResult> {
  const semester = String(args.semester ?? "").trim();
  const type = String(args.type ?? "").trim();
  const loadUpstream = () => withCache(
    "jwxt-exams",
    [JWXT_SOURCE_CACHE_REVISION, jwxtTokenCacheId(args.token), semester || "_", type || "_"],
    EXAMS_TTL_MS,
    () => getExams(args.token, { semester, type }),
    { refresh: args.refresh },
  ) as Promise<StudentExamsResult>;

  const schedules = getSchool(args.schoolId).classExamSchedules;
  if (!schedules?.length) return loadUpstream();

  let base: StudentExamsResult;
  let upstreamError: unknown = null;
  try {
    base = await loadUpstream();
  } catch (error) {
    if (isAuthExpired(error)) throw error;
    upstreamError = error;
    base = { semesters: [], list: [] };
  }

  const schedule = pickClassExamSchedule(schedules, { semester, type, currentSemester: base.currentSemester });
  if (!schedule) {
    if (upstreamError) throw upstreamError;
    return base;
  }

  let courses: StudentCourseHint[] | null = null;
  try {
    courses = await loadTermCourses(args.token, schedule.semester, args.refresh);
  } catch (error) {
    if (isAuthExpired(error)) throw error;
  }

  const stored = args.userId ? await readClassExamChoice(args.schoolId, args.userId, schedule) : null;
  const requestedClass = args.classCode && findScheduleClass(schedule, args.classCode) ? args.classCode : null;
  const candidates = courses ? inferClassCandidates(courses, schedule) : [];
  const detection: ClassDetection = !courses ? "unavailable"
    : candidates.length === 1 ? "detected"
    : candidates.length > 1 ? "ambiguous"
    : "none";
  const chosenClass = requestedClass ?? stored?.classCode ?? null;
  const classCode = chosenClass ?? (detection === "detected" ? candidates[0] : null);
  const groups = { ...(stored?.groups ?? {}), ...cleanGroups(schedule, args.groups) };

  const matched = matchClassExams(schedule, {
    classCode,
    courses,
    groups,
    candidates: detection === "ambiguous" ? candidates : [],
  });
  const ownExams = base.list ?? [];
  const extra = matched.list.filter((exam) => !ownExams.some((row) => sameCourse(row, exam)));

  const classSchedule: ClassScheduleSummary = {
    id: schedule.id,
    semester: schedule.semester,
    title: schedule.title,
    examType: schedule.examType,
    publisher: schedule.publisher,
    publishedAt: schedule.publishedAt,
    sourceUrl: schedule.sourceUrl,
    period: schedule.period,
    notes: schedule.notes,
    class: findScheduleClass(schedule, classCode),
    classSource: chosenClass ? "chosen" : classCode ? "detected" : null,
    detection,
    detected: detection === "detected" ? findScheduleClass(schedule, candidates[0]) : null,
    candidates: detection === "ambiguous"
      ? candidates.flatMap((code) => findScheduleClass(schedule, code) ?? [])
      : [],
    groupChoices: matched.groupChoices,
    count: extra.length,
  };

  return {
    ...base,
    semesters: semestersWith(base.semesters, schedule.semester),
    currentSemester: semester || base.currentSemester || schedule.semester,
    needSemester: false,
    list: [...ownExams, ...extra],
    classSchedule,
  };
}
