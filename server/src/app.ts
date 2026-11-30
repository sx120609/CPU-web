import express from "express";
import morgan from "morgan";
import compression from "compression";
import path from "node:path";
import { existsSync } from "node:fs";
import { errorHandler } from "./middleware/error";
import { createServiceDiagnostics } from "./middleware/serviceDiagnostics";
import { androidUpdateGate } from "./middleware/androidUpdate";
import { router, apiAdmissionPaths } from "./routes";
import { shareRouter } from "./routes/share";
import { workshopRouter, workshopRuntimeRouter } from "./routes/workshop";
import { androidDownloadHandler, LEGACY_ANDROID_DOWNLOAD_PATH } from "./routes/androidDownload";
import { qqBotAdReportRouter } from "./routes/qqbotAdReport";
import { qqBotAiReplyRouter } from "./routes/qqbotAiReply";
import { isDev } from "./config";
import { getDatabaseMaintenanceMessage, isDatabaseMaintenanceActive } from "./services/maintenance";
import { filestoreHandler } from "./services/filestore";
import { startForumImageModerationPoller } from "./services/imageModeration";
import { startForumVideoModerationPoller } from "./services/videoModeration";
import { uploadAssetHandler } from "./services/mediaStorage";
import {
  createWebStaticCosHandler,
  createWebStaticIndexHandler,
  createWebStaticPublicCosHandler,
} from "./services/webStaticCos";
import { applyPageSeo, loadSitemapXml, renderRobotsTxt } from "./services/seo";
import { startQqNotificationPoller } from "./services/qqbot";
import { startSponsorOrderExpiryPoller } from "./services/sponsor";
import { startForumSubmissionReviewPoller } from "./services/forumSubmissionReview";
import { startForumAiAnswerPoller } from "./services/forumAiAnswer";
import { startDirectMessageSubmissionReviewPoller } from "./services/directMessageSubmissionReview";
import { startNicknameReviewPoller } from "./services/nicknameReview";
import { startProfileReviewPoller } from "./services/profileReview";
import { startRuntimeSync } from "./services/runtimeSync";
import { fail } from "./utils/response";
import { browserSessionMiddleware, requestOriginAndCsrfProtection } from "./middleware/browserSession";
import { createSchoolManifestHandler } from "./services/schoolManifest";
import { authOptional } from "./middleware/auth";
import { createAdmissionControl } from "./middleware/admissionControl";
import { receiveCspReport, securityHeaders } from "./middleware/securityHeaders";
import { voiceHubProxyMiddleware } from "./services/voiceHubProxy";
import { startWechatNotificationPoller } from "./services/wechatService";
import { startNextReminderRelay } from "./services/nextReminders";
import { prisma } from "./prisma";
import { isRedisConfigured, readRedisString } from "./services/redis";
import { createDeploymentRelay } from "./utils/deploymentRelay";
import { remoteGateway } from "./services/jwxtGatewayTransport";
import { getJwxtAgentRuntimeConfig } from "./services/jwxtAgentConfig";
import { getJwxtAgentState } from "./services/jwxtAgentGateway";
import { summarizeJwxtAgents } from "./services/jwxtAgentSummary";
import { readAssistantUpstreamSummary } from "./services/assistantUpstreamSummary";
import { getQqBotDeploymentStatus } from "./services/qqbot/connection";
import { startLiveActivityPushScheduler } from "./services/liveActivityPush";
import { startHarmonyLiveViewScheduler } from "./services/harmonyLiveView";
import { startIosClientStatsPrunePoller } from "./services/iosClientStats";
import { startAndroidClientStatsPrunePoller } from "./services/androidClientStats";
import { startHarmonyClientStatsPrunePoller } from "./services/harmonyClientStats";
import { startDesktopInstallReportPrunePoller } from "./services/desktopInstallReports";
import { startLogRetentionSweeper } from "./services/logRetention";
import { startDurableRedisTrim } from "./services/cache";
import { requireSchoolModule } from "./schools/modules";

export function startAppWorkers() {
  startForumImageModerationPoller();
  startForumVideoModerationPoller();
  startForumSubmissionReviewPoller();
  startForumAiAnswerPoller();
  startDirectMessageSubmissionReviewPoller();
  startNicknameReviewPoller();
  startProfileReviewPoller();
  startQqNotificationPoller();
  startWechatNotificationPoller();
  startNextReminderRelay();
  startSponsorOrderExpiryPoller();
  startLiveActivityPushScheduler();
  startHarmonyLiveViewScheduler();
  startIosClientStatsPrunePoller();
  startAndroidClientStatsPrunePoller();
  startHarmonyClientStatsPrunePoller();
  startDesktopInstallReportPrunePoller();
  startLogRetentionSweeper();
  startDurableRedisTrim();
}

export function createApp(options: { workers?: boolean } = {}) {
  const app = express();
  const deploymentRelay = createDeploymentRelay();
  app.use(deploymentRelay.middleware);

  // VoiceHub 需要保留原始请求体（音乐导入、上传等），因此必须在 JSON 解析器之前转发。
  // Nuxt 的内联启动配置不能套用主站 SPA 的 CSP；保留子应用自己的响应策略。
  app.use(voiceHubProxyMiddleware);

  // 部署脚本的反向代理位于本机/私网；不要信任公网客户端伪造的 X-Forwarded-For。
  app.set("trust proxy", "loopback, linklocal, uniquelocal");
  app.use(securityHeaders);
  app.use("/api", androidUpdateGate);
  app.use(compression({
    threshold: 1024,
  }));
  app.use(createServiceDiagnostics().middleware);
  app.use((req, res, next) => {
    if (!isDatabaseMaintenanceActive()) return next();
    if (req.path === "/api/health") return next();
    return fail(res, 5030, getDatabaseMaintenanceMessage(), 503);
  });
  // 过载时的全站准入（见 middleware/admissionControl.ts），所有公开动态入口共用一个实例、各自成组。
  const admission = createAdmissionControl({}, [...apiAdmissionPaths, "/api/security", "/api/workshop", "/share", "/uploads", "/qqbot", "/filestore"]);
  app.use(["/share", "/uploads", "/qqbot"], admission.middleware);
  app.use(
    "/filestore",
    browserSessionMiddleware,
    admission.middleware,
    requestOriginAndCsrfProtection,
    (req, res, next) => {
      if (req.path.startsWith("/api/")) res.setHeader("Cache-Control", "no-store");
      next();
    },
    filestoreHandler,
  );
  // 作品资源只认短期运行凭据，不加载主站会话；沙箱响应自行设置隔离策略。
  app.use("/api/workshop-runtime", workshopRuntimeRouter);
  // 准入要在解析请求体之前决定，被拒的请求不再读取正文；先加载浏览器会话，才能区分 Cookie 登录用户与匿名请求。
  app.use("/api", browserSessionMiddleware, admission.middleware);
  // 未登录的认证入口只接收账号、验证码和加密凭据，先用小上限解析；已解析的请求会被全局解析器跳过。
  app.use("/api/auth", express.json({ limit: "1mb" }));
  // 桌面端截图保持原始 PNG（最大 8MB）；Base64 与 JSON 封装后会略高于 10MB。
  app.use(express.json({ limit: "12mb" }));
  app.use(express.urlencoded({ extended: false }));
  app.post(
    "/api/security/csp-report",
    express.json({ type: ["application/csp-report", "application/reports+json"], limit: "32kb" }),
    receiveCspReport,
  );
  app.use("/api", requestOriginAndCsrfProtection);
  app.use("/api/workshop", requireSchoolModule("workshop"), workshopRouter);
  app.use(["/api/auth", "/api/user", "/api/jwxt", "/api/admin", "/api/courses/sync", "/api/live-activities"], (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
    next();
  });
  if (isDev) app.use(morgan("dev"));

  app.use("/uploads", uploadAssetHandler);
  app.get(LEGACY_ANDROID_DOWNLOAD_PATH, androidDownloadHandler);

  app.get("/api/health", (_req, res) => {
    res.json({ code: 0, data: { ok: true, ts: Date.now() }, message: "" });
  });

  app.get("/api/ready", async (_req, res) => {
    try {
      if (remoteGateway) await remoteGateway.refresh();
      await prisma.$queryRaw`SELECT 1`;
      if (isRedisConfigured() && !(await readRedisString("deployment-readiness")).available) {
        throw new Error("Redis unavailable");
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ code: 0, data: { ready: true, commit: process.env.CPU_WEB_RELEASE_SHA || "", relayInFlight: deploymentRelay.inFlight(), qqbot: await getQqBotDeploymentStatus(), jwxtAgents: summarizeJwxtAgents(getJwxtAgentRuntimeConfig().agents, getJwxtAgentState), assistantUpstreams: await readAssistantUpstreamSummary().catch(() => null) }, message: "" });
    } catch {
      res.status(503).json({ code: 5030, data: { ready: false }, message: "Service is not ready" });
    }
  });

  app.get("/10b0f912e73a202f7040913a82166673.txt", (_req, res) => {
    res.type("text/plain; charset=utf-8");
    res.send("9abfb616e9ac54f49df77561d1d73d364e38f9a4");
  });

  app.get("/robots.txt", (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.type("text/plain; charset=utf-8").send(renderRobotsTxt());
  });

  app.get("/sitemap.xml", async (_req, res, next) => {
    try {
      const xml = await loadSitemapXml();
      res.setHeader("Cache-Control", "public, max-age=900");
      res.type("application/xml; charset=utf-8").send(xml);
    } catch (error) {
      next(error);
    }
  });

  app.use("/share", shareRouter);
  app.use("/qqbot/ad-report", browserSessionMiddleware, authOptional, qqBotAdReportRouter);
  app.use("/qqbot/ai-reply", qqBotAiReplyRouter);
  app.use("/api", router);
  startRuntimeSync();
  if (options.workers !== false) startAppWorkers();

  app.use("/api/*", (_req, res) => {
    res.status(404).json({ code: 4004, data: null, message: "接口不存在" });
  });

  // 生产模式：直接 serve 前端 dist（避免再起 nginx）
  if (!isDev) {
    // 候选 dist 路径（兼容从 server/ 或项目根启动）
    const candidates = [
      ...(process.env.CPU_WEB_DIST ? [path.resolve(process.env.CPU_WEB_DIST)] : []),
      path.resolve(process.cwd(), "../web/dist"),
      path.resolve(process.cwd(), "web/dist"),
      path.resolve(__dirname, "../../web/dist"),
    ];
    const dist = candidates.find((p) => existsSync(p));
    if (dist) {
      console.log(`📦 静态资源目录: ${dist}`);
      app.use("/assets", createWebStaticCosHandler(dist));
      // 带学校参数的 manifest 换成那所学校的品牌，要在静态文件之前接住。
      app.get("/manifest-v3.webmanifest", createSchoolManifestHandler(dist));
      app.use(createWebStaticPublicCosHandler(dist));
      const webStaticIndexHandler = createWebStaticIndexHandler(dist, undefined, (html, req) => applyPageSeo(html, req.path));
      app.get(["/", "/index.html"], webStaticIndexHandler);
      app.use(express.static(dist, {
        index: false,
        maxAge: "1h",
        setHeaders(res, filePath) {
          const normalized = filePath.split(path.sep).join("/");
          if (normalized.includes("/assets/")) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
            return;
          }
          // 条款等独立页面发布后要立刻生效：让浏览器和前置缓存按 ETag 校验，不按时长保留旧副本。
          if (normalized.endsWith(".html")) {
            res.setHeader("Cache-Control", "no-cache");
            return;
          }
          if (normalized.endsWith("/sw.js")) {
            res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
          }
        },
      }));
      // SPA fallback：非 /api 路径全部返回 index.html
      app.get(/^\/(?!api).*/, webStaticIndexHandler);
    } else {
      console.warn("⚠️  未找到 web/dist，前端可能未构建");
    }
  }

  app.use(errorHandler);
  return app;
}
