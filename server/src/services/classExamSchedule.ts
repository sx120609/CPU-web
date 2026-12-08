/**
 * 按班级考试安排（学校公布的考试日程表）怎么对到一个学生身上。纯函数，不碰网络和缓存。
 *
 * 表里一行是“一门课 × 一个上课班级”，班级有三种写法：
 * - 8 位行政班编号（如 24201505），整班一个考场；
 * - 分级教学班（如大学英语的 “B15+B16”），按学生自己的英语分级班；
 * - 重修（“重修4人”），这门课所有重修的同学一个考场。
 *
 * 学生的班级从教务“本学期课程”每门课的上课班级（“药化[24201503-24201505]班”这类写法）里认：
 * 出现在最多门课里的那个编号就是自己的行政班。认不准时让学生自己选，选择优先于识别。
 */
import { CLASS_EXAM_COLUMNS, type ClassExamSchedule } from "../schools/classExamTypes";

export type ClassExamKind = "class" | "group" | "retake";

export interface ClassExamEntry {
  courseCode: string;
  courseName: string;
  kind: ClassExamKind;
  /** 行政班编号；分级班和重修没有。 */
  classCode?: string;
  /** 表里的上课班级名称原文，如 “药化24201505”“B15+B16”“重修4人”。 */
  className: string;
  /** 分级班拆开后的各个班，如 ["B15", "B16"]。 */
  groups?: string[];
  grade: string;
  department: string;
  room: string;
  date: string;
  start: string;
  end: string;
}

export interface ClassOption {
  code: string;
  name: string;
  grade: string;
}

/** 和教务考试安排同一套字段，另带这场考试是怎么对上的。 */
export interface ClassExamItem {
  semester: string;
  courseCode: string;
  courseName: string;
  examTime: string;
  location?: string;
  examType: string;
  examName: string;
  /**
   * 按什么对上的：本班、分级班、重修；pending 是要先选分级班才知道考场，
   * pendingClass 是还没定下自己是哪个班、几个可能的班同一时间考但考场不同。
   */
  arrangement: ClassExamKind | "pending" | "pendingClass";
  /** 对上的那一行的上课班级名称。 */
  arrangedFor?: string;
  department?: string;
}

export interface StudentCourseHint {
  courseCode?: string;
  courseName?: string;
  /** 教务给的上课班级，如 “药化[24201503-24201505]班,药剂[24201307-24201308]班”。 */
  className?: string;
  /** 教务给的分组名。 */
  group?: string;
}

export interface GroupChoiceInfo {
  courseCode: string;
  courseName: string;
  options: string[];
  chosen: string | null;
}

const CLASS_CODE = /^\d{8}$/;
const RANGE_PATTERN = /\[(\d{8})\s*-\s*(\d{8})\]/g;
const SINGLE_PATTERN = /(?<!\d)(\d{8})(?!\d)/g;
const MAX_RANGE_SPAN = 60;

const entriesCache = new WeakMap<ClassExamSchedule, ClassExamEntry[]>();

export function classExamEntries(schedule: ClassExamSchedule): ClassExamEntry[] {
  const cached = entriesCache.get(schedule);
  if (cached) return cached;
  const columns = schedule.table.columns;
  const index = Object.fromEntries(CLASS_EXAM_COLUMNS.map((name) => [name, columns.indexOf(name)])) as Record<typeof CLASS_EXAM_COLUMNS[number], number>;
  const missing = CLASS_EXAM_COLUMNS.filter((name) => index[name] < 0);
  if (missing.length) throw new Error(`考试日程 ${schedule.id} 缺少列：${missing.join("、")}`);
  const entries = schedule.table.rows.map((row): ClassExamEntry => {
    const cell = (name: typeof CLASS_EXAM_COLUMNS[number]) => String(row[index[name]] ?? "").trim();
    const classCode = cell("classCode");
    const className = cell("className");
    const kind: ClassExamKind = CLASS_CODE.test(classCode) ? "class" : /^重修/u.test(className) ? "retake" : "group";
    return {
      courseCode: cell("courseCode"),
      courseName: cell("courseName"),
      kind,
      ...(kind === "class" ? { classCode } : {}),
      className,
      ...(kind === "group" ? { groups: splitGroups(className) } : {}),
      grade: cell("grade"),
      department: cell("department"),
      room: cell("room"),
      date: cell("date"),
      start: cell("start"),
      end: cell("end"),
    };
  });
  entriesCache.set(schedule, entries);
  return entries;
}

function splitGroups(label: string) {
  return label.split(/[+＋、,，\s]+/u).map((part) => part.trim().toUpperCase()).filter(Boolean);
}

/** 上课班级文字里的行政班编号：区间 [24201503-24201505] 展开，单个编号照收。 */
export function parseClassCodes(text: string | undefined | null): string[] {
  const value = String(text ?? "");
  const codes = new Set<string>();
  const rest = value.replace(RANGE_PATTERN, (_, from: string, to: string) => {
    const start = Number(from);
    const end = Number(to);
    if (from.slice(0, 6) === to.slice(0, 6) && end >= start && end - start <= MAX_RANGE_SPAN) {
      for (let code = start; code <= end; code += 1) codes.add(String(code));
    } else {
      codes.add(from);
      codes.add(to);
    }
    return " ";
  });
  for (const match of rest.matchAll(SINGLE_PATTERN)) codes.add(match[1]);
  return [...codes];
}

/** 表里所有行政班，按年级从新到旧、编号从小到大。 */
export function listScheduleClasses(schedule: ClassExamSchedule): ClassOption[] {
  const byCode = new Map<string, ClassOption>();
  for (const entry of classExamEntries(schedule)) {
    if (entry.kind !== "class" || !entry.classCode || byCode.has(entry.classCode)) continue;
    byCode.set(entry.classCode, { code: entry.classCode, name: entry.className, grade: entry.grade });
  }
  return [...byCode.values()].sort((a, b) => (b.grade.localeCompare(a.grade) || a.code.localeCompare(b.code)));
}

export function findScheduleClass(schedule: ClassExamSchedule, code: string | null | undefined): ClassOption | null {
  if (!code) return null;
  return listScheduleClasses(schedule).find((item) => item.code === code) ?? null;
}

/**
 * 认学生的行政班：数每个编号出现在几门课里，取最多的；并列时留在考试表里出现过的。
 * 返回候选，恰好一个才算认出来。
 */
export function inferClassCandidates(courses: readonly StudentCourseHint[], schedule: ClassExamSchedule): string[] {
  const counts = new Map<string, number>();
  for (const course of courses) {
    for (const code of parseClassCodes(course.className)) counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  if (!counts.size) return [];
  const known = new Set(listScheduleClasses(schedule).map((item) => item.code));
  const ranked = [...counts.entries()].filter(([code]) => known.has(code));
  const pool = ranked.length ? ranked : [...counts.entries()];
  const top = Math.max(...pool.map(([, count]) => count));
  return pool.filter(([, count]) => count === top).map(([code]) => code).sort();
}

/** 分级班的选项（只看学生这门课用得到的那几行）。 */
function groupOptions(entries: ClassExamEntry[]) {
  const options = new Set<string>();
  for (const entry of entries) for (const group of entry.groups ?? []) options.add(group);
  return [...options].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
}

/** 从教务给的分组名、上课班级里找分级班（如 “B15”），只认唯一的一个。 */
function detectGroup(course: StudentCourseHint | undefined, options: string[]) {
  if (!course) return null;
  const text = `${course.group ?? ""} ${course.className ?? ""}`.toUpperCase();
  const found = options.filter((option) => new RegExp(`(?<![A-Z0-9])${option}(?![0-9])`, "u").test(text));
  return found.length === 1 ? found[0] : null;
}

function examTime(entry: ClassExamEntry) {
  return `${entry.date} ${entry.start}-${entry.end}`;
}

function item(schedule: ClassExamSchedule, entry: ClassExamEntry, arrangement: ClassExamItem["arrangement"], location?: string): ClassExamItem {
  return {
    semester: schedule.semester,
    courseCode: entry.courseCode,
    courseName: entry.courseName,
    examTime: examTime(entry),
    ...(location ? { location } : {}),
    examType: schedule.examType,
    examName: schedule.title,
    arrangement,
    ...(arrangement === "pending" || arrangement === "pendingClass"
      ? {}
      : { arrangedFor: arrangement === "retake" ? "重修（补修）" : entry.className }),
    ...(entry.department ? { department: entry.department } : {}),
  };
}

export interface MatchInput {
  classCode: string | null;
  /** 没定下班级时，从课程里认出的几个可能的班（自动识别拿不准时）。 */
  candidates?: readonly string[];
  /** 教务里本学期的课；取不到时为 null，只按班级排。 */
  courses: readonly StudentCourseHint[] | null;
  /** 学生选过的分级班（按课程编号）。 */
  groups?: Readonly<Record<string, string>>;
}

export interface MatchResult {
  list: ClassExamItem[];
  /** 要选分级班才知道考场的课。 */
  groupChoices: GroupChoiceInfo[];
}

/** 同一门课几个班的行：时间一致才列；考场也一致就直接给考场，否则先列时间。 */
function sharedClassItem(schedule: ClassExamSchedule, rows: ClassExamEntry[]) {
  if (!rows.length || new Set(rows.map(examTime)).size !== 1) return null;
  const rooms = new Set(rows.map((entry) => entry.room).filter(Boolean));
  if (rows.length === 1 || rooms.size === 1) {
    const base = item(schedule, rows[0], "class", rows[0].room);
    if (rows.length > 1) base.arrangedFor = classListLabel(rows);
    return base;
  }
  return item(schedule, rows[0], "pendingClass");
}

function classListLabel(rows: ClassExamEntry[]) {
  const names = [...new Set(rows.map((entry) => entry.className))];
  return names.length > 3 ? `${names.slice(0, 3).join("、")}等 ${names.length} 个班` : names.join("、");
}

/**
 * 排出一个学生的考试：
 * - 本班的每一行；
 * - 学生这学期选了、按分级班考的课：选过（或认出）分级班就给那个考场，否则先列时间、等学生选；
 * - 学生这学期选了、跟自己班（或自动识别出的几个可能的班）一起上的课，本班行不在表里时，
 *   按这门课上课班级的行给（时间一致才给，考场不一致只给时间）；
 * - 学生这学期选了、上课班级里没有自己班、又有重修考场的课：给重修考场。
 *   不知道自己是哪个班时分不清是重修还是跟别的班上，重修考场不给。
 * 不知道学生选了哪些课时，分级班的课按年级判断要不要列出来，重修不列。
 */
export function matchClassExams(schedule: ClassExamSchedule, input: MatchInput): MatchResult {
  const entries = classExamEntries(schedule);
  const list: ClassExamItem[] = [];
  const groupChoices: GroupChoiceInfo[] = [];
  const covered = new Set<string>();
  const ownClass = input.classCode ? findScheduleClass(schedule, input.classCode) : null;

  if (input.classCode) {
    for (const entry of entries) {
      if (entry.kind !== "class" || entry.classCode !== input.classCode) continue;
      list.push(item(schedule, entry, "class", entry.room));
      covered.add(entry.courseCode);
    }
  }

  const coursesByCode = new Map<string, StudentCourseHint>();
  for (const course of input.courses ?? []) {
    const code = String(course.courseCode ?? "").trim();
    if (code && !coursesByCode.has(code)) coursesByCode.set(code, course);
  }

  const groupEntriesByCourse = new Map<string, ClassExamEntry[]>();
  for (const entry of entries) {
    if (entry.kind !== "group") continue;
    const bucket = groupEntriesByCourse.get(entry.courseCode) ?? [];
    bucket.push(entry);
    groupEntriesByCourse.set(entry.courseCode, bucket);
  }
  for (const [courseCode, bucket] of groupEntriesByCourse) {
    if (covered.has(courseCode)) continue;
    const takes = input.courses
      ? coursesByCode.has(courseCode)
      : Boolean(ownClass && bucket.some((entry) => entry.grade === ownClass.grade));
    if (!takes) continue;
    const options = groupOptions(bucket);
    const saved = input.groups?.[courseCode]?.toUpperCase() ?? null;
    const chosen = (saved && options.includes(saved) ? saved : null) ?? detectGroup(coursesByCode.get(courseCode), options);
    const first = bucket[0];
    groupChoices.push({ courseCode, courseName: first.courseName, options, chosen });
    const match = chosen ? bucket.find((entry) => entry.groups?.includes(chosen)) : undefined;
    if (match) list.push(item(schedule, match, "group", match.room));
    else {
      // 同一门课各分级班的时间不一定相同；一致时先把时间列出来。
      const times = new Set(bucket.map(examTime));
      if (times.size === 1) list.push(item(schedule, first, "pending"));
    }
    covered.add(courseCode);
  }

  if (input.courses) {
    const ownCodes = input.classCode ? [input.classCode] : [...(input.candidates ?? [])];
    const ownGrades = new Set(ownCodes.map((code) => findScheduleClass(schedule, code)?.grade ?? ""));
    const ownGrade = ownGrades.size === 1 ? [...ownGrades][0] : "";
    const classRowsByCourse = new Map<string, ClassExamEntry[]>();
    const retakeByCourse = new Map<string, ClassExamEntry>();
    for (const entry of entries) {
      if (entry.kind === "class") {
        const bucket = classRowsByCourse.get(entry.courseCode) ?? [];
        bucket.push(entry);
        classRowsByCourse.set(entry.courseCode, bucket);
      } else if (entry.kind === "retake" && !retakeByCourse.has(entry.courseCode)) {
        retakeByCourse.set(entry.courseCode, entry);
      }
    }
    for (const [courseCode, course] of coursesByCode) {
      if (covered.has(courseCode)) continue;
      const codes = parseClassCodes(course.className);
      const classRows = (classRowsByCourse.get(courseCode) ?? []).filter((entry) => Boolean(entry.classCode && codes.includes(entry.classCode)));
      const withOwnClass = ownCodes.some((code) => codes.includes(code));
      let found: ClassExamItem | null = null;
      if (withOwnClass) {
        const own = classRows.filter((entry) => Boolean(entry.classCode && ownCodes.includes(entry.classCode)));
        found = sharedClassItem(schedule, own.length ? own : classRows);
      } else if (ownCodes.length) {
        const retake = retakeByCourse.get(courseCode);
        // 跟低年级（入学年份更晚）的班上、或这门课没有正常班的考试，才当重修；跟同年级的班上的，按那几个班的考场给。
        // 上课班级里认不出班号（如“体育3班”）时看这门课所有正常班。
        const reference = codes.length ? classRows : classRowsByCourse.get(courseCode) ?? [];
        const looksRetake = !reference.length
          || Boolean(ownGrade && reference.every((entry) => entry.grade && entry.grade > ownGrade));
        found = retake && looksRetake ? item(schedule, retake, "retake", retake.room) : sharedClassItem(schedule, classRows);
      }
      if (!found) continue;
      list.push(found);
      covered.add(courseCode);
    }
  }

  list.sort((a, b) => a.examTime.localeCompare(b.examTime) || a.courseName.localeCompare(b.courseName, "zh-CN"));
  return { list, groupChoices };
}

/** 学生请求的学期、类别下该用哪一份表：没指定学期时取当前学期的，没有就取最新一份。 */
export function pickClassExamSchedule(
  schedules: readonly ClassExamSchedule[] | undefined,
  args: { semester?: string; type?: string; currentSemester?: string },
): ClassExamSchedule | null {
  if (!schedules?.length) return null;
  const type = String(args.type ?? "").trim();
  const candidates = schedules.filter((schedule) => !type || schedule.examTypeCode === type);
  const semester = String(args.semester ?? "").trim();
  if (semester) return candidates.find((schedule) => schedule.semester === semester) ?? null;
  const current = String(args.currentSemester ?? "").trim();
  return (current && candidates.find((schedule) => schedule.semester === current)) || candidates[0] || null;
}

export function findClassExamSchedule(schedules: readonly ClassExamSchedule[] | undefined, id: string) {
  return schedules?.find((schedule) => schedule.id === id) ?? null;
}

export function isValidGroupChoice(schedule: ClassExamSchedule, courseCode: string, group: string) {
  const upper = group.toUpperCase();
  return classExamEntries(schedule).some((entry) => entry.kind === "group" && entry.courseCode === courseCode && entry.groups?.includes(upper));
}
