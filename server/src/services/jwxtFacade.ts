import crypto from "node:crypto";
import {
  beginLogin,
  submitLogin,
  submitLoginForHandoff,
  consumeLoginHandoff,
  logout as clientLogout,
  getSession,
  sessionStats as clientSessionStats,
  jwxtFetchModernHtml,
  jwxtDownloadModernPdf,
  jwxtFetchEcertTranscriptPdf,
  fetchIServiceApps,
  fetchIServiceIcon,
  fetchPortalNoticePage,
  jwxtDebugSnapshot,
  exportSessionSnapshot,
  importSessionSnapshot,
} from "./jwxtClient";
import { getGraduateSchedule as getGraduateScheduleLive } from "./graduateScheduleService";
import {
  parseExams,
  parseGradeBreakdown,
  parseModernMidtermGrades,
  parseGrades,
  parseProgress,
  parsePyfa,
  parseSchedule,
  type GradeBreakdown,
  type GradesResult,
} from "./jwxtParser";
import { isRecognizableUndergraduateSchedule } from "./academicIdentityDetection";
import { Errors } from "../utils/response";
import { loadModernScheduleCalendar } from "./scheduleCalendarSource";
import { loadJwxtRecords, type JwxtRecordsArgs } from "./jwxtRecords";

const MODERN_GRADES_CACHE_TTL_MS = 30 * 60_000;
const MODERN_GRADES_CACHE_MAX_ENTRIES = 128;
const MODERN_GRADE_DETAIL_CONCURRENCY = 8;
const modernGradesCache = new Map<string, { expiresAt: number; promise: Promise<GradesResult> }>();

function isUnauthorizedUpstreamError(error: unknown) {
  const candidate = error as { status?: unknown; code?: unknown } | null | undefined;
  return Number(candidate?.status || 0) === 401 || Number(candidate?.code || 0) === 4001;
}

async function fromModern<T extends object>(load: () => Promise<T>) {
  return { ...await load(), source: "modern" as const };
}

function modernGradesCachePrefix(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function modernGradesCacheKey(token: string, semester: string) {
  return `${modernGradesCachePrefix(token)}:${semester || "_"}`;
}

function pruneModernGradesCache() {
  const now = Date.now();
  for (const [key, entry] of modernGradesCache) {
    if (entry.expiresAt <= now) modernGradesCache.delete(key);
  }
  while (modernGradesCache.size >= MODERN_GRADES_CACHE_MAX_ENTRIES) {
    const oldest = modernGradesCache.keys().next().value;
    if (!oldest) break;
    modernGradesCache.delete(oldest);
  }
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>) {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await worker(items[index]);
    }
  }));
  return results;
}

function modernGradeDetailPath(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  const row = value as Record<string, unknown>;
  const params = new URLSearchParams();
  for (const key of ["xs0101id", "jx0404id", "cj0708id"] as const) {
    const text = String(row[key] ?? "").trim();
    if (!text) return "";
    params.set(key, text);
  }
  const total = String(row.zcjstr ?? row.zcj ?? "").trim();
  if (!total) return "";
  params.set("zcj", total);
  return `/jsxsd/kscj/pscj_list.do?${params.toString()}`;
}

async function enrichModernGradeBreakdowns(token: string, listText: string) {
  let envelope: Record<string, unknown> & { data: unknown[] };
  try {
    const parsed = JSON.parse(listText) as Record<string, unknown> & { data?: unknown[] };
    if (!Array.isArray(parsed.data)) return listText;
    envelope = { ...parsed, data: parsed.data };
  } catch {
    return listText;
  }

  // Detail IDs come only from the authenticated student's own grade list and never leave the server.
  const paths = Array.from(new Set(envelope.data.map(modernGradeDetailPath).filter(Boolean)));
  let failureCount = 0;
  const details = await mapWithConcurrency(paths, MODERN_GRADE_DETAIL_CONCURRENCY, async (path) => {
    try {
      const html = await jwxtFetchModernHtml(token, path, { persistSession: false });
      return [path, parseGradeBreakdown(html)] as const;
    } catch (error) {
      if (isUnauthorizedUpstreamError(error)) throw error;
      failureCount += 1;
      return [path, null] as const;
    }
  });
  if (failureCount) {
    console.warn(`[jwxt] ${failureCount}/${paths.length} grade breakdown request(s) failed; totals were preserved`);
  }

  const byPath = new Map<string, GradeBreakdown | null>(details);
  return JSON.stringify({
    ...envelope,
    data: envelope.data.map((value) => {
      const detail = byPath.get(modernGradeDetailPath(value));
      return detail && value && typeof value === "object" && !Array.isArray(value)
        ? { ...value, ...detail }
        : value;
    }),
  });
}

/** 查“全部学期”时额外按学期单独补查的个数上限。 */
const MODERN_GRADES_EXTRA_SEMESTERS = 2;

/**
 * 教务“全部学期”查询有时漏掉刚出分的本学期（学生在教务里单选本学期能看到，全部学期里却没有）。
 * 取查询页下拉里比列表中最新学期还新的学期，最多两个，单独补查。
 */
export function gradeSemestersToBackfill(listedSemesters: string[], optionSemesters: string[]) {
  const latest = listedSemesters.map((value) => value.trim()).filter(Boolean).sort().pop() ?? "";
  return Array.from(new Set(optionSemesters.map((value) => value.trim())))
    .filter((value) => /^\d{4}-\d{4}-\d$/.test(value) && value > latest)
    .sort()
    .reverse()
    .slice(0, MODERN_GRADES_EXTRA_SEMESTERS);
}

function gradeListRows(text: string) {
  try {
    const parsed = JSON.parse(text) as { data?: unknown };
    return Array.isArray(parsed.data) ? parsed.data : null;
  } catch {
    return null;
  }
}

function gradeRowSemester(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  const row = value as Record<string, unknown>;
  return String(row.xnxqid ?? row.kksj ?? "").trim();
}

async function backfillRecentGradeSemesters(token: string, listText: string, queryHtml: string) {
  const rows = gradeListRows(listText);
  if (!rows) return listText;
  const missing = gradeSemestersToBackfill(
    rows.map(gradeRowSemester),
    parseGrades(queryHtml).semesters.map((option) => option.value),
  );
  if (!missing.length) return listText;
  const extras = await Promise.all(missing.map(async (value) => {
    try {
      return gradeListRows(await fetchModernGradeList(token, value)) ?? [];
    } catch (error) {
      if (isUnauthorizedUpstreamError(error)) throw error;
      console.warn(`[jwxt] grade backfill for ${value} failed; showing the all-semester list only`);
      return [];
    }
  }));
  const added = extras.flat().filter((row) => missing.includes(gradeRowSemester(row)));
  if (!added.length) return listText;
  const envelope = JSON.parse(listText) as Record<string, unknown> & { data: unknown[] };
  return JSON.stringify({ ...envelope, data: [...added, ...envelope.data] });
}

function fetchModernGradeList(token: string, semester: string) {
  return fetchModernPagedList(token, "/jsxsd/kscj/cjcx_list", {
    kksj: semester,
    kcxz: "",
    kcsx: "",
    kcmc: "",
    xsfs: "all",
    sfxsbcxq: "1",
  });
}

async function loadModernGrades(token: string, semester: string) {
  const [queryHtml, allText] = await Promise.all([
    jwxtFetchModernHtml(token, "/jsxsd/kscj/cjcx_frm"),
    fetchModernGradeList(token, semester),
  ]);
  const listText = semester ? allText : await backfillRecentGradeSemesters(token, allText, queryHtml);
  const semesters = parseGrades(queryHtml).semesters;
  const parsed = parseGrades(await enrichModernGradeBreakdowns(token, listText));
  return parsed.semesters.length ? parsed : { ...parsed, semesters };
}

function getCachedModernGrades(token: string, semester: string, refresh = false) {
  const key = modernGradesCacheKey(token, semester);
  const cached = modernGradesCache.get(key);
  if (!refresh && cached && cached.expiresAt > Date.now()) return cached.promise;

  pruneModernGradesCache();
  const promise = loadModernGrades(token, semester);
  modernGradesCache.set(key, { expiresAt: Date.now() + MODERN_GRADES_CACHE_TTL_MS, promise });
  void promise.catch(() => {
    if (modernGradesCache.get(key)?.promise === promise) modernGradesCache.delete(key);
  });
  return promise;
}

async function fetchModernPagedList(
  token: string,
  path: string,
  params: Record<string, string>,
  pageSize = 500,
) {
  const fetchPage = async (pageNum: number) => {
    const query = new URLSearchParams({ pageNum: String(pageNum), pageSize: String(pageSize), ...params });
    return jwxtFetchModernHtml(token, `${path}?${query.toString()}`);
  };
  const firstText = await fetchPage(1);
  const first = JSON.parse(firstText) as { count?: number; data?: unknown[] } & Record<string, unknown>;
  if (!Array.isArray(first.data)) return firstText;
  const count = Math.max(0, Number(first.count) || first.data.length);
  const pages = Math.ceil(count / pageSize);
  for (let page = 2; page <= pages; page++) {
    const next = JSON.parse(await fetchPage(page)) as { data?: unknown[] };
    if (Array.isArray(next.data)) first.data.push(...next.data);
  }
  return JSON.stringify(first);
}

export { beginLogin, submitLogin, submitLoginForHandoff, consumeLoginHandoff, exportSessionSnapshot, importSessionSnapshot };
export type { LoginSessionHandoff, LoginHandoffAttempt, JwxtSessionSnapshot } from "./jwxtClient";

export async function logout(token: string) {
  const prefix = `${modernGradesCachePrefix(token)}:`;
  for (const key of modernGradesCache.keys()) {
    if (key.startsWith(prefix)) modernGradesCache.delete(key);
  }
  return clientLogout(token);
}

export async function sessionStats() {
  return clientSessionStats();
}

export async function getStatus(token: string | undefined | null) {
  const session = await getSession(token);
  return session ? { active: true, since: session.createdAt, username: session.username } : { active: false };
}

export function parseRecognizedSchedule(html: string) {
  const parsed = parseSchedule(html);
  if (!isRecognizableUndergraduateSchedule(parsed)) {
    throw Errors.badGateway("学校教务暂时没有返回可识别的课表页面");
  }
  return parsed;
}

/** An explicit empty zc selects the upstream "全部" option. Omitting zc can
 * preserve/default to a weekly selection and is not proof of a semester view. */
export function scheduleQuery(args: { semester?: string; week?: string } = {}) {
  const qs = new URLSearchParams({ viweType: "0" });
  if (args.semester) qs.set("xnxq01id", args.semester);
  if (args.week === "all") qs.set("zc", "");
  else if (args.week) qs.set("zc", args.week);
  return qs;
}

export async function getSchedule(token: string, args: { semester?: string; week?: string } = {}) {
  const path = `/jsxsd/xskb/xskb_list.do?${scheduleQuery(args).toString()}`;
  return fromModern(async () => parseRecognizedSchedule(await jwxtFetchModernHtml(token, path)));
}

export async function getGrades(token: string, args: { semester?: string; refresh?: boolean } = {}) {
  return fromModern(() => getCachedModernGrades(token, args.semester ?? "", Boolean(args.refresh)));
}

export async function getMidtermGrades(token: string, args: { semester?: string } = {}) {
  return fromModern(async () => parseModernMidtermGrades(await fetchModernPagedList(token, "/jsxsd/kscj/qzcjcx_list_10316", {
    kksj: String(args.semester ?? "").trim(),
    kcxz: "",
    kcmc: "",
  })));
}

export async function getExams(token: string, args: { semester?: string; type?: string } = {}) {
  return fromModern(async () => {
    const queryHtml = await jwxtFetchModernHtml(token, "/jsxsd/xsks/xsksap_query");
    const semesters = parseExams(queryHtml).semesters;
    const semester = args.semester || semesters.find((item) => item.current)?.value || semesters[0]?.value || "";
    if (!semester) return { semesters, list: [], needSemester: true };
    const parsed = parseExams(await fetchModernPagedList(token, "/jsxsd/xsks/xsksap_list", {
      xnxqid: semester,
      xqlb: args.type ?? "",
    }));
    return { ...parsed, semesters: parsed.semesters.length ? parsed.semesters : semesters, currentSemester: semester };
  });
}

export async function getCalendar(token: string, args: { semester?: string } = {}) {
  const semester = String(args.semester ?? "").trim();
  return fromModern(() => loadModernScheduleCalendar(semester, (path) => jwxtFetchModernHtml(token, path)));
}

export async function getProgress(token: string) {
  return fromModern(async () => parseProgress(
    await jwxtFetchModernHtml(token, "/jsxsd/xxwcqk/xxwcqkOnkclb.do?isdb=0"),
  ));
}

export async function getPyfa(token: string) {
  return fromModern(async () => parsePyfa(await fetchModernPagedList(token, "/jsxsd/pyfa/pyfa_query", {
    islist: "1",
    kkxq: "",
    kcxx: "",
  })));
}

export async function getRecords(token: string, args: JwxtRecordsArgs) {
  const result = await loadJwxtRecords({
    get: (path) => jwxtFetchModernHtml(token, path),
    post: (path, form) => jwxtFetchModernHtml(token, path, { form }),
    pdf: (path, form) => jwxtDownloadModernPdf(token, path, form),
    ecertPdf: (language) => jwxtFetchEcertTranscriptPdf(token, language),
  }, args);
  return { ...result, source: "modern" as const };
}

export async function getIApps(token: string) {
  return fetchIServiceApps(token);
}

export async function getPortalNotices(token: string, args: { pageSize?: number; beginIndex?: number } = {}) {
  return fetchPortalNoticePage(token, args);
}

export async function getIAppIcon(path: string) {
  return fetchIServiceIcon(path);
}

export async function debugSnapshot(token: string) {
  return jwxtDebugSnapshot(token);
}

export async function getGraduateSchedule(token: string, args: { semester?: string; termcode?: string } = {}) {
  return getGraduateScheduleLive(token, args);
}
