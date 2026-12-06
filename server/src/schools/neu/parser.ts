import type {
  CalendarResult,
  CalendarWeek,
  ExamRow,
  ExamsResult,
  GradeRow,
  GradesResult,
  ScheduleCell,
  ScheduleCourse,
  ScheduleResult,
  SemesterOption,
  UnscheduledCourse,
} from "../../services/jwxtParser";
import type { FreeRoomRow, FreeRoomSlot } from "../../services/jwxtRecords";
import { formatZfWeeks, shanghaiDate } from "../njmu/parser";

/**
 * 东北大学金智 EMAP 教务（jwxt.neu.edu.cn/jwapp）的接口转成站内统一的课表、校历、成绩、考试、空教室格式。
 * 学期代码本来就是「2026-2027-1」（1 秋、2 春、3 夏），和站内写法一致。
 * 上游行里的学号、姓名、班级代码和内部主键都不外传。
 */

type Row = Record<string, unknown>;

function text(value: unknown) {
  return value === null || value === undefined ? "" : String(value).replace(/\s+/gu, " ").trim();
}

function numberOrUndefined(value: unknown) {
  const raw = text(value);
  if (!raw) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function rows(value: unknown): Row[] {
  return Array.isArray(value) ? value.filter((item): item is Row => Boolean(item) && typeof item === "object" && !Array.isArray(item)) : [];
}

const SEMESTER_PATTERN = /^\d{4}-\d{4}-[1-3]$/u;

const TERM_NAMES: Record<string, string> = { "1": "秋季学期", "2": "春季学期", "3": "夏季学期" };

/** 「2026-2027-1」→「2026-2027学年秋季学期」，和教务上的写法一样。 */
export function neuSemesterLabel(value: string) {
  const match = value.match(/^(\d{4})-(\d{4})-(\d)$/u);
  if (!match) return value;
  return `${match[1]}-${match[2]}学年${TERM_NAMES[match[3]] ?? `第${match[3]}学期`}`;
}

export function sortSemesterNames(values: string[]) {
  return [...new Set(values.filter((value) => SEMESTER_PATTERN.test(value)))].sort((a, b) => b.localeCompare(a));
}

function semesterOptions(values: string[], current: string): SemesterOption[] {
  return sortSemesterNames([current, ...values]).map((value) => ({ value, label: neuSemesterLabel(value), current: value === current }));
}

// ============ 学期 ============

/** jwpubapp/modules/zdgl/xnxqcx.do：全校学期表，DM 是学期代码，SFSY 为 1 是在用的学期。 */
export function parseNeuSemesterList(input: unknown): string[] {
  return sortSemesterNames(rows((input as { datas?: { xnxqcx?: { rows?: unknown } } })?.datas?.xnxqcx?.rows)
    .filter((row) => String(row.SFSY ?? "1") !== "0")
    .map((row) => text(row.DM)));
}

/**
 * 学期下拉：入学那年秋季起，到当前学期的下一个（下学期课表排出来就能看）。
 * 入学年份取学号前四位；认不出时列最近四年。
 */
export function visibleNeuSemesters(all: string[], current: string, username: string, now = new Date()) {
  const year = Number(String(username).slice(0, 4));
  const thisYear = now.getFullYear();
  const enrolled = year >= 2000 && year <= thisYear ? year : thisYear - 4;
  const sorted = sortSemesterNames(all).reverse();
  const currentIndex = sorted.indexOf(current);
  const last = currentIndex >= 0 ? currentIndex + 1 : sorted.length - 1;
  return sorted.filter((value, index) => index <= last && Number(value.slice(0, 4)) >= enrolled && !value.endsWith("-3"));
}

// ============ 作息 ============

export type NeuPeriod = { id: number; name: string; start: string; end: string };

const CLOCK = /^\d{2}:\d{2}$/u;

/**
 * 课表每条课带起止节次和起止时间（例如 1-2 节 08:00-09:40），把起始节的开始时间、结束节的结束时间盖到默认作息上，
 * 学校改了作息也能跟上。
 */
export function neuPeriodsFromLessons(lessons: unknown, defaults: NeuPeriod[]): NeuPeriod[] {
  const byId = new Map(defaults.map((item) => [item.id, { ...item }]));
  for (const row of rows(lessons)) {
    const begin = Number(row.beginSection);
    const end = Number(row.endSection);
    const start = text(row.beginTime);
    const finish = text(row.endTime);
    const first = byId.get(begin);
    const last = byId.get(end);
    if (first && CLOCK.test(start)) first.start = start;
    if (last && CLOCK.test(finish)) last.end = finish;
  }
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

// ============ 课表 ============

/** 「11-12周,14-18周(双)」→ 周次数组；「(单)」「(双)」只管它前面那一段。 */
export function parseNeuWeeks(value: string): number[] {
  const weeks = new Set<number>();
  for (const part of value.split(/[,，]/u)) {
    const match = part.trim().match(/^(\d+)(?:-(\d+))?周?(?:[(（]([单双])[)）])?$/u);
    if (!match) continue;
    const from = Number(match[1]);
    const to = match[2] ? Number(match[2]) : from;
    if (!(from >= 1 && to >= from && to <= 60)) continue;
    for (let week = from; week <= to; week++) {
      if (match[3] === "单" && week % 2 === 0) continue;
      if (match[3] === "双" && week % 2 === 1) continue;
      weeks.add(week);
    }
  }
  return [...weeks].sort((a, b) => a - b);
}

export type NeuLessonSegment = { weeks: number[]; teachers: string[]; location?: string; cancelled: boolean };

/** 实验课的班级名单：「自动化2406(31)」「自动化2401（强基班)(16),自动化2406(16)」，括号里是人数。 */
const CLASS_LIST = /[(（]\d+[)）](?:[,，]|$)/u;
/** 实验分组：「第1实验班」。 */
const LAB_GROUP = /^第\d+实验班$/u;

/**
 * 地点后面实验课会跟着班级名单和分组，多个教室用逗号隔开、各自带校区前缀：
 * 「南湖校区信息学馆133,南湖校区信息学馆135 自动化2406(31)」→「信息学馆133、信息学馆135」。
 */
function cleanLocation(raw: string) {
  return raw.trim().split(/\s+/u)
    .filter((token) => token && !CLASS_LIST.test(token) && !LAB_GROUP.test(token))
    .map((token) => token.split(/[,，]/u).map((room) => room.replace(/^\S*?校区(?=\S)/u, "").trim()).filter(Boolean).join("、"))
    .filter(Boolean)
    .join(" ");
}

const WEEKS_PREFIX =/^((?:\d+(?:-\d+)?周?(?:[(（][单双][)）])?[,，]?)+)/u;

/**
 * cellWeekTeacherClassroomDetail 里的一行，一门课在这一格里按周次分的一段：
 * - 「11-12周,14-18周魏颖,林明秀  南湖校区 教304 」：周次、老师，两个空格后是校区和地点；
 * - 「1-8周(单) 张三 工程训练中心101房间 自动化2405 」：实践课，一个空格隔开老师、地点、班级；
 * - 地点写「停课」的是这几周不上，地点为空的是没排教室。
 */
export function parseNeuLessonSegment(raw: string): NeuLessonSegment | null {
  const line = String(raw ?? "").replace(/ /gu, " ").replace(/\s+$/u, "");
  const weekText = line.match(WEEKS_PREFIX)?.[1] ?? "";
  const weeks = parseNeuWeeks(weekText);
  if (!weeks.length) return null;
  const rest = line.slice(weekText.length);
  let teacherText = "";
  let location = "";
  if (/\s{2,}/u.test(rest)) {
    const cut = rest.search(/\s{2,}/u);
    teacherText = rest.slice(0, cut).trim();
    location = cleanLocation(rest.slice(cut).trim().replace(/^\S*校区(?:\s+|$)/u, ""));
  } else {
    const tokens = rest.trim().split(/\s+/u).filter(Boolean);
    const placeIndex = tokens.findIndex((token, index) => index > 0 || /\d|楼|馆|室|中心|房间/u.test(token));
    teacherText = placeIndex > 0 ? tokens.slice(0, placeIndex).join(" ") : "";
    location = placeIndex >= 0 ? tokens[placeIndex] : "";
  }
  const teachers = teacherText.split(/[,，、]/u).map((item) => item.trim()).filter(Boolean);
  const cancelled = location === "停课";
  return { weeks, teachers, location: cancelled || !location ? undefined : location, cancelled };
}

function formatSlotNote(start: number, end: number) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return start === end ? `${pad(start)}节` : `${pad(start)}-${pad(end)}节`;
}

function weekOptions(maxWeek: number, current: number): SemesterOption[] {
  return Array.from({ length: maxWeek }, (_, index) => ({
    value: String(index + 1),
    label: `第${index + 1}周`,
    current: index + 1 === current,
  }));
}

function teacherText(teachers: string[]) {
  return teachers.length > 3 ? `${teachers.slice(0, 3).join("、")}等${teachers.length}人` : teachers.join("、");
}

export type NeuScheduleArgs = { semester: string; week?: string; knownSemesters?: string[]; maxWeek?: number };

/** 没排具体时间的课：notArrangeList（网课、未排课）和 practiceList（实践周）。 */
function parseUnscheduled(detail: Row): UnscheduledCourse[] {
  const out: UnscheduledCourse[] = [];
  const seen = new Set<string>();
  for (const row of [...rows(detail.notArrangeList), ...rows(detail.practiceList)]) {
    const name = text(row.courseName);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const weeksAndTeachers = text(row.weeksAndTeachers);
    const weeks = weeksAndTeachers.match(WEEKS_PREFIX)?.[1];
    out.push({
      name,
      weeks: weeks || undefined,
      credits: numberOrUndefined(row.credit),
    });
  }
  return out;
}

/**
 * kbapp/api/wdkbcx/getMyScheduleDetail.do：arrangedList 每条是一门课在某天某几节，
 * 一格里按周次分成几段（各段地点可能不同，有的段停课），逐段拆开，同一门课同一时段同一地点的段合并。
 */
export function parseNeuSchedule(input: unknown, args: NeuScheduleArgs): ScheduleResult {
  const detail = ((input as { datas?: { getMyScheduleDetail?: unknown } })?.datas?.getMyScheduleDetail ?? null) as Row | null;
  const arranged = detail && Array.isArray(detail.arrangedList) ? rows(detail.arrangedList) : null;
  const merged = new Map<string, { day: number; start: number; course: ScheduleCourse; weeks: Set<number>; teachers: string[] }>();
  let maxWeek = 0;
  for (const row of arranged ?? []) {
    const name = text(row.courseName);
    const day = Number(row.dayOfWeek);
    const start = Number(row.beginSection);
    const end = Number(row.endSection);
    if (!name || !(day >= 1 && day <= 7) || !(start >= 1) || !(end >= start) || end > 20) continue;
    const segments = rows(row.cellWeekTeacherClassroomDetail)
      // 原文不能压空白：老师和地点之间靠两个空格分开。
      .map((cell) => parseNeuLessonSegment(typeof cell.text === "string" ? cell.text : ""))
      .filter((segment): segment is NeuLessonSegment => Boolean(segment) && !segment!.cancelled)
      // 学校一周从周日起（firstDayOfWeek=7）：第 N 周的星期日是那周周一前一天，站内按周一起排，是第 N-1 周的周日。
      .map((segment) => (day === 7 ? { ...segment, weeks: segment.weeks.map((week) => week - 1).filter((week) => week >= 1) } : segment))
      .filter((segment) => segment.weeks.length > 0);
    for (const segment of segments) {
      maxWeek = Math.max(maxWeek, ...segment.weeks);
      const location = segment.location;
      const key = [name, day, start, end, location ?? ""].join("|");
      const entry = merged.get(key) ?? {
        day,
        start,
        course: {
          name,
          weeks: "",
          weekList: [],
          location,
          slotNote: formatSlotNote(start, end),
          startSlot: start,
          endSlot: end,
          sourceKey: text(row.teachClassId) || text(row.courseSerialNo) || undefined,
        } as ScheduleCourse,
        weeks: new Set<number>(),
        teachers: [],
      };
      for (const week of segment.weeks) entry.weeks.add(week);
      for (const teacher of segment.teachers) if (!entry.teachers.includes(teacher)) entry.teachers.push(teacher);
      merged.set(key, entry);
    }
  }
  const byCell = new Map<string, ScheduleCell>();
  for (const { day, start, course, weeks, teachers } of merged.values()) {
    course.weekList = [...weeks].sort((a, b) => a - b);
    course.weeks = formatZfWeeks(course.weekList);
    if (teachers.length) course.teacher = teacherText(teachers);
    const bigSlot = Math.max(1, Math.ceil(start / 2));
    const cellKey = `${day}:${bigSlot}`;
    const cell = byCell.get(cellKey) ?? { day, bigSlot, courses: [] };
    cell.courses.push(course);
    byCell.set(cellKey, cell);
  }
  const cells = [...byCell.values()].sort((a, b) => a.day - b.day || a.bigSlot - b.bigSlot);
  const requestedWeek = Number(args.week) || 0;
  const unscheduled = detail ? parseUnscheduled(detail) : [];
  return {
    title: `${neuSemesterLabel(args.semester)}课表`,
    pageRecognized: arranged !== null,
    scope: "semester",
    semesters: semesterOptions(args.knownSemesters ?? [], args.semester),
    currentSemester: args.semester,
    weeks: weekOptions(Math.max(maxWeek, requestedWeek, args.maxWeek ?? 0, 20), requestedWeek),
    currentWeek: requestedWeek ? String(requestedWeek) : "",
    cells,
    ...(unscheduled.length ? { unscheduled } : {}),
  };
}

// ============ 校历 ============

export type NeuTermWeek = { week: number; start: string; end: string };

/** kbbpapp/api/schoolCalendar/getTermWeeks.do：每周的起止日期（周日到周六）。 */
export function parseNeuTermWeeks(input: unknown): NeuTermWeek[] {
  const list = rows((input as { datas?: { getTermWeeks?: unknown } })?.datas?.getTermWeeks);
  return list.flatMap((row) => {
    const week = Number(row.serialNumber);
    const start = text(row.startDate).slice(0, 10);
    const end = text(row.endDate).slice(0, 10);
    if (!(week >= 1) || !/^\d{4}-\d{2}-\d{2}$/u.test(start) || !/^\d{4}-\d{2}-\d{2}$/u.test(end)) return [];
    return [{ week, start, end }];
  }).sort((a, b) => a.week - b.week);
}

function addDays(ymd: string, days: number) {
  const [year, month, day] = ymd.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function mondayOf(ymd: string) {
  const [year, month, day] = ymd.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return addDays(ymd, weekday === 0 ? -6 : 1 - weekday);
}

/**
 * 学校的教学周从周日开始（第 1 周 08-30 周日到 09-05 周六）。站内按周一到周日排，
 * 第 1 周取学校第 1 周里的那个周一，之后每 7 天一周，周数和学校一致。
 */
export function buildNeuCalendar(
  semester: string,
  termWeeks: NeuTermWeek[],
  options: { semesters: string[]; periods?: NeuPeriod[]; now?: Date },
): CalendarResult | null {
  const first = termWeeks[0];
  if (!first) return null;
  const firstMonday = mondayOf(addDays(first.start, 1));
  const weeks: CalendarWeek[] = termWeeks.map((item, index) => {
    const monday = addDays(firstMonday, index * 7);
    const days = Array.from({ length: 7 }, (_, offset) => addDays(monday, offset));
    return { week: item.week, days, monday, sunday: days[6] };
  });
  const today = shanghaiDate(options.now);
  return {
    source: "modern",
    calendarSource: "teaching-calendar",
    semesters: semesterOptions(options.semesters, semester),
    currentSemester: semester,
    semesterStart: firstMonday,
    semesterEnd: weeks.at(-1)?.sunday ?? firstMonday,
    weeks,
    currentWeek: weeks.find((item) => item.days.includes(today))?.week ?? 0,
    today,
    periods: options.periods && options.periods.length ? options.periods : undefined,
  };
}

// ============ 成绩 ============

const GRADE_WORDS: Record<string, number> = { 优秀: 95, 优: 95, 良好: 85, 良: 85, 中等: 75, 中: 75, 及格: 65, 合格: 75, 通过: 75, 不及格: 0, 不合格: 0, 不通过: 0 };

/** cjzhcxapp/modules/wdcj/cxwdcj.do：datas.cxwdcj.rows，一行一门课的总评。SFYX 为 0 的是作废的成绩。 */
export function parseNeuGrades(input: unknown): GradesResult {
  const list: GradeRow[] = [];
  for (const row of rows((input as { datas?: { cxwdcj?: { rows?: unknown } } })?.datas?.cxwdcj?.rows)) {
    const courseName = text(row.KCM);
    const semester = text(row.XNXQDM);
    if (!courseName || !SEMESTER_PATTERN.test(semester)) continue;
    if (text(row.SFYX) === "0") continue;
    const score = text(row.XSZCJ) || text(row.ZCJ);
    const numeric = numberOrUndefined(score);
    const word = GRADE_WORDS[score];
    const remark = [
      text(row.CXCKDM_DISPLAY) && text(row.CXCKDM_DISPLAY) !== "首次修读" ? text(row.CXCKDM_DISPLAY) : "",
      text(row.SFJG) === "0" ? "未通过" : "",
      row.WPJ === true ? "未评教" : "",
    ].filter(Boolean).join(" · ");
    const grade: GradeRow = {
      semester,
      courseCode: text(row.KCH) || undefined,
      courseName,
      score,
      scoreNum: numeric ?? (word === undefined ? null : word),
      credits: numberOrUndefined(row.XF),
      gpa: numberOrUndefined(row.JD),
      courseAttr: text(row.KCXZDM_DISPLAY) || undefined,
      examType: text(row.KSLXDM_DISPLAY) || undefined,
    };
    const nature = text(row.KCLBDM_DISPLAY);
    if (nature) grade.courseNature = nature;
    if (remark) grade.remark = remark;
    list.push(grade);
  }
  list.sort((a, b) => b.semester.localeCompare(a.semester) || a.courseName.localeCompare(b.courseName, "zh-CN"));
  const semesters = sortSemesterNames(list.map((row) => row.semester))
    .map((value, index) => ({ value, label: neuSemesterLabel(value), current: index === 0 }));
  return { semesters, list };
}

// ============ 考试 ============

/**
 * wdkwapp/api/wdks/queryMyExamArrangeMent.do：datas 里 arranged（已排）和 notArranged（还没排时间地点）。
 * 已排的给「2027-01-06 13:50-15:50」，网页和原生从这串里读日期和时间。
 */
export function parseNeuExams(input: unknown, semester: string): ExamsResult {
  const datas = (input as { datas?: Record<string, unknown> })?.datas ?? {};
  const block = (Object.values(datas)[0] ?? {}) as Row;
  const list: ExamRow[] = [];
  for (const row of rows(block.arranged)) {
    const courseName = text(row.KCM);
    if (!courseName) continue;
    const date = text(row.KSRQ);
    const start = text(row.KSSJ);
    const end = text(row.JSSJ);
    const examTime = /^\d{4}-\d{2}-\d{2}$/u.test(date) ? `${date} ${start}${end ? `-${end}` : ""}`.trim() : text(row.KSSJMS);
    list.push({
      semester: text(row.XNXQDM) || semester,
      courseName,
      courseCode: text(row.KCH) || undefined,
      examTime: examTime || undefined,
      location: text(row.JASMC) || undefined,
      seat: text(row.ZWH) || undefined,
      examType: text(row.KSLXDM_DISPLAY) || undefined,
      examName: text(row.KSLXDM_DISPLAY) || undefined,
    });
  }
  for (const row of rows(block.notArranged)) {
    const courseName = text(row.KCM);
    if (!courseName || list.some((item) => item.courseName === courseName)) continue;
    list.push({
      semester: text(row.XNXQDM) || semester,
      courseName,
      courseCode: text(row.KCH) || undefined,
      examName: "待安排",
    });
  }
  list.sort((a, b) => String(a.examTime ?? "9999").localeCompare(String(b.examTime ?? "9999")));
  return { semesters: [{ value: semester, label: neuSemesterLabel(semester), current: true }], list };
}

// ============ 空闲教室 ============

/** 按大节各查一次：1-2、3-4、5-6、7-8、9-10、11-12。 */
export const NEU_ROOM_SLOTS: ReadonlyArray<{ from: number; to: number }> = [
  { from: 1, to: 2 },
  { from: 3, to: 4 },
  { from: 5, to: 6 },
  { from: 7, to: 8 },
  { from: 9, to: 10 },
  { from: 11, to: 12 },
];

/** 自习用不上的场地。 */
const NON_STUDY_ROOM = /体育|操场|球场|室外|实验|实训|机房|基地|大厅|线上|停课|形体|考场|电视台|制图/u;
/**
 * 能自习的教室类型（JASLXDM）：04 理论课教室、03 语音室、06 智慧教室等多媒体教室（混着琴房形体房，按名字再筛）。
 * 其余是体育场地、中心考场、实验室、制图室。
 */
const STUDY_ROOM_TYPES = new Set(["04", "03", "06"]);

/** kxjas/modules/kxjscxxs/cxkxjs.do：在 KSJC-JSJC 这几节整段空闲的教室，datas.cxkxjs.rows。 */
export function mergeNeuFreeRooms(
  results: Array<{ slot: { from: number; to: number }; rows: unknown }>,
  periods: NeuPeriod[],
): { slots: FreeRoomSlot[]; rooms: FreeRoomRow[] } {
  const timeOf = (id: number) => periods.find((item) => item.id === id);
  const slots: FreeRoomSlot[] = results.map(({ slot }) => ({
    name: `${slot.from}-${slot.to}节`,
    periods: `${slot.from}-${slot.to}`,
    start: timeOf(slot.from)?.start ?? "",
    end: timeOf(slot.to)?.end ?? "",
  }));
  const byName = new Map<string, { building?: string; seats?: number; free: Set<number> }>();
  results.forEach(({ rows: input }, index) => {
    for (const room of rows((input as { datas?: { cxkxjs?: { rows?: unknown } } })?.datas?.cxkxjs?.rows)) {
      const name = text(room.JASMC);
      if (!name || !STUDY_ROOM_TYPES.has(text(room.JASLXDM))) continue;
      // 楼名只有代码（00008）的是宿舍区、活动室，座位数写 1 的是占位场地。
      const building = /^[\w-]+$/u.test(text(room.JXLDM_DISPLAY)) ? "" : text(room.JXLDM_DISPLAY);
      if (!building || (numberOrUndefined(room.SKZWS) ?? 0) <= 1 || NON_STUDY_ROOM.test(`${building} ${name}`)) continue;
      const entry = byName.get(name) ?? {
        building: building || undefined,
        seats: numberOrUndefined(room.SKZWS),
        free: new Set<number>(),
      };
      entry.free.add(index);
      byName.set(name, entry);
    }
  });
  const rooms = [...byName.entries()].map(([name, entry]): FreeRoomRow => ({
    name,
    building: entry.building,
    seats: entry.seats && entry.seats > 1 ? entry.seats : undefined,
    states: slots.map((_, index) => (entry.free.has(index) ? "" : "class")),
  }));
  rooms.sort((a, b) => (a.building ?? "").localeCompare(b.building ?? "", "zh-CN") || a.name.localeCompare(b.name, "zh-CN", { numeric: true }));
  return { slots, rooms };
}
