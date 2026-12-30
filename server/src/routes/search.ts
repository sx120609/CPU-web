import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { Errors, ok } from "../utils/response";
import { withCache } from "../services/cache";
import { cleanTeacherName, courseDisplayName, courseGroupKey } from "../services/courseNames";
import { normalizeServiceCard, visibleServiceWhere } from "../services/serviceCards";
import { searchRedResources } from "../services/redResources";
import { matchesPharmacyWechat, PHARMACY_WECHAT, PHARMACY_WECHAT_QR_URL } from "../shared/pharmacyWechat";
import { getSchool } from "../schools/registry";
import { getFeatures, getSiteConfig } from "../services/siteSettings";
import { resolveForumAccess } from "../services/forumAccess";
import { visibleBoardSlugFilter } from "../services/retiredBoards";
import { decodeTopicsForViewerForList, forumAuthorReputationSelect } from "../services/forumPresentation";
import {
  askCampusAssistant,
  campusActionToSearchService,
  searchCampusAssistantActions,
  streamCampusAssistant,
} from "../services/campusAssistant";
import { isDataRequestOnly, personalContextSchema, streamPersonalAssistant } from "../services/personalAssistant";
import { streamCampusPersonalAgent } from "../services/personalAgent/engine";
import { runWithAiRouteOverride } from "../services/aiRouteOverride";
import { OwnChatRouteError, ownChatFailure, ownChatProblemMessage, ownChatUsage, resolveOwnChatRoute, type OwnChatRoute } from "../services/agentTask/chatRoute";
import { isPlatformAdmin } from "../schools/store";
import {
  MEMORY_CATEGORIES,
  hasPersonalAgentConsent,
  PERSONAL_AGENT_CONSENT_VERSION,
  personalAgentActive,
  personalAgentConsentSchema,
  personalAgentPermissionsPatchSchema,
  personalAgentStore,
} from "../services/personalAgent/store";
import { JwxtReauthRequiredError, type PersonalAgentStepEvent } from "../services/personalAgent/types";
import { looksLikeOrganicFollowUp, looksLikeOrganicMechanism, repairOrganicChem, streamOrganicChem } from "../services/organicChem";
import { findOrganicLibraryItem } from "../services/organicChem/library";
import { mayNeedOrganicMechanism, triageOrganicQuestion } from "../services/organicChem/triage";
import { dropAssistantRun, findAssistantRun, startAssistantRun, tooManyAssistantRuns } from "../services/assistantRuns";
import { readAssistantImage, withAssistantImageText } from "../services/assistantImageRead";
import { recordAssistantFeedback } from "../services/aiReviewLog";
import { scheduleWidgetSessions } from "../services/scheduleWidgetSession";
import { extractAgendaFromContent } from "../services/agendaExtract";
import { securityRateLimit } from "../middleware/securityRateLimit";
import { authRequired } from "../middleware/auth";
import { validate } from "../middleware/validate";
import {
  deleteCampusAssistantConversation,
  listCampusAssistantConversations,
  saveCampusAssistantConversation,
} from "../services/campusAssistantHistory";
import {
  createAiMeter,
  getAiCostConfig,
  resolveUsageUnits,
  runWithAiMeter,
  type AiMeter,
} from "../services/aiCost";
import {
  chargeExtraAssistantUnits,
  consumeCampusAssistantQuota,
  getCampusAssistantQuotaStatus,
  refundCampusAssistantQuota,
  type CampusAssistantQuotaReservation,
} from "../services/campusAssistantQuota";
import { detectLoginClient } from "../utils/loginClient";
import { isCampusAssistantDestination, shouldHideHarmonyAssistant } from "../utils/nativeAssistantAccess";
import { readCachedDepartmentContactSearch, searchDepartmentContactsWithAi } from "../services/departmentContactSearch";
import { isDepartmentContactCampus } from "../services/departmentContacts";
import { applySchoolToSiteFeatures, requestSchoolId, requireSchoolModule } from "../schools/modules";
import { agentTaskRouter } from "./agentTasks";
import { getAssistantToday, setAgentWatch } from "../services/agentTask/watch";

export const searchRouter = Router();

/** 一次提问的成本记到它自己的账上，跑完按实际用量补扣。 */
async function metered<T>(reservation: CampusAssistantQuotaReservation | null, run: (meter: AiMeter) => Promise<T>) {
  const meter = createAiMeter(reservation?.source === "points");
  return runWithAiMeter(meter, () => run(meter));
}

/** 预留的那一次之外还差几次，补扣；返回一共扣了几次。 */
async function settleUsage(userId: number, meter: AiMeter) {
  const { units } = resolveUsageUnits(await getAiCostConfig(), getSiteConfig().assistantModel, meter);
  const extra = await chargeExtraAssistantUnits(userId, units - 1).catch(() => ({ units: 0 }));
  return 1 + extra.units;
}

const assistantSchema = z.object({
  message: z.string().trim().min(1).max(500),
  history: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().trim().min(1).max(4000),
  })).max(60).default([]),
});

const assistantHistoryIdSchema = z.string().trim().regex(/^[A-Za-z0-9_-]{8,80}$/);
const assistantHistoryActionSchema = z.object({
  id: z.string().trim().min(1).max(80),
  label: z.string().trim().min(1).max(120),
  description: z.string().trim().max(240),
  url: z.string().trim().min(1).max(500),
  icon: z.string().trim().max(16),
  owner: z.string().trim().max(80),
  requireLogin: z.boolean(),
}).strict();
const assistantHistoryImageSchema = z.object({
  url: z.string().trim().min(1).max(500).regex(
    /^\/uploads\/assistant-generated\/\d{4}\/\d{2}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:png|jpg)$/u,
  ),
  alt: z.string().trim().min(1).max(200),
}).strict();
const assistantHistorySourceSchema = z.object({
  title: z.string().trim().min(1).max(120),
  // 网页来源是 http(s) 链接；论坛帖子和同步的公告是站内路径。
  url: z.string().trim().max(500).refine(
    (value) => /^\/forum\/topic\/\d{1,10}$/u.test(value) || (/^https?:\/\//iu.test(value) && z.string().url().safeParse(value).success),
    "仅支持 http(s) 来源或站内帖子",
  ),
}).strict();
const assistantHistoryChemSchema = z.object({
  source: z.enum(["library", "ai"]),
  mechanism: z.object({
    id: z.string().max(40),
    title: z.string().max(60),
    subtitle: z.string().max(100).optional(),
    steps: z.array(z.object({
      title: z.string().max(60),
      conditions: z.string().max(60).optional(),
      reactants: z.array(z.string().max(400)).max(6),
      products: z.array(z.string().max(400)).max(6),
      why: z.string().max(600).optional(),
      step_kind: z.literal("net").optional(),
      showProtonTransfer: z.literal(true).optional(),
    }).strict()).min(1).max(20),
  }).strict().nullable(),
}).strict();
const assistantHistoryMessageSchema = z.object({
  id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(4000),
  actions: z.array(assistantHistoryActionSchema).max(3).optional(),
  suggestions: z.array(z.string().trim().min(1).max(60)).max(3).optional(),
  images: z.array(assistantHistoryImageSchema).max(1).optional(),
  sources: z.array(assistantHistorySourceSchema).max(5).optional(),
  chem: assistantHistoryChemSchema.optional(),
  /** 随问题发的图片转成的文字；图片本身不保存。 */
  imageText: z.string().max(3000).optional(),
}).strict();
const assistantHistorySaveSchema = z.object({
  title: z.string().trim().min(1).max(80),
  updatedAt: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  messages: z.array(assistantHistoryMessageSchema).min(1).max(60),
}).strict();

/** 全局搜索：帖子标题/正文 + 课程 + 服务卡片 */
/** 同名不同代码的课在课程点评里是一门，搜索结果也只出一条；老师去掉职称后按人去重。 */
function mergeSearchCourses(courses: any[]) {
  const groups = new Map<string, any>();
  for (const { courseTeachers, ...course } of courses) {
    const key = courseGroupKey(course.name);
    if (!groups.has(key)) groups.set(key, { ...course, name: courseDisplayName(course.name), teachers: [] });
    const { teachers } = groups.get(key);
    for (const ct of courseTeachers ?? []) {
      const name = cleanTeacherName(ct.teacher.name);
      if (!teachers.some((t: any) => t.name === name)) teachers.push({ id: ct.teacher.id, name, courseTeacherId: ct.id });
    }
  }
  return [...groups.values()];
}

searchRouter.get("/", async (req, res, next) => {
  try {
    const q = String(req.query.q ?? "").trim().slice(0, 100);
    if (!q) return ok(res, { topics: [], courses: [], services: [] });
    const servicesOnly = req.query.scope === "services";
    const userId = req.user?.userId ?? null;
    const role = req.user?.role ?? null;
    const assistantHidden = shouldHideHarmonyAssistant(
      detectLoginClient(req).client,
      Boolean(userId),
      req.user?.studentId,
    );
    const forumAccessEnabled = await resolveForumAccess(userId, role);
    const schoolId = requestSchoolId(req);
    // 站点开关和这所学校的功能开关取交集，拾间AI 推荐的入口也按学校来。
    const features = applySchoolToSiteFeatures(getFeatures(), schoolId);
    const assistantContext = {
      features,
      forumAccessEnabled,
      loggedIn: Boolean(userId),
      schoolId,
    };
    const searchableBoardTypes = servicesOnly ? [] : ["announce"];
    if (!servicesOnly && forumAccessEnabled && features.forum) searchableBoardTypes.push("normal", "question");
    if (!servicesOnly && forumAccessEnabled && features.market) searchableBoardTypes.push("market");
    if (!servicesOnly && forumAccessEnabled && features.coursereview) searchableBoardTypes.push("coursereview");

    const cacheParts = [
      "retired-boards-v3",
      schoolId,
      q,
      servicesOnly ? "services-only" : "all-content",
      forumAccessEnabled ? "forum-enabled" : "announce-only",
      features.forum ? "forum-on" : "forum-off",
      features.market ? "market-on" : "market-off",
      features.coursereview ? "course-on" : "course-off",
      features.electric ? "electric-on" : "electric-off",
    ];
    const like = { contains: q, mode: "insensitive" as const };
    const { topics, courses, services } = await withCache("search", cacheParts, 60_000, async () => {
      const [topics, courses, services] = await Promise.all([
        servicesOnly ? Promise.resolve([]) : prisma.topic.findMany({
          where: {
            hidden: false,
            board: { schoolId, type: { in: searchableBoardTypes }, ...visibleBoardSlugFilter() },
            OR: [{ title: like }, { content: like }],
          },
          orderBy: { lastReplyAt: "desc" },
          take: 10,
          include: {
            board: { select: { slug: true, name: true, color: true, type: true } },
            author: { select: { id: true, username: true, nickname: true, avatar: true, role: true, status: true, mutedUntil: true, isVip: true, profileTheme: true, profileFrame: true, verificationType: true, verificationLabel: true, verificationVerifiedAt: true, verificationExpiresAt: true, ...forumAuthorReputationSelect } },
            tags: { include: { tag: true } },
          },
        }),
        !servicesOnly && forumAccessEnabled && features.coursereview ? prisma.course.findMany({
          where: {
            schoolId,
            OR: [
              { name: like },
              { code: like },
              { teacher: like },
              { courseTeachers: { some: { teacher: { name: like } } } },
            ],
          },
          // 同名课合并后只留 5 门，先多取一些；有点评的排前面。
          orderBy: [{ ratingCount: "desc" }, { id: "asc" }],
          take: 40,
          include: {
            courseTeachers: { include: { teacher: true } },
          },
        }) : Promise.resolve([]),
        prisma.serviceCard.findMany({
          where: visibleServiceWhere(schoolId, {
            OR: [
              { name: like },
              { category: like },
              { owner: like },
              { description: like },
            ],
          }),
          take: 8,
        }),
      ]);
      return { topics, courses, services };
    });

    ok(res, {
      // 缓存里是原始行，匿名作者按当前查看者解码，和首页、板块列表同一出口
      topics: await decodeTopicsForViewerForList(topics, req.user),
      courses: mergeSearchCourses(courses).slice(0, 5),
      services: mergeSearchServices([
        ...searchCampusAssistantActions(q, assistantContext).map(campusActionToSearchService),
        ...searchRedResources(q),
        ...(matchesPharmacyWechat(q) && getSchool(schoolId).featuredLinks?.some(link => link.url === PHARMACY_WECHAT.url)
          ? [{ id: "pharmacy-wechat", code: "PHARMACY_WECHAT", name: PHARMACY_WECHAT.name,
            url: q.includes("二维码") ? PHARMACY_WECHAT_QR_URL : PHARMACY_WECHAT.url,
            owner: PHARMACY_WECHAT.summary, category: "校园服务",
            description: q.includes("二维码") ? "查看药学卷王公众号二维码" : "阅读药学卷王公众号文章",
            icon: "💬", needSso: false, requireLogin: false }]
          : []),
        ...services.map(normalizeServiceCard),
      ]).filter((service) => !assistantHidden || !isCampusAssistantDestination(service.url)).slice(0, 10),
    });
  } catch (e) { next(e); }
});

// 拾间AI 挂在搜索下面，但按自己的开关算。
searchRouter.use("/assistant", requireSchoolModule("assistant"), authRequired, (req, _res, next) => {
  if (shouldHideHarmonyAssistant(detectLoginClient(req).client, true, req.user?.studentId)) {
    return next(Errors.forbidden("拾间AI在当前客户端不可用"));
  }
  next();
});

searchRouter.use("/assistant/tasks", agentTaskRouter);

searchRouter.get("/assistant/quota", async (req, res, next) => {
  try {
    ok(res, await getCampusAssistantQuotaStatus(req.user!.userId));
  } catch (error) {
    next(error);
  }
});

searchRouter.get("/assistant/conversations", async (req, res, next) => {
  try {
    const userId = req.user?.userId;
    if (!userId) throw Errors.unauthorized("登录后才能同步拾间AI历史对话");
    ok(res, await listCampusAssistantConversations(userId));
  } catch (error) {
    next(error);
  }
});

searchRouter.patch(
  "/assistant/conversations/:id",
  securityRateLimit("campus-assistant-history", 120, 60_000),
  validate(assistantHistorySaveSchema),
  async (req, res, next) => {
    try {
      const userId = req.user?.userId;
      if (!userId) throw Errors.unauthorized("登录后才能同步拾间AI历史对话");
      const id = assistantHistoryIdSchema.parse(req.params.id);
      ok(res, await saveCampusAssistantConversation(userId, {
        id,
        title: req.body.title,
        updatedAt: req.body.updatedAt,
        messages: req.body.messages,
      }));
    } catch (error) {
      next(error);
    }
  },
);

searchRouter.delete("/assistant/conversations/:id", async (req, res, next) => {
  try {
    const userId = req.user?.userId;
    if (!userId) throw Errors.unauthorized("登录后才能同步拾间AI历史对话");
    const id = assistantHistoryIdSchema.parse(req.params.id);
    const deleted = await deleteCampusAssistantConversation(userId, id);
    ok(res, { ok: true, deletedAt: deleted.deletedAt });
  } catch (error) {
    next(error);
  }
});

searchRouter.post("/assistant/department-contacts",
  securityRateLimit("campus-assistant", 20, 60_000),
  validate(z.object({ q: z.string().trim().min(1).max(160), campus: z.string().max(30).refine(isDepartmentContactCampus).optional(),
    category: z.string().max(80).optional(), includeSpecial: z.boolean().optional() }).strict()),
  async (req, res, next) => {
    let reservation: CampusAssistantQuotaReservation | null = null;
    const controller = new AbortController();
    const abort = () => { if (!res.writableEnded) controller.abort(new Error("AI_SEARCH_ABORTED")); };
    req.on("aborted", abort); res.on("close", abort);
    try {
      const cached = readCachedDepartmentContactSearch(req.body);
      if (cached) return ok(res, cached);
      reservation = (await consumeCampusAssistantQuota(req.user!.userId)).reservation;
      if (controller.signal.aborted) throw new Error("AI_SEARCH_ABORTED");
      const result = await searchDepartmentContactsWithAi({ ...req.body, signal: controller.signal, cache: true,
        usage: { createdById: req.user!.userId, pointCost: reservation?.source === "points" ? 1 : 0 } });
      if (controller.signal.aborted) throw new Error("AI_SEARCH_ABORTED");
      // The model gave nothing usable and the directory answered instead: no charge.
      if (result.degraded && reservation) {
        await refundCampusAssistantQuota(req.user!.userId, reservation).catch(() => {});
        reservation = null;
      }
      ok(res, result);
    } catch (error) {
      if (reservation) await refundCampusAssistantQuota(req.user!.userId, reservation).catch(() => {});
      if (!controller.signal.aborted) next(error instanceof Error && /^(DEPARTMENT_SEARCH_|\[|Unexpected|Invalid)/u.test(error.message)
        ? Errors.badGateway("拾间AI暂时未能返回可核验结果，请稍后重试。") : error);
    } finally { req.off("aborted", abort); res.off("close", abort); }
  });

searchRouter.post(
  "/assistant",
  securityRateLimit("campus-assistant", 20, 60_000),
  validate(assistantSchema),
  async (req, res, next) => {
    let quotaReservation: CampusAssistantQuotaReservation | null = null;
    try {
      const userId = req.user!.userId;
      const role = req.user!.role;
      const forumAccessEnabled = await resolveForumAccess(userId, role);
      quotaReservation = (await consumeCampusAssistantQuota(userId)).reservation;
      const response = await metered(quotaReservation, async (meter) => {
        const answer = await askCampusAssistant({
        message: req.body.message,
        history: req.body.history,
        context: {
          features: applySchoolToSiteFeatures(getFeatures(), requestSchoolId(req)),
          forumAccessEnabled,
          loggedIn: true,
          schoolId: requestSchoolId(req),
        },
        usage: {
          createdById: userId,
          pointCost: quotaReservation?.source === "points" ? 1 : 0,
        },
        });
        if (!answer.fallback) await settleUsage(userId, meter);
        return answer;
      });
      if (response.fallback && quotaReservation) {
        await refundCampusAssistantQuota(userId, quotaReservation);
        quotaReservation = null;
      }
      ok(res, response);
    } catch (error) {
      if (quotaReservation) {
        await refundCampusAssistantQuota(req.user!.userId, quotaReservation).catch(() => {});
      }
      next(error);
    }
  },
);

searchRouter.post(
  "/assistant/stream",
  securityRateLimit("campus-assistant", 20, 60_000),
  validate(assistantSchema),
  async (req, res, next) => {
    let streamStarted = false;
    let streamCompleted = false;
    let clientDisconnected = false;
    let quotaReservation: CampusAssistantQuotaReservation | null = null;
    const controller = new AbortController();
    const abortForClientDisconnect = () => {
      if (streamCompleted || clientDisconnected) return;
      clientDisconnected = true;
      controller.abort(new Error("客户端已断开连接，AI 请求已取消"));
    };
    req.on("aborted", abortForClientDisconnect);
    res.on("close", abortForClientDisconnect);

    try {
      const userId = req.user!.userId;
      const role = req.user!.role;
      const forumAccessEnabled = await resolveForumAccess(userId, role);
      quotaReservation = (await consumeCampusAssistantQuota(userId)).reservation;
      res.status(200);
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders();
      streamStarted = true;
      writeAssistantEvent(res, "status", { status: "connected", elapsedMs: 0 });

      const startedAt = Date.now();
      const heartbeat = setInterval(() => {
        if (!res.writableEnded) {
          writeAssistantEvent(res, "heartbeat", {
            status: "generating",
            elapsedMs: Date.now() - startedAt,
          });
        }
      }, 5_000);
      heartbeat.unref?.();
      try {
        const response = await metered(quotaReservation, async (meter) => {
          const answer = await streamCampusAssistant({
          message: req.body.message,
          history: req.body.history,
          context: {
            features: applySchoolToSiteFeatures(getFeatures(), requestSchoolId(req)),
            forumAccessEnabled,
            loggedIn: true,
            schoolId: requestSchoolId(req),
          },
          usage: {
            createdById: userId,
            pointCost: quotaReservation?.source === "points" ? 1 : 0,
          },
          signal: controller.signal,
        }, (delta) => {
          if (!delta || res.writableEnded) return;
          writeAssistantEvent(res, "delta", { delta });
          });
          if (!answer.fallback) await settleUsage(userId, meter);
          return answer;
        });
        if (response.fallback && quotaReservation) {
          await refundCampusAssistantQuota(userId, quotaReservation);
          quotaReservation = null;
        }
        if (!res.writableEnded) writeAssistantEvent(res, "done", response);
        streamCompleted = true;
        res.end();
      } finally {
        clearInterval(heartbeat);
      }
    } catch (error) {
      if (quotaReservation) {
        await refundCampusAssistantQuota(req.user!.userId, quotaReservation).catch(() => {});
      }
      if (clientDisconnected) return;
      if (!streamStarted) return next(error);
      if (!res.writableEnded) writeAssistantEvent(res, "error", { message: "拾间AI暂时不可用，请稍后再试" });
      streamCompleted = true;
      if (!res.writableEnded) res.end();
    }
  },
);

/**
 * 截图或粘贴的通知读成日程（课表的日程编辑器用）：返回要预填的几条，用户看过再存。
 * 算一次拾间AI 用量；读不出来或拾间AI 没响应时退回。
 */
searchRouter.post(
  "/assistant/agenda-extract",
  securityRateLimit("campus-assistant", 20, 60_000),
  validate(z.object({
    image: z.string().max(12 * 1024 * 1024).regex(/^data:image\/(?:jpeg|jpg|png|webp);base64,/u).optional(),
    text: z.string().trim().max(4000).optional(),
  }).strict().refine((body) => Boolean(body.image || body.text), "先选一张截图或粘贴通知文字")),
  async (req, res, next) => {
    let reservation: CampusAssistantQuotaReservation | null = null;
    const controller = new AbortController();
    const abort = () => { if (!res.writableEnded) controller.abort(new Error("AGENDA_EXTRACT_ABORTED")); };
    req.on("aborted", abort); res.on("close", abort);
    try {
      const userId = req.user!.userId;
      reservation = (await consumeCampusAssistantQuota(userId)).reservation;
      const result = await metered(reservation, () => extractAgendaFromContent({
        image: req.body.image,
        text: req.body.text,
        signal: controller.signal,
        usage: { createdById: userId, pointCost: reservation?.source === "points" ? 1 : 0 },
      }));
      if ((result.fallback || !result.items.length) && reservation) {
        await refundCampusAssistantQuota(userId, reservation);
        reservation = null;
      }
      if (!controller.signal.aborted) ok(res, result);
    } catch (error) {
      if (reservation) await refundCampusAssistantQuota(req.user!.userId, reservation).catch(() => {});
      if (controller.signal.aborted) return;
      next(error instanceof Error && /^图片/u.test(error.message) ? Errors.badRequest(error.message) : error);
    } finally { req.off("aborted", abort); res.off("close", abort); }
  },
);

const personalAssistantSchema = assistantSchema.extend({
  history: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().trim().min(1).max(4000),
  })).max(40).default([]),
  personal: personalContextSchema,
});

/**
 * 拾间AI 个人模式（药大拾间 NEXT）：问题带上用户本机的课表与日程，回答可附带
 * 要用户确认的 App 操作。事件与 /assistant/stream 相同，done 里多一个 clientActions。
 */
searchRouter.post(
  "/assistant/agent/stream",
  securityRateLimit("campus-assistant", 20, 60_000),
  validate(personalAssistantSchema),
  async (req, res, next) => {
    let streamStarted = false;
    let streamCompleted = false;
    let clientDisconnected = false;
    let quotaReservation: CampusAssistantQuotaReservation | null = null;
    const controller = new AbortController();
    const abortForClientDisconnect = () => {
      if (streamCompleted || clientDisconnected) return;
      clientDisconnected = true;
      controller.abort(new Error("客户端已断开连接，AI 请求已取消"));
    };
    req.on("aborted", abortForClientDisconnect);
    res.on("close", abortForClientDisconnect);

    try {
      const userId = req.user!.userId;
      const forumAccessEnabled = await resolveForumAccess(userId, req.user!.role);
      quotaReservation = (await consumeCampusAssistantQuota(userId)).reservation;
      res.status(200);
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders();
      streamStarted = true;
      writeAssistantEvent(res, "status", { status: "connected", elapsedMs: 0 });

      const startedAt = Date.now();
      const heartbeat = setInterval(() => {
        if (!res.writableEnded) writeAssistantEvent(res, "heartbeat", { status: "generating", elapsedMs: Date.now() - startedAt });
      }, 5_000);
      heartbeat.unref?.();
      try {
        const response = await metered(quotaReservation, () => streamPersonalAssistant({
          message: req.body.message,
          history: req.body.history,
          personal: req.body.personal,
          context: { features: applySchoolToSiteFeatures(getFeatures(), requestSchoolId(req)), forumAccessEnabled, loggedIn: true, schoolId: requestSchoolId(req) },
          usage: { createdById: userId, pointCost: quotaReservation?.source === "points" ? 1 : 0 },
          signal: controller.signal,
        }, (delta) => {
          if (!delta || res.writableEnded) return;
          writeAssistantEvent(res, "delta", { delta });
        }));
        // A fetch-only reply is followed at once by the real answer, which is the one charged.
        if ((response.fallback || isDataRequestOnly(response)) && quotaReservation) {
          await refundCampusAssistantQuota(userId, quotaReservation);
          quotaReservation = null;
        }
        if (!res.writableEnded) writeAssistantEvent(res, "done", response);
        streamCompleted = true;
        res.end();
      } finally {
        clearInterval(heartbeat);
      }
    } catch (error) {
      if (quotaReservation) {
        await refundCampusAssistantQuota(req.user!.userId, quotaReservation).catch(() => {});
      }
      if (clientDisconnected) return;
      if (!streamStarted) return next(error);
      if (!res.writableEnded) writeAssistantEvent(res, "error", { message: "拾间AI暂时不可用，请稍后再试" });
      streamCompleted = true;
      if (!res.writableEnded) res.end();
    }
  },
);

/** 拾间AI 首页的“今天”：帮我盯着开没开、今天和明天的安排、最近替你做的事。 */
searchRouter.get(
  "/assistant/today",
  securityRateLimit("campus-assistant-history", 30, 60_000),
  async (req, res, next) => {
    try {
      const today = await getAssistantToday(req.user!.userId, new Date(), { refresh: req.query.refresh === "1" });
      res.setHeader("Cache-Control", "private, no-store");
      ok(res, today);
    } catch (error) {
      next(error);
    }
  },
);

const watchToggleSchema = z.object({
  enabled: z.boolean(),
  level: z.enum(["low", "normal", "high"]).optional(),
  useModel: z.boolean().optional(),
}).strict();

/** 打开、关掉“主动找我”，或改主动程度、要不要交给模型判断什么时候找你。 */
searchRouter.put(
  "/assistant/watch",
  securityRateLimit("campus-assistant-history", 20, 60_000),
  validate(watchToggleSchema),
  async (req, res, next) => {
    try {
      const watch = await setAgentWatch(req.user!.userId, req.body.enabled, { level: req.body.level, useModel: req.body.useModel });
      res.setHeader("Cache-Control", "private, no-store");
      ok(res, { watch });
    } catch (error) {
      next(error);
    }
  },
);

/** 拾间AI 深度个人 Agent：权限与跨会话记忆管理接口 */
searchRouter.get("/assistant/personal/state", async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const [permissions, memories] = await Promise.all([
      personalAgentStore.getPermissions(userId),
      personalAgentStore.listMemories(userId),
    ]);
    res.setHeader("Cache-Control", "private, no-store");
    ok(res, {
      permissions,
      memories,
      consent: { version: PERSONAL_AGENT_CONSENT_VERSION, required: !hasPersonalAgentConsent(permissions) },
    });
  } catch (error) {
    next(error);
  }
});

searchRouter.put(
  "/assistant/personal/permissions",
  securityRateLimit("campus-assistant-history", 60, 60_000),
  validate(personalAgentPermissionsPatchSchema),
  async (req, res, next) => {
    try {
      if (req.body.enabled === true) {
        const current = await personalAgentStore.getPermissions(req.user!.userId);
        if (!hasPersonalAgentConsent(current)) throw Errors.forbidden("请先阅读并同意个人模式说明");
      }
      const permissions = await personalAgentStore.savePermissions(req.user!.userId, req.body);
      res.setHeader("Cache-Control", "private, no-store");
      ok(res, { permissions });
    } catch (error) {
      next(error);
    }
  },
);

/** 首次使用个人模式时的同意：记录说明版本和同意时间，按用户的选择保存授权并开启。 */
searchRouter.post(
  "/assistant/personal/consent",
  securityRateLimit("campus-assistant-history", 20, 60_000),
  validate(personalAgentConsentSchema),
  async (req, res, next) => {
    try {
      const { version: _version, ...choices } = req.body;
      const permissions = await personalAgentStore.recordConsent(req.user!.userId, choices);
      res.setHeader("Cache-Control", "private, no-store");
      ok(res, { permissions, consent: { version: PERSONAL_AGENT_CONSENT_VERSION, required: false } });
    } catch (error) {
      next(error);
    }
  },
);

const upsertMemoryBodySchema = z.object({
  id: z.string().regex(/^[a-z0-9]{6,24}$/u).optional(),
  category: z.enum(MEMORY_CATEGORIES).default("note"),
  content: z.string().trim().min(1, "记忆内容不能为空").max(240, "单条记忆最多 240 字"),
}).strict();

searchRouter.post(
  "/assistant/personal/memories",
  securityRateLimit("campus-assistant-history", 60, 60_000),
  validate(upsertMemoryBodySchema),
  async (req, res, next) => {
    try {
      const memory = await personalAgentStore.upsertMemory(req.user!.userId, {
        id: req.body.id,
        category: req.body.category,
        content: req.body.content,
        source: "user",
      });
      if (!memory) throw Errors.badRequest("记忆内容不合法或包含受限话题");
      res.setHeader("Cache-Control", "private, no-store");
      ok(res, { memory });
    } catch (error) {
      next(error);
    }
  },
);

searchRouter.delete(
  "/assistant/personal/memories/:id",
  securityRateLimit("campus-assistant-history", 60, 60_000),
  async (req, res, next) => {
    try {
      const id = String(req.params.id || "").trim();
      const deleted = await personalAgentStore.deleteMemory(req.user!.userId, id);
      res.setHeader("Cache-Control", "private, no-store");
      ok(res, { deleted });
    } catch (error) {
      next(error);
    }
  },
);

searchRouter.delete(
  "/assistant/personal/memories",
  securityRateLimit("campus-assistant-history", 20, 60_000),
  async (req, res, next) => {
    try {
      const cleared = await personalAgentStore.clearMemories(req.user!.userId);
      res.setHeader("Cache-Control", "private, no-store");
      ok(res, { cleared });
    } catch (error) {
      next(error);
    }
  },
);

const assistantRunIdSchema = z.string().regex(/^[\w-]{8,64}$/u);

const personalAgentStreamBodySchema = assistantSchema.extend({
  /** 带了编号就在后台跑，断开不取消，凭编号接上；同一个编号重发只会接上，不会再问一遍。 */
  runId: assistantRunIdSchema.optional(),
  message: z.string().trim().max(2000),
  history: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().trim().min(1).max(8000),
  })).max(60).default([]),
  retriedAfterRecover: z.boolean().optional().default(false),
  /** chem：重问或点了机理回答下的追问；follow：上一条回答是机理，这一句可能接着问它。 */
  mode: z.enum(["auto", "chem", "follow"]).optional().default("auto"),
  /** 在机理播放器里点了某一步、某支箭头或某个原子再追问。 */
  chemContext: z.object({
    title: z.string().trim().max(60),
    step: z.number().int().min(0).max(20).optional(),
    stepTitle: z.string().trim().max(60).optional(),
    reactants: z.array(z.string().max(400)).max(6).optional(),
    products: z.array(z.string().max(400)).max(6).optional(),
    atom: z.string().trim().max(120).optional(),
    arrow: z.string().trim().max(120).optional(),
  }).strict().optional(),
  /** 不查内置机理，直接让模型写。 */
  skipLibrary: z.boolean().optional().default(false),
  image: z.string().max(12 * 1024 * 1024).regex(/^data:image\/(?:jpeg|jpg|png|webp);base64,/u).optional(),
  /** own：用自己在中转站的密钥和选的模型（不扣拾间额度）；site：后台配置的线路。 */
  keySource: z.enum(["site", "own"]).optional().default("site"),
}).strict().refine((body) => Boolean(body.message || body.image), "先写下要问的");

/**
 * Web 与全平台共用的拾间AI 深度个人 Agent 流式问答：
 * 按用户分项授权在服务端实时调取教务/课表/生活/社区工具并执行确定性精算，单轮提问仅扣 1 次拾间AI 额度。
 */
searchRouter.post(
  "/assistant/personal/stream",
  securityRateLimit("campus-assistant", 20, 60_000),
  validate(personalAgentStreamBodySchema),
  async (req: any, res, next) => {
    const userId = req.user!.userId;
    const existing = findAssistantRun(userId, req.body.runId);
    if (existing) {
      existing.attach(res);
      return;
    }
    if (tooManyAssistantRuns(userId)) return next(Errors.conflict("已经有 3 个回答在生成，等一个完成再问"));
    let streamStarted = false;
    let quotaReservation: CampusAssistantQuotaReservation | null = null;
    const ownState: { describe?: () => { message: string; ownKey: { problem: string; model?: string } } | null } = {};
    const run = startAssistantRun(userId, req.body.runId);

    try {
      const role = req.user!.role;
      const schoolId = requestSchoolId(req);
      const [forumAccessEnabled, permissions, userRow] = await Promise.all([
        resolveForumAccess(userId, role),
        personalAgentStore.getPermissions(userId),
        prisma.user.findUnique({
          where: { id: userId },
          select: { username: true, nickname: true, studentSso: true, schoolId: true },
        }),
      ]);
      if (!userRow) throw Errors.unauthorized("账号不存在或已失效");

      // 用自己的密钥：不预留、不扣拾间额度；用不了就说清楚原因，不悄悄改走站内额度
      let ownRoute: OwnChatRoute | null = null;
      let ownProblem: OwnChatRouteError | null = null;
      if (req.body.keySource === "own") {
        try {
          ownRoute = await resolveOwnChatRoute({ userId, isAdmin: isPlatformAdmin(req.user) });
        } catch (error) {
          if (!(error instanceof OwnChatRouteError)) throw error;
          ownProblem = error;
        }
      }
      // 先预留一次，跑完按实际用量补扣
      if (req.body.keySource !== "own") quotaReservation = (await consumeCampusAssistantQuota(userId)).reservation;
      const meter = createAiMeter(quotaReservation?.source === "points", Boolean(ownRoute));
      run.attach(res);
      streamStarted = true;
      if (ownProblem) {
        run.emit("error", { message: ownProblem.message, ownKey: { problem: ownProblem.problem } });
        run.finish();
        return;
      }
      let readingImage = false;
      /** 用自己的密钥时回答没成：按上游最后的报错说清楚是密钥、余额还是模型的问题。 */
      const ownFailure = () => {
        if (!ownRoute) return null;
        const problem = ownChatFailure(ownRoute.override);
        if (!problem) return null;
        const message = problem === "other" && readingImage
          ? `你选的模型 ${ownRoute.model} 这次没能读这张图（它可能看不了图片）：换一个能看图的模型，或者先改用站内模型。`
          : ownChatProblemMessage(problem, ownRoute.relayName, ownRoute.model);
        return { message, ownKey: { problem, model: ownRoute.model } };
      };
      ownState.describe = ownFailure;

      const assistantContext = {
        features: applySchoolToSiteFeatures(getFeatures(), schoolId),
        forumAccessEnabled,
        loggedIn: true,
        schoolId,
      };
      // 这次回答对应的日志，前端反馈“有帮助／没帮助”时带回来。
      let logId: number | null = null;
      let message: string = req.body.message;
      let imageText = "";
      const usage = {
        createdById: userId,
        pointCost: quotaReservation?.pointCost ?? 0,
        onLog: (id: number | null) => { logId = id; },
      };
      let chargedUnits = 0;
      let firstDeltaAt = 0;
      const finish = async (response: { fallback: boolean; chem?: { source: string; mechanism: unknown } }, refund = response.fallback) => {
        if (ownRoute) {
          const failed = response.fallback ? ownFailure() : null;
          if (failed) {
            run.emit("error", failed);
          } else {
            run.emit("done", { ...response, steps: [...steps.values()], logId, units: 0, own: ownChatUsage(meter, ownRoute), thinkMs: firstDeltaAt ? firstDeltaAt - run.startedAt : undefined, ...(imageText ? { imageText } : {}) });
          }
          run.finish();
          return;
        }
        if (refund && quotaReservation) {
          await refundCampusAssistantQuota(userId, quotaReservation);
          quotaReservation = null;
        } else {
          chargedUnits = await settleUsage(userId, meter);
        }
        // 过程以实际推送过的为准：普通问答、读图、判断都在里面
        run.emit("done", { ...response, steps: [...steps.values()], logId, units: chargedUnits, thinkMs: firstDeltaAt ? firstDeltaAt - run.startedAt : undefined, ...(imageText ? { imageText } : {}) });
        run.finish();
      };
      const steps = new Map<string, PersonalAgentStepEvent>();
      const onStep = (step: PersonalAgentStepEvent) => {
        steps.set(step.id, step);
        run.emit("step", step);
      };
      const onThought = (delta: string) => run.emit("thought", { delta });
      const onAnswerDelta = (delta: string) => {
        if (!delta) return;
        firstDeltaAt ||= Date.now();
        run.emit("delta", { delta });
      };

      try {
        const answer = () => runWithAiMeter(meter, async () => {
        let imageKind = "";
        if (req.body.image) {
          const step: PersonalAgentStepEvent = { id: "image-read", tool: "image", label: "读图", status: "running" };
          onStep({ ...step });
          readingImage = true;
          const read = await readAssistantImage({ image: req.body.image, message, signal: run.signal, usage: { createdById: userId } });
          readingImage = !read.ok;
          step.status = read.ok ? "done" : "error";
          if (read.unsure.length) step.detail = `拿不准：${read.unsure.join("；")}`.slice(0, 160);
          onStep({ ...step });
          if (!read.ok) {
            await finish({ answer: read.message, actions: [], suggestions: [], proposals: [], memoryChanges: [], fallback: true } as { fallback: boolean });
            return;
          }
          imageText = read.text;
          imageKind = read.kind;
          message = withAssistantImageText(message, read.text);
        }

        // 有机机理：在播放器里点了一处、重问、图片是有机题，或者问题本身就写明了在问机理；
        // 其余看着像化学的交给便宜的模型结合上下文判断，顺便把问题补全。
        let chemQuestion = Boolean(req.body.chemContext) || req.body.mode === "chem" || imageKind === "organic"
          || looksLikeOrganicMechanism(req.body.message) || Boolean(findOrganicLibraryItem(req.body.message));
        if (!chemQuestion && mayNeedOrganicMechanism(message, req.body.history)) {
          onStep({ id: "triage", tool: "triage", label: "理解问题", status: "running" });
          const triage = await triageOrganicQuestion(message, req.body.history, run.signal);
          onStep({ id: "triage", tool: "triage", label: "理解问题", status: "done" });
          if (triage?.draw) {
            chemQuestion = true;
            if (triage.question) message = triage.question;
          } else if (!triage) {
            chemQuestion = req.body.mode === "follow" && looksLikeOrganicFollowUp(req.body.message);
          }
        }
        if (chemQuestion) {
          const chem = await streamOrganicChem({
            userId,
            message,
            history: req.body.history,
            context: req.body.chemContext,
            skipLibrary: Boolean(req.body.skipLibrary || req.body.image),
            usage,
            signal: run.signal,
            onStep,
            onThought,
            onAnswerDelta,
          });
          // 命中内置机理没有调用模型，不算用量。
          await finish(chem, chem.fallback || (chem.chem.source === "library" && !req.body.image));
          return;
        }

        // 没开个人模式，或还没同意当前版本的说明：按普通问答处理，不读任何个人数据
        if (!personalAgentActive(permissions)) {
          const basic = await streamCampusAssistant({
            message,
            history: req.body.history,
            context: assistantContext,
            usage,
            signal: run.signal,
            onStep,
          }, onAnswerDelta);
          await finish({ ...basic, proposals: [], memoryChanges: [] } as { fallback: boolean });
          return;
        }

        const headerJwxt = String(req.headers["x-jwxt-token"] || "").trim();
        const directToken = req.browserSession?.jwxtToken
          || (headerJwxt && headerJwxt !== "cookie-session" ? headerJwxt : "")
          || null;
        const rememberedToken = directToken
          ? null
          : (await scheduleWidgetSessions.latest(userId).catch(() => null))?.token || null;

        const response = await streamCampusPersonalAgent({
          message,
          history: req.body.history,
          assistantContext,
          toolContext: {
            userId,
            username: userRow.username,
            nickname: userRow.nickname,
            studentSso: userRow.studentSso,
            role,
            schoolId: userRow.schoolId || schoolId,
            forumAccessEnabled,
            permissions,
            jwxtToken: directToken || rememberedToken,
            retriedAfterRecover: Boolean(req.body.retriedAfterRecover),
            blockedScopes: new Set(),
            needsManualJwxtReauth: false,
            signal: run.signal,
            now: new Date(),
          },
          usage,
          onStep,
          onAnswerDelta,
        });
        await finish(response);
        });
        await (ownRoute ? runWithAiRouteOverride(ownRoute.override, answer) : answer());
      } catch (innerErr) {
        if (innerErr instanceof JwxtReauthRequiredError) {
          if (quotaReservation) {
            await refundCampusAssistantQuota(userId, quotaReservation).catch(() => {});
            quotaReservation = null;
          }
          run.emit("jwxt_reauth_needed", { message: innerErr.message });
          run.finish();
          return;
        }
        throw innerErr;
      }
    } catch (error) {
      if (quotaReservation) {
        await refundCampusAssistantQuota(req.user!.userId, quotaReservation).catch(() => {});
      }
      if (!streamStarted) {
        dropAssistantRun(run);
        return next(error);
      }
      if (run.signal.aborted) {
        run.emit("error", { message: run.stoppedByUser ? "已停止" : "这次用时太久，已经停下" });
        run.finish();
        return;
      }
      const failed = req.body.keySource === "own"
        ? ownState.describe?.() ?? { message: "用自己的密钥这次没有回答成功：稍后再试、换个模型，或者先改用站内模型。", ownKey: { problem: "other" } }
        : null;
      if (failed) {
        run.emit("error", failed);
        run.finish();
        return;
      }
      const message = error instanceof Error && /^图片/u.test(error.message) ? error.message : "拾间AI暂时不可用，请稍后再试";
      run.emit("error", { message });
      run.finish();
    }
  },
);

/** 回到页面：把后台那次回答重放一遍再接着推。 */
searchRouter.get(
  "/assistant/runs/:id/stream",
  securityRateLimit("campus-assistant-history", 120, 60_000),
  (req, res, next) => {
    const run = findAssistantRun(req.user!.userId, String(req.params.id));
    if (!run) return next(Errors.notFound("这次回答已经不在了"));
    run.attach(res);
  },
);

searchRouter.post(
  "/assistant/runs/:id/stop",
  securityRateLimit("campus-assistant-history", 120, 60_000),
  (req, res) => {
    findAssistantRun(req.user!.userId, String(req.params.id))?.stop();
    ok(res, { ok: true });
  },
);

/** 浏览器核对机理没过时要求修改；每个问题最多两次，不另外扣额度。 */
searchRouter.post(
  "/assistant/chem/repair",
  securityRateLimit("campus-assistant", 20, 60_000),
  validate(z.object({
    ticket: z.string().uuid(),
    problems: z.array(z.string().trim().min(1).max(300)).min(1).max(12),
  }).strict()),
  async (req, res) => {
    const userId = req.user!.userId;
    const existing = findAssistantRun(userId, req.body.ticket);
    if (existing) {
      existing.attach(res);
      return;
    }
    const run = startAssistantRun(userId, req.body.ticket);
    run.attach(res);
    try {
      let logId: number | null = null;
      // 修改算在原来那次提问里，不另扣额度；钱记在平台头上
      const response = await metered(null, () => repairOrganicChem({
        userId,
        ticket: req.body.ticket,
        problems: req.body.problems,
        signal: run.signal,
        usage: { createdById: userId, pointCost: 0, onLog: (id) => { logId = id; } },
        onStep: (step) => run.emit("step", step),
        onThought: (delta) => run.emit("thought", { delta }),
      }));
      if (response) run.emit("done", { ...response, logId });
      else run.emit("error", { message: "这次修改的机会已经用完" });
    } catch {
      run.emit("error", { message: run.signal.aborted ? "已停止" : "修改没有完成，请稍后再试" });
    } finally {
      run.finish();
    }
  },
);

searchRouter.post(
  "/assistant/feedback",
  securityRateLimit("campus-assistant-history", 60, 60_000),
  validate(z.object({ logId: z.number().int().positive(), rating: z.enum(["up", "down"]) }).strict()),
  async (req, res, next) => {
    try {
      if (!await recordAssistantFeedback(req.body.logId, req.user!.userId, req.body.rating)) throw Errors.notFound("这条回答的记录已经不在了");
      ok(res, { ok: true });
    } catch (error) {
      next(error);
    }
  },
);

function writeAssistantEvent(res: any, event: string, payload: unknown) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  res.flush?.();
}

function mergeSearchServices(services: any[]) {
  const seen = new Set<string>();
  return services.filter((service) => {
    const key = String(service?.url || service?.code || service?.name || "").trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
