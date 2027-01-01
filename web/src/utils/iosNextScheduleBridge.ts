import { watch } from "vue";
import { jwxtApi } from "@/api/jwxt";
import { useAuthStore } from "@/stores/auth";
import { useJwxtStore } from "@/stores/jwxt";
import type { Router } from "vue-router";
import { isNativeScheduleShell } from "./clientInfo";
import { applyScheduleEditsToCells, normalizeScheduleEditsState, courseEditKey } from "./scheduleEdits";
import { applyOccurrenceChanges } from "../../../server/src/shared/scheduleOccurrences";
import { withBuildingBells } from "../../../server/src/shared/buildingBells";
import { withJoinedBells } from "./nativeJoinedBells";
import { normalizedCourseWeekList } from "./scheduleWeeks";
import { buildGraduateFallbackCalendar, extendCalendarWeeks, extendScheduleWeeksToCalendar, hydrateCalendar } from "@/views/schedule/calendar";
import type { CalendarResult, ScheduleResult } from "@/views/schedule/types";
import { normalizeSlotRange, smallSlots } from "@/views/schedule/slots";
import { rejectsWholeSemester } from "@/views/schedule/semesterLoader";
import {
  SCHEDULE_REFRESH_INTERRUPTED_MESSAGE,
  SCHEDULE_REFRESH_SIGNED_OUT_MESSAGE,
  scheduleRefreshFailureMessage,
} from "@/views/schedule/refreshFailure";

type ScheduleEdits = ReturnType<typeof normalizeScheduleEditsState>;
type SemesterEntry = {
  semester: string;
  createdAt: number;
  calendar: CalendarResult | null;
  edits: ScheduleEdits;
  weeks: string[];
  preferredWeek: string;
  schedules: Map<string, ScheduleResult>;
  pending: Map<string, Promise<ScheduleResult>>;
  complete?: ScheduleResult;
  background?: Promise<void>;
};
const CACHE_LIFETIME = 12 * 60 * 60 * 1000;
/** Written by web/public/native-shell-return.js when a refresh brought the view back to the site app. */
const RETURNED_REFRESH_KEY = "cpu-native-schedule-refresh";
const RETURNED_REFRESH_LIFETIME = 2 * 60 * 1000;

function takeReturnedScheduleRefresh(): { semester: string; week: string } | undefined {
  try {
    const raw = sessionStorage.getItem(RETURNED_REFRESH_KEY);
    if (!raw) return undefined;
    sessionStorage.removeItem(RETURNED_REFRESH_KEY);
    const value = JSON.parse(raw);
    if (!value || !(Date.now() - Number(value.at) < RETURNED_REFRESH_LIFETIME)) return undefined;
    return { semester: String(value.semester || ""), week: String(value.week || "") };
  } catch {
    return undefined;
  }
}

type LegacyRecord = Record<string, unknown>;

function legacyRecord(value: unknown): LegacyRecord | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as LegacyRecord : null;
}

function legacyText(...values: unknown[]) {
  for (const value of values) {
    if (value === undefined || value === null) continue;
    const text = String(value).trim();
    if (text) return text;
  }
  return "";
}

function legacyNumber(...values: unknown[]) {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
    if (typeof value === "string" && value.trim()) {
      const match = value.trim().match(/-?\d+(?:\.\d+)?/);
      if (match) {
        const parsed = Number(match[0]);
        if (Number.isFinite(parsed)) return Math.trunc(parsed);
      }
    }
  }
  return 0;
}

function legacyArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") return Object.values(value as LegacyRecord);
  return value == null ? [] : [value];
}

function legacyWeekList(value: unknown, weeks: string) {
  if (Array.isArray(value)) {
    return [...new Set(value.map(Number).filter((item) => Number.isFinite(item) && item > 0))]
      .sort((a, b) => a - b);
  }
  if (typeof value === "string" && value.trim()) {
    return normalizedCourseWeekList({ weeks: value });
  }
  return normalizedCourseWeekList({ weeks });
}

function legacySlotRange(note: string, start: number, end: number) {
  const parsed = (note.match(/\d{1,2}/g) ?? []).map(Number).filter((item) => item >= 1 && item <= 20);
  const resolvedStart = start > 0 ? start : parsed[0] || 0;
  const resolvedEnd = end > 0 ? end : parsed[parsed.length - 1] || resolvedStart;
  return {
    startSlot: resolvedStart > 0 ? resolvedStart : undefined,
    endSlot: resolvedEnd > 0 ? Math.max(resolvedStart || resolvedEnd, resolvedEnd) : undefined,
  };
}

function normalizeLegacyCourse(raw: unknown) {
  const value = legacyRecord(raw) ?? {};
  const name = legacyText(
    value.name,
    value.courseName,
    value.kcmc,
    value.kcmcName,
    value.title,
    value.course,
    value.kc,
  ) || "课程";
  const teacher = legacyText(value.teacher, value.teacherName, value.jsmc, value.js, value.instructor) || undefined;
  const location = legacyText(value.location, value.classroom, value.room, value.jxcd, value.dd, value.place) || undefined;
  const weeks = legacyText(value.weeks, value.weekText, value.weeksText, value.zc, value.week, value.weekRange);
  const slotNote = legacyText(value.slotNote, value.timeNote, value.sectionText, value.jc, value.timeRange) || undefined;
  const slot = legacySlotRange(
    slotNote || "",
    legacyNumber(value.startSlot, value.start, value.slotStart, value.sectionStart),
    legacyNumber(value.endSlot, value.end, value.slotEnd, value.sectionEnd),
  );
  return {
    ...value,
    name,
    teacher,
    location,
    weeks,
    weekList: legacyWeekList(value.weekList ?? value.weeksList ?? value.weekNumbers, weeks),
    slotNote,
    ...slot,
    ...(typeof value.customId === "string" ? { customId: value.customId } : {}),
    ...(typeof value.sourceKey === "string" ? { sourceKey: value.sourceKey } : {}),
    ...(typeof value.custom === "boolean" ? { custom: value.custom } : {}),
    ...(typeof value.orphaned === "boolean" ? { orphaned: value.orphaned } : {}),
  };
}

function normalizeLegacyCell(raw: unknown, fallbackDay = 0, fallbackSlot = 0) {
  const value = legacyRecord(raw) ?? {};
  const day = legacyNumber(value.day, value.weekday, value.weekDay, value.dayOfWeek, value.x, fallbackDay);
  const bigSlot = legacyNumber(
    value.bigSlot,
    value.slot,
    value.section,
    value.lesson,
    value.period,
    value.timeSlot,
    value.y,
    fallbackSlot,
  );
  const looksLikeCourse = ["name", "courseName", "kcmc", "kcmcName", "title", "kc"].some((key) => key in value);
  const rawCourses = value.courses ?? value.courseList ?? value.items ?? value.list
    ?? (value.course ? [value.course] : looksLikeCourse ? [value] : []);
  return {
    ...value,
    day,
    bigSlot,
    courses: legacyArray(rawCourses).flatMap((course) => {
      // A few legacy responses use a two-dimensional day/slot table. Preserve
      // only actual course records; empty cells must not create native blocks.
      if (Array.isArray(course)) return course.map(normalizeLegacyCourse);
      return [normalizeLegacyCourse(course)];
    }),
  };
}

function normalizeLegacyCells(value: LegacyRecord) {
  const cells: ReturnType<typeof normalizeLegacyCell>[] = [];
  const rawCells = value.cells ?? value.scheduleCells ?? value.grid;
  if (Array.isArray(rawCells)) {
    rawCells.forEach((cell, index) => {
      if (Array.isArray(cell)) {
        cell.forEach((nested, slotIndex) => {
          cells.push(normalizeLegacyCell(nested, index + 1, slotIndex + 1));
        });
      } else {
        cells.push(normalizeLegacyCell(cell));
      }
    });
  } else if (rawCells && typeof rawCells === "object") {
    Object.entries(rawCells as LegacyRecord).forEach(([key, cell]) => {
      const parts = key.match(/(\d+)[^\d]+(\d+)/);
      cells.push(normalizeLegacyCell(cell, parts ? Number(parts[1]) : 0, parts ? Number(parts[2]) : 0));
    });
  }

  // Older weekly responses sometimes returned a flat course list instead of
  // cells. Group those records so the native grid sees the same shape as Web.
  const flat = value.courses ?? value.courseList ?? value.items;
  if (flat !== undefined && flat !== null) {
    const grouped = new Map<string, ReturnType<typeof normalizeLegacyCell>>();
    legacyArray(flat).forEach((course) => {
      const record = legacyRecord(course) ?? {};
      const normalized = normalizeLegacyCell({
        day: record.day ?? record.weekday ?? record.weekDay ?? record.dayOfWeek,
        bigSlot: record.bigSlot ?? record.slot ?? record.section ?? record.lesson,
        courses: [course],
      });
      if (normalized.day < 1 || normalized.bigSlot < 1) return;
      const key = `${normalized.day}:${normalized.bigSlot}`;
      const current = grouped.get(key) ?? { day: normalized.day, bigSlot: normalized.bigSlot, courses: [] };
      current.courses.push(...normalized.courses);
      grouped.set(key, current);
    });
    grouped.forEach((group, key) => {
      const existing = cells.find((cell) => `${cell.day}:${cell.bigSlot}` === key);
      if (existing) existing.courses.push(...group.courses);
      else cells.push(group);
    });
  }
  return cells
    .filter((cell) => cell.day >= 1 && cell.day <= 7 && cell.bigSlot >= 1 && cell.courses.length)
    .map((cell) => ({ ...cell, courses: cell.courses.filter((course) => course.name.trim()) }));
}

function normalizeLegacyOptions(value: unknown, kind: "semester" | "week") {
  const options = legacyArray(value).map((item) => {
    const record = legacyRecord(item);
    const option = record ? legacyText(record.value, record.id, record.code, record.key) : legacyText(item);
    const label = record ? legacyText(record.label, record.name, record.text, option) : option;
    return { value: option, label: label || option, current: Boolean(record?.current ?? record?.selected) };
  }).filter((item) => item.value || kind === "week");
  // Some legacy pages render the same selector in more than one hidden form.
  // Keep the first visible order and merge the selected marker instead of
  // exposing duplicate/history entries in the native semester menu.
  const unique = new Map<string, (typeof options)[number]>();
  for (const option of options) {
    if (!option.value) continue;
    const previous = unique.get(option.value);
    unique.set(option.value, previous
      ? { ...previous, current: previous.current || option.current }
      : option);
  }
  return [...unique.values()];
}

function normalizeScheduleResponse(response: unknown): ScheduleResult {
  let value: unknown = response;
  for (let index = 0; index < 4; index += 1) {
    const record = legacyRecord(value);
    if (!record) break;
    if (record.parsed && typeof record.parsed === "object") value = record.parsed;
    else if (record.data && typeof record.data === "object" && !Array.isArray(record.data)) value = record.data;
    else if (record.schedule && typeof record.schedule === "object") value = record.schedule;
    else break;
  }
  const data = legacyRecord(value);
  if (!data) throw new Error("教务系统未返回有效课表，请稍后重试。");
  const cells = normalizeLegacyCells(data);
  if (!cells.length) throw new Error("教务系统未返回有效课表，请稍后重试。");
  const semesters = normalizeLegacyOptions(data.semesters ?? data.semesterList ?? data.terms, "semester");
  const parsedWeeks = normalizeLegacyOptions(data.weeks ?? data.weekList ?? data.weekOptions, "week");
  // Older agents returned week options without marking the selected week.
  // Native selection must still have a deterministic starting point, so use
  // the first advertised week when the response has no explicit marker.
  const weeks = parsedWeeks.some((item) => item.current)
    ? parsedWeeks
    : parsedWeeks.map((item, index) => ({ ...item, current: index === 0 }));
  const currentSemester = legacyText(data.currentSemester, data.semester, data.term, semesters.find((item) => item.current)?.value);
  const currentWeek = legacyText(data.currentWeek, data.week, weeks.find((item) => item.current)?.value, weeks[0]?.value);
  return {
    ...data,
    scope: data.scope === "semester" || data.scope === "week" || data.scope === "unknown" ? data.scope : undefined,
    semesters,
    weeks,
    currentSemester,
    currentWeek,
    cells,
  } as ScheduleResult;
}

/** A stable, non-reversible account fingerprint. The native shell keeps the last
 * timetable on disk under this key and drops it as soon as the key changes, so a
 * relaunch can show that timetable immediately without ever crossing accounts. */
const accountScopes = new Map<string, string>();
function opaqueIdentity() {
  return globalThis.crypto?.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const n = Math.floor(Math.random() * 16); return (c === 'x' ? n : (n & 3) | 8).toString(16);
  });
}
export function nativeScheduleAccountKey() {
  const auth = useAuthStore();
  const id = auth?.user?.id;
  if (!id || !auth.isLoggedIn) return "";
  const key = `cpu-native-account-v2:${id}:${auth.academicIdentity}`;
  let value = accountScopes.get(key);
  try { value = localStorage.getItem(key) || value; } catch { /* isolated memory fallback */ }
  if (!value) value = opaqueIdentity();
  accountScopes.set(key, value);
  try { localStorage.setItem(key, value); } catch { /* isolated memory fallback */ }
  return value;
}

/** The native shell uses the same module-admin capability as the Web router. */
export function nativeScheduleAuthInfo() {
  const auth = useAuthStore();
  const user = auth?.user;
  // Keep the native shell compatible with an older Web bundle that may not
  // expose the Pinia getter yet. The router uses these same raw role fields
  // when deciding whether /admin is reachable.
  const role = String(user?.role ?? "").trim().toLowerCase();
  const canAccessAdmin = Boolean(auth?.canAccessModuleAdmin)
    || role === "admin"
    || role === "mod"
    || user?.voiceHubRole === "super_admin"
    || Boolean(user?.lostFoundRole);
  return {
    account: nativeScheduleAccountKey(),
    canAccessAdmin,
    authenticated: Boolean(auth?.isLoggedIn && user?.id),
    // `ready` distinguishes the first empty Pinia state from a confirmed
    // signed-out session. The native shell must not treat that bootstrap
    // state as a logout while /user/me is still restoring the cookie session.
    ready: auth?.ready === true,
  };
}

/**
 * Expose the Web auth state machine to the native login surface. Keeping the
 * actual SSO and cookie work in the Web store means native login follows the
 * same pending-session, captcha, credential-encryption, and session-cookie
 * rules as the browser login page.
 */
export function installIosNativeAuthBridge(authStore?: any) {
  if (!isNativeScheduleShell()) return;
  const host = window as any;
  if (!host.CPUTimeNative) return;
  const auth = authStore ?? useAuthStore();
  if (!auth) return;

  const result = (ok: boolean, error = "") => {
    const info = nativeScheduleAuthInfo();
    const needMfa = Boolean(auth.ssoNeedMfa && auth.ssoMfaNative);
    return {
      ok,
      // 要扫码时原生页显示二维码，不再把「需要扫码验证」当成登录失败显示。
      error: needMfa ? "" : error || String(auth.ssoError || ""),
      needCaptcha: Boolean(auth.ssoNeedCaptcha),
      captchaImage: String(auth.ssoCaptchaImage || ""),
      needMfa,
      mfaQr: needMfa ? String(auth.ssoMfaQr || "") : "",
      // 用哪个 App 扫、怎么说，由学校给（服务端 schools/drivers.ts 的 SchoolMfaGuide）。
      mfaGuide: needMfa ? auth.ssoMfaGuide ?? null : null,
      account: info.account,
      canAccessAdmin: info.canAccessAdmin,
      // 学校选择在 nativeLoginSchools.ts（只随线上网页安装，不进原生壳自带的兜底脚本）。
      school: typeof host.CPUTimeNative.__loginSchool === "function" ? host.CPUTimeNative.__loginSchool() : null,
    };
  };
  /** 查一次扫码状态：waiting / scanned / expired / failed / done（done 时已经登录）。 */
  host.CPUTimeNative.nativeMfaPoll = async () => {
    try {
      const status = await auth.ssoPollMfa();
      if (status === "failed") {
        const message = String(auth.ssoError || "验证失败，请重新登录");
        auth.cancelSsoMfa();
        return { ...result(false, message), status };
      }
      return { ...result(status === "done"), status };
    } catch (error) {
      // 网络抖动：原生页稍后再查，二维码保留。
      return { ...result(false, error instanceof Error ? error.message : "暂时查不到扫码状态，正在重试"), status: "retry" };
    }
  };
  host.CPUTimeNative.nativeMfaRefresh = async () => {
    try {
      await auth.ssoRefreshMfaQr();
      return { ...result(true), status: "waiting" };
    } catch (error) {
      return { ...result(false, error instanceof Error ? error.message : "二维码刷新失败，请重新登录"), status: "retry" };
    }
  };
  host.CPUTimeNative.nativeMfaCancel = async () => {
    auth.cancelSsoMfa();
    auth.ssoError = "";
    return { ok: true };
  };

  host.CPUTimeNative.nativeLoginBegin = async () => {
    try {
      await auth.ssoBegin({ silent: true });
      return result(true);
    } catch (error) {
      return result(false, error instanceof Error ? error.message : "统一认证暂时不可用，请稍后再试。");
    }
  };
  host.CPUTimeNative.nativeSsoLogin = async (
    username: string,
    password: string,
    captcha: string,
    remember: boolean,
    options?: { nativeMfa?: boolean },
  ) => {
    // 旧版原生壳不传 options：扫码仍由网页弹窗处理（虽然被原生登录页挡住，至少提示文字照旧）。
    auth.ssoMfaNative = Boolean(options?.nativeMfa);
    try {
      const ok = await auth.ssoLogin(
        String(username || ""),
        String(password || ""),
        String(captcha || "") || undefined,
        Boolean(remember),
      );
      return result(ok);
    } catch (error) {
      return result(false, error instanceof Error ? error.message : "登录暂时失败，请稍后再试。");
    }
  };
  host.CPUTimeNative.nativeAccountLogin = async (username: string, password: string) => {
    try {
      await auth.login(String(username || ""), String(password || ""));
      return result(true);
    } catch (error) {
      return result(false, error instanceof Error ? error.message : "登录暂时失败，请稍后再试。");
    }
  };
}

/** HTML parsing and authentication stay on the server. The client caches and
 * merges parsed courses, applies saved edits and supplies native week filtering.
 * `reportRefreshFailures`: the iOS shell keeps its grid without a word when told
 * that the education session is gone, so a refresh the user asked for reports
 * its failure as an error instead. */
export function installIosNextScheduleBridge(
  router?: Router,
  options: { fastRefresh?: boolean; reportRefreshFailures?: boolean } = {},
) {
  if (!isNativeScheduleShell()) return;
  const host = window as any;
  const auth = useAuthStore();
  const jwxt = useJwxtStore();
  installIosNativeAuthBridge(auth);
  let generation = 0;
  let activeSemester = "";
  let selectionRevision = 0;
  let supportsScope: boolean | undefined;
  // The first valid response is the authoritative selector for this signed-in
  // session. Older JWXT pages can return a different hidden semester list when
  // a historical term is requested; using that list would make the menu grow
  // or lose the terms that were initially available.
  let knownSemesterOptions: ScheduleResult["semesters"] = [];
  let knownSemesterOwner = "";
  const semesters = new Map<string, SemesterEntry>();
  const foreground = new Map<string, Promise<unknown>>();
  const accountKey = nativeScheduleAccountKey;
  const semesterOptionsStorageKey = (owner: string) => owner
    ? `cpu-native-semester-options-v1:${owner}`
    : "";
  const readStoredSemesterOptions = (owner: string): ScheduleResult["semesters"] => {
    const key = semesterOptionsStorageKey(owner);
    if (!key) return [];
    try {
      const raw = sessionStorage.getItem(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((item) => item && typeof item.value === "string" && item.value.trim())
            .map((item) => ({
              value: String(item.value).trim(),
              label: String(item.label || item.value).trim(),
              current: Boolean(item.current),
            }))
        : [];
    } catch {
      return [];
    }
  };
  const storeSemesterOptions = (owner: string, options: ScheduleResult["semesters"]) => {
    const key = semesterOptionsStorageKey(owner);
    if (!key || !options.length) return;
    try { sessionStorage.setItem(key, JSON.stringify(options)); } catch { /* storage is optional */ }
  };
  const syncKnownSemesterOwner = () => {
    const owner = accountKey();
    if (owner === knownSemesterOwner) return;
    knownSemesterOwner = owner;
    knownSemesterOptions = readStoredSemesterOptions(owner);
  };
  // A superseded selection is an expected request outcome. Keep it distinct
  // from service/auth failures so the native shell can leave its current grid
  // untouched while the newer selection finishes.
  const cancelled = () => ({ version: 1, auth: { authenticated: true }, cancelled: true });
  let didReportNativeAuth = false;
  const notifyNativeAuth = () => {
    const info = nativeScheduleAuthInfo();
    // Pinia starts with an empty user before its cookie probe completes. Do
    // not send that intermediate value to Swift: it is neither a confirmed
    // guest nor a site-account logout. Once a real account/guest state has
    // been reported, later empty reports remain meaningful (for logout).
    if (!info.ready && !info.account && !didReportNativeAuth) return;
    didReportNativeAuth = true;
    host.CPUTimeNative?.authChanged?.(info);
  };
  // Native opens the quick menu independently of the Web router. Refresh the
  // account from /user/me before reporting the capability so a role granted
  // after launch is reflected without requiring an app restart. The immediate
  // report keeps the menu responsive while the request is in flight.
  const refreshNativeAuth = async () => {
    notifyNativeAuth();
    try {
      if (auth.isLoggedIn && typeof auth.refreshSelfSilently === "function") {
        await auth.refreshSelfSilently();
      } else if (typeof auth.fetchMe === "function") {
        await auth.fetchMe({ probe: true });
      }
    } catch {
      // A transient profile failure must not hide a capability already known
      // locally; the next auth/store update will report the eventual state.
    }
    notifyNativeAuth();
    return nativeScheduleAuthInfo();
  };
  host.CPUTimeNative && (host.CPUTimeNative.refreshAuth = refreshNativeAuth);
  const unauthorized = () => ({
    version: 1,
    auth: { authenticated: false, account: accountKey() },
    error: jwxt.authorizationExpired
      ? "教务授权已失效，已保留上次课表；完成教务授权后可继续更新。"
      : "请先完成教务授权。",
  });
  const refreshFailed = (message: string) => ({
    version: 1, auth: { authenticated: true, account: accountKey() }, error: message,
  });

  watch(() => [
    auth.ready,
    auth.user?.id,
    auth.user?.role,
    auth.user?.voiceHubRole,
    auth.user?.lostFoundRole,
    auth.academicIdentity,
  ], () => {
    generation += 1;
    selectionRevision += 1;
    semesters.clear();
    foreground.clear();
    activeSemester = "";
    // Role/profile updates are common while the same account is being
    // restored. Only an actual account/academic-identity change gets a new
    // semester selector; a JWXT refresh must keep the original five terms.
    syncKnownSemesterOwner();
    notifyNativeAuth();
  }, { flush: "sync" });

  // JWXT authorization is a separate, recoverable layer over the site
  // account. A silent recovery flips jwxt.isLoggedIn off and back on for the
  // same account, so it must not invalidate the request that triggered it:
  // that request's retry already carries the recovered data. Account changes
  // are handled by the auth watcher above.

  // The iOS shell may open its quick menu before any auth store field changes
  // after startup. Report the current capability immediately so a restored
  // administrator account does not remain stuck at Swift's default `false`
  // value. Harmony owns its own header/auth reporting and passes fastRefresh,
  // so an extra initial event there would be redundant.
  if (!options.fastRefresh) notifyNativeAuth();

  const valid = (entry: SemesterEntry, epoch: number) => generation === epoch
    && jwxt.isLoggedIn && semesters.get(entry.semester) === entry;
  const remember = (entry: SemesterEntry) => {
    semesters.delete(entry.semester);
    semesters.set(entry.semester, entry);
    // Keep every term in the normal five-term selector, plus a few transient
    // requests, so switching back does not evict the current semester cache.
    while (semesters.size > 8) semesters.delete(semesters.keys().next().value!);
  };
  const parsed = (response: { parsed?: unknown }): ScheduleResult => {
    syncKnownSemesterOwner();
    const data = normalizeScheduleResponse(response);
    if (!knownSemesterOptions.length && data.semesters.length) {
      knownSemesterOptions = data.semesters;
      storeSemesterOptions(knownSemesterOwner, knownSemesterOptions);
    }
    return knownSemesterOptions.length && data.semesters !== knownSemesterOptions
      ? { ...data, semesters: knownSemesterOptions }
      : data;
  };
  // 安卓、鸿蒙会自己并相邻的两段，先按整段算好时间。
  const joinsAdjacentRows = typeof navigator !== "undefined" && /CPUWebHarmonyApp|CPUWebScheduleApp/i.test(navigator.userAgent || "");
  const withBells = (cells: ScheduleResult["cells"], data: ScheduleResult) => {
    const timed = withBuildingBells(cells, data.buildingBells);
    return joinsAdjacentRows ? withJoinedBells(timed, data.buildingBells) : timed;
  };
  // 单次停课、调课按日期改写周次：原生端、小组件和实时活动读到的课表已经是改过的。
  // 错峰上下课的教学楼在合并相邻行之后再算时间：换了教室的课按新教室，连上的课按整段。
  const edited = (entry: SemesterEntry, data: ScheduleResult) => ({
    ...data, cells: withBells(nativeCells(entry.semester, applyOccurrenceChanges(
      applyScheduleEditsToCells(data.cells, entry.edits), entry.edits.occurrences, entry.calendar?.weeks)), data),
  });
  const normalizeText = (value: unknown) => String(value ?? "")
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  // JWXT can describe one room as "实验楼(201)", "实验楼 201" or simply
  // "201". Keep the original text for display, but compare a stable identity
  // so duplicate rows from the 2025-2026-2 response collapse into one card.
  const normalizeIdentityText = (value: unknown) => normalizeText(value).toLocaleLowerCase().replace(/\s+/g, "");
  const normalizeTeacherIdentity = (value: unknown) => normalizeIdentityText(value)
    .replace(/(?:其他正高级|其他副高级|正高级|副高级|主任医师|副主任医师|高级实验师|副研究员|实验师|研究员|副教授|教授|讲师|助教|未评级)$/u, "")
    .replace(/老师$/u, "");
  const teacherTokens = (value: unknown) => normalizeIdentityText(value)
    .split(/[、,，;；/&+和]+/u)
    .map(token => normalizeTeacherIdentity(token))
    .filter(Boolean);
  const normalizeLocationIdentity = (value: unknown) => {
    const compact = normalizeIdentityText(value).replace(/[.,，。:：;；/\\()[\]{}【】_—–~～-]+/g, "");
    const match = compact.match(/(?:^|[^a-z0-9])([a-z]?\d{2,4}[a-z]?)$/i);
    return match?.[1] ?? compact;
  };
  const rangesCanMerge = (
    left: { start: number; end: number },
    right: { start: number; end: number },
    allowAdjacent = false,
  ) => left.start <= right.end && right.start <= left.end
    || allowAdjacent && (left.end + 1 === right.start || right.end + 1 === left.start);
  const fieldsCompatible = (left: unknown, right: unknown) => {
    const a = teacherTokens(left);
    const b = teacherTokens(right);
    return !a.length || !b.length || a.some(token => b.includes(token));
  };
  const locationsCompatible = (left: unknown, right: unknown) => {
    const a = normalizeLocationIdentity(left);
    const b = normalizeLocationIdentity(right);
    return !a || !b || a === b;
  };
  const weekListsCanIndicateRepeatedRow = (
    left: { weekList?: number[] },
    right: { weekList?: number[] },
  ) => {
    const a = new Set((left.weekList ?? []).filter(week => Number.isFinite(week) && week > 0));
    const b = new Set((right.weekList ?? []).filter(week => Number.isFinite(week) && week > 0));
    if (!a.size || !b.size) return true;
    if (a.size === b.size) return false;
    return [...a].every(week => b.has(week)) || [...b].every(week => a.has(week));
  };
  const sameVisibleOccurrence = (
    left: ScheduleResult["cells"][number]["courses"][number],
    right: ScheduleResult["cells"][number]["courses"][number],
    leftRange: { start: number; end: number },
    rightRange: { start: number; end: number },
  ) => {
    const a = (left.weekList ?? []).filter(week => Number.isFinite(week) && week > 0);
    const b = (right.weekList ?? []).filter(week => Number.isFinite(week) && week > 0);
    const sameWeeks = a.length && b.length
      ? a.length === b.length && a.every((week, index) => week === b[index])
      : normalizeText(left.weeks) === normalizeText(right.weeks);
    return normalizeIdentityText(left.name) === normalizeIdentityText(right.name)
      && fieldsCompatible(left.teacher, right.teacher)
      && locationsCompatible(left.location, right.location)
      && leftRange.start === rightRange.start
      && leftRange.end === rightRange.end
      && Boolean(sameWeeks);
  };
  const coursesCanMerge = (
    left: ScheduleResult["cells"][number]["courses"][number],
    right: ScheduleResult["cells"][number]["courses"][number],
    leftRange: { start: number; end: number },
    rightRange: { start: number; end: number },
  ) => {
    const source = (course: typeof left) => course.nativeId;
    if (source(left) !== source(right)) return false;
    if (left.customId || right.customId) return left.customId === right.customId;
    // A source/native identity is the only reliable way to distinguish two
    // parallel sections that happen to share the same title, room and slot.
    // A generated `official|...` id is deliberately treated as a fallback: it
    // is shared by repeated physical rows for one occurrence and must still
    // collapse those rows.
    const explicitIdentity = (course: typeof left) => {
      const native = normalizeText(course.nativeId);
      return native && /^(?:source:|custom:)/.test(native) ? native : "";
    };
    const leftIdentity = explicitIdentity(left);
    const rightIdentity = explicitIdentity(right);
    const sameSource = Boolean(left.sourceKey && right.sourceKey && left.sourceKey === right.sourceKey);
    const sameName = normalizeIdentityText(left.name) === normalizeIdentityText(right.name);
    const sameVisibleIdentity = sameName
      && fieldsCompatible(left.teacher, right.teacher)
      && locationsCompatible(left.location, right.location);
    if (!sameVisibleIdentity || !rangesCanMerge(leftRange, rightRange, sameSource)) return false;
    if (leftRange.start === rightRange.start && leftRange.end === rightRange.end
      && sameVisibleOccurrence(left, right, leftRange, rightRange)) return true;
    // Equal week ranges with different ids are parallel sections. A subset
    // range is a repeated physical row of one occurrence.
    if (leftIdentity && rightIdentity && leftIdentity !== rightIdentity
      && !weekListsCanIndicateRepeatedRow(left, right)) return false;
    return true;
  };
  const mergeWeeksText = (
    previous: { weeks: string; weekList: number[] },
    next: { weeks: string; weekList: number[] },
    weekList: number[],
  ) => {
    if (normalizeText(previous.weeks) === normalizeText(next.weeks)) return previous.weeks;
    if (!weekList.length) return previous.weeks || next.weeks || "全部周";
    const ranges: string[] = [];
    let start = weekList[0];
    let end = weekList[0];
    for (const value of weekList.slice(1)) {
      if (value === end + 1) { end = value; continue; }
      ranges.push(start === end ? String(start) : `${start}-${end}`);
      start = value;
      end = value;
    }
    ranges.push(start === end ? String(start) : `${start}-${end}`);
    return `${ranges.join("、")}周`;
  };
  type SourceIdentity = { id: string; aliases: string[]; structure: string };
  const identityMemory = new Map<string, SourceIdentity[]>();
  const nativeCells = (semester: string, cells: ScheduleResult["cells"]) => {
    const storageKey = `cpu-course-identities-v2:${accountKey()}:${semester}`;
    let registry = identityMemory.get(storageKey) ?? [];
    try { registry = JSON.parse(localStorage.getItem(storageKey) || "null") ?? registry; } catch { /* native bridge memory remains usable */ }
    const previous = [...registry];
    const used = new Set<string>();
    const sourceIdentity = (day: number, bigSlot: number, course: ScheduleResult["cells"][number]["courses"][number]) => {
      const alias = course.sourceKey || course.nativeId || (course.customId ? `custom:${course.customId}` : courseEditKey(day, bigSlot, course));
      const range = normalizeSlotRange(bigSlot, course);
      const structure = JSON.stringify([day, range.start, range.end, normalizeText(course.name), normalizedCourseWeekList(course)]);
      let record = registry.find(r => r.aliases.includes(alias));
      if (!record && !course.sourceKey && !course.customId) {
        const matches = previous.filter(r => r.structure === structure && !used.has(r.id));
        if (matches.length === 1) record = matches[0];
      }
      if (!record) {
        const id = opaqueIdentity();
        record = { id, aliases: [], structure }; registry.push(record);
      }
      if (!record.aliases.includes(alias)) record.aliases.push(alias);
      used.add(record.id);
      return record.id;
    };
    type NativeEntry = {
      day: number;
      bigSlot: number;
      course: ScheduleResult["cells"][number]["courses"][number] & { editKeys?: string[] };
      range: { start: number; end: number };
    };
    // Do not trust the source table's big-slot grouping. A legacy/modern JWXT
    // response can repeat one occurrence in two physical rows while its
    // explicit section range still says 03-04. Flatten first, then merge by
    // the actual day and section range; this also keeps native and Web cards
    // identical when the upstream table has a bad rowspan.
    const entries: NativeEntry[] = [];
    for (const cell of cells) {
      for (const course of cell.courses) {
        const range = normalizeSlotRange(cell.bigSlot, course);
        const normalized = {
          ...course,
          nativeId: sourceIdentity(cell.day, cell.bigSlot, course),
          weekList: normalizedCourseWeekList(course),
          // 课表编辑用的键，在合并相邻行之前算：单次停课、调课按它找到这门课。
          editKeys: [courseEditKey(cell.day, cell.bigSlot, course)],
        };
        entries.push({ day: cell.day, bigSlot: cell.bigSlot, course: normalized, range });
      }
    }

    identityMemory.set(storageKey, registry);
    try { localStorage.setItem(storageKey, JSON.stringify(registry)); } catch { /* preserve memory for this session */ }
    const merged: NativeEntry[] = [];
    for (const entry of entries.sort((left, right) =>
      left.day - right.day || left.range.start - right.range.start || left.range.end - right.range.end)) {
      const matchIndex = merged.findIndex(previous => previous.day === entry.day
        && coursesCanMerge(previous.course, entry.course, previous.range, entry.range));
      const previous = matchIndex >= 0 ? merged[matchIndex] : undefined;
      if (!previous) {
        merged.push(entry);
        continue;
      }
      {
        const weekList = previous.course.weekList.length && entry.course.weekList.length
          ? [...new Set([...previous.course.weekList, ...entry.course.weekList])].sort((a, b) => a - b)
          : [];
        const start = Math.min(previous.range.start, entry.range.start);
        const end = Math.max(previous.range.end, entry.range.end);
        previous.course.weekList = weekList;
        previous.course.editKeys = [...new Set([...(previous.course.editKeys ?? []), ...(entry.course.editKeys ?? [])])];
        previous.course.weeks = mergeWeeksText(previous.course, entry.course, weekList);
        previous.course.startSlot = start;
        previous.course.endSlot = end;
        previous.course.slotNote = start === end
          ? `${String(start).padStart(2, "0")}节`
          : `${String(start).padStart(2, "0")}-${String(end).padStart(2, "0")}节`;
        previous.range = { start, end };
        previous.bigSlot = Math.max(1, Math.ceil(start / 2));
      }
    }

    const grouped = new Map<string, ScheduleResult["cells"][number]>();
    for (const entry of merged) {
      const key = `${entry.day}:${entry.bigSlot}`;
      const target = grouped.get(key) ?? { day: entry.day, bigSlot: entry.bigSlot, courses: [] };
      target.courses.push(entry.course);
      grouped.set(key, target);
    }
    return [...grouped.values()].sort((left, right) => left.bigSlot - right.bigSlot || left.day - right.day);
  };
  // 现取：smallSlots 在站点信息拉到后才换成本校作息（stores/site.ts 的 useSchoolSlots）。
  const bundledPeriods = () => smallSlots.map(slot => ({ number: slot.no, startTime: slot.start, endTime: slot.end }));
  const periodsForCalendar = (calendar: CalendarResult | null) => {
    const configured = (calendar?.periods ?? [])
      .filter(period => Number.isInteger(period.id) && period.id > 0 && period.start && period.end)
      .map(period => ({ number: period.id, startTime: period.start, endTime: period.end }));
    return configured.length ? configured : bundledPeriods();
  };
  // 情侣课表和分享课表可能跨校：原生端用校名标出对方的作息来自哪所学校。
  // 读站点缓存的校名（stores/site.ts 写的 cpu-school-brand-v1），不引入站点 store，免得安卓、鸿蒙的桥把 pinia 打进去。
  const schoolName = () => {
    try { return String(JSON.parse(localStorage.getItem("cpu-school-brand-v1") || "null")?.schoolName || "").trim(); }
    catch { return ""; }
  };
  const withSchool = <T extends object | null | undefined>(calendar: T) => {
    const school = schoolName();
    return calendar && school ? { ...calendar, school } : calendar;
  };
  const snapshot = (entry: SemesterEntry, data: ScheduleResult, week?: string) => ({
    version: 1, source: "jwxt", completeSemester: Boolean(entry.complete), fetchedAt: entry.createdAt,
    periods: periodsForCalendar(entry.calendar),
    // 校历里的作息表服务端已按本校补全；原生壳据此照用，不再拿默认学校的作息去补。
    periodsComplete: Boolean(entry.calendar?.periods?.length),
    data: { ...edited(entry, entry.complete ?? data), currentWeek: week || (entry.calendar?.currentWeek
      ? String(entry.calendar.currentWeek) : data.currentWeek) },
    calendar: withSchool(entry.calendar), auth: { authenticated: true, identity: "undergraduate", account: accountKey() },
    // 原生端据此画出停课的灰色删除线，并知道这一次改过；带这个字段也表示站点支持单次调整。
    occurrenceChanges: entry.edits.occurrences ?? [],
  });
  const loadWeek = (entry: SemesterEntry, week: string, epoch: number, background = false): Promise<ScheduleResult> => {
    const cached = entry.schedules.get(week);
    if (cached) return Promise.resolve(cached);
    const pending = entry.pending.get(week);
    if (pending) return pending;
    // Native schedule entry is cache-first. Foreground requests may recover a
    // stale JWXT session from the encrypted saved credentials; background
    // prefetches remain read-only and must never start an interactive recovery.
    const runSessionRequest = <T>(task: () => Promise<T>) =>
      background ? task() : jwxt.withSessionRetry(task);
    const request = runSessionRequest(() => jwxtApi.schedule({ semester: entry.semester, week }, { silent: true }))
      .then((response: { parsed?: unknown }) => {
        const data = parsed(response);
        if (!valid(entry, epoch)) throw new Error("课表会话已变化");
        if (data.currentSemester && data.currentSemester !== entry.semester) throw new Error("教务系统返回了其他学期的课表");
        entry.schedules.set(week, data);
        host.CPUTimeNative?.scheduleWeekPrefetched?.(snapshot(entry, data, week));
        return data;
      }).finally(() => entry.pending.delete(week));
    entry.pending.set(week, request);
    return request;
  };
  const prefetch = (entry: SemesterEntry, epoch: number) => {
    if (entry.background || entry.complete || !entry.weeks.length) return;
    entry.background = (async () => {
      // Return the visible week first. Only one background request at a time;
      // explicit week selections can run alongside it and share pending work.
      await new Promise(resolve => setTimeout(resolve, 300));
      while (true) {
        if (!valid(entry, epoch) || activeSemester !== entry.semester) return;
        const current = Number(entry.preferredWeek);
        const week = entry.weeks.filter(value => !entry.schedules.has(value)).sort((a, b) =>
          Math.abs(Number(a) - current) - Math.abs(Number(b) - current) || Number(b) - Number(a)
        )[0];
        if (!week) break;
        await loadWeek(entry, week, epoch, true);
      }
      if (!valid(entry, epoch) || activeSemester !== entry.semester) return;
      const cells = new Map<string, ScheduleResult["cells"][number]>();
      for (const week of entry.weeks) {
        for (const cell of entry.schedules.get(week)!.cells) {
          const cellKey = `${cell.day}:${cell.bigSlot}`;
          const target = cells.get(cellKey) ?? { ...cell, courses: [] };
          for (const course of cell.courses) {
            const weekList = normalizedCourseWeekList(course);
            target.courses.push({ ...course, weekList: weekList.length ? weekList : [Number(week)] });
          }
          cells.set(cellKey, target);
        }
      }
      entry.complete = { ...entry.schedules.values().next().value!, cells: nativeCells(entry.semester, [...cells.values()]) };
      entry.schedules.clear(); // Keep only the merged semester after completion.
      host.CPUTimeNative?.schedulePrefetched?.(snapshot(entry, entry.complete));
    })().catch(() => {
      // Keep every successful week. A later visit retries only missing weeks;
      // background failures must never erase the visible timetable.
    }).finally(() => { entry.background = undefined; });
  };

  const fetchSchedule = async (semester?: string, week?: string, force = false, background = false) => {
    const selection = ++selectionRevision;
    const initialGeneration = generation;
    const explicitRefresh = Boolean(options.reportRefreshFailures && force && !background);
    // Existing iOS builds turn any error into a modal over their archived
    // timetable. A background read is only revalidation: cancellation keeps
    // that verified snapshot stale, without inventing a successful update.
    // Keep actual sign-out/account changes on the authorization path below.
    const quietRevalidation = Boolean(options.reportRefreshFailures && background);
    // A refresh the user asked for that cannot reach 教务 must not look like it happened.
    const denied = () => {
      if (!explicitRefresh || !auth.isLoggedIn) return unauthorized();
      return refreshFailed(jwxt.isLoggedIn && !jwxt.authorizationExpired
        ? SCHEDULE_REFRESH_INTERRUPTED_MESSAGE
        : SCHEDULE_REFRESH_SIGNED_OUT_MESSAGE);
    };
    try {
      if (!auth.ready) await auth.fetchMe({ probe: true });
      // Another request may be restoring the session right now; share its
      // outcome instead of reporting "not authorized" while it is running.
      await jwxt.waitForRecovery?.();
      // A failed profile probe is a transport problem, not proof that the
      // site account disappeared. Let native keep its cached grid and render
      // a recoverable service state until the next foreground retry.
      if (!auth.ready) {
        if (quietRevalidation) return cancelled();
        const info = nativeScheduleAuthInfo();
        return {
          version: 1,
          auth: { authenticated: true, account: info.account },
          error: options.reportRefreshFailures ? "课表服务暂时连不上，课表没有更新，请稍后再试。" : "service-unavailable",
        };
      }
      jwxt.hydrate();
      const ready = await jwxt.ensureSession({
        // An expired marker is recoverable through the HttpOnly JWXT cookie.
        // Probe that static session on the next request before considering any
        // credential login; background refreshes remain non-interactive.
        refresh: Boolean((force && !options.fastRefresh) || jwxt.authorizationExpired),
        silent: true,
        // A foreground pull is an explicit request and may use saved
        // credentials once. Background revalidation never does so.
        allowAutoLogin: Boolean(!options.fastRefresh && !background),
        repairUnavailableSession: false,
      });
      if (!ready) return denied();
      const epoch = generation;
      const runSessionRequest = <T>(task: () => Promise<T>) =>
        background ? task() : jwxt.withSessionRetry(task);
      const graduate = auth.academicIdentity === "graduate";
      if (graduate) {
        const data = parsed(await runSessionRequest(() => jwxtApi.graduateSchedule({
          semester: semester || undefined, refresh: force ? "1" : undefined,
        }, { silent: true })));
        if (generation !== epoch || !jwxt.isLoggedIn) return denied();
        const calendar = buildGraduateFallbackCalendar(data);
        const expanded = extendScheduleWeeksToCalendar(data, calendar) ?? data;
        return { version: 1, source: "graduate", completeSemester: true, fetchedAt: Date.now(), periods: periodsForCalendar(calendar),
          periodsComplete: Boolean(calendar?.periods?.length),
          data: { ...expanded, currentWeek: week || (calendar?.currentWeek ? String(calendar.currentWeek) : data.currentWeek),
            cells: withBells(nativeCells(data.currentSemester, expanded.cells), data) }, calendar: withSchool(calendar),
          auth: { authenticated: true, identity: "graduate", account: accountKey() } };
      }
      if (selection === selectionRevision) activeSemester = semester || "";
      let entry = semester ? semesters.get(semester) : undefined;
      if (entry && Date.now() - entry.createdAt > CACHE_LIFETIME) {
        semesters.delete(entry.semester);
        entry = undefined;
      }
      if (force) {
        // Supersede older background work before the new network request.
        // Only the visible week's explicit refresh bypasses the server cache.
        if (semester) semesters.delete(semester);
        else semesters.clear();
        entry = undefined;
      }
      if (!entry) {
        const loadMetadata = (resolved: string) => Promise.all([
          runSessionRequest(() => jwxtApi.calendar({ semester: resolved }, { silent: true }))
            .then((result: { parsed: unknown }) => hydrateCalendar(result.parsed as CalendarResult)).catch(() => null),
          auth.isLoggedIn ? runSessionRequest(() => jwxtApi.getScheduleEdits(resolved, { silent: true }))
            .then(result => normalizeScheduleEditsState(result.edits)) : Promise.resolve(normalizeScheduleEditsState(null)),
        ] as const);
        // A known semester lets independent reads share the same network wait.
        // Retain edit errors until the timetable finishes; never show unedited data.
        const metadata = options.fastRefresh && semester
          ? loadMetadata(semester).then(value => ({ value, error: null as unknown }), error => ({ value: null, error }))
          : undefined;
        let requestedDataWeek: string | undefined;
        const loadInitial = async (requested?: string) => {
          requestedDataWeek = requested === "all" ? undefined : requested;
          return parsed(await runSessionRequest(() => jwxtApi.schedule({
            semester: semester || undefined, week: requested, refresh: force ? "1" : undefined,
          }, { silent: true })));
        };
        let data: ScheduleResult;
        if (options.fastRefresh && force && week) {
          data = await loadInitial(week);
        } else if (supportsScope === false) {
          data = await loadInitial(week || undefined);
        } else {
          try {
            data = await loadInitial("all");
          } catch (error) {
            if (generation !== epoch || !jwxt.isLoggedIn || !rejectsWholeSemester(error)) throw error;
            // Older servers/agents may reject the new all-weeks sentinel.
            // Retry the exact pre-existing request contract, not guessed rules.
            data = await loadInitial(week || undefined);
            supportsScope = false;
          }
          if (supportsScope !== false) {
            supportsScope = data.scope !== undefined;
            if (!supportsScope) data = await loadInitial(week || undefined);
          }
        }
        if (generation !== epoch || !jwxt.isLoggedIn) return denied();
        if (semester && data.currentSemester && data.currentSemester !== semester) throw new Error("教务系统返回了其他学期的课表");
        const resolved = semester || data.currentSemester;
        const prepared = await metadata;
        if (prepared?.error) throw prepared.error;
        const [calendar, edits] = prepared?.value ?? await loadMetadata(resolved);
        if (generation !== epoch || !jwxt.isLoggedIn) return denied();
        data = extendScheduleWeeksToCalendar(data, calendar) ?? data;
        // Only advertised/calendar weeks establish completeness. Course ranges
        // alone cannot prove that later, unseen teaching weeks do not exist.
        const weeks = [...new Set(data.weeks.map(item => Number(item.value))
          .filter(value => Number.isInteger(value) && value >= 1 && value <= 64))].sort((a, b) => a - b).map(String);
        // 校历比课表周次短时补出后面几周的日期，原生端靠日期放日程（考试周的考试就在这里）。
        const datedCalendar = extendCalendarWeeks(calendar, Math.max(0, ...weeks.map(Number)));
        entry = { semester: resolved, createdAt: Date.now(), calendar: datedCalendar, edits, weeks, preferredWeek: week || data.currentWeek,
          schedules: new Map([[requestedDataWeek || data.currentWeek, data]]), pending: new Map(),
          complete: data.scope === "semester" ? data : undefined };
        if (selection !== selectionRevision) return cancelled();
        remember(entry);
      }
      if (selection === selectionRevision) activeSemester = entry.semester;
      const selected = week || (entry.calendar?.currentWeek ? String(entry.calendar.currentWeek)
        : entry.schedules.values().next().value?.currentWeek || entry.complete?.currentWeek || "");
      entry.preferredWeek = selected;
      const data = entry.complete ?? await loadWeek(entry, selected, epoch, background);
      if (generation !== epoch || !jwxt.isLoggedIn) return denied();
      if (selection !== selectionRevision) return cancelled();
      if (!valid(entry, epoch)) return cancelled();
      const result = snapshot(entry, data, selected);
      prefetch(entry, epoch);
      return result;
    } catch (error) {
      // The education cookie can remain present after the upstream session has
      // expired. Treat that state as unauthorized so native schedule storage
      // keeps its visible cache instead of showing a generic load error.
      if (initialGeneration !== generation || !jwxt.isLoggedIn || jwxt.authorizationExpired) return denied();
      // A superseded selection can fail while its old network work is still
      // unwinding. Keep that expected race out of the native error surface.
      if (selection !== selectionRevision) return cancelled();
      if (quietRevalidation) return cancelled();
      if (explicitRefresh) return refreshFailed(scheduleRefreshFailureMessage(error));
      return { version: 1, auth: { authenticated: true }, error: error instanceof Error ? error.message : "课表暂时无法加载，请重试。" };
    }
  };
  // Native cache hits need no data request, but can still reprioritize upcoming weeks.
  host.CPUTimeNativeSchedulePrioritize = (semester: string, week: string) => {
    const entry = semesters.get(semester);
    if (!entry || !jwxt.isLoggedIn || Date.now() - entry.createdAt > CACHE_LIFETIME) return;
    activeSemester = semester;
    entry.preferredWeek = week;
    prefetch(entry, generation);
  };
  // A refresh asked for while the shared view showed another page came back
  // here unfinished (web/public/native-shell-return.js). The first timetable
  // request carries it to 教务. A native store with a fresh copy asks for
  // nothing, and a request started while this page is still settling its
  // sign-in state can come back superseded; then the refresh is finished here
  // and handed over the way prefetched weeks are (native keeps it only if it
  // is newer). Only one request is forced: the server keeps that copy.
  let returnedRefresh = takeReturnedScheduleRefresh();
  let returnedRefreshForced = false;
  const finishReturnedRefresh = async () => {
    for (let attempt = 0; attempt < 3 && returnedRefresh; attempt++) {
      if (foreground.size) {
        // Native is asking for itself; never supersede its request.
        await Promise.allSettled([...foreground.values()]);
        returnedRefresh = undefined;
        return;
      }
      const { semester, week } = returnedRefresh;
      const force = !returnedRefreshForced;
      returnedRefreshForced = true;
      const result = await fetchSchedule(semester || undefined, week || undefined, force, true);
      if (!returnedRefresh) return;
      if ("data" in result && result.data) {
        returnedRefresh = undefined;
        host.CPUTimeNative?.schedulePrefetched?.(result);
        return;
      }
      if (!("cancelled" in result)) break;
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    returnedRefresh = undefined;
  };
  host.CPUTimeNativeScheduleFetch = (semester?: string, week?: string, force = false, background = false) => {
    const carriesReturnedRefresh = Boolean(returnedRefresh && !returnedRefreshForced);
    if (carriesReturnedRefresh) {
      force = true;
      returnedRefreshForced = true;
    }
    const key = JSON.stringify([generation, semester || "", week || "", force, background]);
    const pending = foreground.get(key);
    if (pending) return pending;
    const request = fetchSchedule(semester, week, force, background).finally(() => {
      if (foreground.get(key) === request) foreground.delete(key);
    });
    foreground.set(key, request);
    if (carriesReturnedRefresh) {
      void request.then((result) => {
        if (!returnedRefresh) return;
        if ("cancelled" in result) void finishReturnedRefresh();
        else returnedRefresh = undefined;
      });
    }
    return request;
  };
  if (host.CPUTimeNative) {
    host.CPUTimeNative.loadSchedule = (options: { semester?: string; week?: string; force?: boolean; background?: boolean } = {}) =>
      host.CPUTimeNativeScheduleFetch(options.semester, options.week, options.force, options.background);
    if (router) host.CPUTimeNative.openWebRoute = (path: string) => router.push(path);
    host.CPUTimeNative.ready?.();
  }
  if (returnedRefresh) {
    setTimeout(() => {
      if (returnedRefresh && !returnedRefreshForced) void finishReturnedRefresh();
    }, 2000);
  }
}
