import { aiCostConfigSchema, getAiCostOverview, saveAiCostConfig } from "../../services/aiCost";
import { agentTaskConfigSchema, getAgentTaskConfig, saveAgentTaskConfig } from "../../services/agentTask/config";
import { describeAgentTaskSetup, listAgentTasksForAdmin } from "../../services/agentTask/service";
import { securityRateLimit } from "../../middleware/securityRateLimit";
import { listModelEffortsForAdmin, updateModelEffortForAdmin } from "../../services/agentTask/effortProbe";
import { EFFORT_TRIAL_VARIANTS, runEffortTrial } from "../../services/agentTask/effortTrial";
import { getRelayCatalog } from "../../services/agentTask/relayCatalog";
import { isChatModelId } from "../../services/agentTask/keys";
import { REASONING_EFFORTS } from "../../services/modelEffort";
import { holidayPreviewSchema, previewRequestedHolidays } from "../../services/publicHolidayCalendar";
import { ensureApnsChannels } from "../../services/apnsChannels";
import { getApnsConfig, normalizeApnsConfig, saveApnsConfig } from "../../services/apnsConfig";
import { describeTesters, getHarmonyLiveViewConfig, saveHarmonyLiveViewConfig } from "../../services/harmonyPush";
import { Router, type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";
import bcrypt from "bcryptjs";
import type { Prisma } from "@prisma/client";
import { anonymousTiersPatchSchema } from "./siteConfigValidation";
import { prisma } from "../../prisma";
import { Errors, ok } from "../../utils/response";
import { adminOnly, modOrAbove, schoolAdminOnly, userDirectoryAccess } from "../../middleware/admin";
import { validate } from "../../middleware/validate";
import { isModuleSuperAdmin } from "../../utils/moduleRoles";
import { resetSourceAndRun, runAllOnce } from "../../services/schoolCrawler";
import {
  bindPortalNoticeCredentials,
  bindPortalNoticeSession,
  portalSessionSummary,
  unbindPortalNoticeSession,
} from "../../services/portalNoticeCrawler";
import {
  getFeatures,
  isGlobalPinnedTopic,
  getSiteConfig,
  getStoredSiteConfig,
  setAiServiceDisabled,
  isConfiguredDeepSeekService,
  isDeepSeekOnlyEnabled,
  setDeepSeekOnlyEnabled,
  getSitePromptDefaults,
  getTopNavigation,
  getDefaultTopNavigation,
  removeTopicFromGlobalPins,
  setFeature,
  setSiteFilingNumber,
  setTopicGlobalPinned,
  setAiReviewConfig,
  setCampusAssistantModel,
  setLearningAssistantModel,
  setLearningAssistantTiers,
  setLearningAssistantAccessMode,
  setLearningPlatformAvailability,
  setCommunityTrustConfig,
  setSiteOrigin,
  setTopNavigation,
  ALL_FEATURES,
  type FeatureKey,
} from "../../services/siteSettings";
import { refreshTopicSubmissionLock } from "../../services/topicAiReview";
import { AI_LOG_CANCELLED_WHERE, AI_LOG_NOT_CANCELLED_WHERE, isCancelledAiLogError } from "../../services/aiReviewLog";
import { resetForumReviewRetryDetail } from "../../services/forumSubmission";
import { scheduleReplySubmissionReview, scheduleTopicSubmissionReview } from "../../services/forumSubmissionReview";
import { scheduleForumAiAnswer } from "../../services/forumAiAnswer";
import { refreshBoardTopicCounts, refreshUserPostCount } from "../../services/forumStats";
import {
  notifyManualReplyReviewDecision,
  notifyManualReviewDecision,
  resolveReplyManualReviewAdminNotifications,
  resolveTopicManualReviewAdminNotifications,
} from "../../services/topicAiReview";
import { parseMutedUntil, releaseExpiredMutes } from "../../services/userModeration";
import { buildUserTrustSnapshot, currentAnonymousWeekKey, freezeAnonymousCredits } from "../../services/userTrust";
import { buildEpayCallbackUrls, buildEpaySubmitPayload, getEpayConfig, resolvePaymentOrigin, updateEpayConfig } from "../../services/epay";
import { amountCentsToMoney } from "../../services/epay";
import {
  invalidateBoardCaches,
  invalidateForumCaches,
  invalidateSiteSettingCaches,
} from "../../services/cacheInvalidation";
import { decodeReplyForViewer, decodeTopicForViewer } from "../../services/forumPresentation";
import {
  calcSponsorOrderExpiresAt,
  buildSponsorPaidUserUpdate,
  closeExpiredSponsorOrders,
  formatSponsorOrder,
  getSponsorCategoriesWithStats,
  getSponsorConfig,
  updateSponsorConfig,
} from "../../services/sponsor";
import {
  awardSponsorAssistantPoints,
  backfillSponsorAssistantPoints,
  grantAssistantPointsBatch,
} from "../../services/campusAssistantPoints";
import { applyManualForumImageReview, backfillForumImageAssetsAndTriggerModeration, listForumImageAssetsForContent } from "../../services/imageModeration";
import {
  applyManualForumVideoReview,
  backfillForumVideoAssetsAndTriggerModeration,
  listForumVideoAssetsForContent,
  listForumVideoQueue,
} from "../../services/videoModeration";
import {
  cleanupDatabaseBackupSnapshot,
  createDatabaseBackupSnapshot,
  databaseRestoreUploadLimitBytes,
  getDatabaseBackupStatus,
  restoreDatabaseBackupSnapshot,
} from "../../services/databaseBackup";
import {
  getFilestoreStorageAdminConfig,
  getMediaStorageAdminConfig,
  updateFilestoreStorageAdminConfig,
  updateMediaStorageAdminConfig,
} from "../../services/storageConfig";
import {
  buildOneDriveChinaAuthorization,
  disconnectOneDriveChinaAuthorization,
  listOneDriveChinaDriveOptions,
  saveOneDriveChinaDriveSelection,
  validateOneDriveChinaClientCredentials,
} from "../../services/oneDriveChina";
import {
  cleanupMigratedLocalMediaAssets,
  listMediaStorageAdminInventory,
  migrateLocalMediaAssetsToRemote,
} from "../../services/mediaStorage";
import { validateTencentCosConfiguration } from "../../services/tencentCos";
import { validateAliyunOssConfiguration } from "../../services/aliyunOss";
import {
  getWebStaticSwitchStatus,
  switchWebStaticProvider,
  WebStaticProviderNotReadyError,
} from "../../services/webStaticSwitch";
import { getCloudUsageSummary, type CloudUsageRange } from "../../services/cloudUsage";
import { getIosClientDiagnostic, getIosClientStats, parseIosClientStatsRange } from "../../services/iosClientStats";
import { getAndroidClientDiagnostic, getAndroidClientStats } from "../../services/androidClientStats";
import { getHarmonyClientStats } from "../../services/harmonyClientStats";
import { getDesktopInstallReports, parseDesktopInstallReportRange } from "../../services/desktopInstallReports";
import { migrateLegacyDataAvatars } from "../../services/userAvatarStorage";
import { backfillAdminDailyLoginsFromLastLogin, getChinaDayRange, listAdminDailyLoginSeries, listWechatMiniProgramLoginSeries } from "../../services/adminStats";
import { IOS_ANALYTICS_CLIENTS, WECHAT_MINI_PROGRAM_CLIENT } from "../../utils/loginClient";
import { config } from "../../config";
import {
  generateJwxtAgentToken,
  getJwxtAgentConfigSource,
  getJwxtAgentRuntimeConfig,
  jwxtAgentReplicaKeyFingerprint,
  resetJwxtAgentReplicaPublicKey,
  updateJwxtAgentRuntimeConfig,
} from "../../services/jwxtAgentConfig";
import { getJwxtAgentState, requestJwxtAgent } from "../../services/jwxtAgentGateway";
import { JWXT_AGENT_FEATURES } from "../../services/jwxtAgentProtocol";
import { normalizeAgentUpdateReport } from "../../services/agentUpdateStatus";
import { readServerBuildCommit, recordAgentUpdateRequest, resolveAgentUpdate } from "../../services/agentUpdateTracker";
import { getQueryAgentPoolSnapshot } from "../../services/jwxtAgentRemote";
import { jwxtErrorStats } from "../../services/jwxtErrors";
import { jwxtRecoveryStats } from "../../services/jwxtRecoveryStats";
import { getSsoLoginPoolSnapshot } from "../../services/ssoLoginPool";
import { resetCampusAssistantDailyUsage } from "../../services/campusAssistantQuota";
import {
  backfillLearningQuestionText,
  deleteLearningAnswerBankEntry,
  getLearningAnswerBankOverview,
  learningAnswerBankQuerySchema,
  learningAnswerBankUpdateSchema,
  listLearningAnswerAppeals,
  listLearningAnswerBank,
  updateLearningAnswerBankEntry,
} from "../../services/learningAnswerCache";
import { fetchAiModelCatalog } from "../../services/aiModelCatalog";
import { getAiRoutingState, loadAiServiceTraffic, probeAiService, saveAiRouting, testAiRoute } from "../../services/aiRouting";
import { forumAdsAdminRouter } from "./forumAds";
import { vipGiftCodesAdminRouter } from "./vipGiftCodes";
import { luckyDrawAdminRouter } from "./luckyDraw";
import { wechatAdminRouter } from "./wechat";
import { forumReportAdminRouter } from "../forumReport";
import { profileReviewAdminRouter } from "../profileReview";
import { accountVerificationAdminRouter } from "../accountVerification";
import {
  DeploymentAlreadyRunningError,
  DeploymentUnavailableError,
  getAdminDeploymentStatus,
  startAdminDeploymentUpdate,
} from "../../services/deployment";
import { getSchedulePeriods, listScheduleTermConfigs, saveSchedulePeriods, saveScheduleTermConfig } from "../../services/scheduleTermConfig";
import { DEFAULT_SCHOOL_ID, findSchool, listSchools, resolveSchoolId, type SchoolProfile } from "../../schools/registry";
import { adminSchoolId, createSchool, ensureCanManageSchool, isPlatformAdmin, updateSchool } from "../../schools/store";
import { boardSlugKey, repliesOfSchool, topicsOfSchool } from "../../schools/forumScope";
import { getSchoolModuleStates, saveSchoolModuleOverrides } from "../../schools/modules";

export const adminRouter = Router();
adminRouter.use("/forum-ads", forumAdsAdminRouter);
adminRouter.use("/vip-gift-codes", vipGiftCodesAdminRouter);
adminRouter.use("/lucky-draws", luckyDrawAdminRouter);
adminRouter.use("/forum-reports", modOrAbove, forumReportAdminRouter);
adminRouter.use("/profile-reviews", modOrAbove, profileReviewAdminRouter);
adminRouter.use("/account-verifications", modOrAbove, accountVerificationAdminRouter);
const deploymentUpdateSchema = z.object({
  confirmation: z.literal("UPDATE_AND_DEPLOY"),
  allowSchemaExpand: z.literal(true),
});

adminRouter.get("/deployment", adminOnly, async (_req, res, next) => {
  try {
    ok(res, await getAdminDeploymentStatus());
  } catch (error) {
    next(error);
  }
});

adminRouter.post(
  "/deployment/update",
  adminOnly,
  validate(deploymentUpdateSchema),
  async (req, res, next) => {
    try {
      ok(res, await startAdminDeploymentUpdate({
        operatorId: req.user!.userId,
        confirmation: req.body.confirmation,
        allowSchemaExpand: req.body.allowSchemaExpand,
      }));
    } catch (error) {
      if (error instanceof DeploymentAlreadyRunningError) {
        next(Errors.conflict(error.message));
        return;
      }
      if (error instanceof DeploymentUnavailableError) {
        next(Errors.badRequest(error.message));
        return;
      }
      next(error);
    }
  },
);
const DATABASE_RESTORE_UPLOAD_DIR = path.join(tmpdir(), "cpu-web-db-restore-upload");
mkdirSync(DATABASE_RESTORE_UPLOAD_DIR, { recursive: true });

const databaseRestoreUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, DATABASE_RESTORE_UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || "").slice(0, 20);
      cb(null, `${Date.now()}-${randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: databaseRestoreUploadLimitBytes() },
});

function requestOrigin(req: any) {
  const proto = String(req.headers["x-forwarded-proto"] ?? req.protocol ?? "http").split(",")[0].trim();
  const host = String(req.headers["x-forwarded-host"] ?? req.headers.host ?? "").split(",")[0].trim();
  return host ? `${proto}://${host}` : "";
}

adminRouter.use("/wechat", adminOnly, wechatAdminRouter);

const apnsConfigSchema = z.object({
  keyPath: z.string().trim().max(500),
  keyID: z.string().trim().max(120),
  teamID: z.string().trim().max(120),
  bundleID: z.string().trim().max(200),
  tickSeconds: z.number().min(0.5).max(3600),
  channels: z.record(z.string()).optional(),
}).strict();

adminRouter.get("/apns-config", adminOnly, async (_req, res, next) => {
  try { ok(res, await getApnsConfig()); } catch (error) { next(error); }
});

adminRouter.patch("/apns-config", adminOnly, validate(apnsConfigSchema), async (req, res, next) => {
  try {
    // Run the same semantic checks used by the persistence layer before writing.
    normalizeApnsConfig(req.body);
    await saveApnsConfig(req.body);
    ok(res, await ensureApnsChannels());
  } catch (error) {
    next(Errors.badRequest(error instanceof Error ? error.message : "APNs 配置无效"));
  }
});

adminRouter.post("/apns-config/channels", adminOnly, async (_req, res, next) => {
  try { ok(res, await ensureApnsChannels()); }
  catch (error) { next(Errors.badRequest(error instanceof Error ? error.message : "频道创建失败")); }
});

const harmonyLiveViewConfigSchema = z.object({
  mode: z.enum(["off", "admin", "on"]),
  keyPath: z.string().trim().max(500),
  testMessage: z.boolean(),
  testers: z.array(z.string().trim().max(64)).max(50).optional(),
}).strict();

adminRouter.get("/harmony-live-view", adminOnly, async (_req, res, next) => {
  try {
    const [config, devices, failing] = await Promise.all([
      getHarmonyLiveViewConfig(),
      prisma.harmonyLiveViewDevice.count({ where: { enabled: true } }),
      prisma.harmonyLiveViewDevice.findFirst({ where: { lastError: { not: null } }, orderBy: { updatedAt: "desc" }, select: { lastError: true, updatedAt: true } }),
    ]);
    ok(res, { ...config, testers: await describeTesters(config.testers), devices, lastError: failing?.lastError ?? null, lastErrorAt: failing?.updatedAt ?? null });
  } catch (error) { next(error); }
});

adminRouter.patch("/harmony-live-view", adminOnly, validate(harmonyLiveViewConfigSchema), async (req, res, next) => {
  try {
    const config = await saveHarmonyLiveViewConfig(req.body);
    ok(res, { ...config, testers: await describeTesters(config.testers) });
  }
  catch (error) { next(Errors.badRequest(error instanceof Error ? error.message : "实况窗配置无效")); }
});

const jwxtAgentConfigSchema = z.object({
  localJwxtEnabled: z.boolean(),
  localJwxtWeight: z.number().int().min(1).max(100),
  crawlAgentId: z.string().trim().max(64),
  agents: z.array(z.object({
    id: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/),
    name: z.string().trim().min(1).max(80),
    token: z.string().trim().min(32).max(512).optional(),
    enabled: z.boolean(),
    jwxtEnabled: z.boolean(),
    crawlEnabled: z.boolean(),
    weight: z.number().int().min(1).max(100),
    maxConcurrent: z.number().int().min(1).max(100),
  }).strict()).max(100),
}).strict();

async function jwxtAgentAdminSnapshot() {
  const runtime = getJwxtAgentRuntimeConfig();
  const updates = new Map(await Promise.all(runtime.agents.map(async (agent) => (
    [agent.id, await resolveAgentUpdate(agent.id, getJwxtAgentState(agent.id))] as const
  ))));
  const queryPoolById = new Map(getQueryAgentPoolSnapshot().map((item) => [item.id, item]));
  const loginPool = getSsoLoginPoolSnapshot();
  const loginPoolById = new Map(loginPool.nodes.map((item) => [item.id, item]));
  return {
    source: getJwxtAgentConfigSource(),
    agentPath: config.jwxtAgentPath,
    serverCommit: readServerBuildCommit(),
    knownFeatures: JWXT_AGENT_FEATURES,
    localJwxtEnabled: runtime.localJwxtEnabled,
    localJwxtWeight: runtime.localJwxtWeight,
    crawlAgentId: runtime.crawlAgentId,
    local: queryPoolById.get("local") ?? null,
    localLoginPool: loginPoolById.get("local") ?? null,
    loginPool: {
      dedicated: loginPool.dedicated,
      queryTransport: loginPool.queryTransport,
    },
    agents: runtime.agents.map(({ token: _token, replicaPublicKey, ...agent }) => ({
      ...agent,
      tokenConfigured: true,
      replicaIdentityPinned: Boolean(replicaPublicKey),
      replicaKeyFingerprint: jwxtAgentReplicaKeyFingerprint(replicaPublicKey),
      connection: getJwxtAgentState(agent.id),
      update: updates.get(agent.id) ?? { status: "none" as const },
      pool: queryPoolById.get(agent.id) ?? null,
      loginPool: loginPoolById.get(agent.id) ?? null,
    })),
  };
}

/** 最近 24 小时教务接口的错误分类统计（本进程内），用来看学生到底遇到了哪些错。 */
adminRouter.get("/jwxt-errors", adminOnly, (_req, res) => {
  ok(res, { ...jwxtErrorStats(), recovery: jwxtRecoveryStats() });
});

adminRouter.get("/jwxt-agents", adminOnly, async (_req, res, next) => {
  try { ok(res, await jwxtAgentAdminSnapshot()); } catch (error) { next(error); }
});

adminRouter.patch("/jwxt-agents", adminOnly, validate(jwxtAgentConfigSchema), async (req, res, next) => {
  try {
    await updateJwxtAgentRuntimeConfig(req.body);
    ok(res, await jwxtAgentAdminSnapshot());
  } catch (error) {
    next(Errors.badRequest(error instanceof Error ? error.message : "教务 Agent 配置无效"));
  }
});

adminRouter.post("/jwxt-agents/generate-token", adminOnly, (_req, res) => {
  ok(res, { token: generateJwxtAgentToken() });
});

adminRouter.post("/jwxt-agents/:agentId/reset-identity", adminOnly, async (req, res, next) => {
  try {
    await resetJwxtAgentReplicaPublicKey(String(req.params.agentId || ""));
    ok(res, await jwxtAgentAdminSnapshot());
  } catch (error) {
    next(Errors.badRequest(error instanceof Error ? error.message : "Agent 加密身份重置失败"));
  }
});

adminRouter.post("/jwxt-agents/:agentId/update", adminOnly, async (req, res, next) => {
  try {
    const agentId = String(req.params.agentId || "");
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(agentId)) {
      throw Errors.badRequest("Agent ID 无效");
    }
    const fromCommit = getJwxtAgentState(agentId).buildCommit;
    const result = await requestJwxtAgent(agentId, "agent.update", {}, 10_000);
    await recordAgentUpdateRequest({
      agentId,
      fromCommit,
      agentRequestedAt: result.requestedAt,
      alreadyScheduled: result.alreadyScheduled,
    });
    ok(res, { ...result, update: await resolveAgentUpdate(agentId, getJwxtAgentState(agentId)) });
  } catch (error) {
    next(error);
  }
});

/** 后台在更新进行中轮询：问一次节点更新器的进度，返回这次更新目前的结论。 */
adminRouter.get("/jwxt-agents/:agentId/update-status", adminOnly, async (req, res, next) => {
  try {
    const agentId = String(req.params.agentId || "");
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(agentId)) {
      throw Errors.badRequest("Agent ID 无效");
    }
    const connection = getJwxtAgentState(agentId);
    let polled = null;
    if (connection.ready && connection.features?.includes("agent.update-status")) {
      try {
        polled = normalizeAgentUpdateReport(await requestJwxtAgent(agentId, "agent.update-status", {}, 5_000));
      } catch { /* 节点正在重启或忙，沿用上一次的说法 */ }
    }
    ok(res, { connection, update: await resolveAgentUpdate(agentId, connection, polled) });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/database/status", adminOnly, async (_req, res, next) => {
  try {
    ok(res, await getDatabaseBackupStatus());
  } catch (e) { next(e); }
});

adminRouter.get("/database/backup", adminOnly, async (_req, res, next) => {
  let snapshot: Awaited<ReturnType<typeof createDatabaseBackupSnapshot>> | null = null;
  try {
    snapshot = await createDatabaseBackupSnapshot();
    res.setHeader("Content-Type", snapshot.contentType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${snapshot.fileName}"; filename*=UTF-8''${encodeURIComponent(snapshot.fileName)}`
    );
    res.sendFile(snapshot.filePath, async (error) => {
      if (snapshot) await cleanupDatabaseBackupSnapshot(snapshot);
      if (error && !res.headersSent) next(error);
    });
  } catch (e) {
    if (snapshot) await cleanupDatabaseBackupSnapshot(snapshot);
    next(e);
  }
});

adminRouter.post("/database/restore", adminOnly, (req, res, next) => {
  databaseRestoreUpload.single("file")(req, res, (error: any) => {
    if (!error) return next();
    if (error?.code === "LIMIT_FILE_SIZE") {
      return next(Errors.badRequest("恢复备份文件过大，请分卷压缩或改用命令行恢复"));
    }
    return next(error);
  });
}, async (req, res, next) => {
  const file = req.file;
  try {
    if (!file?.path || !file.size) throw Errors.badRequest("请先选择要恢复的数据库备份文件");
    ok(res, await restoreDatabaseBackupSnapshot({
      filePath: file.path,
      fileName: file.originalname || file.filename,
      fileSizeBytes: file.size,
    }));
  } catch (e: any) {
    if (e?.message === "数据库当前正在维护中，请稍后再试") {
      next(Errors.conflict(e.message));
      return;
    }
    if (
      e?.message === "当前服务端只支持 PostgreSQL 在线恢复"
      || String(e?.message || "").includes("无法恢复 PostgreSQL 备份")
    ) {
      next(Errors.badRequest(e.message));
      return;
    }
    next(e);
  } finally {
    if (file?.path) await unlink(file.path).catch(() => undefined);
  }
});

// ============ 用户管理 ============

adminRouter.get("/users", userDirectoryAccess, async (req, res, next) => {
  try {
    await releaseExpiredMutes();
    const q = String(req.query.q ?? "").trim();
    const role = req.query.role ? String(req.query.role) : undefined;
    const status = req.query.status ? String(req.query.status) : undefined;
    const loginClient = req.query.loginClient ? String(req.query.loginClient) : undefined;
    const usedClient = req.query.usedClient ? String(req.query.usedClient) : undefined;
    const usedIosClient = req.query.usedIosClient === "1" ? true : req.query.usedIosClient === "0" ? false : undefined;
    const usedAndroidClient = req.query.usedAndroidClient === "1" ? true : req.query.usedAndroidClient === "0" ? false : undefined;
    const usedHarmonyClient = req.query.usedHarmonyClient === "1" ? true : req.query.usedHarmonyClient === "0" ? false : undefined;
    const usedDesktopClient = req.query.usedDesktopClient === "1" ? true : req.query.usedDesktopClient === "0" ? false : undefined;
    const loginFrom = String(req.query.loginFrom ?? "").trim();
    const loginTo = String(req.query.loginTo ?? "").trim();
    const sort = String(req.query.sort ?? "login-desc");
    const page = Math.max(1, Number(req.query.page ?? 1));
    const size = Math.min(100, Math.max(10, Number(req.query.size ?? 30)));

    // 各校管理员只看得到本校账号；平台管理员可以用 schoolId 查看其他学校。
    const requestedSchool = isPlatformAdmin(req.user) && typeof req.query.schoolId === "string" ? findSchool(req.query.schoolId) : null;
    const where: any = { schoolId: requestedSchool?.id ?? adminSchoolId(req) };
    if (q) where.OR = [
      { username: { contains: q, mode: "insensitive" } },
      { nickname: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
    ];
    if (role === "voicehub_admin") where.voiceHubRole = "admin";
    else if (role === "voicehub_super_admin") where.voiceHubRole = "super_admin";
    else if (role === "lostfound_admin") where.lostFoundRole = "admin";
    else if (role === "lostfound_super_admin") where.lostFoundRole = "super_admin";
    else if (role) where.role = role;
    if (status) where.status = status;
    if (loginClient && loginClient !== "all") {
      if (loginClient === "none") where.lastLoginAt = null;
      // "ios" keeps meaning every iOS login, including the native and Safari home-screen variants.
      else if (loginClient === "ios") where.lastLoginClient = { in: [...IOS_ANALYTICS_CLIENTS] };
      else if (["ios-native", "ios-pwa", "android", "harmony", "desktop", WECHAT_MINI_PROGRAM_CLIENT, "web", "unknown"].includes(loginClient)) where.lastLoginClient = loginClient;
    }
    if (usedClient === "ios") where.usedIosClient = true;
    if (usedClient === "ios-native") where.usedIosNativeClient = true;
    if (usedClient === "ios-pwa") where.usedIosPwaClient = true;
    if (usedClient === "android") where.usedAndroidClient = true;
    if (usedClient === "harmony") where.usedHarmonyClient = true;
    if (usedClient === "desktop") where.usedDesktopClient = true;
    if (usedClient === WECHAT_MINI_PROGRAM_CLIENT) where.usedWechatMiniProgramClient = true;
    if (typeof usedIosClient === "boolean") where.usedIosClient = usedIosClient;
    if (typeof usedAndroidClient === "boolean") where.usedAndroidClient = usedAndroidClient;
    if (typeof usedHarmonyClient === "boolean") where.usedHarmonyClient = usedHarmonyClient;
    if (typeof usedDesktopClient === "boolean") where.usedDesktopClient = usedDesktopClient;
    if (loginFrom || loginTo) {
      const loginAtFilter: any = where.lastLoginAt && typeof where.lastLoginAt === "object" ? where.lastLoginAt : {};
      if (loginFrom) {
        const start = new Date(`${loginFrom}T00:00:00`);
        if (!Number.isNaN(start.getTime())) loginAtFilter.gte = start;
      }
      if (loginTo) {
        const end = new Date(`${loginTo}T23:59:59.999`);
        if (!Number.isNaN(end.getTime())) loginAtFilter.lte = end;
      }
      if (Object.keys(loginAtFilter).length) where.lastLoginAt = loginAtFilter;
    }

    const orderBy = sort === "id-asc"
      ? [{ id: "asc" as const }]
      : sort === "id-desc"
        ? [{ id: "desc" as const }]
        : [{ lastLoginAt: { sort: "desc" as const, nulls: "last" as const } }, { id: "desc" as const }];

    const [list, total] = await Promise.all([
      prisma.user.findMany({
        where,
        orderBy,
        skip: (page - 1) * size,
        take: size,
        select: {
          id: true, username: true, nickname: true, email: true, avatar: true,
          college: true, enrollYear: true, role: true,
          voiceHubRole: true, lostFoundRole: true,
          studentSso: true, status: true,
          mutedUntil: true,
          postCount: true, replyCount: true, reputation: true,
          forumEnabled: true, forumEnabledAt: true,
          anonymousCredits: true, anonymousWeekKey: true, anonymousCreditsFrozen: true,
          assistantPoints: true,
          isVip: true,
          profileTheme: true, profileFrame: true,
          aiReviewWhitelisted: true,
          lastSeenAt: true, lastLoginAt: true, lastLoginClient: true,
          usedIosClient: true, usedIosNativeClient: true, usedIosPwaClient: true, usedAndroidClient: true, usedHarmonyClient: true, usedDesktopClient: true,
          usedWechatMiniProgramClient: true,
          createdAt: true,
        },
      }),
      prisma.user.count({ where }),
    ]);
    ok(res, {
      page,
      size,
      total,
      list: list.map((user) => {
        const trust = buildUserTrustSnapshot(user as any);
        return {
          ...user,
          reputation: trust.reputation,
          reputationLevel: trust.reputationLevel,
          reputationBreakdown: trust.reputationBreakdown,
          anonymousState: trust.anonymousState,
        };
      }),
    });
  } catch (e) { next(e); }
});

const userPatchSchema = z.object({
  status: z.enum(["active", "banned", "muted"]).optional(),
  role: z.enum(["user", "mod", "admin", "voicehub_admin", "bot"]).optional(),
  voiceHubRole: z.enum(["admin", "super_admin"]).nullable().optional(),
  lostFoundRole: z.enum(["admin", "super_admin"]).nullable().optional(),
  nickname: z.string().min(1).max(20).optional(),
  aiReviewWhitelisted: z.boolean().optional(),
  mutedUntil: z.string().trim().max(64).nullable().optional(),
  anonymousCredits: z.number().int().min(0).max(999).optional(),
  anonymousCreditsFrozen: z.boolean().optional(),
  isVip: z.boolean().optional(),
});

adminRouter.patch("/users/:id", modOrAbove, validate(userPatchSchema), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    await releaseExpiredMutes();
    if (id === req.user!.userId && req.body.role && req.body.role !== "admin") {
      throw Errors.badRequest("不能给自己降级");
    }
    // 改角色仅 admin 可做
    if (req.body.role !== undefined && req.user!.role !== "admin") {
      throw Errors.forbidden("仅管理员可修改角色");
    }
    if (
      (req.body.voiceHubRole !== undefined || req.body.lostFoundRole !== undefined)
      && req.user!.role !== "admin"
    ) {
      throw Errors.forbidden("仅站点超级管理员可直接设置模块超级管理员");
    }
    if (req.body.aiReviewWhitelisted !== undefined && req.user!.role !== "admin") {
      throw Errors.forbidden("仅管理员可修改 AI 审核白名单");
    }
    if ((req.body.anonymousCredits !== undefined || req.body.anonymousCreditsFrozen !== undefined) && req.user!.role !== "admin") {
      throw Errors.forbidden("仅管理员可调整匿名积分");
    }
    if (req.body.isVip !== undefined && req.user!.role !== "admin") {
      throw Errors.forbidden("仅管理员可管理 VIP 身份");
    }
    const current = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        schoolId: true,
        status: true,
        mutedUntil: true,
        createdAt: true,
        postCount: true,
        replyCount: true,
        forumEnabled: true,
        forumEnabledAt: true,
        anonymousCredits: true,
        anonymousWeekKey: true,
        anonymousCreditsFrozen: true,
      },
    });
    if (!current || current.schoolId !== adminSchoolId(req)) throw Errors.notFound("用户不存在");
    if (["deleting", "deleted"].includes(current.status)) throw Errors.conflict("删除中的账户及已删除账户不可恢复或修改");

    const data: any = {};
    if (req.body.role === "voicehub_admin") {
      data.role = "user";
      data.voiceHubRole = "admin";
    } else if (req.body.role !== undefined) {
      data.role = req.body.role;
    }
    if (req.body.voiceHubRole !== undefined) data.voiceHubRole = req.body.voiceHubRole;
    if (req.body.lostFoundRole !== undefined) data.lostFoundRole = req.body.lostFoundRole;
    if (req.body.nickname !== undefined) {
      Object.assign(data, {
        nickname: req.body.nickname,
        pendingNickname: null,
        nicknameReviewStatus: "none",
        nicknameReviewReason: null,
        nicknameReviewDetail: null,
        nicknameReviewModel: null,
        nicknameReviewRequestedAt: null,
        nicknameReviewedAt: null,
      });
    }
    if (req.body.aiReviewWhitelisted !== undefined) data.aiReviewWhitelisted = req.body.aiReviewWhitelisted;
    if (req.body.anonymousCredits !== undefined) {
      data.anonymousCredits = req.body.anonymousCredits;
      data.anonymousWeekKey = currentAnonymousWeekKey();
    }
    if (req.body.anonymousCreditsFrozen !== undefined) {
      data.anonymousCreditsFrozen = req.body.anonymousCreditsFrozen;
      if (req.body.anonymousCreditsFrozen) data.anonymousCredits = 0;
    }
    if (req.body.isVip !== undefined) {
      data.isVip = req.body.isVip;
      // Dual-write only for rolling compatibility with the previous server.
      data.vipLevel = req.body.isVip ? 1 : 0;
      data.vipExpiresAt = null;
    }

    const parsedMutedUntil = parseMutedUntil(req.body.mutedUntil);
    if (req.body.status !== undefined || req.body.mutedUntil !== undefined) {
      const nextStatus = req.body.status ?? current.status;
      const nextMutedUntil = parsedMutedUntil !== undefined ? parsedMutedUntil : current.mutedUntil;
      if (nextStatus === "muted") {
        if (nextMutedUntil && nextMutedUntil.getTime() <= Date.now()) {
          throw Errors.badRequest("禁言截止时间必须晚于当前时间");
        }
        data.status = "muted";
        data.mutedUntil = nextMutedUntil ?? null;
      } else {
        data.status = nextStatus;
        data.mutedUntil = null;
      }
      if (nextStatus === "muted" || nextStatus === "banned") {
        data.anonymousCreditsFrozen = true;
        data.anonymousCredits = 0;
      }
    }

    const u = await prisma.user.update({ where: { id }, data });
    if (req.body.nickname !== undefined) await invalidateForumCaches();
    const trust = buildUserTrustSnapshot(u as any);
    ok(res, {
      id: u.id,
      role: u.role,
      voiceHubRole: u.voiceHubRole,
      lostFoundRole: u.lostFoundRole,
      status: u.status,
      mutedUntil: u.mutedUntil,
      nickname: u.nickname,
      aiReviewWhitelisted: u.aiReviewWhitelisted,
      anonymousCredits: u.anonymousCredits,
      anonymousCreditsFrozen: u.anonymousCreditsFrozen,
      isVip: u.isVip,
      anonymousState: trust.anonymousState,
      reputation: trust.reputation,
      reputationLevel: trust.reputationLevel,
    });
  } catch (e) { next(e); }
});

const moduleRolePatchSchema = z.object({
  voiceHubRole: z.enum(["admin", "super_admin"]).nullable().optional(),
  lostFoundRole: z.enum(["admin", "super_admin"]).nullable().optional(),
}).refine(
  (value) => value.voiceHubRole !== undefined || value.lostFoundRole !== undefined,
  "请至少提交一个模块权限",
);

// 模块超级管理员只能授予或撤销本模块的普通管理员；超级管理员本身由站点 admin 设置。
adminRouter.patch(
  "/users/:id/module-roles",
  userDirectoryAccess,
  validate(moduleRolePatchSchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id) || id <= 0) throw Errors.badRequest("用户 ID 不合法");

      const target = await prisma.user.findUnique({
        where: { id },
        select: { id: true, voiceHubRole: true, lostFoundRole: true },
      });
      if (!target) throw Errors.notFound("用户不存在");

      const data: { voiceHubRole?: string | null; lostFoundRole?: string | null } = {};
      const siteAdmin = req.user!.role === "admin";

      if (req.body.voiceHubRole !== undefined) {
        if (!siteAdmin && !isModuleSuperAdmin(req.user, "voiceHubRole")) {
          throw Errors.forbidden("只能管理药苑之声权限");
        }
        if (!siteAdmin && (req.body.voiceHubRole === "super_admin" || target.voiceHubRole === "super_admin")) {
          throw Errors.forbidden("药苑之声超级管理员只能授予或撤销普通管理员");
        }
        data.voiceHubRole = req.body.voiceHubRole;
      }

      if (req.body.lostFoundRole !== undefined) {
        if (!siteAdmin && !isModuleSuperAdmin(req.user, "lostFoundRole")) {
          throw Errors.forbidden("只能管理失物招领权限");
        }
        if (!siteAdmin && (req.body.lostFoundRole === "super_admin" || target.lostFoundRole === "super_admin")) {
          throw Errors.forbidden("失物招领超级管理员只能授予或撤销普通管理员");
        }
        data.lostFoundRole = req.body.lostFoundRole;
      }

      const updated = await prisma.user.update({ where: { id }, data });
      ok(res, {
        id: updated.id,
        role: updated.role,
        voiceHubRole: updated.voiceHubRole,
        lostFoundRole: updated.lostFoundRole,
      });
    } catch (error) { next(error); }
  },
);

// 新建用户（仅 admin）—— 用于给新生 / 毕业生 / 站务 等无法走 SSO 的用户开站内账号
const userCreateSchema = z.object({
  username: z.string().min(3).max(20).regex(/^[a-zA-Z0-9_]+$/, "用户名仅允许英文/数字/下划线"),
  password: z.string().min(6).max(64),
  nickname: z.string().min(1).max(20),
  role: z.enum(["user", "mod", "admin", "voicehub_admin", "bot"]).optional(),
  voiceHubRole: z.enum(["admin", "super_admin"]).nullable().optional(),
  lostFoundRole: z.enum(["admin", "super_admin"]).nullable().optional(),
  college: z.string().max(40).optional(),
  enrollYear: z.number().int().min(2000).max(2100).optional(),
  /** 平台管理员给其他学校开账号（例如新学校的第一个管理员）；其他管理员只能开在本校。 */
  schoolId: z.string().trim().max(32).optional(),
});

adminRouter.post("/users", schoolAdminOnly, validate(userCreateSchema), async (req, res, next) => {
  try {
    const {
      username,
      password,
      nickname,
      role,
      voiceHubRole,
      lostFoundRole,
      college,
      enrollYear,
    } = req.body;
    // 新账号开在管理员自己的学校；平台管理员可以指定学校。
    const requestedSchool = req.body.schoolId ? findSchool(req.body.schoolId) : null;
    if (req.body.schoolId && !requestedSchool) throw Errors.badRequest("学校不存在");
    if (requestedSchool && requestedSchool.id !== adminSchoolId(req) && !isPlatformAdmin(req.user)) {
      throw Errors.forbidden("只能在本校开通账号");
    }
    const schoolId = requestedSchool?.id ?? adminSchoolId(req);
    const exists = await prisma.user.findUnique({ where: { schoolId_username: { schoolId, username } } });
    if (exists) throw Errors.conflict("该用户名已被占用");
    const passwordHash = await bcrypt.hash(password, 10);
    const u = await prisma.user.create({
      data: {
        schoolId, username, passwordHash, nickname,
        role: role === "voicehub_admin" ? "user" : role ?? "user",
        voiceHubRole: role === "voicehub_admin" ? "admin" : voiceHubRole ?? null,
        lostFoundRole: lostFoundRole ?? null,
        college, enrollYear,
        // studentSso 留 false：让该用户走站内独立账号密码登录
      },
    });
    await prisma.messageSetting.create({ data: { userId: u.id } }).catch(() => {});
    ok(res, {
      id: u.id, username: u.username, nickname: u.nickname, role: u.role,
      voiceHubRole: u.voiceHubRole, lostFoundRole: u.lostFoundRole,
      college: u.college, enrollYear: u.enrollYear, createdAt: u.createdAt,
    });
  } catch (e) { next(e); }
});

// 重置某用户密码（仅 admin）—— 用户忘记密码时由管理员介入
const resetPasswordSchema = z.object({
  newPassword: z.string().min(6).max(64),
});
adminRouter.patch("/users/:id/password", schoolAdminOnly, validate(resetPasswordSchema), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target || target.schoolId !== adminSchoolId(req)) throw Errors.notFound("用户不存在");
    if (target.studentSso) {
      throw Errors.badRequest("该账号走学校认证，无站内密码可重置");
    }
    const passwordHash = await bcrypt.hash(req.body.newPassword, 10);
    await prisma.user.update({ where: { id }, data: { passwordHash } });
    ok(res, { ok: true });
  } catch (e) { next(e); }
});

adminRouter.delete("/users/:id", schoolAdminOnly, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) throw Errors.badRequest("用户 ID 不合法");
    if (id === req.user!.userId) throw Errors.badRequest("不能删除当前登录的自己");

    const target = await prisma.user.findUnique({ where: { id } });
    if (!target || target.schoolId !== adminSchoolId(req)) throw Errors.notFound("用户不存在");
    if (target.role === "admin") {
      const adminCount = await prisma.user.count({ where: { role: "admin" } });
      if (adminCount <= 1) throw Errors.badRequest("不能删除最后一个管理员");
    }
    const feedCount = await prisma.schoolFeedSource.count({ where: { botUserId: id } });
    if (feedCount > 0) throw Errors.badRequest("该账号仍被学校公告爬虫源使用，请先更换爬虫机器人账号");

    const result = await prisma.$transaction(async (tx) => {
      const topics = await tx.topic.findMany({ where: { authorId: id }, select: { id: true, boardId: true } });
      const topicIds = topics.map((t) => t.id);
      const boardIds = Array.from(new Set(topics.map((t) => t.boardId)));
      const ratings = await tx.courseRating.findMany({
        where: topicIds.length ? { OR: [{ authorId: id }, { topicId: { in: topicIds } }] } : { authorId: id },
        select: { courseId: true },
      });
      const affectedCourseIds = Array.from(new Set(ratings.map((r) => r.courseId)));

      const replies = await tx.reply.findMany({ where: { authorId: id }, select: { id: true, topicId: true } });
      const replyIds = replies.map((r) => r.id);
      const affectedTopicIds = Array.from(new Set(replies.map((r) => r.topicId).filter((topicId) => !topicIds.includes(topicId))));

      if (replyIds.length) {
        await tx.reply.updateMany({
          where: { parentReplyId: { in: replyIds } },
          data: { parentReplyId: null },
        });
      }

      if (topicIds.length) {
        await tx.courseRating.deleteMany({ where: { OR: [{ authorId: id }, { topicId: { in: topicIds } }] } });
        await tx.schoolFeedItem.deleteMany({ where: { topicId: { in: topicIds } } });
      } else {
        await tx.courseRating.deleteMany({ where: { authorId: id } });
      }

      if (replyIds.length) {
        await tx.reply.deleteMany({ where: { id: { in: replyIds } } });
      }
      if (topicIds.length) {
        await tx.topic.deleteMany({ where: { id: { in: topicIds } } });
      }

      await tx.notificationRead.deleteMany({ where: { userId: id } });
      await tx.notification.deleteMany({ where: { userId: id } });
      await tx.messageSetting.deleteMany({ where: { userId: id } });
      await tx.userCourse.deleteMany({ where: { userId: id } });
      await tx.like.deleteMany({ where: { userId: id } });

      for (const topicId of affectedTopicIds) {
        const [replyCount, lastReply] = await Promise.all([
          tx.reply.count({ where: { topicId, hidden: false } }),
          tx.reply.findFirst({
            where: { topicId, hidden: false },
            orderBy: { createdAt: "desc" },
            select: { createdAt: true, authorId: true },
          }),
        ]);
        await tx.topic.update({
          where: { id: topicId },
          data: {
            replyCount,
            lastReplyAt: lastReply?.createdAt ?? null,
            lastReplyById: lastReply?.authorId ?? null,
          },
        });
      }

      for (const boardId of boardIds) {
        const count = await tx.topic.count({ where: { boardId, hidden: false } });
        await tx.board.update({ where: { id: boardId }, data: { topicCount: count } });
      }

      for (const courseId of affectedCourseIds) {
        const agg = await tx.courseRating.aggregate({
          where: { courseId },
          _count: true,
          _avg: { difficulty: true, reward: true, recommend: true, givingScore: true },
        });
        await tx.course.update({
          where: { id: courseId },
          data: {
            ratingCount: agg._count,
            avgDifficulty: agg._avg.difficulty ?? 0,
            avgReward: agg._avg.reward ?? 0,
            avgRecommend: agg._avg.recommend ?? 0,
            avgScore: agg._avg.givingScore ?? 0,
          },
        });
      }

      await tx.user.delete({ where: { id } });

      return {
        deletedUserId: id,
        deletedTopics: topicIds.length,
        deletedReplies: replyIds.length,
      };
    });

    ok(res, result);
  } catch (e) { next(e); }
});

// ============ 帖子管理 ============

/** 帖子和回复的管理操作只对管理员本校的内容生效，外校的一律当作不存在。 */
function forumTargetInAdminSchool(fixedKind?: "topic" | "reply") {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const id = Number(req.params.id);
      const kind = fixedKind ?? String(req.params.kind || "");
      if (!Number.isSafeInteger(id) || id <= 0 || (kind !== "topic" && kind !== "reply")) return next();
      const board = kind === "topic"
        ? (await prisma.topic.findUnique({ where: { id }, select: { board: { select: { schoolId: true } } } }))?.board
        : (await prisma.reply.findUnique({ where: { id }, select: { topic: { select: { board: { select: { schoolId: true } } } } } }))?.topic.board;
      if (board && board.schoolId !== adminSchoolId(req)) throw Errors.notFound(kind === "topic" ? "帖子不存在" : "回复不存在");
      next();
    } catch (error) { next(error); }
  };
}

/** 论坛图片、视频的人工复核：只能处理后台当前学校的人上传的。 */
function forumAssetInAdminSchool(kind: "image" | "video") {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id <= 0) return next();
      const asset = kind === "image"
        ? await prisma.forumImageAsset.findUnique({ where: { id }, select: { createdById: true } })
        : await prisma.forumVideoAsset.findUnique({ where: { id }, select: { createdById: true } });
      if (asset?.createdById) {
        const owner = await prisma.user.findUnique({ where: { id: asset.createdById }, select: { schoolId: true } });
        if (owner && owner.schoolId !== adminSchoolId(req)) throw Errors.notFound(kind === "image" ? "图片不存在" : "视频不存在");
      }
      next();
    } catch (error) { next(error); }
  };
}

adminRouter.get("/topics", modOrAbove, async (req, res, next) => {
  try {
    const q = String(req.query.q ?? "").trim();
    const boardSlug = req.query.board ? String(req.query.board) : undefined;
    const hidden = req.query.hidden === "1" ? true : req.query.hidden === "0" ? false : undefined;
    const reviewStatus = req.query.reviewStatus ? String(req.query.reviewStatus) : undefined;
    const page = Math.max(1, Number(req.query.page ?? 1));
    const size = Math.min(50, Math.max(10, Number(req.query.size ?? 20)));

    const schoolId = adminSchoolId(req);
    const where: any = { ...topicsOfSchool(schoolId) };
    const topicIdMatch = q.match(/^(?:#?(\d+)|https?:\/\/[^/]+\/forum\/topic\/(\d+)(?:[/?#].*)?)$/i);
    const topicId = Number(topicIdMatch?.[1] || topicIdMatch?.[2]);
    if (q) where.OR = [
      ...(Number.isSafeInteger(topicId) && topicId > 0 ? [{ id: topicId }] : []),
      { title: { contains: q, mode: "insensitive" } },
      { content: { contains: q, mode: "insensitive" } },
    ];
    if (typeof hidden === "boolean") where.hidden = hidden;
    if (reviewStatus) where.aiReviewStatus = reviewStatus;
    if (boardSlug) {
      const b = await prisma.board.findUnique({ where: boardSlugKey(schoolId, boardSlug) });
      if (b) where.boardId = b.id;
    }

    const [list, total] = await Promise.all([
      prisma.topic.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * size,
        take: size,
        include: {
          author: { select: { id: true, username: true, nickname: true, role: true } },
          board: { select: { id: true, slug: true, name: true } },
        },
      }),
      prisma.topic.count({ where }),
    ]);
    ok(res, {
      page,
      size,
      total,
      list: list.map((item: any) => decodeTopicForViewer({
        ...item,
        globalPinned: isGlobalPinnedTopic(item.id),
      }, req.user)),
    });
  } catch (e) { next(e); }
});

adminRouter.get("/manual-reviews", modOrAbove, async (req, res, next) => {
  try {
    const statuses = ["manual_requested", "manual_reviewing"];
    const schoolId = adminSchoolId(req);
    const [topics, replies, topicCount, replyCount] = await Promise.all([
      prisma.topic.findMany({
        where: { hidden: true, aiReviewStatus: { in: statuses }, ...topicsOfSchool(schoolId) },
        orderBy: { createdAt: "asc" },
        take: 100,
        include: {
          author: { select: { id: true, username: true, nickname: true, role: true } },
          board: { select: { id: true, slug: true, name: true } },
        },
      }),
      prisma.reply.findMany({
        where: { hidden: true, aiReviewStatus: { in: statuses }, ...repliesOfSchool(schoolId) },
        orderBy: { createdAt: "asc" },
        take: 100,
        include: {
          author: { select: { id: true, username: true, nickname: true, role: true } },
          topic: {
            select: {
              id: true,
              title: true,
              board: { select: { id: true, slug: true, name: true } },
            },
          },
        },
      }),
      prisma.topic.count({ where: { hidden: true, aiReviewStatus: { in: statuses }, ...topicsOfSchool(schoolId) } }),
      prisma.reply.count({ where: { hidden: true, aiReviewStatus: { in: statuses }, ...repliesOfSchool(schoolId) } }),
    ]);
    ok(res, {
      total: topicCount + replyCount,
      topicCount,
      replyCount,
      topics: topics.map((item) => decodeTopicForViewer(item, req.user)),
      replies: replies.map((item) => decodeReplyForViewer(item, req.user)),
    });
  } catch (e) { next(e); }
});

adminRouter.get("/review-targets/:kind/:id", modOrAbove, forumTargetInAdminSchool(), async (req, res, next) => {
  try {
    const kind = String(req.params.kind);
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) throw Errors.badRequest("审核对象 ID 不合法");
    if (kind === "topic") {
      const topic = await prisma.topic.findUnique({
        where: { id },
        select: { id: true, title: true, aiReviewStatus: true, hidden: true, boardId: true },
      });
      if (!topic) throw Errors.notFound("帖子不存在");
      return ok(res, {
        kind,
        id: topic.id,
        title: topic.title,
        aiReviewStatus: topic.aiReviewStatus,
        hidden: topic.hidden,
        reviewable: topic.aiReviewStatus === "manual_requested" || topic.aiReviewStatus === "manual_reviewing",
      });
    }
    if (kind === "reply") {
      const reply = await prisma.reply.findUnique({
        where: { id },
        select: { id: true, content: true, aiReviewStatus: true, hidden: true, topicId: true },
      });
      if (!reply) throw Errors.notFound("回复不存在");
      return ok(res, {
        kind,
        id: reply.id,
        title: reply.content.slice(0, 80),
        aiReviewStatus: reply.aiReviewStatus,
        hidden: reply.hidden,
        topicId: reply.topicId,
        reviewable: reply.aiReviewStatus === "manual_requested" || reply.aiReviewStatus === "manual_reviewing",
      });
    }
    throw Errors.badRequest("不支持的审核对象类型");
  } catch (e) { next(e); }
});

adminRouter.post("/review-targets/:kind/:id/retry-ai", modOrAbove, forumTargetInAdminSchool(), async (req, res, next) => {
  try {
    const kind = String(req.params.kind);
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) throw Errors.badRequest("审核对象 ID 不合法");

    if (kind === "topic") {
      const topic = await prisma.topic.findUnique({
        where: { id },
        select: { id: true, authorId: true, title: true, hidden: true, aiReviewStatus: true, aiReviewDetail: true, submissionId: true },
      });
      if (!topic) throw Errors.notFound("帖子不存在");
      if (!topic.hidden || !["review_failed", "blocked_ai"].includes(topic.aiReviewStatus)) {
        throw Errors.badRequest("该帖子当前不能重新发起 AI 审核");
      }
      const updated = await prisma.topic.updateMany({
        where: { id, hidden: true, aiReviewStatus: topic.aiReviewStatus },
        data: {
          aiReviewStatus: "checking",
          aiReviewReason: "管理员已重新发起 AI 审核；若服务仍不可用，系统会继续自动重试并转入人工审核。",
          aiReviewDetail: resetForumReviewRetryDetail(topic.aiReviewDetail),
          aiReviewedAt: null,
          manualReviewedById: null,
          manualReviewedAt: null,
          manualReviewNote: null,
        },
      });
      if (updated.count !== 1) throw Errors.conflict("审核状态已变化，请刷新后重试");
      await prisma.notification.create({
        data: {
          userId: topic.authorId,
          category: "system",
          level: "normal",
          title: "管理员已为你的帖子重新发起 AI 审核",
          content: `${topic.title}：系统会自动重试；若审核服务持续异常，将自动转入人工审核。`,
          source: "站务审核",
          link: `/forum/topic/${topic.id}`,
          payload: JSON.stringify({ type: "topic-admin-ai-review-retry", topicId: topic.id, submissionId: topic.submissionId }),
        },
      }).catch(() => undefined);
      await refreshTopicSubmissionLock(topic.authorId);
      scheduleTopicSubmissionReview(topic.id);
      return ok(res, { kind, id: topic.id, aiReviewStatus: "checking" });
    }

    if (kind === "reply") {
      const reply = await prisma.reply.findUnique({
        where: { id },
        select: { id: true, authorId: true, topicId: true, hidden: true, aiReviewStatus: true, aiReviewDetail: true, submissionId: true },
      });
      if (!reply) throw Errors.notFound("回复不存在");
      if (!reply.hidden || !["review_failed", "blocked_ai"].includes(reply.aiReviewStatus)) {
        throw Errors.badRequest("该回复当前不能重新发起 AI 审核");
      }
      const updated = await prisma.reply.updateMany({
        where: { id, hidden: true, aiReviewStatus: reply.aiReviewStatus },
        data: {
          aiReviewStatus: "checking",
          aiReviewReason: "管理员已重新发起 AI 审核；若服务仍不可用，系统会继续自动重试并转入人工审核。",
          aiReviewDetail: resetForumReviewRetryDetail(reply.aiReviewDetail),
          aiReviewedAt: null,
        },
      });
      if (updated.count !== 1) throw Errors.conflict("审核状态已变化，请刷新后重试");
      await prisma.notification.create({
        data: {
          userId: reply.authorId,
          category: "system",
          level: "normal",
          title: "管理员已为你的回复重新发起 AI 审核",
          content: "系统会自动重试；若审核服务持续异常，将自动转入人工审核。",
          source: "站务审核",
          link: `/forum/topic/${reply.topicId}#reply-${reply.id}`,
          payload: JSON.stringify({ type: "reply-admin-ai-review-retry", replyId: reply.id, topicId: reply.topicId, submissionId: reply.submissionId }),
        },
      }).catch(() => undefined);
      scheduleReplySubmissionReview(reply.id);
      return ok(res, { kind, id: reply.id, topicId: reply.topicId, aiReviewStatus: "checking" });
    }

    throw Errors.badRequest("不支持的审核对象类型");
  } catch (e) { next(e); }
});

adminRouter.get("/review-targets/:kind/:id/images", modOrAbove, forumTargetInAdminSchool(), async (req, res, next) => {
  try {
    const kind = String(req.params.kind);
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) throw Errors.badRequest("审核对象 ID 不合法");
    if (kind === "topic") {
      const topic = await prisma.topic.findUnique({
        where: { id },
        select: { id: true, content: true },
      });
      if (!topic) throw Errors.notFound("帖子不存在");
      return ok(res, {
        kind,
        id: topic.id,
        list: await listForumImageAssetsForContent(topic.content),
      });
    }
    if (kind === "reply") {
      const reply = await prisma.reply.findUnique({
        where: { id },
        select: { id: true, content: true, topicId: true },
      });
      if (!reply) throw Errors.notFound("回复不存在");
      return ok(res, {
        kind,
        id: reply.id,
        topicId: reply.topicId,
        list: await listForumImageAssetsForContent(reply.content),
      });
    }
    throw Errors.badRequest("不支持的审核对象类型");
  } catch (e) { next(e); }
});

adminRouter.get("/review-targets/:kind/:id/videos", modOrAbove, forumTargetInAdminSchool(), async (req, res, next) => {
  try {
    const kind = String(req.params.kind);
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) throw Errors.badRequest("审核对象 ID 不合法");
    if (kind === "topic") {
      const topic = await prisma.topic.findUnique({
        where: { id },
        select: { id: true, content: true },
      });
      if (!topic) throw Errors.notFound("帖子不存在");
      return ok(res, {
        kind,
        id: topic.id,
        list: await listForumVideoAssetsForContent(topic.content),
      });
    }
    if (kind === "reply") {
      const reply = await prisma.reply.findUnique({
        where: { id },
        select: { id: true, content: true, topicId: true },
      });
      if (!reply) throw Errors.notFound("回复不存在");
      return ok(res, {
        kind,
        id: reply.id,
        topicId: reply.topicId,
        list: await listForumVideoAssetsForContent(reply.content),
      });
    }
    throw Errors.badRequest("不支持的审核对象类型");
  } catch (e) { next(e); }
});

const topicPatchSchema = z.object({
  hidden: z.boolean().optional(),
  pinned: z.boolean().optional(),
  globalPinned: z.boolean().optional(),
  locked: z.boolean().optional(),
  boardSlug: z.string().optional(), // 转板块
  aiReviewStatus: z.enum(["manual_reviewing", "approved_manual", "rejected_manual"]).optional(),
  manualReviewNote: z.string().max(500).optional(),
});

const replyPatchSchema = z.object({
  aiReviewStatus: z.enum(["manual_reviewing", "approved_manual", "rejected_manual"]).optional(),
  manualReviewNote: z.string().max(500).optional(),
});

const forumImagePatchSchema = z.object({
  status: z.enum(["approved", "rejected"]),
  manualReviewNote: z.string().max(500).optional(),
});

const forumVideoPatchSchema = z.object({
  status: z.enum(["approved", "rejected"]),
  manualReviewNote: z.string().max(500).optional(),
});

adminRouter.patch("/topics/:id", modOrAbove, forumTargetInAdminSchool("topic"), validate(topicPatchSchema), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const existing = await prisma.topic.findUnique({
      where: { id },
      select: {
        id: true,
        authorId: true,
        boardId: true,
        title: true,
        hidden: true,
        isAnonymous: true,
        aiReviewStatus: true,
        pinned: true,
        locked: true,
        board: { select: { type: true } },
        marketItem: { select: { id: true, status: true } },
      },
    });
    if (!existing) throw Errors.notFound("帖子不存在");
    const data: any = {};
    if (typeof req.body.hidden === "boolean") {
      data.hidden = req.body.hidden;
      data.reportHiddenAt = null;
    }
    if (typeof req.body.pinned === "boolean") data.pinned = req.body.pinned;
    if (typeof req.body.locked === "boolean") data.locked = req.body.locked;
    const wantsGlobalPinned = typeof req.body.globalPinned === "boolean" ? req.body.globalPinned : undefined;
    if (req.body.boardSlug) {
      const target = await prisma.board.findUnique({ where: boardSlugKey(adminSchoolId(req), req.body.boardSlug) });
      if (!target) throw Errors.notFound("目标板块不存在");
      if (target.readOnly) throw Errors.badRequest("不能转入只读板块");
      data.boardId = target.id;
      if (wantsGlobalPinned && target.type === "announce") {
        throw Errors.badRequest("公告板帖子不能设为全局置顶");
      }
    }
    if (wantsGlobalPinned && (existing.hidden || data.hidden === true)) {
      throw Errors.badRequest("隐藏帖子不能设为全局置顶");
    }
    if (wantsGlobalPinned && existing.board?.type === "announce") {
      throw Errors.badRequest("公告板帖子不能设为全局置顶");
    }
    if (req.body.aiReviewStatus) {
      if (!["manual_requested", "manual_reviewing"].includes(existing.aiReviewStatus)) {
        throw Errors.badRequest("该帖子当前不处于待人工审核状态");
      }
      data.aiReviewStatus = req.body.aiReviewStatus;
      data.manualReviewedById = req.user!.userId;
      data.manualReviewedAt = new Date();
      data.manualReviewNote = req.body.manualReviewNote ?? "";
      if (req.body.aiReviewStatus === "approved_manual") {
        data.hidden = false;
        data.reportHiddenAt = null;
        if (existing.marketItem) data.locked = false;
      }
      if (req.body.aiReviewStatus === "rejected_manual") {
        data.hidden = true;
        data.reportHiddenAt = null;
      }
    }
    const hiddenChanged = typeof data.hidden === "boolean" && data.hidden !== existing.hidden;
    const boardChanged = typeof data.boardId === "number" && data.boardId !== existing.boardId;
    const u = await prisma.$transaction(async (tx) => {
      const updated = await tx.topic.update({ where: { id }, data });
      if (existing.marketItem) {
        const marketStatus = req.body.aiReviewStatus === "approved_manual"
          ? "active"
          : req.body.aiReviewStatus === "rejected_manual" || data.hidden === true
            ? "hidden"
            : req.body.aiReviewStatus === "manual_reviewing"
              ? "reviewing"
              : data.hidden === false && existing.marketItem.status === "hidden"
                ? "active"
                : null;
        if (marketStatus) {
          await tx.marketItem.update({ where: { id: existing.marketItem.id }, data: { status: marketStatus } });
        }
      }
      if (hiddenChanged || boardChanged) {
        const refreshJobs: Promise<unknown>[] = [
          refreshBoardTopicCounts([existing.boardId, updated.boardId], tx),
        ];
        if (hiddenChanged) {
          refreshJobs.push(refreshUserPostCount(updated.authorId, tx));
        }
        await Promise.all(refreshJobs);
      }
      return updated;
    });
    if (wantsGlobalPinned !== undefined) {
      await setTopicGlobalPinned(u.id, wantsGlobalPinned);
    } else if (u.hidden) {
      await removeTopicFromGlobalPins(u.id);
    }
    if (req.body.aiReviewStatus) {
      await refreshTopicSubmissionLock(u.authorId);
      if (req.body.aiReviewStatus === "rejected_manual" && existing.isAnonymous) {
        await freezeAnonymousCredits(u.authorId);
      }
      if (req.body.aiReviewStatus === "approved_manual" || req.body.aiReviewStatus === "rejected_manual") {
        await notifyManualReviewDecision({
          topicId: u.id,
          userId: u.authorId,
          approved: req.body.aiReviewStatus === "approved_manual",
          title: u.title,
          note: req.body.manualReviewNote ?? "",
        });
        await resolveTopicManualReviewAdminNotifications({
          topicId: u.id,
          approved: req.body.aiReviewStatus === "approved_manual",
          note: req.body.manualReviewNote ?? "",
        });
      }
      if (req.body.aiReviewStatus === "approved_manual" && !u.hidden) scheduleForumAiAnswer(u.id);
    }
    await invalidateForumCaches({ includeCourses: true });
    ok(res, {
      id: u.id,
      hidden: u.hidden,
      pinned: u.pinned,
      globalPinned: isGlobalPinnedTopic(u.id),
      locked: u.locked,
      boardId: u.boardId,
    });
  } catch (e) { next(e); }
});

adminRouter.delete("/topics/:id", modOrAbove, forumTargetInAdminSchool("topic"), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const hard = req.query.hard === "1" || req.query.hard === "true";
    const topic = await prisma.topic.findUnique({ where: { id }, select: { boardId: true, hidden: true, authorId: true, marketItem: { select: { id: true } } } });
    if (!topic) throw Errors.notFound("帖子不存在");
    if (hard) {
      await prisma.$transaction(async (tx) => {
        await tx.schoolFeedItem.deleteMany({ where: { topicId: id } });
        await tx.topic.delete({ where: { id } });
        await Promise.all([
          refreshBoardTopicCounts([topic.boardId], tx),
          refreshUserPostCount(topic.authorId, tx),
        ]);
      });
    } else {
      await prisma.$transaction(async (tx) => {
        await tx.topic.update({ where: { id }, data: { hidden: true, reportHiddenAt: null, aiReviewStatus: "deleted" } });
        if (!topic.hidden) {
          await Promise.all([
            refreshBoardTopicCounts([topic.boardId], tx),
            refreshUserPostCount(topic.authorId, tx),
          ]);
        }
      });
    }
    await removeTopicFromGlobalPins(id);
    await invalidateForumCaches({ includeCourses: true });
    ok(res, { ok: true });
  } catch (e) { next(e); }
});

adminRouter.patch("/replies/:id", modOrAbove, forumTargetInAdminSchool("reply"), validate(replyPatchSchema), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const existing = await prisma.reply.findUnique({
      where: { id },
      select: { id: true, topicId: true, authorId: true, content: true, hidden: true, floor: true, isAnonymous: true, aiReviewStatus: true, createdAt: true },
    });
    if (!existing) throw Errors.notFound("回复不存在");
    const data: any = {};
    if (req.body.aiReviewStatus) {
      if (!["manual_requested", "manual_reviewing"].includes(existing.aiReviewStatus)) {
        throw Errors.badRequest("该回复当前不处于待人工审核状态");
      }
      data.aiReviewStatus = req.body.aiReviewStatus;
      data.aiReviewedAt = new Date();
      if (req.body.aiReviewStatus === "approved_manual") {
        const last = await prisma.reply.findFirst({
          where: { topicId: existing.topicId, hidden: false },
          orderBy: { floor: "desc" },
          select: { floor: true },
        });
        data.hidden = false;
        data.floor = (last?.floor ?? 0) + 1;
      }
      if (req.body.aiReviewStatus === "rejected_manual") {
        data.hidden = true;
      }
    }
    const updated = await prisma.reply.update({ where: { id }, data });
    if (req.body.aiReviewStatus === "approved_manual" && existing.hidden) {
      const now = new Date();
      await prisma.topic.update({
        where: { id: existing.topicId },
        data: {
          replyCount: { increment: 1 },
          lastReplyAt: now,
          lastReplyById: existing.authorId,
        },
      }).catch(() => {});
      await prisma.user.update({
        where: { id: existing.authorId },
        data: { replyCount: { increment: 1 } },
      }).catch(() => {});
    }
    if (req.body.aiReviewStatus === "approved_manual" || req.body.aiReviewStatus === "rejected_manual") {
      if (req.body.aiReviewStatus === "rejected_manual" && existing.isAnonymous) {
        await freezeAnonymousCredits(updated.authorId);
      }
      await notifyManualReplyReviewDecision({
        replyId: updated.id,
        topicId: updated.topicId,
        userId: updated.authorId,
        approved: req.body.aiReviewStatus === "approved_manual",
        content: updated.content,
        note: req.body.manualReviewNote ?? "",
      });
      await resolveReplyManualReviewAdminNotifications({
        replyId: updated.id,
        approved: req.body.aiReviewStatus === "approved_manual",
        note: req.body.manualReviewNote ?? "",
      });
    }
    await invalidateForumCaches({ includeBoards: false });
    ok(res, {
      id: updated.id,
      topicId: updated.topicId,
      hidden: updated.hidden,
      floor: updated.floor,
      aiReviewStatus: updated.aiReviewStatus,
    });
  } catch (e) { next(e); }
});

adminRouter.patch("/forum-images/:id", modOrAbove, forumAssetInAdminSchool("image"), validate(forumImagePatchSchema), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) throw Errors.badRequest("图片 ID 不合法");
    const updated = await applyManualForumImageReview({
      assetId: id,
      reviewerId: req.user!.userId,
      approved: req.body.status === "approved",
      note: req.body.manualReviewNote ?? "",
    });
    if (!updated) throw Errors.notFound("图片不存在");
    await invalidateForumCaches({ includeBoards: false });
    ok(res, {
      id: updated.id,
      url: updated.url,
      status: updated.status,
      reason: updated.reason,
      detail: updated.detail,
      reviewedAt: updated.reviewedAt,
      manualReviewedAt: updated.manualReviewedAt,
      manualReviewNote: updated.manualReviewNote,
      manualReviewedBy: updated.manualReviewedBy,
    });
  } catch (e) { next(e); }
});

adminRouter.get("/forum-videos", adminOnly, async (req, res, next) => {
  try {
    ok(res, await listForumVideoQueue({
      status: req.query.status ? String(req.query.status) as any : undefined,
      page: Number(req.query.page ?? 1),
      size: Number(req.query.size ?? 20),
    }));
  } catch (e) { next(e); }
});

adminRouter.patch("/forum-videos/:id", modOrAbove, forumAssetInAdminSchool("video"), validate(forumVideoPatchSchema), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) throw Errors.badRequest("视频 ID 不合法");
    const updated = await applyManualForumVideoReview({
      assetId: id,
      reviewerId: req.user!.userId,
      approved: req.body.status === "approved",
      note: req.body.manualReviewNote ?? "",
    });
    if (!updated) throw Errors.notFound("视频不存在");
    await invalidateForumCaches({ includeBoards: false });
    ok(res, {
      id: updated.id,
      url: updated.url,
      status: updated.status,
      reason: updated.reason,
      detail: updated.detail,
      reviewedAt: updated.reviewedAt,
      manualReviewedAt: updated.manualReviewedAt,
      manualReviewNote: updated.manualReviewNote,
      manualReviewedBy: updated.manualReviewedBy,
      durationMs: updated.durationMs,
      width: updated.width,
      height: updated.height,
      hasAudio: updated.hasAudio,
      transcriptStatus: updated.transcriptStatus,
    });
  } catch (e) { next(e); }
});

// ============ 板块管理 ============

adminRouter.get("/boards", schoolAdminOnly, async (req, res, next) => {
  try {
    const list = await prisma.board.findMany({
      where: { schoolId: adminSchoolId(req) },
      orderBy: [{ order: "asc" }, { id: "asc" }],
      include: {
        feedSource: { select: { id: true, name: true } },
      },
    });
    ok(res, list);
  } catch (e) { next(e); }
});

const boardTypeSchema = z.enum(["normal", "question", "market", "coursereview"]);
const boardCreateSchema = z.object({
  slug: z.string().trim().min(2).max(40).regex(/^[a-z0-9-]+$/, "slug 仅支持小写字母、数字和中划线"),
  name: z.string().trim().min(1).max(40),
  description: z.string().trim().max(140).optional(),
  icon: z.string().trim().max(8).optional(),
  color: z.string().trim().max(20).optional(),
  order: z.number().int().min(0).max(9999).optional(),
  type: boardTypeSchema,
  anonymousEnabled: z.boolean().optional(),
});

adminRouter.post("/boards", schoolAdminOnly, validate(boardCreateSchema), async (req, res, next) => {
  try {
    const created = await prisma.board.create({
      data: {
        schoolId: adminSchoolId(req),
        slug: req.body.slug,
        name: req.body.name,
        description: req.body.description || null,
        icon: req.body.icon || null,
        color: req.body.color || null,
        order: req.body.order ?? 0,
        type: req.body.type,
        anonymousEnabled: req.body.anonymousEnabled ?? false,
        readOnly: false,
      },
    });
    await invalidateBoardCaches();
    await invalidateForumCaches();
    ok(res, created);
  } catch (e) { next(e); }
});

const boardPatchSchema = z.object({
  slug: z.string().trim().min(2).max(40).regex(/^[a-z0-9-]+$/, "slug 仅支持小写字母、数字和中划线").optional(),
  name: z.string().trim().min(1).max(40).optional(),
  description: z.string().trim().max(140).optional(),
  icon: z.string().trim().max(8).optional(),
  color: z.string().trim().max(20).optional(),
  order: z.number().int().min(0).max(9999).optional(),
  type: boardTypeSchema.optional(),
  anonymousEnabled: z.boolean().optional(),
});

adminRouter.patch("/boards/:id", schoolAdminOnly, validate(boardPatchSchema), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const current = await prisma.board.findUnique({ where: { id }, include: { feedSource: true } });
    if (!current || current.schoolId !== adminSchoolId(req)) throw Errors.notFound("板块不存在");
    if (current.readOnly || current.feedSourceId) {
      throw Errors.badRequest("公告同步板块请通过公告源配置维护");
    }
    const updated = await prisma.board.update({
      where: { id },
      data: {
        slug: req.body.slug,
        name: req.body.name,
        description: req.body.description,
        icon: req.body.icon,
        color: req.body.color,
        order: req.body.order,
        type: req.body.type,
        anonymousEnabled: req.body.anonymousEnabled,
      },
    });
    await invalidateBoardCaches();
    await invalidateForumCaches();
    ok(res, updated);
  } catch (e) { next(e); }
});

adminRouter.delete("/boards/:id", schoolAdminOnly, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const board = await prisma.board.findUnique({ where: { id } });
    if (!board || board.schoolId !== adminSchoolId(req)) throw Errors.notFound("板块不存在");
    if (board.readOnly || board.feedSourceId) throw Errors.badRequest("公告同步板块不能在这里删除");
    const topicCount = await prisma.topic.count({ where: { boardId: id } });
    if (topicCount > 0) throw Errors.badRequest("该板块下仍有帖子，不能删除");
    await prisma.board.delete({ where: { id } });
    await invalidateBoardCaches();
    await invalidateForumCaches();
    ok(res, { ok: true });
  } catch (e) { next(e); }
});

// ============ 爬虫管理 ============

adminRouter.get("/feeds", adminOnly, async (req, res, next) => {
  try {
    // 按后台当前学校列；没挂板块的融合门户源属于默认学校。
    const schoolId = adminSchoolId(req);
    const list = await prisma.schoolFeedSource.findMany({
      where: schoolId === DEFAULT_SCHOOL_ID ? { OR: [{ board: { schoolId } }, { board: null }] } : { board: { schoolId } },
      orderBy: { id: "asc" },
      include: { board: { select: { slug: true, name: true, topicCount: true } } },
    });
    const sessionUsers = await prisma.user.findMany({
      where: { id: { in: list.map((s) => s.sessionUserId).filter((id): id is number => typeof id === "number") } },
      select: { id: true, nickname: true, username: true },
    });
    // 会话令牌和保存的密码（即使是密文）不出服务端，只告诉后台有没有绑定、是谁绑的、存的哪个账号。
    ok(res, list.map(({ sessionToken, ...source }) => {
      const saved = portalSessionSummary({ id: source.id, sessionToken });
      return {
        ...source,
        sessionBound: Boolean(sessionToken),
        sessionAutoRelogin: saved.autoRelogin,
        sessionAccount: saved.account,
        sessionUser: sessionUsers.find((u) => u.id === source.sessionUserId) ?? null,
      };
    }));
  } catch (e) { next(e); }
});

/** 把管理员本人当前的教务登录绑定为融合门户资讯的登录态 */
adminRouter.post("/feeds/portal/session", adminOnly, async (req, res, next) => {
  try {
    const token = (req as any).browserSession?.jwxtToken || (req.headers["x-jwxt-token"] as string) || "";
    if (!token) throw Errors.badRequest("请先在本站用自己的账号登录教务，再回来绑定");
    ok(res, await bindPortalNoticeSession(req.user!.userId, token));
  } catch (e) { next(e); }
});

/** 用账号密码绑定并保存，登录态过期后服务端自动重新登录 */
adminRouter.post(
  "/feeds/portal/credentials",
  adminOnly,
  validate(z.object({ username: z.string().trim().min(1).max(64), password: z.string().min(1).max(256) })),
  async (req, res, next) => {
    try {
      ok(res, await bindPortalNoticeCredentials(req.user!.userId, req.body.username, req.body.password));
    } catch (e) { next(e); }
  },
);

adminRouter.delete("/feeds/portal/session", adminOnly, async (_req, res, next) => {
  try {
    await unbindPortalNoticeSession();
    ok(res, { ok: true });
  } catch (e) { next(e); }
});

/** 公告部门（板块）以及它是否默认出现在“全部”里 */
adminRouter.get("/feeds/departments", adminOnly, async (req, res, next) => {
  try {
    ok(res, await prisma.board.findMany({
      where: { schoolId: adminSchoolId(req), type: "announce" },
      orderBy: [{ order: "asc" }, { id: "asc" }],
      select: { id: true, slug: true, name: true, topicCount: true, feedDepartment: true, announceDefault: true, feedSourceId: true },
    }));
  } catch (e) { next(e); }
});

adminRouter.patch("/feeds/departments/:id", adminOnly, validate(z.object({
  announceDefault: z.boolean(),
})), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const board = await prisma.board.findUnique({ where: { id }, select: { type: true, schoolId: true } });
    if (board?.type !== "announce" || board.schoolId !== adminSchoolId(req)) throw Errors.notFound("公告部门不存在");
    const updated = await prisma.board.update({ where: { id }, data: { announceDefault: req.body.announceDefault } });
    await invalidateBoardCaches();
    ok(res, updated);
  } catch (e) { next(e); }
});

adminRouter.patch("/feeds/:id", adminOnly, validate(z.object({
  enabled: z.boolean().optional(),
  cronMinutes: z.number().int().min(1).max(1440).optional(),
  maxPages: z.number().int().min(1).max(10).optional(),
})), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const u = await prisma.schoolFeedSource.update({ where: { id }, data: req.body });
    ok(res, u);
  } catch (e) { next(e); }
});

adminRouter.post("/feeds/run-all", adminOnly, async (_req, res, next) => {
  try {
    const r = await runAllOnce();
    ok(res, r);
  } catch (e) { next(e); }
});

adminRouter.post("/feeds/:id/run", adminOnly, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    // 标记只跑这一个 —— 简化：临时禁用别的、跑全部、再恢复
    const all = await prisma.schoolFeedSource.findMany();
    const others = all.filter((s) => s.id !== id && s.enabled);
    await prisma.schoolFeedSource.updateMany({
      where: { id: { in: others.map((o) => o.id) } },
      data: { enabled: false },
    });
    const r = await runAllOnce();
    // 恢复
    await prisma.schoolFeedSource.updateMany({
      where: { id: { in: others.map((o) => o.id) } },
      data: { enabled: true },
    });
    ok(res, r.find((x) => x.slug === all.find((s) => s.id === id)?.slug) ?? r);
  } catch (e) { next(e); }
});

adminRouter.post("/feeds/:id/reset-run", adminOnly, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const r = await resetSourceAndRun(id);
    ok(res, r);
  } catch (e) { next(e); }
});

// ============ 站务公告 ============

const announcementTargetClients = ["ios", "android", "harmony", "web"] as const;
const announcementTargetClientSchema = z.union([z.string(), z.array(z.string())]).optional();
type AnnouncementTargetClient = typeof announcementTargetClients[number];

function normalizeAnnouncementTargetClient(input: string | string[] | undefined): string | null {
  if (input === undefined || input === null) return null;
  const rawValues = Array.isArray(input)
    ? input
    : input.split(",");
  const values = rawValues.map((value) => value.trim().toLowerCase()).filter(Boolean);
  if (!values.length || values.includes("all")) return null;

  const allowed = new Set<string>(announcementTargetClients);
  const invalid = values.find((value) => !allowed.has(value));
  if (invalid) throw Errors.badRequest("投放平台不合法");

  const selected = announcementTargetClients.filter((value): value is AnnouncementTargetClient => values.includes(value));
  if (!selected.length || selected.length === announcementTargetClients.length) return null;
  return selected.join(",");
}

// 全站公告（弹窗广播）按学校发：各校管理员管本校的，平台管理员管后台当前学校的。
adminRouter.get("/announcements", schoolAdminOnly, async (req, res, next) => {
  try {
    const list = await prisma.notification.findMany({
      where: { userId: null, category: "system", schoolId: adminSchoolId(req) },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    ok(res, list);
  } catch (e) { next(e); }
});

adminRouter.post("/announcements", schoolAdminOnly, validate(z.object({
  title: z.string().min(2).max(120),
  content: z.string().min(1).max(2000),
  level: z.enum(["strong", "normal", "weak"]).optional(),
  link: z.string().max(500).optional(),
  source: z.string().max(40).optional(),
  targetClient: announcementTargetClientSchema,
})), async (req, res, next) => {
  try {
    const n = await prisma.notification.create({
      data: {
        userId: null, // 全站广播
        schoolId: adminSchoolId(req),
        category: "system",
        targetClient: normalizeAnnouncementTargetClient(req.body.targetClient),
        level: req.body.level ?? "normal",
        title: req.body.title,
        content: req.body.content,
        link: req.body.link || null,
        source: req.body.source?.trim() || "站务组",
      },
    });
    ok(res, n);
  } catch (e) { next(e); }
});

const announcementPatchSchema = z.object({
  title: z.string().min(2).max(120).optional(),
  content: z.string().min(1).max(2000).optional(),
  level: z.enum(["strong", "normal", "weak"]).optional(),
  link: z.string().max(500).nullable().optional(),
  source: z.string().max(40).nullable().optional(),
  targetClient: announcementTargetClientSchema,
});

adminRouter.patch("/announcements/:id", schoolAdminOnly, validate(announcementPatchSchema), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) throw Errors.badRequest("公告 ID 不合法");
    const existing = await prisma.notification.findUnique({ where: { id } });
    if (!existing || existing.schoolId !== adminSchoolId(req)) throw Errors.notFound("公告不存在");
    if (existing.userId !== null || existing.category !== "system") {
      throw Errors.badRequest("只能编辑全站公告");
    }
    const updated = await prisma.notification.update({
      where: { id },
      data: {
        title: req.body.title,
        content: req.body.content,
        level: req.body.level,
        link: req.body.link === undefined ? undefined : (req.body.link || null),
        source: req.body.source === undefined ? undefined : (req.body.source?.trim() || "站务组"),
        targetClient: req.body.targetClient === undefined
          ? undefined
          : normalizeAnnouncementTargetClient(req.body.targetClient),
      },
    });
    ok(res, updated);
  } catch (e) { next(e); }
});

adminRouter.delete("/announcements/:id", schoolAdminOnly, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const n = await prisma.notification.findUnique({ where: { id } });
    if (!n || n.schoolId !== adminSchoolId(req)) throw Errors.notFound();
    if (n.userId !== null) throw Errors.badRequest("不能删除非全局通知");
    await prisma.notification.delete({ where: { id } });
    ok(res, { ok: true });
  } catch (e) { next(e); }
});

// ============ 支付对接：易支付 ============

adminRouter.get("/epay-config", adminOnly, async (req, res, next) => {
  try {
    ok(res, await getEpayConfig(requestOrigin(req)));
  } catch (e) { next(e); }
});

const epayConfigPatchSchema = z.object({
  enabled: z.boolean().optional(),
  gatewayUrl: z.string().trim().max(240).optional(),
  pid: z.string().trim().max(80).optional(),
  merchantKey: z.string().trim().max(240).optional(),
  clearMerchantKey: z.boolean().optional(),
  signType: z.enum(["MD5"]).optional(),
  defaultType: z.enum(["alipay", "wxpay", "qqpay", "bank", "jdpay"]).optional(),
  enabledTypes: z.array(z.enum(["alipay", "wxpay", "qqpay", "bank", "jdpay"])).min(1).optional(),
});

adminRouter.patch("/epay-config", adminOnly, validate(epayConfigPatchSchema), async (req, res, next) => {
  try {
    ok(res, await updateEpayConfig(req.body, requestOrigin(req)));
  } catch (e: any) {
    if (
      e?.message === "易支付网关地址格式不正确" ||
      e?.message === "易支付网关必须使用 HTTPS"
    ) {
      next(Errors.badRequest(e.message));
      return;
    }
    next(e);
  }
});

const epayPreviewSchema = z.object({
  outTradeNo: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(120),
  money: z.string().trim().min(1).max(20),
  type: z.enum(["alipay", "wxpay", "qqpay", "bank", "jdpay"]).optional(),
  notifyUrl: z.string().trim().max(500).optional(),
  returnUrl: z.string().trim().max(500).optional(),
  clientIp: z.string().trim().max(80).optional(),
  device: z.string().trim().max(40).optional(),
  param: z.string().trim().max(200).optional(),
});

adminRouter.post("/epay-config/preview", adminOnly, validate(epayPreviewSchema), async (req, res, next) => {
  try {
    const origin = resolvePaymentOrigin(requestOrigin(req));
    const callbacks = buildEpayCallbackUrls(origin);
    ok(res, await buildEpaySubmitPayload({ ...req.body, ...callbacks }));
  } catch (e: any) {
    if (
      e?.message === "支付金额不正确" ||
      e?.message === "该支付方式未启用" ||
      e?.message === "易支付尚未启用" ||
      e?.message === "易支付网关地址未配置" ||
      e?.message === "易支付商户 ID 未配置" ||
      e?.message === "易支付商户密钥未配置" ||
      e?.message === "商户订单号不能为空" ||
      e?.message === "商品名称不能为空" ||
      e?.message === "异步通知地址未配置" ||
      e?.message === "同步跳转地址未配置"
    ) {
      next(Errors.badRequest(e.message));
      return;
    }
    next(e);
  }
});

// ============ 赞助管理 ============

adminRouter.get("/sponsor-config", adminOnly, async (_req, res, next) => {
  try {
    ok(res, await getSponsorConfig());
  } catch (e) { next(e); }
});

const sponsorCategorySchema = z.object({
  id: z.string().trim().min(1).max(40).regex(/^[a-z0-9][a-z0-9-]*$/, "类别标识仅支持小写字母、数字和横线"),
  title: z.string().trim().min(1).max(40),
  description: z.string().trim().max(200),
  goalAmount: z.union([z.string(), z.number(), z.null()]),
  deadline: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.null()]),
  enabled: z.boolean(),
  featured: z.boolean(),
});

const sponsorConfigPatchSchema = z.object({
  title: z.string().trim().max(40).optional(),
  description: z.string().trim().max(300).optional(),
  presetAmounts: z.array(z.union([z.string(), z.number()])).min(1).max(8).optional(),
  minAmount: z.union([z.string(), z.number()]).optional(),
  maxAmount: z.union([z.string(), z.number()]).optional(),
  wallEnabled: z.boolean().optional(),
  allowMessage: z.boolean().optional(),
  assistantPointsPerYuan: z.number().int().min(0).max(10000).optional(),
  categories: z.array(sponsorCategorySchema).min(1).max(12).optional(),
}).superRefine((value, ctx) => {
  if (!value.categories) return;
  const ids = new Set<string>();
  let featuredCount = 0;
  for (const [index, category] of value.categories.entries()) {
    if (ids.has(category.id)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["categories", index, "id"], message: "类别标识不能重复" });
    ids.add(category.id);
    if (category.featured) featuredCount += 1;
  }
  if (featuredCount > 1) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["categories"], message: "只能设置一个默认赞助类别" });
});

adminRouter.patch("/sponsor-config", adminOnly, validate(sponsorConfigPatchSchema), async (req, res, next) => {
  try {
    ok(res, await updateSponsorConfig(req.body));
  } catch (e: any) {
    if (e?.message === "支付金额不正确") {
      next(Errors.badRequest("赞助金额配置不正确"));
      return;
    }
    next(e);
  }
});

adminRouter.get("/sponsor-overview", adminOnly, async (_req, res, next) => {
  try {
    await closeExpiredSponsorOrders();
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const monthStart = new Date(todayStart.getFullYear(), todayStart.getMonth(), 1);
    const [paid, today, month, pending, closed, sponsors, payTypes, categories] = await Promise.all([
      prisma.sponsorOrder.aggregate({ where: { status: "paid" }, _sum: { amountCents: true }, _count: true }),
      prisma.sponsorOrder.aggregate({ where: { status: "paid", paidAt: { gte: todayStart } }, _sum: { amountCents: true }, _count: true }),
      prisma.sponsorOrder.aggregate({ where: { status: "paid", paidAt: { gte: monthStart } }, _sum: { amountCents: true }, _count: true }),
      prisma.sponsorOrder.count({ where: { status: "pending" } }),
      prisma.sponsorOrder.count({ where: { status: "closed" } }),
      prisma.sponsorOrder.groupBy({ by: ["userId"], where: { status: "paid" }, _sum: { amountCents: true } }),
      prisma.sponsorOrder.groupBy({ by: ["payType"], where: { status: "paid" }, _sum: { amountCents: true }, _count: true }),
      getSponsorCategoriesWithStats(),
    ]);
    ok(res, {
      totalAmount: amountCentsToMoney(paid._sum.amountCents ?? 0),
      totalPaidOrders: paid._count,
      todayAmount: amountCentsToMoney(today._sum.amountCents ?? 0),
      todayPaidOrders: today._count,
      monthAmount: amountCentsToMoney(month._sum.amountCents ?? 0),
      monthPaidOrders: month._count,
      pendingOrders: pending,
      closedOrders: closed,
      sponsorCount: sponsors.length,
      categories,
      payTypes: payTypes.map((item) => ({
        payType: item.payType,
        count: item._count,
        amount: amountCentsToMoney(item._sum.amountCents ?? 0),
      })),
    });
  } catch (e) { next(e); }
});

adminRouter.get("/sponsor-orders", adminOnly, async (req, res, next) => {
  try {
    await closeExpiredSponsorOrders();
    const q = String(req.query.q ?? "").trim();
    const status = String(req.query.status ?? "").trim();
    const categoryId = String(req.query.categoryId ?? "").trim();
    const page = Math.max(1, Number(req.query.page ?? 1));
    const size = Math.min(100, Math.max(10, Number(req.query.size ?? 20)));
    const where: any = {};
    if (status && status !== "all") where.status = status;
    if (categoryId && categoryId !== "all") where.categoryId = categoryId;
    if (q) {
      where.OR = [
        { outTradeNo: { contains: q } },
        { tradeNo: { contains: q } },
        { user: { is: { username: { contains: q } } } },
        { user: { is: { nickname: { contains: q } } } },
      ];
    }
    const [list, total] = await Promise.all([
      prisma.sponsorOrder.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * size,
        take: size,
        include: { user: { select: { id: true, username: true, nickname: true, avatar: true } } },
      }),
      prisma.sponsorOrder.count({ where }),
    ]);
    ok(res, { page, size, total, list: list.map(formatSponsorOrder) });
  } catch (e) { next(e); }
});

const sponsorOrderPatchSchema = z.object({
  status: z.enum(["pending", "paid", "closed"]).optional(),
  categoryId: z.string().trim().min(1).max(40).optional(),
  message: z.string().trim().max(80).optional(),
  displayMode: z.enum(["public", "anonymous", "hidden"]).optional(),
});

adminRouter.patch("/sponsor-orders/:id", adminOnly, validate(sponsorOrderPatchSchema), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const current = await prisma.sponsorOrder.findUnique({ where: { id }, include: { user: true } });
    if (!current) throw Errors.notFound("订单不存在");
    const sponsorConfig = await getSponsorConfig();
    const data: any = {
      message: req.body.message,
      displayMode: req.body.displayMode,
    };
    if (req.body.categoryId && req.body.categoryId !== current.categoryId) {
      const category = sponsorConfig.categories.find((candidate) => candidate.id === req.body.categoryId);
      if (!category) throw Errors.badRequest("赞助类别不存在");
      data.categoryId = category.id;
      data.categoryTitle = category.title;
    }
    if (req.body.status && req.body.status !== current.status) {
      if (req.body.status === "paid") {
        data.status = "paid";
        data.paidAt = current.paidAt ?? new Date();
        data.closedAt = null;
        data.expiresAt = current.expiresAt ?? calcSponsorOrderExpiresAt(current.createdAt ?? new Date());
      } else if (req.body.status === "closed") {
        data.status = "closed";
        data.closedAt = current.closedAt ?? new Date();
      } else {
        data.status = "pending";
        data.closedAt = null;
        data.expiresAt = calcSponsorOrderExpiresAt();
      }
    }
    let awardedPoints = current.assistantPointsAwarded;
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.sponsorOrder.update({ where: { id }, data, include: { user: true } });
      if (req.body.status && req.body.status !== current.status) {
        if (current.status !== "paid" && req.body.status === "paid") {
          await tx.user.update({
            where: { id: current.userId },
            data: buildSponsorPaidUserUpdate(current.amountCents),
          });
          awardedPoints = await awardSponsorAssistantPoints(tx, {
            orderId: current.id,
            userId: current.userId,
            amountCents: current.amountCents,
            pointsPerYuan: sponsorConfig.assistantPointsPerYuan,
          });
        }
        if (current.status === "paid" && req.body.status !== "paid") {
          await tx.user.update({
            where: { id: current.userId },
            data: { sponsorTotalCents: { decrement: current.amountCents } },
          });
        }
      }
      return { ...row, assistantPointsAwarded: awardedPoints };
    });
    ok(res, formatSponsorOrder(updated));
  } catch (e) { next(e); }
});

adminRouter.get("/sponsor-logs", adminOnly, async (req, res, next) => {
  try {
    const q = String(req.query.q ?? "").trim();
    const signOk = req.query.signOk === "1" ? true : req.query.signOk === "0" ? false : undefined;
    const page = Math.max(1, Number(req.query.page ?? 1));
    const size = Math.min(100, Math.max(10, Number(req.query.size ?? 20)));
    const where: any = {};
    if (q) where.OR = [{ outTradeNo: { contains: q } }, { result: { contains: q } }];
    if (typeof signOk === "boolean") where.signOk = signOk;
    const [list, total] = await Promise.all([
      prisma.sponsorPaymentLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * size,
        take: size,
        include: { order: { select: { id: true, amountCents: true, status: true } } },
      }),
      prisma.sponsorPaymentLog.count({ where }),
    ]);
    ok(res, { page, size, total, list });
  } catch (e) { next(e); }
});

// ============ 概览 / 健康 ============

adminRouter.get("/overview", modOrAbove, async (req, res, next) => {
  try {
    const { dateKey: todayDateKey, start: todayStart, end: todayEnd } = getChinaDayRange();
    // 账号、论坛、登录、客户端使用人数都按后台当前学校算。
    const schoolId = adminSchoolId(req);
    const userOfSchool = { user: { schoolId } };
    await backfillAdminDailyLoginsFromLastLogin(30).catch((error) => {
      console.warn("[admin-stats] failed to backfill daily logins", error);
    });

    const [
      users,
      banned,
      topics,
      hiddenTopics,
      replies,
      todayTopics,
      feeds,
      boards,
      iosClients,
      iosNativeClients,
      iosPwaClients,
      iosUnclassifiedClients,
      androidClients,
      harmonyClients,
      desktopClients,
      miniProgramClients,
      todayDesktopLogins,
      todayIosNativeLogins,
      todayIosPwaLogins,
      todayLogins,
      dailyActiveSeries,
      miniProgramLoginSeries,
    ] = await Promise.all([
      prisma.user.count({ where: { schoolId } }),
      prisma.user.count({ where: { schoolId, status: "banned" } }),
      prisma.topic.count({ where: { hidden: false, ...topicsOfSchool(schoolId) } }),
      prisma.topic.count({ where: { hidden: true, ...topicsOfSchool(schoolId) } }),
      prisma.reply.count({ where: { hidden: false, ...repliesOfSchool(schoolId) } }),
      prisma.topic.count({
        where: { createdAt: { gte: todayStart, lt: todayEnd }, hidden: false, ...topicsOfSchool(schoolId) },
      }),
      prisma.schoolFeedSource.count({ where: { enabled: true, board: { schoolId } } }),
      prisma.board.count({ where: { schoolId } }),
      prisma.user.count({ where: { schoolId, usedIosClient: true } }),
      prisma.user.count({ where: { schoolId, usedIosNativeClient: true } }),
      prisma.user.count({ where: { schoolId, usedIosPwaClient: true } }),
      prisma.user.count({ where: { schoolId, usedIosClient: true, usedIosNativeClient: false, usedIosPwaClient: false } }),
      prisma.user.count({ where: { schoolId, usedAndroidClient: true } }),
      prisma.user.count({ where: { schoolId, usedHarmonyClient: true } }),
      prisma.user.count({ where: { schoolId, usedDesktopClient: true } }),
      prisma.user.count({ where: { schoolId, usedWechatMiniProgramClient: true } }),
      prisma.adminDailyLogin.count({ where: { dateKey: todayDateKey, client: "desktop", ...userOfSchool } }),
      prisma.adminDailyLogin.count({ where: { dateKey: todayDateKey, client: "ios-native", ...userOfSchool } }),
      prisma.adminDailyLogin.count({ where: { dateKey: todayDateKey, client: "ios-pwa", ...userOfSchool } }),
      prisma.user.count({ where: { schoolId, lastLoginAt: { gte: todayStart, lt: todayEnd } } }),
      listAdminDailyLoginSeries(30, new Date(), schoolId),
      listWechatMiniProgramLoginSeries(30, new Date(), schoolId),
    ]);
    const dailyActiveToday = dailyActiveSeries[dailyActiveSeries.length - 1];
    if (dailyActiveToday) {
      dailyActiveToday.count = Math.max(dailyActiveToday.count, todayLogins);
    }
    ok(res, {
      users,
      banned,
      topics,
      hiddenTopics,
      replies,
      todayTopics,
      feeds,
      boards,
      iosClients,
      iosNativeClients,
      iosPwaClients,
      iosUnclassifiedClients,
      androidClients,
      harmonyClients,
      desktopClients,
      miniProgramClients,
      todayDesktopLogins,
      todayIosNativeLogins,
      todayIosPwaLogins,
      todayMiniProgramLogins: miniProgramLoginSeries[miniProgramLoginSeries.length - 1]?.count ?? 0,
      todayLogins,
      dailyActiveSeries,
      miniProgramLoginSeries,
    });
  } catch (e) { next(e); }
});

// ============ 站点功能开关 ============

adminRouter.get("/site-config", adminOnly, (_req, res) => {
  ok(res, getStoredSiteConfig());
});

// ============ 课表校历 / 调休 ============

const schedulePeriodSchema = z.object({
  id: z.number().int().optional(),
  name: z.string().trim().max(24).optional(),
  start: z.string().trim(),
  end: z.string().trim(),
});

const schedulePeriodsSchema = z.object({ periods: z.array(schedulePeriodSchema).max(30) }).strict();

const scheduleTermPatchSchema = z.object({
  semesterStartMonday: z.string().trim(),
  weekCount: z.number().int(),
  periods: z.array(schedulePeriodSchema).max(30),
  adjustments: z.array(z.object({
    date: z.string().trim(),
    kind: z.enum(["off", "swap"]),
    source: z.string().trim().optional(),
    note: z.string().trim().max(80).optional(),
  })).max(200),
  timezone: z.string().trim().optional(),
  note: z.string().trim().max(500).optional(),
}).strict();

adminRouter.post("/schedule-terms/holiday-preview", schoolAdminOnly, validate(holidayPreviewSchema), async (req, res, next) => {
  try { ok(res, await previewRequestedHolidays(req.body)); }
  catch (error) { next(Errors.badGateway(error instanceof Error ? error.message : "公开节假日获取失败")); }
});

adminRouter.get("/schedule-terms", schoolAdminOnly, async (req, res, next) => {
  try { ok(res, await listScheduleTermConfigs(adminSchoolId(req))); } catch (error) { next(error); }
});

/// 拾间品牌下的各校档案和功能开关。平台管理员管所有学校、能新建学校；其他学校的管理员只管本校。
function adminSchoolView(school: SchoolProfile) {
  return {
    id: school.id,
    name: school.name,
    shortName: school.shortName,
    brandName: school.brandName,
    tagline: school.tagline,
    enabled: school.enabled,
    academicSystem: school.academicSystem,
    ssoLogin: school.ssoLogin,
    /** 默认学校不能关闭（历史数据和访客都归它）。 */
    isDefault: school.id === DEFAULT_SCHOOL_ID,
    modules: getSchoolModuleStates(school.id),
  };
}

adminRouter.get("/schools", schoolAdminOnly, (req, res) => {
  const platform = isPlatformAdmin(req.user);
  const ownSchoolId = adminSchoolId(req);
  ok(res, {
    platformAdmin: platform,
    schools: listSchools().filter((school) => platform || school.id === ownSchoolId).map(adminSchoolView),
  });
});

const schoolInputSchema = z.object({
  id: z.string().trim().max(32).optional(),
  name: z.string().trim().max(40).optional(),
  shortName: z.string().trim().max(12).optional(),
  brandName: z.string().trim().max(20).optional(),
  tagline: z.string().trim().max(40).optional(),
  enabled: z.boolean().optional(),
}).strict();

adminRouter.post("/schools", schoolAdminOnly, validate(schoolInputSchema), async (req, res, next) => {
  try {
    if (!isPlatformAdmin(req.user)) throw Errors.forbidden("只有平台管理员可以新建学校");
    ok(res, adminSchoolView(await createSchool(req.body)));
  } catch (error) { next(error); }
});

adminRouter.patch("/schools/:schoolId", schoolAdminOnly, validate(schoolInputSchema.omit({ id: true })), async (req, res, next) => {
  try {
    const schoolId = String(req.params.schoolId || "");
    ensureCanManageSchool(req.user, schoolId);
    ok(res, adminSchoolView(await updateSchool(schoolId, req.body, { canToggleEnabled: isPlatformAdmin(req.user) })));
  } catch (error) { next(error); }
});

adminRouter.put("/schools/:schoolId/modules", schoolAdminOnly, validate(z.object({ modules: z.record(z.boolean()) }).strict()), async (req, res, next) => {
  try {
    const schoolId = String(req.params.schoolId || "");
    ensureCanManageSchool(req.user, schoolId);
    ok(res, await saveSchoolModuleOverrides(schoolId, req.body.modules));
  } catch (error) { next(error); }
});

/// 管理员所在学校的节次时间，和学期分开读写。
adminRouter.get("/schedule-periods", schoolAdminOnly, async (req, res, next) => {
  try { ok(res, await getSchedulePeriods(undefined, adminSchoolId(req))); } catch (error) { next(error); }
});

adminRouter.put("/schedule-periods", schoolAdminOnly, validate(schedulePeriodsSchema), async (req, res, next) => {
  try {
    ok(res, await saveSchedulePeriods(req.body.periods, adminSchoolId(req)));
  } catch (error) {
    next(Errors.badRequest(error instanceof Error ? error.message : "节次时间无效"));
  }
});

adminRouter.put("/schedule-terms/:semester", schoolAdminOnly, validate(scheduleTermPatchSchema), async (req, res, next) => {
  try {
    ok(res, await saveScheduleTermConfig({ ...req.body, semester: String(req.params.semester || "") }, adminSchoolId(req)));
  } catch (error) {
    next(Errors.badRequest(error instanceof Error ? error.message : "学期校历配置无效"));
  }
});

adminRouter.get("/site-config/prompt-defaults", adminOnly, (_req, res) => {
  ok(res, getSitePromptDefaults());
});

const aiModelCatalogSchema = z.object({
  provider: z.string().trim().max(40).optional(),
  apiUrl: z.string().trim().url().max(240).optional(),
  apiKey: z.string().trim().max(240).optional(),
});

adminRouter.post("/ai-models", adminOnly, validate(aiModelCatalogSchema), async (req, res, next) => {
  try {
    const siteConfig = getSiteConfig();
    const provider = req.body.provider || siteConfig.aiReviewProvider;
    const apiUrl = req.body.apiUrl || siteConfig.aiReviewApiUrl;
    const apiKey = req.body.apiKey ?? siteConfig.aiReviewApiKey;
    ok(res, await fetchAiModelCatalog({ provider, apiUrl, apiKey }));
  } catch (error) {
    const message = error instanceof Error ? error.message : "上游模型列表读取失败";
    next(Errors.badRequest(`上游模型列表读取失败：${message}`));
  }
});

// ============ AI 线路 ============

const aiRoutingServiceSchema = z.object({
  id: z.string().trim().regex(/^[a-z0-9][a-z0-9_-]{0,47}$/i),
  name: z.string().trim().min(1).max(80),
  provider: z.string().trim().min(1).max(40),
  apiUrl: z.string().trim().max(240),
  apiKey: z.string().trim().max(240),
  assistantContextMaxMessages: z.number().int().min(0).max(60).optional(),
  assistantContextMaxCharsPerMessage: z.number().int().min(0).max(4000).optional(),
  disabled: z.boolean().optional(),
});

const aiRoutingEntrySchema = z.object({
  serviceId: z.string().trim().min(1).max(48),
  model: z.string().trim().max(200),
});

const aiRoutingUpdateSchema = z.object({
  services: z.array(aiRoutingServiceSchema).min(1).max(20),
  scenes: z.record(z.object({
    chain: z.array(aiRoutingEntrySchema).min(1).max(9),
    tierModels: z.object({
      low: z.string().trim().min(1).max(200),
      high: z.string().trim().min(1).max(200),
      max: z.string().trim().min(1).max(200),
    }).optional(),
  })),
});

const aiRoutingUpstreamSchema = {
  provider: z.string().trim().max(40),
  apiUrl: z.string().trim().max(240),
  apiKey: z.string().trim().max(240),
};

async function aiRoutingOverview() {
  const state = getAiRoutingState();
  return {
    ...state,
    deepSeekOnlyEnabled: isDeepSeekOnlyEnabled(),
    deepSeekOnlyReady: state.services.some(isConfiguredDeepSeekService),
    traffic: await loadAiServiceTraffic(state.services),
  };
}

adminRouter.get("/ai-routing", adminOnly, async (_req, res, next) => {
  try { ok(res, await aiRoutingOverview()); } catch (error) { next(error); }
});

adminRouter.patch("/ai-routing/deepseek-only", adminOnly, validate(z.object({
  enabled: z.boolean(),
}).strict()), async (req, res, next) => {
  try {
    await setDeepSeekOnlyEnabled(req.body.enabled);
    await invalidateSiteSettingCaches();
    ok(res, { enabled: isDeepSeekOnlyEnabled() });
  } catch (error) {
    next(error);
  }
});

adminRouter.put("/ai-routing", adminOnly, validate(aiRoutingUpdateSchema), async (req, res, next) => {
  try {
    await saveAiRouting(req.body);
    await invalidateSiteSettingCaches();
    ok(res, await aiRoutingOverview());
  } catch (error) {
    next(Errors.badRequest(error instanceof Error ? error.message : "线路保存失败"));
  }
});

/// 停用和恢复单独走一个接口，立即生效，不带上页面里其他还没保存的改动。
adminRouter.post(
  "/ai-routing/services/:id/enabled",
  adminOnly,
  validate(z.object({ enabled: z.boolean() })),
  async (req, res, next) => {
    try {
      await setAiServiceDisabled(String(req.params.id || ""), !req.body.enabled);
      await invalidateSiteSettingCaches();
      ok(res, await aiRoutingOverview());
    } catch (error) {
      next(Errors.badRequest(error instanceof Error ? error.message : "操作失败"));
    }
  },
);

adminRouter.post(
  "/ai-routing/probe",
  adminOnly,
  validate(z.object({
    services: z.array(z.object({ id: z.string().trim().min(1).max(48), ...aiRoutingUpstreamSchema })).max(20),
  })),
  async (req, res, next) => {
    try { ok(res, await Promise.all(req.body.services.map(probeAiService))); } catch (error) { next(error); }
  },
);

adminRouter.post(
  "/ai-routing/test",
  adminOnly,
  validate(z.object({
    routes: z.array(z.object({
      key: z.string().trim().min(1).max(300),
      model: z.string().trim().max(200),
      ...aiRoutingUpstreamSchema,
    })).max(24),
  })),
  async (req, res, next) => {
    try { ok(res, await Promise.all(req.body.routes.map(testAiRoute))); } catch (error) { next(error); }
  },
);

const topNavigationItemSchema = z.object({
  id: z.string().trim().min(1).max(48).regex(/^[a-z0-9][a-z0-9_-]*$/, "标识仅支持小写字母、数字、横线和下划线"),
  label: z.string().trim().min(1).max(12),
  fullLabel: z.string().trim().min(1).max(30),
  to: z.string().trim().min(1).max(500).refine((value) => (
    /^\/(?!\/)/.test(value)
    || /^#[A-Za-z0-9_.:-]+$/.test(value)
    || /^mailto:[^\s]+$/i.test(value)
    || /^https?:\/\/[^\s]+$/i.test(value)
  ), "导航链接仅支持站内路径、http(s)、mailto 或页内锚点"),
  icon: z.enum(["home", "forum", "lost-found", "announcement", "academic", "schedule", "service", "course", "market", "search", "link"]),
  enabled: z.boolean(),
  primary: z.boolean(),
  showInDrawer: z.boolean(),
  audience: z.enum(["all", "guest", "logged-in", "staff"]),
  feature: z.enum(["", "forum", "market", "coursereview", "electric", "sponsor"]),
  requireForumAccess: z.boolean(),
  openInNewTab: z.boolean(),
});
const topNavigationSchema = z.object({
  items: z.array(topNavigationItemSchema).max(30),
}).superRefine((value, ctx) => {
  const seen = new Set<string>();
  for (const [index, item] of value.items.entries()) {
    if (seen.has(item.id)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["items", index, "id"], message: "导航标识不能重复" });
    seen.add(item.id);
  }
});

adminRouter.get("/top-navigation", adminOnly, (_req, res) => {
  ok(res, { items: getTopNavigation(), defaults: getDefaultTopNavigation() });
});

adminRouter.patch("/top-navigation", adminOnly, validate(topNavigationSchema), async (req, res, next) => {
  try {
    const items = await setTopNavigation(req.body.items);
    await invalidateSiteSettingCaches();
    ok(res, { items, defaults: getDefaultTopNavigation() });
  } catch (e: any) {
    if (String(e?.message || "").startsWith("导航链接仅支持")) {
      next(Errors.badRequest(e.message));
      return;
    }
    next(e);
  }
});

adminRouter.post("/top-navigation/reset", adminOnly, async (_req, res, next) => {
  try {
    const items = await setTopNavigation(getDefaultTopNavigation());
    await invalidateSiteSettingCaches();
    ok(res, { items, defaults: getDefaultTopNavigation() });
  } catch (e) { next(e); }
});

adminRouter.get("/media-storage", adminOnly, async (_req, res, next) => {
  try {
    ok(res, await getMediaStorageAdminConfig());
  } catch (e) { next(e); }
});

adminRouter.get("/filestore-settings", adminOnly, async (_req, res, next) => {
  try {
    ok(res, await getFilestoreStorageAdminConfig());
  } catch (e) { next(e); }
});

const filestoreSettingsPatchSchema = z.object({
  enabled: z.boolean().optional(),
  minSizeMb: z.number().min(0).max(10240).optional(),
});

adminRouter.patch("/filestore-settings", adminOnly, validate(filestoreSettingsPatchSchema), async (req, res, next) => {
  try {
    ok(res, await updateFilestoreStorageAdminConfig(req.body));
  } catch (e: any) {
    if (e?.message === "请先在媒体存储页完成世纪互联授权并选择文档库") {
      next(Errors.badRequest(e.message));
      return;
    }
    next(e);
  }
});

const mediaStoragePatchSchema = z.object({
  mediaStorageProvider: z.enum(["local", "onedrive-cn", "cos", "oss"]).optional(),
  mediaStorageImageProvider: z.enum(["local", "onedrive-cn", "cos", "oss"]).optional(),
  mediaStorageVideoProvider: z.enum(["local", "onedrive-cn", "cos", "oss"]).optional(),
  mediaStorageRemotePrefixes: z.union([z.string().trim().max(200), z.array(z.string().trim().min(1).max(80)).max(10)]).optional(),
  oneDriveChinaClientId: z.string().trim().max(120).optional(),
  oneDriveChinaClientSecret: z.string().trim().max(240).optional(),
  clearOneDriveChinaClientSecret: z.boolean().optional(),
  oneDriveChinaSharepointUrl: z.string().trim().max(500).optional(),
  oneDriveChinaRootPath: z.string().trim().max(240).optional(),
  tencentCosSecretId: z.string().trim().max(160).optional(),
  tencentCosSecretKey: z.string().trim().max(240).optional(),
  clearTencentCosSecretKey: z.boolean().optional(),
  tencentCosBucket: z.string().trim().max(100).optional(),
  tencentCosRegion: z.string().trim().max(80).optional(),
  tencentCosRootPath: z.string().trim().max(240).optional(),
  tencentCosPublicBaseUrl: z.string().trim().max(500).optional(),
  aliyunOssAccessKeyId: z.string().trim().max(160).optional(),
  aliyunOssAccessKeySecret: z.string().trim().max(240).optional(),
  clearAliyunOssAccessKeySecret: z.boolean().optional(),
  aliyunOssBucket: z.string().trim().max(100).optional(),
  aliyunOssRegion: z.string().trim().max(80).optional(),
  aliyunOssRootPath: z.string().trim().max(240).optional(),
  aliyunOssPublicBaseUrl: z.string().trim().max(500).optional(),
});

adminRouter.patch("/media-storage", adminOnly, validate(mediaStoragePatchSchema), async (req, res, next) => {
  try {
    ok(res, await updateMediaStorageAdminConfig(req.body));
  } catch (e: any) {
    if (
      e?.message === "SharePoint 地址格式不正确" ||
      e?.message === "SharePoint 地址仅支持 http 或 https"
    ) {
      next(Errors.badRequest(e.message));
      return;
    }
    next(e);
  }
});

adminRouter.post("/media-storage/onedrive-cn/authorize", adminOnly, async (req, res, next) => {
  try {
    ok(res, await buildOneDriveChinaAuthorization({
      requestOrigin: requestOrigin(req),
      adminUserId: req.user!.userId,
    }));
  } catch (e: any) {
    if (
      e?.message === "请先填写 Azure 应用 ID" ||
      e?.message === "请先填写 Azure 应用密钥" ||
      e?.message === "请先填写 SharePoint 站点地址" ||
      e?.message === "当前请求缺少可用站点域名，无法生成回调地址"
    ) {
      next(Errors.badRequest(e.message));
      return;
    }
    next(e);
  }
});

adminRouter.get("/cloud-usage", adminOnly, async (req, res, next) => {
  try {
    const rawRange = String(req.query.range || "today");
    const range: CloudUsageRange = rawRange === "7d" || rawRange === "30d" ? rawRange : "today";
    const forceRefresh = req.query.refresh === "1" || req.query.refresh === "true";
    ok(res, await getCloudUsageSummary(range, forceRefresh));
  } catch (e) {
    next(e);
  }
});

adminRouter.get("/ios-clients", adminOnly, async (req, res, next) => {
  try {
    ok(res, await getIosClientStats(parseIosClientStatsRange(req.query.range)));
  } catch (e) {
    next(e);
  }
});

adminRouter.get("/ios-clients/diagnostics/:id", adminOnly, async (req, res, next) => {
  try {
    const row = await getIosClientDiagnostic(String(req.params.id));
    if (!row) return next(Errors.notFound("诊断记录不存在"));
    ok(res, row);
  } catch (e) {
    next(e);
  }
});

adminRouter.get("/android-clients", adminOnly, async (req, res, next) => {
  try {
    ok(res, await getAndroidClientStats(parseIosClientStatsRange(req.query.range)));
  } catch (e) {
    next(e);
  }
});

adminRouter.get("/harmony-clients", adminOnly, async (req, res, next) => {
  try {
    ok(res, await getHarmonyClientStats(parseIosClientStatsRange(req.query.range)));
  } catch (e) {
    next(e);
  }
});

adminRouter.get("/android-clients/diagnostics/:id", adminOnly, async (req, res, next) => {
  try {
    const row = await getAndroidClientDiagnostic(String(req.params.id));
    if (!row) return next(Errors.notFound("诊断记录不存在"));
    ok(res, row);
  } catch (e) {
    next(e);
  }
});

adminRouter.get("/desktop-install-reports", adminOnly, async (req, res, next) => {
  try {
    ok(res, await getDesktopInstallReports(parseDesktopInstallReportRange(req.query.range)));
  } catch (e) {
    next(e);
  }
});

adminRouter.get("/media-storage/web-static", adminOnly, async (_req, res, next) => {
  try {
    ok(res, await getWebStaticSwitchStatus());
  } catch (e) { next(e); }
});

const webStaticSwitchSchema = z.object({
  provider: z.enum(["cos", "oss"]),
});

adminRouter.post("/media-storage/web-static/switch", adminOnly, validate(webStaticSwitchSchema), async (req, res, next) => {
  try {
    ok(res, await switchWebStaticProvider(req.body.provider));
  } catch (e) {
    if (e instanceof WebStaticProviderNotReadyError) {
      next(Errors.badRequest(e.message));
      return;
    }
    next(e);
  }
});

adminRouter.post("/media-storage/cos/validate", adminOnly, async (_req, res, next) => {
  try {
    const result = await validateTencentCosConfiguration();
    ok(res, {
      ...result,
      message: `已连接腾讯云 COS：${result.bucket}（${result.region}）`,
    });
  } catch (e: any) {
    const message = String(e?.message || "腾讯云 COS 校验失败").slice(0, 500);
    if (
      message.includes("尚未配置")
      || message.includes("Access Denied")
      || message.includes("AccessDenied")
      || message.includes("InvalidAccessKeyId")
      || message.includes("SignatureDoesNotMatch")
      || message.includes("NoSuchBucket")
    ) {
      next(Errors.badRequest(message));
      return;
    }
    next(e);
  }
});

adminRouter.post("/media-storage/oss/validate", adminOnly, async (_req, res, next) => {
  try {
    const result = await validateAliyunOssConfiguration();
    ok(res, {
      ...result,
      message: `已连接阿里云 OSS：${result.bucket}（${result.region}）`,
    });
  } catch (e: any) {
    const message = String(e?.message || "阿里云 OSS 校验失败").slice(0, 500);
    if (
      message.includes("尚未配置")
      || message.includes("AccessDenied")
      || message.includes("InvalidAccessKeyId")
      || message.includes("SignatureDoesNotMatch")
      || message.includes("NoSuchBucket")
    ) {
      next(Errors.badRequest(message));
      return;
    }
    next(e);
  }
});

adminRouter.post("/media-storage/onedrive-cn/validate-client", adminOnly, async (_req, res, next) => {
  try {
    ok(res, await validateOneDriveChinaClientCredentials());
  } catch (e: any) {
    if (
      e?.message === "请先填写 Azure 应用 ID" ||
      e?.message === "请先填写 Azure 应用密钥" ||
      String(e?.message || "").startsWith("Azure 应用密钥校验失败：")
    ) {
      next(Errors.badRequest(e.message));
      return;
    }
    next(e);
  }
});

adminRouter.get("/media-storage/onedrive-cn/drives", adminOnly, async (_req, res, next) => {
  try {
    ok(res, await listOneDriveChinaDriveOptions());
  } catch (e: any) {
    if (
      e?.message === "请先填写 SharePoint 站点地址" ||
      e?.message === "请先在后台点击登录授权" ||
      e?.message === "世纪互联 OneDrive / SharePoint 尚未完成授权"
    ) {
      next(Errors.badRequest(e.message));
      return;
    }
    next(e);
  }
});

const mediaStorageDriveSchema = z.object({
  driveId: z.string().trim().min(1).max(160),
});

adminRouter.patch("/media-storage/onedrive-cn/drive", adminOnly, validate(mediaStorageDriveSchema), async (req, res, next) => {
  try {
    ok(res, await saveOneDriveChinaDriveSelection(req.body.driveId));
  } catch (e: any) {
    if (e?.message === "所选文档库不存在") {
      next(Errors.badRequest(e.message));
      return;
    }
    next(e);
  }
});

adminRouter.delete("/media-storage/onedrive-cn/authorization", adminOnly, async (_req, res, next) => {
  try {
    await disconnectOneDriveChinaAuthorization();
    ok(res, { ok: true });
  } catch (e) { next(e); }
});

adminRouter.get("/media-storage/files", adminOnly, async (_req, res, next) => {
  try {
    ok(res, await listMediaStorageAdminInventory());
  } catch (e) { next(e); }
});

const mediaStorageMigrationSchema = z.object({
  limit: z.number().int().min(1).max(100).optional(),
  excludePaths: z.array(z.string().trim().min(1).max(800)).max(5000).optional(),
});

adminRouter.post("/media-storage/migrate", adminOnly, validate(mediaStorageMigrationSchema), async (req, res, next) => {
  try {
    const excludedAvatarUserIds = (req.body.excludePaths || [])
      .map((value: string) => /^avatars\/user-(\d+)$/u.exec(value)?.[1])
      .filter(Boolean)
      .map(Number);
    const avatarResult = await migrateLegacyDataAvatars({ limit: req.body.limit, excludeUserIds: excludedAvatarUserIds });
    const mediaResult = await migrateLocalMediaAssetsToRemote(req.body);
    ok(res, {
      ...mediaResult,
      eligible: mediaResult.eligible + avatarResult.eligible,
      processed: mediaResult.processed + avatarResult.processed,
      remaining: mediaResult.remaining + avatarResult.remaining,
      migrated: mediaResult.migrated + avatarResult.migrated,
      failed: mediaResult.failed + avatarResult.failed,
      list: [
        ...mediaResult.list,
        ...avatarResult.list.map((item) => ({
          relativePath: `avatars/user-${item.userId}`,
          status: item.status,
          message: item.message,
        })),
      ],
      avatarMigration: avatarResult,
    });
  } catch (e: any) {
    if (
      e?.message === "请先将媒体存储后端切换为世纪互联 OneDrive / SharePoint"
      || e?.message === "请先至少将图片或视频中的一种媒体后端切换为世纪互联 OneDrive / SharePoint"
      || e?.message === "世纪互联 OneDrive / SharePoint 尚未完成授权或未选择文档库"
      || e?.message === "请先在后台点击登录授权"
    ) {
      next(Errors.badRequest(e.message));
      return;
    }
    next(e);
  }
});

adminRouter.post("/media-storage/cleanup-local", adminOnly, async (_req, res, next) => {
  try {
    ok(res, await cleanupMigratedLocalMediaAssets());
  } catch (e: any) {
    if (
      e?.message === "请先将媒体存储后端切换为世纪互联 OneDrive / SharePoint"
      || e?.message === "请先至少将图片或视频中的一种媒体后端切换为世纪互联 OneDrive / SharePoint"
      || e?.message === "世纪互联 OneDrive / SharePoint 尚未完成授权或未选择文档库"
      || e?.message === "请先在后台点击登录授权"
    ) {
      next(Errors.badRequest(e.message));
      return;
    }
    next(e);
  }
});

const siteConfigPatchSchema = z.object({
  siteOrigin: z.string().trim().max(240).optional(),
  siteFilingNumber: z.string().trim().max(120).optional(),
  assistantModel: z.string().trim().min(1).max(80).optional(),
  learningAssistantModel: z.string().trim().min(1).max(80).optional(),
  learningAssistantTiers: z.object({
    low: z.object({ model: z.string().trim().min(1).max(200), reasoningEffort: z.enum(["low", "medium", "high", "xhigh", "max"]), pointMultiplier: z.number().min(0.1).max(20), freeInUnlimited: z.boolean() }),
    high: z.object({ model: z.string().trim().min(1).max(200), reasoningEffort: z.enum(["low", "medium", "high", "xhigh", "max"]), pointMultiplier: z.number().min(0.1).max(20), freeInUnlimited: z.boolean() }),
    max: z.object({ model: z.string().trim().min(1).max(200), reasoningEffort: z.enum(["low", "medium", "high", "xhigh", "max"]), pointMultiplier: z.number().min(0.1).max(20), freeInUnlimited: z.boolean() }),
  }).optional(),
  learningPlatforms: z.object({
    chaoxing: z.boolean(),
    zhihuishu: z.boolean(),
    icve: z.boolean(),
    zjy: z.boolean(),
    icourse: z.boolean(),
    yuketang: z.boolean(),
    weban: z.boolean(),
  }).optional(),
  learningAssistantAccessMode: z.enum(["guest-unlimited", "account-quota"]).optional(),
  aiServices: z.array(z.object({
    id: z.string().trim().regex(/^[a-z0-9][a-z0-9_-]{0,47}$/i),
    name: z.string().trim().min(1).max(80),
    provider: z.string().trim().min(1).max(40),
    apiUrl: z.string().trim().max(240),
    apiKey: z.string().trim().max(240),
    assistantContextMaxMessages: z.number().int().min(0).max(60).optional(),
    assistantContextMaxCharsPerMessage: z.number().int().min(0).max(4000).optional(),
    disabled: z.boolean().optional(),
  })).max(20).optional(),
  aiServiceFallbacks: z.record(z.array(z.union([
    z.string().trim().max(48),
    z.object({
      serviceId: z.string().trim().max(48),
      model: z.string().trim().max(200).optional(),
    }).strict(),
  ])).max(8)).optional(),
  assistantServiceId: z.string().trim().max(48).optional(),
  learningAssistantServiceId: z.string().trim().max(48).optional(),
  smartPostServiceId: z.string().trim().max(48).optional(),
  songReviewEnabled: z.boolean().optional(),
  songReviewServiceId: z.string().trim().max(48).optional(),
  songReviewModel: z.string().trim().min(1).max(80).optional(),
  songReviewFallbackModels: z.string().trim().max(400).optional(),
  songReviewRules: z.string().trim().min(1).max(6000).optional(),
  smartPostEnabled: z.boolean().optional(),
  smartPostModel: z.string().trim().min(1).max(200).optional(),
  smartPostFallbackModels: z.string().trim().max(400).optional(),
  smartPostTokensPerQuota: z.number().int().min(256).max(100000).optional(),
  forumAiAnswerEnabled: z.boolean().optional(),
  forumAiAnswerMinConfidence: z.number().int().min(50).max(100).optional(),
  aiReviewServiceId: z.string().trim().max(48).optional(),
  aiReviewEnabled: z.boolean().optional(),
  aiReviewProvider: z.string().trim().max(40).optional(),
  aiReviewApiUrl: z.string().trim().max(240).optional(),
  aiReviewModel: z.string().trim().max(80).optional(),
  aiReviewFallbackModels: z.string().trim().max(400).optional(),
  aiReviewApiKey: z.string().trim().max(240).optional(),
  imageReviewServiceId: z.string().trim().max(48).optional(),
  imageReviewProvider: z.string().trim().max(40).optional(),
  imageReviewEnabled: z.boolean().optional(),
  imageReviewApiUrl: z.string().trim().max(240).optional(),
  imageReviewModel: z.string().trim().max(80).optional(),
  imageReviewFallbackModels: z.string().trim().max(400).optional(),
  imageReviewApiKey: z.string().trim().max(240).optional(),
  imageReviewSystemPrompt: z.string().max(8000).optional(),
  imageReviewUserPrompt: z.string().max(12000).optional(),
  imageReviewConcurrency: z.number().int().min(1).max(8).optional(),
  imageReviewRequestGroupSize: z.number().int().min(1).max(6).optional(),
  videoReviewServiceId: z.string().trim().max(48).optional(),
  videoReviewProvider: z.string().trim().max(40).optional(),
  videoReviewEnabled: z.boolean().optional(),
  videoReviewApiUrl: z.string().trim().max(240).optional(),
  videoReviewModel: z.string().trim().max(80).optional(),
  videoReviewFallbackModels: z.string().trim().max(400).optional(),
  videoReviewApiKey: z.string().trim().max(240).optional(),
  videoReviewSystemPrompt: z.string().max(8000).optional(),
  videoReviewUserPrompt: z.string().max(12000).optional(),
  videoReviewConcurrency: z.number().int().min(1).max(2).optional(),
  aiReviewThreshold: z.number().int().min(0).max(100).optional(),
  imageReviewThreshold: z.number().int().min(0).max(100).optional(),
  videoReviewThreshold: z.number().int().min(0).max(100).optional(),
  aiReviewAutoPassScore: z.number().int().min(0).max(100).optional(),
  aiReviewBlockScore: z.number().int().min(0).max(100).optional(),
  imageReviewAutoPassScore: z.number().int().min(0).max(100).optional(),
  imageReviewBlockScore: z.number().int().min(0).max(100).optional(),
  videoReviewAutoPassScore: z.number().int().min(0).max(100).optional(),
  videoReviewBlockScore: z.number().int().min(0).max(100).optional(),
  aiEditSimilarityThreshold: z.number().min(0).max(1).optional(),
  aiTopicReviewSystemPrompt: z.string().max(8000).optional(),
  aiTopicReviewUserPrompt: z.string().max(12000).optional(),
  aiReplyReviewSystemPrompt: z.string().max(8000).optional(),
  aiReplyReviewUserPrompt: z.string().max(12000).optional(),
  aiEditSimilaritySystemPrompt: z.string().max(8000).optional(),
  aiEditSimilarityUserPrompt: z.string().max(12000).optional(),
  anonymousMinReputation: z.number().int().min(0).max(9999).optional(),
  accountAgeDaysPerStep: z.number().int().min(1).max(3650).optional(),
  accountAgePointsPerStep: z.number().int().min(0).max(999).optional(),
  accountAgePointsCap: z.number().int().min(0).max(9999).optional(),
  postPointsPerTopic: z.number().int().min(0).max(999).optional(),
  postPointsCap: z.number().int().min(0).max(9999).optional(),
  replyPointsPerReply: z.number().int().min(0).max(999).optional(),
  replyPointsCap: z.number().int().min(0).max(9999).optional(),
  forumEnabledBonus: z.number().int().min(0).max(9999).optional(),
  anonymousTiers: anonymousTiersPatchSchema.optional(),
  reputationLevels: z.array(z.object({
    level: z.number().int().min(1).max(5),
    name: z.string().trim().min(1).max(20),
    minReputation: z.number().int().min(0).max(9999),
  })).length(5).optional(),
  assistantDailyQuotas: z.array(z.object({
    level: z.number().int().min(0).max(5),
    quota: z.number().int().min(0).max(9999),
  })).length(6).optional(),
});

adminRouter.patch("/site-config", adminOnly, validate(siteConfigPatchSchema), async (req, res, next) => {
  try {
    if (
      req.body.aiServices !== undefined ||
      req.body.aiServiceFallbacks !== undefined ||
      req.body.assistantServiceId !== undefined ||
      req.body.learningAssistantServiceId !== undefined ||
      req.body.smartPostServiceId !== undefined ||
      req.body.songReviewEnabled !== undefined ||
      req.body.songReviewServiceId !== undefined ||
      req.body.songReviewModel !== undefined ||
      req.body.songReviewFallbackModels !== undefined ||
      req.body.songReviewRules !== undefined ||
      req.body.smartPostEnabled !== undefined ||
      req.body.smartPostModel !== undefined ||
      req.body.smartPostFallbackModels !== undefined ||
      req.body.smartPostTokensPerQuota !== undefined ||
      req.body.forumAiAnswerEnabled !== undefined ||
      req.body.forumAiAnswerMinConfidence !== undefined ||
      req.body.aiReviewServiceId !== undefined ||
      req.body.aiReviewEnabled !== undefined ||
      req.body.aiReviewProvider !== undefined ||
      req.body.aiReviewApiUrl !== undefined ||
      req.body.aiReviewModel !== undefined ||
      req.body.aiReviewFallbackModels !== undefined ||
      req.body.aiReviewApiKey !== undefined ||
      req.body.imageReviewServiceId !== undefined ||
      req.body.imageReviewProvider !== undefined ||
      req.body.imageReviewEnabled !== undefined ||
      req.body.imageReviewApiUrl !== undefined ||
      req.body.imageReviewModel !== undefined ||
      req.body.imageReviewFallbackModels !== undefined ||
      req.body.imageReviewApiKey !== undefined ||
      req.body.imageReviewSystemPrompt !== undefined ||
      req.body.imageReviewUserPrompt !== undefined ||
      req.body.imageReviewConcurrency !== undefined ||
      req.body.imageReviewRequestGroupSize !== undefined ||
      req.body.videoReviewServiceId !== undefined ||
      req.body.videoReviewProvider !== undefined ||
      req.body.videoReviewEnabled !== undefined ||
      req.body.videoReviewApiUrl !== undefined ||
      req.body.videoReviewModel !== undefined ||
      req.body.videoReviewFallbackModels !== undefined ||
      req.body.videoReviewApiKey !== undefined ||
      req.body.videoReviewSystemPrompt !== undefined ||
      req.body.videoReviewUserPrompt !== undefined ||
      req.body.videoReviewConcurrency !== undefined ||
      req.body.aiReviewThreshold !== undefined ||
      req.body.imageReviewThreshold !== undefined ||
      req.body.videoReviewThreshold !== undefined ||
      req.body.aiReviewAutoPassScore !== undefined ||
      req.body.aiReviewBlockScore !== undefined ||
      req.body.imageReviewAutoPassScore !== undefined ||
      req.body.imageReviewBlockScore !== undefined ||
      req.body.videoReviewAutoPassScore !== undefined ||
      req.body.videoReviewBlockScore !== undefined ||
      req.body.aiEditSimilarityThreshold !== undefined ||
      req.body.aiTopicReviewSystemPrompt !== undefined ||
      req.body.aiTopicReviewUserPrompt !== undefined ||
      req.body.aiReplyReviewSystemPrompt !== undefined ||
      req.body.aiReplyReviewUserPrompt !== undefined ||
      req.body.aiEditSimilaritySystemPrompt !== undefined ||
      req.body.aiEditSimilarityUserPrompt !== undefined
    ) {
      await setAiReviewConfig(req.body);
    }
    if (
      req.body.anonymousMinReputation !== undefined ||
      req.body.accountAgeDaysPerStep !== undefined ||
      req.body.accountAgePointsPerStep !== undefined ||
      req.body.accountAgePointsCap !== undefined ||
      req.body.postPointsPerTopic !== undefined ||
      req.body.postPointsCap !== undefined ||
      req.body.replyPointsPerReply !== undefined ||
      req.body.replyPointsCap !== undefined ||
      req.body.forumEnabledBonus !== undefined ||
      req.body.anonymousTiers !== undefined ||
      req.body.reputationLevels !== undefined ||
      req.body.assistantDailyQuotas !== undefined
    ) {
      await setCommunityTrustConfig(req.body);
    }
    if (req.body.assistantModel !== undefined) {
      await setCampusAssistantModel(req.body.assistantModel);
    }
    if (req.body.learningAssistantModel !== undefined) {
      await setLearningAssistantModel(req.body.learningAssistantModel);
    }
    if (req.body.learningAssistantTiers !== undefined) {
      await setLearningAssistantTiers(req.body.learningAssistantTiers);
    }
    if (req.body.learningAssistantAccessMode !== undefined) {
      await setLearningAssistantAccessMode(req.body.learningAssistantAccessMode);
    }
    if (req.body.learningPlatforms !== undefined) {
      await setLearningPlatformAvailability(req.body.learningPlatforms);
    }
    if (req.body.siteOrigin !== undefined) {
      await setSiteOrigin(req.body.siteOrigin ?? "");
    }
    if (req.body.siteFilingNumber !== undefined) {
      await setSiteFilingNumber(req.body.siteFilingNumber ?? "");
    }
    const config = getStoredSiteConfig();
    await invalidateSiteSettingCaches();
    ok(res, config);
  } catch (e: any) {
    if (
      e?.message === "网站域名格式不正确" ||
      e?.message === "网站域名仅支持 http 或 https"
    ) {
      next(Errors.badRequest(e.message));
      return;
    }
    next(e);
  }
});

adminRouter.post("/campus-assistant/quota/reset-today", adminOnly, async (_req, res, next) => {
  try {
    ok(res, await resetCampusAssistantDailyUsage());
  } catch (e) {
    next(e);
  }
});

adminRouter.get("/campus-assistant/points/users", adminOnly, async (req, res, next) => {
  try {
    const q = String(req.query.q ?? "").trim();
    const size = Math.min(100, Math.max(10, Number(req.query.size ?? 30)));
    // 积分是账户层面的，但列表按后台当前学校的账号来。
    const schoolId = adminSchoolId(req);
    const where = q
      ? {
          schoolId,
          OR: [
            { username: { contains: q, mode: "insensitive" as const } },
            { nickname: { contains: q, mode: "insensitive" as const } },
            { email: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : { schoolId };
    const list = await prisma.user.findMany({
      where,
      orderBy: q ? [{ id: "desc" }] : [{ assistantPoints: "desc" }, { id: "desc" }],
      take: size,
      select: {
        id: true,
        username: true,
        nickname: true,
        avatar: true,
        assistantPoints: true,
      },
    });
    ok(res, list);
  } catch (e) {
    next(e);
  }
});

// 学习通题库：同题缓存的 AI 答案、申诉改正记录，可手工改正或删除
const learningAnswerBankId = (value: unknown) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw Errors.badRequest("题目编号无效");
  return id;
};

adminRouter.get("/learning-answer-bank/overview", adminOnly, async (_req, res, next) => {
  try {
    ok(res, await getLearningAnswerBankOverview());
  } catch (e) { next(e); }
});

adminRouter.get("/learning-answer-bank", adminOnly, async (req, res, next) => {
  try {
    ok(res, await listLearningAnswerBank(learningAnswerBankQuerySchema.parse(req.query)));
  } catch (e) { next(e); }
});

adminRouter.post("/learning-answer-bank/backfill-text", adminOnly, async (_req, res, next) => {
  try {
    ok(res, await backfillLearningQuestionText());
  } catch (e) { next(e); }
});

adminRouter.get("/learning-answer-bank/:id/appeals", adminOnly, async (req, res, next) => {
  try {
    ok(res, await listLearningAnswerAppeals(learningAnswerBankId(req.params.id)));
  } catch (e) { next(e); }
});

adminRouter.put("/learning-answer-bank/:id", adminOnly, async (req, res, next) => {
  try {
    ok(res, await updateLearningAnswerBankEntry(learningAnswerBankId(req.params.id), learningAnswerBankUpdateSchema.parse(req.body)));
  } catch (e) { next(e); }
});

adminRouter.delete("/learning-answer-bank/:id", adminOnly, async (req, res, next) => {
  try {
    await deleteLearningAnswerBankEntry(learningAnswerBankId(req.params.id));
    ok(res, { deleted: true });
  } catch (e) { next(e); }
});

adminRouter.get("/campus-assistant/points/ledger", adminOnly, async (req, res, next) => {
  try {
    const q = String(req.query.q ?? "").trim();
    const source = String(req.query.source ?? "").trim();
    const direction = String(req.query.direction ?? "").trim();
    const from = String(req.query.from ?? "").trim();
    const to = String(req.query.to ?? "").trim();
    const rawPage = Number(req.query.page ?? 1);
    const rawSize = Number(req.query.size ?? 20);
    const page = Number.isFinite(rawPage) ? Math.max(1, Math.floor(rawPage)) : 1;
    const size = Number.isFinite(rawSize) ? Math.min(100, Math.max(10, Math.floor(rawSize))) : 20;
    const sources = new Set(["admin_grant", "sponsor_reward", "question_bounty_reward", "answer_appeal_refund", "ai_usage", "ai_refund"]);
    const directions = new Set(["income", "expense"]);

    if (q.length > 100) throw Errors.badRequest("搜索内容不能超过 100 个字符");
    if (source && !sources.has(source)) throw Errors.badRequest("流水来源不合法");
    if (direction && !directions.has(direction)) throw Errors.badRequest("收支类型不合法");
    if ((from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) || (to && !/^\d{4}-\d{2}-\d{2}$/.test(to))) {
      throw Errors.badRequest("日期格式不合法");
    }

    const fromDate = from ? new Date(`${from}T00:00:00.000+08:00`) : undefined;
    const toDate = to ? new Date(`${to}T23:59:59.999+08:00`) : undefined;
    if (
      (fromDate && Number.isNaN(fromDate.getTime()))
      || (toDate && Number.isNaN(toDate.getTime()))
      || (fromDate && toDate && fromDate > toDate)
    ) {
      throw Errors.badRequest("日期范围不合法");
    }
    const dateRange: Prisma.DateTimeFilter = {};
    if (fromDate) dateRange.gte = fromDate;
    if (toDate) dateRange.lte = toDate;

    // 流水按后台当前学校的账号来。
    const filters: Prisma.CampusAssistantPointLedgerWhereInput[] = [{ user: { schoolId: adminSchoolId(req) } }];
    if (source) filters.push({ source });
    if (direction === "income") filters.push({ delta: { gt: 0 } });
    if (direction === "expense") filters.push({ delta: { lt: 0 } });
    if (dateRange.gte || dateRange.lte) filters.push({ createdAt: dateRange });
    if (q) {
      filters.push({
        OR: [
          { reason: { contains: q, mode: "insensitive" } },
          { referenceId: { contains: q, mode: "insensitive" } },
          {
            user: {
              is: {
                OR: [
                  { username: { contains: q, mode: "insensitive" } },
                  { nickname: { contains: q, mode: "insensitive" } },
                  { email: { contains: q, mode: "insensitive" } },
                ],
              },
            },
          },
          {
            operator: {
              is: {
                OR: [
                  { username: { contains: q, mode: "insensitive" } },
                  { nickname: { contains: q, mode: "insensitive" } },
                ],
              },
            },
          },
        ],
      });
    }

    const where: Prisma.CampusAssistantPointLedgerWhereInput = filters.length ? { AND: filters } : {};
    const incomeWhere: Prisma.CampusAssistantPointLedgerWhereInput = {
      AND: [...filters, { delta: { gt: 0 } }],
    };
    const expenseWhere: Prisma.CampusAssistantPointLedgerWhereInput = {
      AND: [...filters, { delta: { lt: 0 } }],
    };
    const [total, list, incomeAggregate, expenseAggregate] = await Promise.all([
      prisma.campusAssistantPointLedger.count({ where }),
      prisma.campusAssistantPointLedger.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * size,
        take: size,
        include: {
          user: { select: { id: true, username: true, nickname: true, avatar: true } },
          operator: { select: { id: true, username: true, nickname: true } },
        },
      }),
      prisma.campusAssistantPointLedger.aggregate({
        where: incomeWhere,
        _sum: { delta: true },
      }),
      prisma.campusAssistantPointLedger.aggregate({
        where: expenseWhere,
        _sum: { delta: true },
      }),
    ]);
    const income = incomeAggregate._sum.delta ?? 0;
    const expense = Math.abs(expenseAggregate._sum.delta ?? 0);

    ok(res, {
      page,
      size,
      total,
      list,
      summary: {
        transactions: total,
        income,
        expense,
        net: income - expense,
      },
    });
  } catch (e) {
    next(e);
  }
});

adminRouter.get("/campus-assistant/points/overview", adminOnly, async (_req, res, next) => {
  try {
    const [balance, eligibleUserCount, transactionCount, recent] = await Promise.all([
      prisma.user.aggregate({
        where: { assistantPoints: { gt: 0 } },
        _sum: { assistantPoints: true },
        _count: { assistantPoints: true },
      }),
      prisma.user.count({
        where: {
          role: { not: "bot" },
          status: { not: "banned" },
        },
      }),
      prisma.campusAssistantPointLedger.count(),
      prisma.campusAssistantPointLedger.findMany({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 50,
        include: {
          user: { select: { id: true, username: true, nickname: true, avatar: true } },
          operator: { select: { id: true, username: true, nickname: true } },
        },
      }),
    ]);
    ok(res, {
      totalPoints: balance._sum.assistantPoints ?? 0,
      holderCount: balance._count.assistantPoints,
      eligibleUserCount,
      transactionCount,
      recent,
    });
  } catch (e) {
    next(e);
  }
});

const assistantPointGrantSchema = z.object({
  allUsers: z.boolean().optional().default(false),
  userIds: z.array(z.number().int().positive()).max(200).optional().default([]),
  points: z.number().int().min(1).max(1000000),
  reason: z.string().trim().min(1).max(80),
}).refine((input) => input.allUsers || input.userIds.length > 0, {
  message: "请选择接收用户",
  path: ["userIds"],
});

adminRouter.post(
  "/campus-assistant/points/grant",
  adminOnly,
  validate(assistantPointGrantSchema),
  async (req, res, next) => {
    try {
      const recipients = await grantAssistantPointsBatch({
        userIds: req.body.userIds,
        allUsers: req.body.allUsers,
        points: req.body.points,
        reason: req.body.reason,
        operatorId: req.user!.userId,
      });
      await prisma.notification.createMany({
        data: recipients.map((user) => ({
          userId: user.id,
          category: "system",
          level: "normal",
          title: "AI 点数已到账",
          content: `你获得了 ${req.body.points} 个 AI 点数：${req.body.reason}`,
          link: "/search",
          source: "拾间 AI",
          payload: JSON.stringify({
            type: "assistant-points-grant",
            points: req.body.points,
            reason: req.body.reason,
          }),
        })),
      }).catch(() => {});
      ok(res, {
        points: req.body.points,
        recipientCount: recipients.length,
      });
    } catch (e: any) {
      if (e?.message === "POINT_USERS_NOT_FOUND") {
        next(Errors.notFound("部分用户不存在，请刷新后重试"));
        return;
      }
      next(e);
    }
  },
);

adminRouter.post("/campus-assistant/points/backfill-sponsors", adminOnly, async (_req, res, next) => {
  try {
    const sponsorConfig = await getSponsorConfig();
    if (sponsorConfig.assistantPointsPerYuan <= 0) {
      throw Errors.badRequest("请先设置并保存大于 0 的赞助点数比例");
    }
    const result = await backfillSponsorAssistantPoints(sponsorConfig.assistantPointsPerYuan);
    if (result.userAwards.length) {
      await prisma.notification.createMany({
        data: result.userAwards.map((award) => ({
          userId: award.userId,
          category: "system",
          level: "normal",
          title: "历史赞助点数已补发",
          content: `已按当前赞助规则为你的 ${award.orderCount} 笔历史赞助补发 ${award.points} 个 AI 点数。`,
          link: "/search",
          source: "赞助",
          payload: JSON.stringify({
            type: "sponsor-points-backfill",
            points: award.points,
            orderCount: award.orderCount,
          }),
        })),
      }).catch(() => {});
    }
    ok(res, {
      orderCount: result.orderCount,
      userCount: result.userCount,
      totalPoints: result.totalPoints,
    });
  } catch (e) {
    next(e);
  }
});

adminRouter.post("/ai-review/images/sweep", adminOnly, async (_req, res, next) => {
  try {
    ok(res, await backfillForumImageAssetsAndTriggerModeration());
  } catch (e) { next(e); }
});

adminRouter.post("/ai-review/videos/sweep", adminOnly, async (_req, res, next) => {
  try {
    ok(res, await backfillForumVideoAssetsAndTriggerModeration());
  } catch (e) { next(e); }
});

adminRouter.get("/ai-review/logs", adminOnly, async (req, res, next) => {
  try {
    const staleStartedBefore = new Date(Date.now() - 10 * 60 * 1000);
    await prisma.aiReviewLog.updateMany({
      where: {
        status: "started",
        startedAt: { lt: staleStartedBefore },
      },
      data: {
        status: "error",
        errorMessage: "AI 审核请求中断或服务重启，未收到接口返回",
        finishedAt: new Date(),
      },
    }).catch(() => null);
    const kind = String(req.query.kind ?? "").trim();
    const status = String(req.query.status ?? "").trim();
    const page = Math.max(1, Number(req.query.page ?? 1));
    const size = Math.min(100, Math.max(10, Number(req.query.size ?? 30)));
    const where: any = {};
    if (kind) where.kind = kind;
    if (status) where.status = status;
    const [list, total] = await Promise.all([
      prisma.aiReviewLog.findMany({
        where,
        orderBy: { startedAt: "desc" },
        skip: (page - 1) * size,
        take: size,
        include: {
          createdBy: { select: { id: true, nickname: true, username: true } },
        },
      }),
      prisma.aiReviewLog.count({ where }),
    ]);
    ok(res, { page, size, total, list });
  } catch (e) { next(e); }
});

adminRouter.get("/ai-agent-tasks", adminOnly, async (_req, res, next) => {
  try {
    const [config, tasks, setup] = await Promise.all([getAgentTaskConfig(), listAgentTasksForAdmin(60), describeAgentTaskSetup()]);
    const site = getSiteConfig();
    ok(res, {
      config,
      tasks,
      setup,
      // 选线路用：只给编号和名字，不带地址和密钥
      services: site.aiServices.map((service) => ({ id: service.id, name: service.name, disabled: service.disabled === true })),
      assistantModel: site.assistantModel,
    });
  } catch (e) { next(e); }
});

adminRouter.put("/ai-agent-tasks/config", adminOnly, validate(agentTaskConfigSchema), async (req, res, next) => {
  try {
    const config = await saveAgentTaskConfig(req.body);
    ok(res, { config, setup: await describeAgentTaskSetup() });
  } catch (e) { next(e); }
});

// 推理强度档位：中转站目录里每个模型现在用哪几档（管理员覆盖 / 实测 / 默认表），可以手动覆盖或清掉实测结果
adminRouter.get("/ai-agent-tasks/model-efforts", adminOnly, async (_req, res, next) => {
  try {
    const catalog = await getRelayCatalog((await getAgentTaskConfig()).relay).catch(() => null);
    const models = catalog ? [...catalog.models.entries()]
      .filter(([id, info]) => isChatModelId(id) && !info.endpoints.includes("image-generation"))
      .map(([id]) => id) : [];
    ok(res, { levels: REASONING_EFFORTS, rows: await listModelEffortsForAdmin(models) });
  } catch (e) { next(e); }
});

adminRouter.put(
  "/ai-agent-tasks/model-efforts",
  adminOnly,
  validate(z.object({
    model: z.string().trim().min(1).max(200),
    override: z.array(z.enum(REASONING_EFFORTS)).max(REASONING_EFFORTS.length).nullable().optional(),
    clearProbe: z.boolean().optional(),
    defaultEffort: z.enum(["auto", ...REASONING_EFFORTS]).nullable().optional(),
  }).strict()),
  async (req, res, next) => {
    try {
      ok(res, await updateModelEffortForAdmin(req.body));
    } catch (e) { next(e); }
  },
);

// 推理强度“试一下”：用管理员自己的中转站密钥拿同一道小题问一次，看思考没有、答对没有、花了多少
adminRouter.post(
  "/ai-agent-tasks/model-efforts/trial",
  adminOnly,
  securityRateLimit("admin-effort-trial", 20, 60_000),
  validate(z.object({
    model: z.string().trim().min(1).max(200),
    variant: z.enum(EFFORT_TRIAL_VARIANTS),
    effort: z.enum(["", ...REASONING_EFFORTS]).optional(),
  }).strict()),
  async (req: any, res, next) => {
    try {
      ok(res, await runEffortTrial(req.user!.userId, req.body).catch((error) => { throw Errors.badRequest(error instanceof Error ? error.message : "没试成"); }));
    } catch (e) { next(e); }
  },
);

adminRouter.get("/ai-cost", adminOnly, async (_req, res, next) => {
  try {
    ok(res, { ...await getAiCostOverview(), pointsPerYuan: (await getSponsorConfig()).assistantPointsPerYuan });
  } catch (e) { next(e); }
});

adminRouter.put("/ai-cost", adminOnly, validate(aiCostConfigSchema), async (req, res, next) => {
  try {
    ok(res, await saveAiCostConfig(req.body).catch((error) => { throw Errors.badRequest(error instanceof Error ? error.message : "保存失败"); }));
  } catch (e) { next(e); }
});

adminRouter.get("/ai-usage/logs", adminOnly, async (req, res, next) => {
  try {
    const staleStartedBefore = new Date(Date.now() - 10 * 60 * 1000);
    await prisma.aiReviewLog.updateMany({
      where: { status: "started", startedAt: { lt: staleStartedBefore } },
      data: {
        status: "error",
        errorMessage: "AI 请求中断或服务重启，未收到接口返回",
        finishedAt: new Date(),
      },
    }).catch(() => null);
    const kind = String(req.query.kind ?? "").trim().slice(0, 80);
    const status = String(req.query.status ?? "").trim().slice(0, 30);
    const q = String(req.query.q ?? "").trim().slice(0, 120);
    const page = Math.max(1, Number(req.query.page ?? 1));
    const size = Math.min(100, Math.max(10, Number(req.query.size ?? 30)));
    const from = String(req.query.from ?? "").trim();
    const to = String(req.query.to ?? "").trim();
    const where: any = { AND: [] };
    if (kind) where.kind = kind;
    // 取消的请求在库里是 error，这里单独算“已取消”，不混进失败。
    if (status === "cancelled") where.AND.push(AI_LOG_CANCELLED_WHERE);
    else if (status === "error") where.AND.push({ status: "error" }, AI_LOG_NOT_CANCELLED_WHERE);
    else if (status) where.status = status;
    if (from || to) {
      where.startedAt = {};
      if (from && !Number.isNaN(Date.parse(from))) where.startedAt.gte = new Date(from);
      if (to && !Number.isNaN(Date.parse(to))) where.startedAt.lte = new Date(to);
    }
    if (q) {
      where.AND.push({ OR: [
        { targetLabel: { contains: q } },
        { requestSummary: { contains: q } },
        { responseSummary: { contains: q } },
        { model: { contains: q } },
        { createdBy: { is: { OR: [{ nickname: { contains: q } }, { username: { contains: q } }] } } },
      ] });
    }
    const [list, total, success, error, cancelled, startedCount, aggregate] = await Promise.all([
      prisma.aiReviewLog.findMany({
        where,
        orderBy: { startedAt: "desc" },
        skip: (page - 1) * size,
        take: size,
        include: { createdBy: { select: { id: true, nickname: true, username: true } } },
      }),
      prisma.aiReviewLog.count({ where }),
      prisma.aiReviewLog.count({ where: { ...where, status: "success" } }),
      prisma.aiReviewLog.count({ where: { ...where, AND: [...where.AND, { status: "error" }, AI_LOG_NOT_CANCELLED_WHERE] } }),
      prisma.aiReviewLog.count({ where: { ...where, AND: [...where.AND, AI_LOG_CANCELLED_WHERE] } }),
      prisma.aiReviewLog.count({ where: { ...where, status: "started" } }),
      prisma.aiReviewLog.aggregate({ where, _avg: { durationMs: true }, _sum: { pointCost: true } }),
    ]);
    ok(res, {
      page,
      size,
      total,
      list: list.map((row) => (row.status === "error" && isCancelledAiLogError(row.errorMessage) ? { ...row, status: "cancelled" } : row)),
      summary: {
        success,
        error,
        cancelled,
        started: startedCount,
        averageDurationMs: Math.round(aggregate._avg.durationMs ?? 0),
        pointCost: aggregate._sum.pointCost ?? 0,
      },
    });
  } catch (e) { next(e); }
});

adminRouter.get("/features", adminOnly, (_req, res) => {
  ok(res, getFeatures());
});

const featurePatchSchema = z.object({
  forumLoginRequired: z.boolean().optional(),
  assistantEntry: z.boolean().optional(),
  forum: z.boolean().optional(),
  market: z.boolean().optional(),
  coursereview: z.boolean().optional(),
  electric: z.boolean().optional(),
  sponsor: z.boolean().optional(),
});

adminRouter.patch("/features", adminOnly, validate(featurePatchSchema), async (req, res, next) => {
  try {
    for (const f of ALL_FEATURES) {
      if (typeof req.body[f] === "boolean") {
        await setFeature(f as FeatureKey, req.body[f]);
      }
    }
    await invalidateSiteSettingCaches();
    ok(res, getFeatures());
  } catch (e) { next(e); }
});
