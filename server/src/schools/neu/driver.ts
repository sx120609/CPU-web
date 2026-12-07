import crypto from "node:crypto";
import { Errors, HttpError } from "../../utils/response";
import { withCache } from "../../services/cache";
import type { JwxtRecordsArgs } from "../../services/jwxtRecords";
import { NEU_CAMPUS_PERIODS, NEU_DEFAULT_CAMPUS } from "./profile";
import { emapData, emapPost, loadSession } from "./client";
import {
  NEU_ROOM_SLOTS,
  buildNeuCalendar,
  mergeNeuFreeRooms,
  neuPeriodsFromLessons,
  neuSemesterLabel,
  parseNeuExams,
  parseNeuGrades,
  parseNeuSchedule,
  parseNeuSemesterList,
  parseNeuTermWeeks,
  visibleNeuSemesters,
  type NeuPeriod,
  type NeuTermWeek,
} from "./parser";

/** 东北大学教务（经 WebVPN 的金智 EMAP）的查询，返回值和药大那套（jwxtFacade）同形，路由和课表缓存层不用区分学校。 */

export { beginLogin, logout, submitLogin, isNeuToken } from "./client";

const API = {
  currentSemester: { app: "kbapp", path: "modules/qxkbcx/cxdqxnxq.do" },
  semesterList: { app: "jwpubapp", path: "modules/zdgl/xnxqcx.do", via: "kbapp" },
  termWeeks: { app: "kbbpapp", path: "api/schoolCalendar/getTermWeeks.do", via: "kbapp" },
  campus: { app: "kbapp", path: "api/wdkbcx/getMyScheduledCampus.do" },
  schedule: { app: "kbapp", path: "api/wdkbcx/getMyScheduleDetail.do" },
  grades: { app: "cjzhcxapp", path: "modules/wdcj/cxwdcj.do" },
  exams: { app: "wdkwapp", path: "api/wdks/queryMyExamArrangeMent.do" },
  freeRooms: { app: "kxjas", path: "modules/kxjscxxs/cxkxjs.do" },
} as const;

function unsupported(): never {
  throw Errors.notFound("东北大学教务暂不支持这项查询");
}

export async function getStatus(token: string | undefined | null) {
  const session = await loadSession(token);
  return session ? { active: true, since: session.createdAt, username: session.username } : { active: false };
}

export async function sessionStats() {
  return { active: 0, pending: 0 };
}

/**
 * 全校共用的缓存：缓存为空时同时来的几个人会等同一次加载，加载用的是先到那个人的教务登录。
 * 那个人的登录过期了，不能让后面的人跟着收到“请重新登录”，改用自己的登录再取一次。
 */
async function sharedWithCache<T>(domain: string, parts: Array<string | number>, ttlMs: number, loader: () => Promise<T>) {
  try {
    return await withCache(domain, parts, ttlMs, loader);
  } catch (error) {
    if (error instanceof HttpError && error.status === 401) return loader();
    throw error;
  }
}

// ============ 学期、教学周、校区 ============

type Context = { current: string; all: string[] };

const SEMESTERS_CACHE_TTL_MS = 60 * 60_000;

/** 当前学期和全校学期表全校一样，各实例共用一份，一小时内不再取。 */
async function context(token: string): Promise<Context> {
  return sharedWithCache("neu-semesters", ["v1"], SEMESTERS_CACHE_TTL_MS, async () => {
    const current = String(emapData<{ XNXQDM?: unknown }>(await emapPost(token, API.currentSemester), "cxdqxnxq")?.XNXQDM ?? "").trim();
    const all = parseNeuSemesterList(await emapPost(token, { ...API.semesterList, form: { pageSize: "200", pageNumber: "1" } }));
    if (!/^\d{4}-\d{4}-[1-3]$/u.test(current)) throw Errors.badGateway("东北大学教务没有返回当前学期");
    return { current, all };
  });
}

async function visibleSemesters(token: string, ctx: Context) {
  const session = await loadSession(token);
  return visibleNeuSemesters(ctx.all, ctx.current, session?.username ?? "");
}

function findSemester(ctx: Context, name: string) {
  const value = String(name || "").trim();
  if (!value) return ctx.current;
  if (!/^\d{4}-\d{4}-[1-3]$/u.test(value) || (ctx.all.length && !ctx.all.includes(value) && value !== ctx.current)) {
    throw Errors.badRequest("学期格式不正确");
  }
  return value;
}

const TERM_WEEKS_TTL_MS = 6 * 60 * 60_000;

/** 学期的教学周全校一样，按学期共用几小时；学校还没维护校历的学期为空。 */
async function termWeeks(token: string, semester: string): Promise<NeuTermWeek[]> {
  return sharedWithCache("neu-term-weeks", [semester], TERM_WEEKS_TTL_MS, async () =>
    parseNeuTermWeeks(await emapPost(token, { ...API.termWeeks, form: { XNXQDM: semester } }).catch((error) => {
      if (error instanceof HttpError && error.status === 401) throw error;
      return null;
    })));
}

const CAMPUS_CACHE_TTL_MS = 7 * 24 * 60 * 60_000;

/** 学生在哪个校区上课：每人每学期一份。教务给的是「排了课的校区」，取第一个。 */
async function studentCampus(token: string, semester: string): Promise<string> {
  const session = await loadSession(token);
  const owner = crypto.createHash("sha256").update(`${session?.username ?? token}`).digest("hex").slice(0, 32);
  return withCache("neu-student-campus", [owner, semester], CAMPUS_CACHE_TTL_MS, async () => {
    const list = emapData<Array<{ id?: unknown }>>(await emapPost(token, { ...API.campus, form: { XNXQDM: semester } }), "getMyScheduledCampus");
    const id = String((Array.isArray(list) ? list[0]?.id : "") ?? "").trim();
    return id && NEU_CAMPUS_PERIODS[id] ? id : NEU_DEFAULT_CAMPUS;
  }).catch((error) => {
    if (error instanceof HttpError && error.status === 401) throw error;
    return NEU_DEFAULT_CAMPUS;
  });
}

function campusPeriods(campus: string): NeuPeriod[] {
  return (NEU_CAMPUS_PERIODS[campus] ?? NEU_CAMPUS_PERIODS[NEU_DEFAULT_CAMPUS]).map((item) => ({ id: item.no, name: item.name, start: item.start, end: item.end }));
}

async function loadScheduleDetail(token: string, semester: string, campus: string) {
  return emapPost(token, { ...API.schedule, form: { XNXQDM: semester, XQDM: campus } });
}

function arrangedLessons(detail: unknown) {
  return (detail as { datas?: { getMyScheduleDetail?: { arrangedList?: unknown } } })?.datas?.getMyScheduleDetail?.arrangedList;
}

// ============ 校历、课表 ============

export async function getCalendar(token: string, args: { semester?: string } = {}) {
  const ctx = await context(token);
  const semester = findSemester(ctx, String(args.semester ?? ""));
  const [weeks, campus, semesters] = await Promise.all([termWeeks(token, semester), studentCampus(token, semester), visibleSemesters(token, ctx)]);
  const detail = await loadScheduleDetail(token, semester, campus).catch((error) => {
    if (error instanceof HttpError && error.status === 401) throw error;
    return null;
  });
  const periods = neuPeriodsFromLessons(arrangedLessons(detail), campusPeriods(campus));
  const calendar = buildNeuCalendar(semester, weeks, { semesters, periods });
  if (!calendar) throw Errors.badGateway(`东北大学教务还没有维护${neuSemesterLabel(semester)}的校历`);
  return { ...calendar, source: "modern" as const };
}

export async function getSchedule(token: string, args: { semester?: string; week?: string } = {}) {
  const ctx = await context(token);
  const semester = findSemester(ctx, String(args.semester || ""));
  const [campus, semesters, weeks] = await Promise.all([studentCampus(token, semester), visibleSemesters(token, ctx), termWeeks(token, semester)]);
  const detail = await loadScheduleDetail(token, semester, campus);
  const parsed = parseNeuSchedule(detail, { semester, week: args.week, knownSemesters: semesters, maxWeek: weeks.length });
  return { ...parsed, source: "modern" as const };
}

// ============ 成绩、考试 ============

export async function getGrades(token: string, args: { semester?: string } = {}) {
  const parsed = parseNeuGrades(await emapPost(token, { ...API.grades, form: { pageSize: "1000", pageNumber: "1" } }));
  const semester = String(args.semester || "").trim();
  const list = semester ? parsed.list.filter((row) => row.semester === semester) : parsed.list;
  return { ...parsed, list, source: "modern" as const };
}

export async function getMidtermGrades(_token: string, _args: { semester?: string } = {}) {
  return { semesters: [], list: [], source: "modern" as const };
}

export async function getExams(token: string, args: { semester?: string; type?: string } = {}) {
  const ctx = await context(token);
  const semester = findSemester(ctx, String(args.semester || ""));
  const [raw, visible] = await Promise.all([
    emapPost(token, { ...API.exams, form: { XNXQDM: semester } }),
    visibleSemesters(token, ctx),
  ]);
  const parsed = parseNeuExams(raw, semester);
  const semesters = visible.filter((value) => value <= ctx.current).sort((a, b) => b.localeCompare(a))
    .map((value) => ({ value, label: neuSemesterLabel(value), current: value === semester }));
  return {
    semesters: semesters.some((item) => item.current) ? semesters : parsed.semesters,
    list: parsed.list,
    currentSemester: semester,
    source: "modern" as const,
  };
}

export async function getProgress(_token: string): Promise<never> {
  return unsupported();
}

// ============ 空闲教室 ============

/** 空教室按校区和日期全校共用：同一天同一校区谁查都一样。过期后先给旧结果，后台再刷新。 */
const FREE_ROOMS_CACHE_TTL_MS = 10 * 60_000;

async function loadFreeRooms(token: string, args: JwxtRecordsArgs) {
  const ctx = await context(token);
  const weeks = await termWeeks(token, ctx.current);
  const calendar = buildNeuCalendar(ctx.current, weeks, { semesters: [] });
  if (!calendar) throw Errors.badGateway("东北大学教务暂未返回本学期的教学周");
  const date = String(args.date || "").trim() || calendar.today;
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(date)) throw Errors.badRequest("日期格式不正确");
  const week = calendar.weeks.find((item) => item.days.includes(date));
  if (!week) throw Errors.badRequest("所选日期不在本学期的教学周内");
  const day = week.days.indexOf(date) + 1;
  const campus = await studentCampus(token, ctx.current);
  const periods = campusPeriods(campus);
  const { slots, rooms } = await sharedWithCache(
    "neu-free-rooms",
    [campus, date],
    FREE_ROOMS_CACHE_TTL_MS,
    () => queryFreeRooms(token, campus, date, periods),
  );
  return { kind: "free-rooms" as const, semester: ctx.current, date, week: week.week, day, slots, rooms };
}

/** 按大节依次向学校查（别对学校并发打一串请求），拼成每间教室各段的占用。 */
async function queryFreeRooms(token: string, campus: string, date: string, periods: NeuPeriod[]) {
  const results = [];
  for (const slot of NEU_ROOM_SLOTS) {
    const conditions = [
      { name: "XXXQDM", value: campus, linkOpt: "AND", builder: "equal" },
      { name: "KXRQ", value: date, linkOpt: "AND", builder: "equal" },
      { name: "KSJC", value: String(slot.from), linkOpt: "AND", builder: "equal" },
      { name: "JSJC", value: String(slot.to), linkOpt: "AND", builder: "equal" },
    ];
    const rows = await emapPost(token, {
      ...API.freeRooms,
      form: {
        XXXQDM: campus,
        KXRQ: date,
        KSJC: String(slot.from),
        JSJC: String(slot.to),
        querySetting: JSON.stringify(conditions),
        pageSize: "3000",
        pageNumber: "1",
      },
    });
    results.push({ slot, rows });
  }
  return mergeNeuFreeRooms(results, periods);
}

export async function getRecords(token: string, args: JwxtRecordsArgs) {
  if (args.kind === "free-rooms") return loadFreeRooms(token, args);
  return unsupported();
}

export const getPyfa = unsupported;
export const getIApps = unsupported;
export const getPortalNotices = unsupported;
export const getGraduateSchedule = unsupported;
export const debugSnapshot = unsupported;
