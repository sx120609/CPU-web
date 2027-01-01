import { Router, type Request } from "express";
import { z } from "zod";
import crypto from "node:crypto";
import { isCookieAuthRequest, updateBrowserSession } from "../services/browserSession";
import { promises as fs } from "node:fs";
import path from "node:path";
import { ok, Errors } from "../utils/response";
import { validate } from "../middleware/validate";
import { authOptional, authRequired } from "../middleware/auth";
import { securityRateLimit } from "../middleware/securityRateLimit";
import { prisma } from "../prisma";
import { getEphemeralValue, setEphemeralValue, withCache } from "../services/cache";
import { detectLoginClient, needsSchoolWideBells } from "../utils/loginClient";
import { getSiteOrigin } from "../services/siteSettings";
import {
  isScheduleWidgetCredentialActive,
  scheduleWidgetFallbackPayload,
} from "../services/scheduleWidget";
import { dropCopiesOfRestoredCourses, normalizeScheduleEditsState } from "../shared/scheduleEdits";
import { editedScheduleCells, withoutBuildingBells } from "../shared/buildingBells";
import { MAX_OCCURRENCE_CHANGES, normalizeOccurrenceChanges } from "../shared/scheduleOccurrences";
import { normalizeCustomTimeRange } from "../shared/scheduleCustomTime";
import {
  MAX_SCHEDULE_PRIORITIES,
  MAX_SCHEDULE_PRIORITY,
  normalizeSchedulePriority,
  resolveSavedSchedulePriority,
} from "../shared/schedulePriority";
import { scheduleData } from "../services/scheduleData";
import { loadScheduleWidgetData } from "../services/scheduleWidgetData";
import { scheduleWidgetSessions } from "../services/scheduleWidgetSession";
import { rememberAcademic } from "../services/personalAgent/academicFallback";
import { refreshScheduleWidget } from "../services/scheduleWidgetRefresh";
import {
  parseGraduateSchedule,
  parseGraduateSchedulePayload,
  type GraduateSchedulePayload,
  type GraduateTermOption,
} from "../services/graduateScheduleParser";
import { normalizeGraduateSemesterLabel } from "../services/graduateScheduleService";
import { graduateScheduleData } from "../services/graduateScheduleData";
import {
  detectAcademicIdentityFromProbes,
  isRecognizableUndergraduateSchedule,
} from "../services/academicIdentityDetection";
import { I_SERVICE_ICON_PATH_PATTERN } from "../services/jwxtClient";
import { JWXT_TRANSCRIPT_VARIANTS, jwxtRecordsArgsSchema, shanghaiToday } from "../services/jwxtRecords";
import { JWXT_SOURCE_CACHE_REVISION, jwxtRecordsCacheKey, jwxtTokenCacheId } from "../services/jwxtCacheKeys";
import { loadStudentExams, parseGroupParams, saveClassExamChoice } from "../services/studentExams";
import { findClassExamSchedule, listScheduleClasses } from "../services/classExamSchedule";
import {
  beginLogin,
  submitLogin,
  logout,
  getStatus,
  getSchedule,
  getGrades,
  getMidtermGrades,
  getProgress,
  getPyfa,
  getRecords,
  getIApps,
  getIAppIcon,
  getGraduateSchedule,
  debugSnapshot,
  sessionStats,
  isRemoteMode,
} from "../services/jwxtTransport";
import { requestSchoolId } from "../schools/modules";
import { getSchool } from "../schools/registry";
import { schoolMfaGuideForToken } from "../schools/drivers";
import { jwxtRecoveryPersonKey, noteJwxtLoginOutcome, schoolLoginFailureOutcome } from "../services/jwxtRecoveryStats";

export const jwxtRouter = Router();

// 这些响应按会话 Cookie 或 X-Jwxt-Token 区分账号，网址本身一样；
// 不带 Vary 的话浏览器可能把上一个账号缓存的内容给下一个账号看。
jwxtRouter.use((_req, res, next) => {
  res.vary("Cookie");
  res.vary("X-Jwxt-Token");
  res.vary("Authorization");
  next();
});

const JWXT_STATUS_CACHE_TTL_MS = 60_000;
const JWXT_IDENTITY_CACHE_TTL_MS = 5 * 60_000;
const JWXT_GRADES_CACHE_TTL_MS = 30 * 60_000;
const JWXT_MIDTERM_CACHE_TTL_MS = 30 * 60_000;
const JWXT_PROGRESS_CACHE_TTL_MS = 30 * 60_000;
const JWXT_PYFA_CACHE_TTL_MS = 6 * 60 * 60_000;
const JWXT_IAPPS_CACHE_TTL_MS = 60 * 60_000;
const JWXT_RECORDS_CACHE_TTL_MS = 30 * 60_000;
const JWXT_FREE_ROOMS_CACHE_TTL_MS = 5 * 60_000;
const JWXT_IAPP_ICON_CACHE_TTL_MS = 7 * 24 * 60 * 60_000;
const JWXT_IDENTITY_CACHE_REVISION = "probe-v4";
// 期中成绩改读新站“课程期中成绩查询”（qzcjcx_list_10316）后换一版缓存。
const JWXT_MIDTERM_CACHE_REVISION = "qzcjcx-10316";
const GRAD_SCHEDULE_DEBUG_BINDTERM_CANDIDATES = [
  path.resolve(process.cwd(), ".debug", "grad-bindterm.json"),
  path.resolve(process.cwd(), "server", ".debug", "grad-bindterm.json"),
];
const GRAD_SCHEDULE_DEBUG_PAYLOAD_CANDIDATES = [
  path.resolve(process.cwd(), ".debug", "grad-schedule-payloads.json"),
  path.resolve(process.cwd(), "server", ".debug", "grad-schedule-payloads.json"),
];
const GRAD_SCHEDULE_DEBUG_FIXTURE_CANDIDATES = [
  path.resolve(process.cwd(), ".debug", "grad-schedule.html"),
  path.resolve(process.cwd(), "server", ".debug", "grad-schedule.html"),
];

/**
 * 教务会话 token 取自 X-Jwxt-Token 头。
 * 该 token 与站内登录 token 完全独立 —— 站内可以未登录也用教务（但通常我们要求站内登录）。
 */
function getToken(req: any): string | null {
  const token = req.browserSession?.jwxtToken || (req.headers["x-jwxt-token"] as string) || null;
  // 会话存储一时读不到不等于没登录教务：回 503 让客户端保留授权稍后重试，
  // 回 401 会让客户端清掉授权、去重新登录。文案里不能有“失效”“重新授权”这类字眼。
  if (!token && req.browserSessionUnavailable) throw Errors.unavailable("教务会话暂时无法读取，请稍后重试");
  return token;
}

// 服务端只存着会话，并不知道学校那边是不是已经过期；状态检查以前只看存储，
// 学校早把人踢了它还说“已授权”，客户端就在“已授权”和“失效”之间来回跳。
// 一个会话被学校拒绝过一次就记下来，之后的状态检查如实回“未授权”。
// 重新登录会换新会话，记号自然不再适用。
const UPSTREAM_EXPIRED_TTL_MS = 30 * 60_000;
const upstreamExpiredKey = (token: string) => `jwxt:upstream-expired:${jwxtTokenCacheId(token)}`;

export async function markJwxtSessionUpstreamExpired(req: any) {
  const token = req.browserSession?.jwxtToken || (req.headers?.["x-jwxt-token"] as string) || "";
  if (!token) return;
  await setEphemeralValue(upstreamExpiredKey(token), "1", UPSTREAM_EXPIRED_TTL_MS).catch(() => undefined);
}


async function readGraduateDebugFixture() {
  for (const filePath of GRAD_SCHEDULE_DEBUG_FIXTURE_CANDIDATES) {
    try {
      const [html, stat] = await Promise.all([
        fs.readFile(filePath, "utf8"),
        fs.stat(filePath),
      ]);
      if (html.trim()) {
        return {
          html,
          path: filePath,
          savedAt: stat.mtime.toISOString(),
        };
      }
    } catch {
      /* try next candidate */
    }
  }
  throw Errors.badRequest("未找到研究生课表调试样例，请先抓取并保存 grad-schedule.html");
}

async function readGraduateDebugJson<T>(candidates: string[], missingMessage: string) {
  for (const filePath of candidates) {
    try {
      const [raw, stat] = await Promise.all([
        fs.readFile(filePath, "utf8"),
        fs.stat(filePath),
      ]);
      if (!raw.trim()) continue;
      return {
        data: JSON.parse(raw) as T,
        path: filePath,
        savedAt: stat.mtime.toISOString(),
      };
    } catch {
      /* try next candidate */
    }
  }
  throw Errors.badRequest(missingMessage);
}

async function readGraduateDebugBindterm() {
  return readGraduateDebugJson<{ terms?: GraduateTermOption[] }>(
    GRAD_SCHEDULE_DEBUG_BINDTERM_CANDIDATES,
    "未找到研究生学期列表调试样例，请先重新抓取 bindterm",
  );
}

async function readGraduateDebugPayloadBundle() {
  return readGraduateDebugJson<{
    items?: Array<{
      termcode?: string;
      termname?: string;
      selected?: boolean;
      payload?: GraduateSchedulePayload;
    }>;
  }>(
    GRAD_SCHEDULE_DEBUG_PAYLOAD_CANDIDATES,
    "未找到研究生课表 JSON 调试样例，请先重新抓取课表接口",
  );
}

function graduateParsedCourseEntryCount(parsed: any) {
  return (parsed?.cells ?? []).reduce(
    (sum: number, cell: any) => sum + (cell?.courses?.length ?? 0),
    0,
  );
}

async function buildGraduateDebugScheduleResponse(requestedSemester: string, requestedTermcode = "") {
  const [bindterm, payloadBundle] = await Promise.all([
    readGraduateDebugBindterm().catch(() => null),
    readGraduateDebugPayloadBundle().catch(() => null),
  ]);

  if (bindterm?.data?.terms?.length && payloadBundle?.data?.items?.length) {
    const terms: GraduateTermOption[] = bindterm.data.terms
      .map((item) => ({
        termcode: String(item?.termcode ?? "").trim(),
        termname: String(item?.termname ?? "").trim(),
        selected: Boolean(item?.selected),
      }))
      .filter((item) => item.termcode && item.termname);
    const normalizedRequestedSemester = normalizeGraduateSemesterLabel(requestedSemester);
    const initialTargetTerm = requestedTermcode
      ? terms.find((item) => item.termcode === requestedTermcode)
      : requestedSemester
        ? terms.find((item) => normalizeGraduateSemesterLabel(item.termname) === normalizedRequestedSemester)
        : terms.find((item) => item.selected) ?? terms[0];
    if (!initialTargetTerm) throw Errors.badRequest("未找到可用的研究生学期数据");
    let targetTerm: GraduateTermOption = initialTargetTerm;

    let payloadItem = payloadBundle.data.items.find((item) => String(item?.termcode ?? "").trim() === targetTerm.termcode);
    let parsed = payloadItem?.payload
      ? parseGraduateSchedulePayload(payloadItem.payload, terms, targetTerm.termcode)
      : null;

    if (!requestedSemester && !requestedTermcode && graduateParsedCourseEntryCount(parsed) <= 0) {
      let bestFallback: {
        term: GraduateTermOption;
        payloadItem: NonNullable<typeof payloadItem>;
        parsed: ReturnType<typeof parseGraduateSchedulePayload>;
        score: number;
      } | null = null;

      for (const candidate of payloadBundle.data.items) {
        const candidateTermcode = String(candidate?.termcode ?? "").trim();
        const candidateTerm = terms.find((item) => item.termcode === candidateTermcode);
        if (!candidateTerm || !candidate?.payload) continue;
        const nextParsed = parseGraduateSchedulePayload(candidate.payload, terms, candidateTerm.termcode);
        const nextScore = graduateParsedCourseEntryCount(nextParsed);
        if (nextScore <= 0) continue;
        if (!bestFallback || nextScore > bestFallback.score) {
          bestFallback = {
            term: candidateTerm,
            payloadItem: candidate,
            parsed: nextParsed,
            score: nextScore,
          };
        }
      }

      if (bestFallback) {
        targetTerm = bestFallback.term;
        payloadItem = bestFallback.payloadItem;
        parsed = bestFallback.parsed;
      }
    }

    if (!payloadItem?.payload) {
      throw Errors.badRequest(`当前本地还没有抓到「${targetTerm.termname}」的研究生课表数据，请先在研究生系统切到该学期后重新抓取。`);
    }

    return {
      parsed: parsed ?? parseGraduateSchedulePayload(payloadItem.payload, terms, targetTerm.termcode),
      source: {
        mode: "debug-fallback" as const,
        path: payloadBundle.path,
        savedAt: payloadBundle.savedAt,
        bindtermPath: bindterm.path,
        semester: targetTerm.termname,
        termcode: targetTerm.termcode,
      },
    };
  }

  const fixture = await readGraduateDebugFixture();
  const parsed = parseGraduateSchedule(fixture.html);
  if (requestedSemester && requestedSemester !== parsed.currentSemester) {
    throw Errors.badRequest(`当前本地只保存了「${parsed.currentSemester}」课表样例；请先去研究生系统切到「${requestedSemester}」后再重新抓取。`);
  }
  return {
    parsed,
    source: {
      mode: "debug-fallback" as const,
      path: fixture.path,
      savedAt: fixture.savedAt,
      semester: parsed.currentSemester,
    },
  };
}

async function loadGraduateScheduleResponse(
  token: string,
  requestedSemester: string,
  requestedTermcode: string,
  refresh: boolean,
) {
  try {
    return await graduateScheduleData.read(token, {
      semester: requestedSemester,
      termcode: requestedTermcode,
      refresh,
    });
  } catch (error) {
    if (process.env.NODE_ENV === "production") throw error;
    return buildGraduateDebugScheduleResponse(requestedSemester, requestedTermcode);
  }
}

/**
 * iOS 原生壳（到 4.23 为止）不给带自己时间的课安排实时活动。它能按 `bells` 安排之后会在 UA 里带上
 * `CPUWebBuildingBells/1`；在那之前给它全校作息的时间，不让 A、B、C 楼第 3、4 节的实时活动消失。
 */
function scheduleForClient<T extends Parameters<typeof withoutBuildingBells>[0]>(req: Request, parsed: T): T {
  return needsSchoolWideBells(String(req.headers["user-agent"] || "")) ? withoutBuildingBells(parsed) : parsed;
}

function hasUsableUndergraduateSchedule(parsed: any) {
  return isRecognizableUndergraduateSchedule(parsed);
}

function graduateScheduleCourseCount(result: any) {
  return (result?.parsed?.cells ?? []).reduce(
    (sum: number, cell: any) => sum + (cell?.courses?.length ?? 0),
    0,
  );
}

function hasUsableGraduateSchedule(result: any) {
  return Boolean(
    graduateScheduleCourseCount(result)
    || (
      result?.parsed?.currentSemester
      && Array.isArray(result?.parsed?.semesters)
      && result.parsed.semesters.length
    )
  );
}

async function detectAcademicIdentity(token: string) {
  return detectAcademicIdentityFromProbes({
    // 研究生账号可能没有本科教务权限，因此先探测研究生入口；只有返回了
    // 可识别的学期或课程时才停止，空壳响应仍需用本科入口完成身份判定。
    probeGraduate: () => getGraduateSchedule(token, {}),
    // 授权失效必须由上游的登录/SSO 响应触发 401；空响应本身只表示暂无数据。
    probeUndergraduate: () => getSchedule(token, {}),
    isGraduateUsable: hasUsableGraduateSchedule,
    isUndergraduateUsable: hasUsableUndergraduateSchedule,
  });
}

const scheduleEditCourseSchema = z.object({
  name: z.string().trim().min(1).max(80),
  teacher: z.string().trim().max(80).optional(),
  weeks: z.string().trim().max(120),
  weekList: z.array(z.number().int().min(1).max(64)).max(64),
  location: z.string().trim().max(80).optional(),
  slotNote: z.string().trim().max(120).optional(),
  startSlot: z.number().int().min(1).max(20).optional(),
  endSlot: z.number().int().min(1).max(20).optional(),
  // 不按节次上的课自己的上下课时间，见 shared/scheduleCustomTime.ts。
  customStartTime: z.string().trim().regex(/^\d{1,2}:\d{2}$/).optional(),
  customEndTime: z.string().trim().regex(/^\d{1,2}:\d{2}$/).optional(),
}).refine(
  (course) => (!course.customStartTime && !course.customEndTime)
    || Boolean(normalizeCustomTimeRange(course.customStartTime, course.customEndTime)),
  "上课时间无效：要同时填写开始和结束，并且结束晚于开始",
);

const scheduleEditItemSchema = z.object({
  id: z.string().trim().min(1).max(80),
  sourceKey: z.string().trim().max(180).optional(),
  day: z.number().int().min(1).max(7),
  bigSlot: z.number().int().min(1).max(20),
  course: scheduleEditCourseSchema,
});

const scheduleEditStateSchema = z.object({
  hidden: z.array(z.string().trim().min(1).max(180)).max(1200),
  custom: z.array(scheduleEditItemSchema).max(1200),
  // 重叠课程的显示优先级，见 shared/schedulePriority.ts。旧客户端不带这个字段。
  priority: z.record(z.string().trim().min(1).max(80), z.number().int().min(1).max(MAX_SCHEDULE_PRIORITY))
    .refine((value) => Object.keys(value).length <= MAX_SCHEDULE_PRIORITIES, "优先级条目过多")
    .optional(),
  // 单次停课、调课，见 shared/scheduleOccurrences.ts。旧客户端不带这个字段，服务端保留已存的。
  occurrences: z.array(z.object({
    key: z.string().trim().min(1).max(180),
    date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
    cancelled: z.boolean().optional(),
    toDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    startSlot: z.number().int().min(1).max(48).optional(),
    endSlot: z.number().int().min(1).max(48).optional(),
    location: z.string().trim().max(60).optional(),
    note: z.string().trim().max(80).optional(),
  })).max(MAX_OCCURRENCE_CHANGES).optional(),
});

const scheduleWidgetTokenSchema = z.object({
  name: z.string().trim().max(40).optional(),
});

function emptyScheduleEdits() {
  return { hidden: [] as string[], custom: [] as Array<z.infer<typeof scheduleEditItemSchema>> };
}

function normalizeScheduleEdits(input: unknown) {
  const parsed = scheduleEditStateSchema.parse(input);
  const priority = normalizeSchedulePriority(parsed.priority);
  return { ...normalizeScheduleEditsState(parsed), ...(priority ? { priority } : {}) };
}

function ensureEditClient(req: any) {
  const client = detectLoginClient(req).client;
  if (client !== "android" && client !== "ios" && client !== "harmony" && client !== "desktop") {
    throw Errors.forbidden("课表编辑仅客户端可用");
  }
}

function generateWidgetToken() {
  return `cpu_sched_${crypto.randomBytes(24).toString("base64url")}`;
}

function hashWidgetToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function absoluteWidgetEndpoint(req: any, token: string) {
  const configuredOrigin = getSiteOrigin();
  if (configuredOrigin) {
    return `${configuredOrigin}/api/jwxt/schedule-widget?token=${encodeURIComponent(token)}`;
  }
  const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
  const base = `${proto}://${host}`;
  return `${base}/api/jwxt/schedule-widget?token=${encodeURIComponent(token)}`;
}

async function readScheduleEditsForWidget(userId: number, semester: string) {
  const row = await prisma.userScheduleEdit.findUnique({
    where: { userId_semester: { userId, semester: semester || "current" } },
    select: { payload: true, updatedAt: true },
  });
  if (!row?.payload) return { edits: emptyScheduleEdits(), updatedAt: null as Date | null };
  try {
    return { edits: normalizeScheduleEdits(JSON.parse(row.payload)), updatedAt: row.updatedAt };
  } catch {
    return { edits: emptyScheduleEdits(), updatedAt: row.updatedAt };
  }
}

function scheduleEditsHash(edits: ReturnType<typeof emptyScheduleEdits>) {
  return crypto.createHash("sha256").update(JSON.stringify(edits)).digest("hex");
}

async function readUserWidgetPayload(userId: number, token: string, requestedWeek: string) {
  let editsHash = "";
  // 小组件标题跟着用户所在学校：药大课表、南医课表。
  const owner = await prisma.user.findUnique({ where: { id: userId }, select: { schoolId: true } }).catch(() => null);
  const title = `${getSchool(owner?.schoolId).shortName || ""}课表`;
  const payload = await loadScheduleWidgetData(token, requestedWeek, async (semester) => {
    const { edits } = await readScheduleEditsForWidget(userId, semester);
    editsHash = scheduleEditsHash(edits);
    return (schedule) => ({ ...schedule, cells: editedScheduleCells(schedule, edits) });
  }, { title });
  return { ...payload, editsHash };
}

async function readUserWidgetFallback(row: { userId: number; cachedPayload: string | null }, requestedWeek: string) {
  const cached = scheduleWidgetFallbackPayload(row.cachedPayload, requestedWeek);
  if (!cached) return null;
  const { edits, updatedAt } = await readScheduleEditsForWidget(row.userId, String(cached.semester || ""));
  if (cached.editsHash ? cached.editsHash !== scheduleEditsHash(edits)
    : updatedAt && updatedAt.getTime() > (Date.parse(cached.generatedAt) || 0)) return null;
  return { ...cached, stale: true, errorMessage: "暂时无法更新，正在显示已保存课表。", syncRequired: true };
}

async function warmUserWidgetCache(userId: number, token: string) {
  const active = await prisma.scheduleWidgetToken.findFirst({ where: { userId, revokedAt: null, jwxtToken: token }, select: { id: true } });
  if (!active) return;
  const payload = await readUserWidgetPayload(userId, token, "");
  await prisma.scheduleWidgetToken.updateMany({
    where: { userId, revokedAt: null, jwxtToken: token },
    data: { cachedPayload: JSON.stringify(payload), cachedAt: new Date(payload.syncedAt) },
  });
}

jwxtRouter.get("/schedule-widget-tokens", authRequired, async (req: any, res, next) => {
  try {
    const rows = await prisma.scheduleWidgetToken.findMany({
      where: { userId: req.user.userId, revokedAt: null },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        tokenSuffix: true,
        lastUsedAt: true,
        expiresAt: true,
        createdAt: true,
      },
    });
    ok(res, rows);
  } catch (e) { next(e); }
});

jwxtRouter.post(
  "/schedule-widget-tokens",
  authRequired,
  validate(scheduleWidgetTokenSchema),
  async (req: any, res, next) => {
    try {
      const jwxtToken = getToken(req);
      if (!jwxtToken) throw Errors.unauthorized("请先登录教务系统");
      const status = await getStatus(jwxtToken);
      if (!status?.active) throw Errors.unauthorized("教务会话已失效，请重新授权");

      const token = generateWidgetToken();
      const row = await prisma.scheduleWidgetToken.create({
        data: {
          userId: req.user.userId,
          name: req.body.name || "iOS 小组件",
          tokenHash: hashWidgetToken(token),
          tokenSuffix: token.slice(-6),
          jwxtToken,
          expiresAt: null,
        },
        select: {
          id: true,
          name: true,
          tokenSuffix: true,
          expiresAt: true,
          createdAt: true,
        },
      });
      await warmUserWidgetCache(req.user.userId, jwxtToken).catch(() => {
        console.warn("[schedule-widget] 新授权的课表预取暂时失败");
      });
      ok(res, {
        ...row,
        token,
        endpoint: absoluteWidgetEndpoint(req, token),
      });
    } catch (e) { next(e); }
  }
);

jwxtRouter.post("/schedule-widget-tokens/refresh", authRequired, async (req: any, res, next) => {
  try {
    const jwxtToken = getToken(req);
    if (!jwxtToken) throw Errors.unauthorized("请先登录教务系统");
    const result = await scheduleWidgetSessions.rememberAuthorizedSession(req.user.userId, jwxtToken);
    ok(res, { updated: result.count });
  } catch (e) { next(e); }
});

jwxtRouter.delete("/schedule-widget-tokens/:id", authRequired, async (req: any, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) throw Errors.badRequest("无效的小组件 token");
    await prisma.scheduleWidgetToken.updateMany({
      where: { id, userId: req.user.userId, revokedAt: null },
      // 撤销即清掉这把令牌带着的教务会话和课表缓存，只留撤销记录
      data: { revokedAt: new Date(), jwxtToken: "", cachedPayload: null, cachedAt: null },
    });
    ok(res, { ok: true });
  } catch (e) { next(e); }
});

jwxtRouter.get("/schedule-widget", async (req, res, next) => {
  try {
    const token = String(req.query.token || "").trim();
    if (!token) throw Errors.unauthorized("缺少小组件 token");
    let row = await prisma.scheduleWidgetToken.findUnique({
      where: { tokenHash: hashWidgetToken(token) },
      select: {
        id: true,
        userId: true,
        jwxtToken: true,
        cachedPayload: true,
        cachedAt: true,
        expiresAt: true,
        revokedAt: true,
      },
    });
    if (!isScheduleWidgetCredentialActive(row)) throw Errors.unauthorized("小组件 token 已失效");

    const requestedWeek = String(req.query.week || "").trim();
    if (requestedWeek && (!/^\d{1,2}$/.test(requestedWeek) || Number(requestedWeek) < 1 || Number(requestedWeek) > 64)) {
      throw Errors.badRequest("无效的课表周次");
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!isScheduleWidgetCredentialActive(row)) throw Errors.unauthorized("小组件 token 已失效");
      const snapshotRow = row;
      const cached = await readUserWidgetFallback(row, requestedWeek);
      const live = (async () => {
        try {
          return { payload: await readUserWidgetPayload(snapshotRow.userId, snapshotRow.jwxtToken, requestedWeek), schoolToken: snapshotRow.jwxtToken };
        } catch (error) {
          if (Number((error as { status?: number })?.status) !== 401) throw error;
          const latest = await scheduleWidgetSessions.latest(snapshotRow.userId);
          if (!latest || latest.token === snapshotRow.jwxtToken) throw error;
          return { payload: await readUserWidgetPayload(snapshotRow.userId, latest.token, requestedWeek), schoolToken: latest.token };
        }
      })();
      const { value: { payload, schoolToken }, fallback } = await refreshScheduleWidget(
        live,
        cached ? { payload: cached, schoolToken: row.jwxtToken } : null,
        async ({ payload: updated, schoolToken: updatedToken }) => prisma.scheduleWidgetToken.updateMany({
          where: { id: snapshotRow.id, revokedAt: null, jwxtToken: snapshotRow.jwxtToken },
          data: { jwxtToken: updatedToken, cachedPayload: JSON.stringify(updated), cachedAt: new Date(updated.syncedAt) },
        }),
      );
      const saved = await prisma.scheduleWidgetToken.updateMany({
        where: { id: row.id, revokedAt: null, jwxtToken: row.jwxtToken },
        data: {
          lastUsedAt: new Date(),
          expiresAt: null,
          ...(!fallback ? { jwxtToken: schoolToken, cachedPayload: JSON.stringify(payload), cachedAt: new Date(payload.syncedAt) } : {}),
        },
      });
      if (saved.count) {
        res.setHeader("Cache-Control", "private, no-store, max-age=0");
        return ok(res, payload);
      }
      row = await prisma.scheduleWidgetToken.findUnique({ where: { tokenHash: hashWidgetToken(token) } });
    }
    throw Errors.unauthorized("小组件授权已变化，请重试");
  } catch (e) { next(e); }
});

/** 第一步：获取登录页（拿 lt/execution + 可能的验证码） */
jwxtRouter.post("/begin-login", async (req, res, next) => {
  try {
    const r = await beginLogin(undefined, requestSchoolId(req));
    ok(res, r);
  } catch (e) { next(e); }
});

/** 第二步：提交账号密码（凭据**仅这一刻**经过后端，不写盘） */
jwxtRouter.post(
  "/login",
  validate(z.object({
    pendingId: z.string().max(2048).optional().default(""),
    username: z.string().min(1),
    password: z.string().min(1),
    captcha: z.string().optional(),
  })),
  async (req, res, next) => {
    const recoveryKey = jwxtRecoveryPersonKey(req);
    try {
      const schoolId = requestSchoolId(req);
      let pendingId = String(req.body.pendingId || "");
      if (pendingId.length < 8) {
        const fresh = await beginLogin(undefined, schoolId);
        if (fresh.needCaptcha) {
          noteJwxtLoginOutcome(recoveryKey, "captcha");
          return ok(res, {
            ok: false,
            error: "登录会话已刷新，请输入验证码",
            needCaptcha: true,
            captcha: { image: fresh.captchaImage || "", pendingId: fresh.pendingId },
          });
        }
        pendingId = fresh.pendingId;
      }
      const r = await submitLogin({ ...req.body, pendingId });
      if (r.ok) {
        if (req.browserSession && isCookieAuthRequest(req)) {
          await updateBrowserSession(req, res, { jwxtToken: r.token });
          noteJwxtLoginOutcome(recoveryKey, "ok");
          return ok(res, { ok: true, sessionAuthenticated: true });
        }
        noteJwxtLoginOutcome(recoveryKey, "ok");
        return ok(res, { token: r.token });
      }
      noteJwxtLoginOutcome(recoveryKey, schoolLoginFailureOutcome(r));
      // 失败：可能是要重新输验证码，有的学校新设备还要扫码二次验证（走 /auth/sso-mfa）。
      const mfa = r.needMfa && r.mfa ? { needMfa: true, mfa: { ...r.mfa, guide: schoolMfaGuideForToken(r.mfa.pendingId) } } : {};
      return ok(res, {
        ok: false,
        error: r.error,
        needCaptcha: r.needCaptcha ?? false,
        captcha: r.captcha,
        ...mfa,
      });
    } catch (e) { next(e); }
  }
);

/** 立即清除会话 */
jwxtRouter.post("/logout", async (req, res, next) => {
  try {
    const t = getToken(req);
    const loggedOut = t ? await logout(t) : true;
    if (req.browserSession) await updateBrowserSession(req, res, { jwxtToken: undefined });
    ok(res, { ok: loggedOut });
  } catch (e) { next(e); }
});

/** 当前会话信息（不暴露用户名） */
jwxtRouter.get("/status", async (req, res, next) => {
  try {
    const token = getToken(req);
    if (!token) {
      ok(res, { active: false });
      return;
    }
    if (await getEphemeralValue(upstreamExpiredKey(token)).catch(() => null)) {
      res.setHeader("Cache-Control", "private, no-store");
      ok(res, { active: false });
      return;
    }
    const cacheId = jwxtTokenCacheId(token);
    const payload = await withCache("jwxt-status", [cacheId], JWXT_STATUS_CACHE_TTL_MS, async () => getStatus(token));
    // 不能让浏览器缓存：重新授权之后紧接着的状态检查会拿到旧的“未授权”，又把人赶回授权页。
    res.setHeader("Cache-Control", "private, no-store");
    ok(res, payload);
  } catch (e) { next(e); }
});

jwxtRouter.get("/identity", async (req, res, next) => {
  try {
    const token = getToken(req);
    if (!token) throw Errors.unauthorized("请先登录教务系统");
    const cacheId = jwxtTokenCacheId(token);
    const payload = await withCache(
      "jwxt-identity",
      [JWXT_IDENTITY_CACHE_REVISION, cacheId],
      JWXT_IDENTITY_CACHE_TTL_MS,
      async () => detectAcademicIdentity(token),
    );
    res.setHeader("Cache-Control", "private, no-store");
    ok(res, payload);
  } catch (e) { next(e); }
});

/** 课表（GET） */
jwxtRouter.get("/schedule", authOptional, async (req, res, next) => {
  try {
    const t = getToken(req);
    if (!t) throw Errors.unauthorized("请先登录教务系统");
    const semester = req.query.semester ? String(req.query.semester) : "";
    const week = req.query.week ? String(req.query.week) : "";
    const refresh = req.query.refresh === "1" || req.query.refresh === "true";
    const data = await scheduleData.readSchedule(t, { semester, week, refresh });
    if (req.user) {
      const userId = req.user.userId;
      void (async () => {
        const latest = await scheduleWidgetSessions.latest(userId);
        if (latest?.token !== t) await scheduleWidgetSessions.rememberAuthorizedSession(userId, t);
        await warmUserWidgetCache(userId, t);
        // 拾小间在后台读时学校登录多半过期了，记下这份当备用（只替开着拾小间的人记）
        if (!semester && !week) await rememberAcademic("schedule", userId, data);
      })().catch(() => { console.warn("[schedule-widget] 页面课表已读取，小组件缓存同步暂时失败"); });
    }
    res.setHeader("Cache-Control", "private, no-store");
    ok(res, { ...data, parsed: scheduleForClient(req, data.parsed), source: data.parsed.source });
  } catch (e) { next(e); }
});

jwxtRouter.get("/graduate-schedule", async (req, res, next) => {
  try {
    const t = getToken(req);
    if (!t) throw Errors.unauthorized("请先登录教务系统");
    const semester = req.query.semester ? String(req.query.semester).trim() : "";
    const termcode = req.query.termcode ? String(req.query.termcode).trim() : "";
    const refresh = req.query.refresh === "1" || req.query.refresh === "true";
    const loaded = await loadGraduateScheduleResponse(t, semester, termcode, refresh);
    const result = { ...loaded, parsed: scheduleForClient(req, loaded.parsed) };
    res.setHeader("Cache-Control", refresh ? "private, no-store" : "private, max-age=300, stale-while-revalidate=86400");
    ok(res, result);
  } catch (e) { next(e); }
});

/** 成绩（GET 接口，内部 POST 查询）；refresh=1 跳过服务端缓存重新读取。 */
jwxtRouter.get("/grades", async (req, res, next) => {
  try {
    const t = getToken(req);
    if (!t) throw Errors.unauthorized("请先登录教务系统");
    const semester = req.query.semester ? String(req.query.semester) : "";
    const refresh = req.query.refresh === "1" || req.query.refresh === "true";
    const cacheId = jwxtTokenCacheId(t);
    const parsed = await withCache(
      "jwxt-grades",
      [JWXT_SOURCE_CACHE_REVISION, cacheId, semester || "_"],
      JWXT_GRADES_CACHE_TTL_MS,
      async () => getGrades(t, { semester, refresh }),
      { refresh },
    );
    // 浏览器不缓存：刷新后再进页面不能又拿到 30 分钟前的旧成绩，服务端已有 30 分钟缓存。
    res.setHeader("Cache-Control", refresh ? "private, no-store" : "private, no-cache");
    ok(res, { parsed, source: parsed.source });
  } catch (e) { next(e); }
});

/** 期中成绩（新站“课程期中成绩查询”）；refresh=1 跳过服务端缓存重新读取。 */
jwxtRouter.get("/midterm-grades", async (req, res, next) => {
  try {
    const t = getToken(req);
    if (!t) throw Errors.unauthorized("请先登录教务系统");
    const semester = req.query.semester ? String(req.query.semester) : "";
    const refresh = req.query.refresh === "1" || req.query.refresh === "true";
    const cacheId = jwxtTokenCacheId(t);
    const parsed = await withCache(
      "jwxt-midterm-grades",
      [JWXT_SOURCE_CACHE_REVISION, JWXT_MIDTERM_CACHE_REVISION, cacheId, semester || "_"],
      JWXT_MIDTERM_CACHE_TTL_MS,
      async () => getMidtermGrades(t, { semester }),
      { refresh },
    );
    res.setHeader("Cache-Control", refresh ? "private, no-store" : "private, no-cache");
    ok(res, { parsed, source: parsed.source });
  } catch (e) { next(e); }
});

/**
 * 考试安排：教务“考试安排查询”的结果，加上学校公布的按班级考试日程里对到本人的（见 services/studentExams.ts）。
 * classId、group（“课程编号:分级班”，可多个）是客户端记着的班级和分级班选择，优先于账号存过的。
 */
jwxtRouter.get("/exams", authOptional, async (req: any, res, next) => {
  try {
    const t = getToken(req);
    if (!t) throw Errors.unauthorized("请先登录教务系统");
    const semester = req.query.semester ? String(req.query.semester) : "";
    const type = req.query.type ? String(req.query.type) : "";
    const refresh = req.query.refresh === "1" || req.query.refresh === "true";
    const parsed = await loadStudentExams({
      token: t,
      schoolId: requestSchoolId(req),
      userId: req.user?.userId ?? null,
      semester,
      type,
      classCode: queryText(req.query.classId) ?? null,
      groups: parseGroupParams(req.query.group),
      refresh,
    });
    if (req.user && !semester && !type) void rememberAcademic("exams", req.user.userId, parsed);
    // 按班级的部分会随选择变化，浏览器只短暂缓存。
    res.setHeader("Cache-Control", refresh ? "private, no-store" : parsed.classSchedule ? "private, max-age=60" : "private, max-age=1800, stale-while-revalidate=604800");
    ok(res, { parsed, source: parsed.source });
  } catch (e) { next(e); }
});

/** 按班级考试日程里的全部班级，给学生手动选班用。日程是学校公开发布的，不需要教务会话。 */
jwxtRouter.get("/exams/classes", authOptional, async (req, res, next) => {
  try {
    const schedule = findClassExamSchedule(getSchool(requestSchoolId(req)).classExamSchedules, String(req.query.schedule ?? ""));
    if (!schedule) throw Errors.notFound("这份考试安排已经下线");
    res.setHeader("Cache-Control", "private, max-age=3600");
    ok(res, { id: schedule.id, classes: listScheduleClasses(schedule) });
  } catch (e) { next(e); }
});

/** 记下学生选的班级和分级班（classId 为 null 表示改回自动识别），拾间AI、考前提醒和其他设备也照这个排。 */
jwxtRouter.put(
  "/exams/class-choice",
  authRequired,
  validate(z.object({
    scheduleId: z.string().trim().min(1).max(64),
    classId: z.string().trim().regex(/^\d{8}$/).nullable(),
    groups: z.record(z.string().max(20), z.string().max(8)).optional(),
  })),
  async (req: any, res, next) => {
    try {
      const choice = await saveClassExamChoice({
        schoolId: requestSchoolId(req),
        userId: req.user.userId,
        scheduleId: req.body.scheduleId,
        classCode: req.body.classId,
        groups: req.body.groups,
      });
      ok(res, { classId: choice.classCode, groups: choice.groups });
    } catch (e) { next(e); }
  },
);

/** Phase 2 用：登录后批量抓取若干预设页面，全部落盘 .debug/。
 *  开发期供本人手动跑，用于摸清页面结构。
 */
jwxtRouter.post("/debug/snapshot", async (req, res, next) => {
  try {
    const t = getToken(req);
    if (!t) throw Errors.unauthorized("请先登录教务系统");
    const r = await debugSnapshot(t);
    ok(res, r);
  } catch (e) { next(e); }
});

/** 任意自定义路径（仅 dev 用，用于摸索新页面） */
jwxtRouter.get("/probe", async (req, res, next) => {
  try {
    if (process.env.NODE_ENV === "production") throw Errors.forbidden();
    if (isRemoteMode()) throw Errors.badRequest("远端模式不支持 probe");
    const t = getToken(req);
    if (!t) throw Errors.unauthorized("请先登录教务系统");
    const p = String(req.query.path ?? "");
    if (!p.startsWith("/")) throw Errors.badRequest("path 必须以 / 开头");
    const { jwxtFetchModernHtml } = await import("../services/jwxtClient");
    const html = await jwxtFetchModernHtml(t, p);
    ok(res, { html });
  } catch (e) { next(e); }
});

jwxtRouter.get("/graduate-debug/schedule", async (req, res, next) => {
  try {
    if (process.env.NODE_ENV === "production") throw Errors.forbidden();
    const requestedSemester = String(req.query.semester ?? "").trim();
    const requestedTermcode = String(req.query.termcode ?? "").trim();
    ok(res, await buildGraduateDebugScheduleResponse(requestedSemester, requestedTermcode));
  } catch (e) { next(e); }
});

jwxtRouter.get("/stats", async (_req, res, next) => {
  try {
    ok(res, await sessionStats());
  } catch (e) { next(e); }
});

/** 教学周历 — 用于推算当前是第几周、学期始末 */
jwxtRouter.get("/calendar", async (req, res, next) => {
  try {
    const t = getToken(req);
    if (!t) throw Errors.unauthorized("请先登录教务系统");
    const semester = String(req.query.semester ?? "").trim();
    const data = await scheduleData.readCalendar(t, { semester });
    res.setHeader("Cache-Control", "private, no-store");
    ok(res, { ...data, source: data.parsed.source });
  } catch (e) { next(e); }
});

/** i.cpu.edu.cn 融合门户应用列表 */
jwxtRouter.get("/iapps/icon", authOptional, securityRateLimit("jwxt-iapp-icon", 300, 60_000), async (req, res, next) => {
  try {
    const iconPath = String(req.query.path ?? "").trim();
    if (!I_SERVICE_ICON_PATH_PATTERN.test(iconPath)) throw Errors.badRequest("无效的应用图标路径");
    const icon = await withCache(
      "jwxt-iapp-icon",
      [iconPath],
      JWXT_IAPP_ICON_CACHE_TTL_MS,
      async () => getIAppIcon(iconPath),
    );
    const body = Buffer.from(icon.dataBase64, "base64");
    if (body.length !== icon.byteLength) throw Errors.server("应用图标传输不完整");

    res.setHeader("Content-Type", icon.contentType);
    res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
    // 图标与账号无关，可以给所有人共用缓存。
    res.removeHeader("Vary");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.send(body);
  } catch (e) { next(e); }
});

jwxtRouter.get("/iapps", async (req, res, next) => {
  try {
    const t = getToken(req);
    if (!t) throw Errors.unauthorized("请先登录教务系统");
    const cacheId = jwxtTokenCacheId(t);
    const apps = await withCache("jwxt-iapps", [cacheId], JWXT_IAPPS_CACHE_TTL_MS, async () => getIApps(t));
    res.setHeader("Cache-Control", "private, max-age=3600, stale-while-revalidate=86400");
    ok(res, { apps });
  } catch (e) { next(e); }
});

/** 学业完成情况（xywcqk） */
jwxtRouter.get("/progress", async (req, res, next) => {
  try {
    const t = getToken(req);
    if (!t) throw Errors.unauthorized("请先登录教务系统");
    const cacheId = jwxtTokenCacheId(t);
    const parsed = await withCache(
      "jwxt-progress",
      [JWXT_SOURCE_CACHE_REVISION, cacheId],
      JWXT_PROGRESS_CACHE_TTL_MS,
      async () => getProgress(t),
    );
    res.setHeader("Cache-Control", "private, max-age=1800, stale-while-revalidate=604800");
    ok(res, { parsed, source: parsed.source });
  } catch (e) { next(e); }
});

/** 培养方案（执行计划 pyfa） */
jwxtRouter.get("/pyfa", async (req, res, next) => {
  try {
    const t = getToken(req);
    if (!t) throw Errors.unauthorized("请先登录教务系统");
    const cacheId = jwxtTokenCacheId(t);
    const parsed = await withCache(
      "jwxt-pyfa",
      [JWXT_SOURCE_CACHE_REVISION, cacheId],
      JWXT_PYFA_CACHE_TTL_MS,
      async () => getPyfa(t),
    );
    res.setHeader("Cache-Control", "private, max-age=21600, stale-while-revalidate=604800");
    ok(res, { parsed, source: parsed.source });
  } catch (e) { next(e); }
});

function queryText(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/** 课表、成绩之外的教务数据：等级考试、选课、教材、毕业审核、学籍、空教室、全校课表检索等。 */
jwxtRouter.get("/records", authOptional, securityRateLimit("jwxt-records", 90, 60_000), async (req, res, next) => {
  try {
    const t = getToken(req);
    if (!t) throw Errors.unauthorized("请先登录教务系统");
    const parsedArgs = jwxtRecordsArgsSchema.safeParse({
      kind: queryText(req.query.kind),
      semester: queryText(req.query.semester),
      date: queryText(req.query.date),
      scope: queryText(req.query.scope),
      keyword: queryText(req.query.keyword),
      grade: queryText(req.query.grade),
      major: queryText(req.query.major),
      classId: queryText(req.query.classId),
    });
    if (!parsedArgs.success || parsedArgs.data.kind === "transcript") throw Errors.badRequest("不支持的教务数据类型");
    const args = parsedArgs.data.kind === "free-rooms"
      ? { ...parsedArgs.data, date: parsedArgs.data.date || shanghaiToday() }
      : parsedArgs.data;
    const refresh = req.query.refresh === "1" || req.query.refresh === "true";
    const parsed = await withCache(
      "jwxt-records",
      jwxtRecordsCacheKey(t, args),
      args.kind === "free-rooms" ? JWXT_FREE_ROOMS_CACHE_TTL_MS : JWXT_RECORDS_CACHE_TTL_MS,
      async () => getRecords(t, args),
      { refresh },
    );
    res.setHeader("Cache-Control", "private, no-store");
    ok(res, { parsed, source: parsed.source });
  } catch (e) { next(e); }
});

/**
 * 成绩单 PDF；每次现取，不进缓存。
 * 默认给电子证明平台的中文预览件，variant=ecert-en 是英文，variant=jwxt 是教务系统导出的版本。
 */
jwxtRouter.get("/transcript.pdf", authOptional, securityRateLimit("jwxt-transcript", 6, 60_000), async (req, res, next) => {
  try {
    const t = getToken(req);
    if (!t) throw Errors.unauthorized("请先登录教务系统");
    const variant = z.enum(JWXT_TRANSCRIPT_VARIANTS).safeParse(queryText(req.query.variant) ?? "ecert-zh");
    if (!variant.success) throw Errors.badRequest("不支持的成绩单类型");
    const result = await getRecords(t, { kind: "transcript", variant: variant.data });
    if (result.kind !== "transcript") throw Errors.server("成绩单导出失败");
    const body = Buffer.from(result.file.dataBase64, "base64");
    if (body.length !== result.file.byteLength || body.subarray(0, 5).toString("latin1") !== "%PDF-") {
      throw Errors.badGateway("成绩单传输不完整，请稍后重试");
    }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", 'attachment; filename="transcript.pdf"');
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(body);
  } catch (e) { next(e); }
});

jwxtRouter.get("/schedule-edits", authRequired, async (req: any, res, next) => {
  try {
    const semester = String(req.query.semester || "").trim() || "current";
    const row = await prisma.userScheduleEdit.findUnique({
      where: { userId_semester: { userId: req.user.userId, semester } },
      select: { payload: true },
    });
    if (!row?.payload) {
      ok(res, { semester, edits: emptyScheduleEdits() });
      return;
    }
    try {
      ok(res, { semester, edits: normalizeScheduleEdits(JSON.parse(row.payload)) });
    } catch {
      ok(res, { semester, edits: emptyScheduleEdits() });
    }
  } catch (e) { next(e); }
});

jwxtRouter.put(
  "/schedule-edits",
  authRequired,
  validate(z.object({
    semester: z.string().trim().min(1).max(64),
    edits: scheduleEditStateSchema,
  })),
  async (req: any, res, next) => {
    try {
      ensureEditClient(req);
      const semester = String(req.body.semester || "").trim() || "current";
      const where = { userId_semester: { userId: req.user.userId, semester } };
      const { priority: incomingPriority, ...incoming } = normalizeScheduleEdits(req.body.edits);
      const stored = await prisma.userScheduleEdit.findUnique({ where, select: { payload: true } });
      let storedEdits: { hidden?: unknown; priority?: unknown; occurrences?: unknown } | undefined;
      try { storedEdits = stored?.payload ? JSON.parse(stored.payload) : undefined; } catch { storedEdits = undefined; }
      // Older iOS, Android and HarmonyOS builds restore a hidden course but keep its edited copy.
      const state = dropCopiesOfRestoredCourses(incoming, {
        hidden: Array.isArray(storedEdits?.hidden) ? storedEdits.hidden.filter((key): key is string => typeof key === "string") : [],
      });
      const priority = resolveSavedSchedulePriority(incomingPriority, storedEdits?.priority);
      // A client that does not know single-meeting changes leaves the saved ones alone.
      const occurrences = state.occurrences ?? normalizeOccurrenceChanges(storedEdits?.occurrences);
      const withOccurrences = occurrences.length ? { ...state, occurrences } : { ...state, occurrences: undefined };
      const edits = priority ? { ...withOccurrences, priority } : withOccurrences;
      await prisma.userScheduleEdit.upsert({
        where,
        create: {
          userId: req.user.userId,
          semester,
          payload: JSON.stringify(edits),
        },
        update: {
          payload: JSON.stringify(edits),
        },
      });
      ok(res, { semester, edits });
    } catch (e) { next(e); }
  }
);
