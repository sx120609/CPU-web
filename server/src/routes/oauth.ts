import { Router } from "express";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Request } from "express";
import { z } from "zod";
import { config } from "../config";
import { authOptional } from "../middleware/auth";
import { prisma } from "../prisma";
import { createAiMeter, runWithAiMeter } from "../services/aiCost";
import {
  consumeCampusAssistantQuota,
  getCampusAssistantQuotaStatus,
  refundCampusAssistantQuota,
  type CampusAssistantQuotaReservation,
} from "../services/campusAssistantQuota";
import { securityRateLimit } from "../middleware/securityRateLimit";
import { buildUserTrustSnapshot } from "../services/userTrust";
import {
  buildLearningAssistantAiRequestBody,
  learningAssistantAiBodySchema,
  learningAssistantAiResponse,
  learningAssistantPointCost,
  LEARNING_ASSISTANT_AI_INSTRUCTIONS,
  requestLearningAssistantAi,
  type LearningAssistantAiBody,
} from "../services/learningAssistantAi";
import {
  handleLearningAnswerAppeal,
  isLearningAnswerAppealBody,
  learningAnswerAppealBodySchema,
  learningAnswerAppealResponse,
  readLearningAnswerCache,
  writeLearningAnswerCache,
} from "../services/learningAnswerCache";
import { Errors, ok } from "../utils/response";
import { isServiceOAuthClientId, serviceOAuthClient, oauthClientIsValid, oauthScopesAllowed } from "../services/oauthClients";
import { buildCpudateUserInfo } from "../services/cpudateOAuth";
import { getSiteOrigin } from "../services/siteSettings";
import { registerPersonalNodeRoutes } from "./personalNode";

export const oauthRouter = Router();

const authorizationQuerySchema = z.object({
  response_type: z.literal("code"),
  client_id: z.string().min(1).max(100),
  redirect_uri: z.string().url().max(2048),
  scope: z.string().max(200).default("openid profile ai"),
  state: z.string().min(1).max(2048),
  code_challenge: z.string().min(43).max(128),
  code_challenge_method: z.literal("S256"),
});

const tokenBodySchema = z.object({
  grant_type: z.literal("authorization_code"),
  code: z.string().min(32).max(512),
  redirect_uri: z.string().url().max(2048),
  client_id: z.string().min(1).max(100),
  code_verifier: z.string().min(43).max(128),
  client_secret: z.string().max(512).optional(),
});

const revokeBodySchema = z.object({
  token: z.string().min(32).max(512),
  client_id: z.string().min(1).max(100),
  client_secret: z.string().max(512).optional(),
}).strict();

export const OAUTH_AI_INSTRUCTIONS = LEARNING_ASSISTANT_AI_INSTRUCTIONS;

function hashToken(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function redirectWithError(redirectUri: string, state: string, error: string) {
  const target = new URL(redirectUri);
  target.searchParams.set("error", error);
  target.searchParams.set("state", state);
  return target.toString();
}

function constantTimeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function bearerToken(req: Request) {
  const value = req.headers.authorization;
  return value?.startsWith("Bearer ") ? value.slice(7).trim() : "";
}

async function loadAccessToken(req: Request) {
  const raw = bearerToken(req);
  if (!raw) throw Errors.unauthorized("缺少 OAuth2 access token");
  const token = await prisma.oAuthAccessToken.findUnique({
    where: { tokenHash: hashToken(raw) },
    include: { user: true },
  });
  if (!token || token.revokedAt || token.expiresAt <= new Date()) {
    throw Errors.unauthorized("OAuth2 access token 无效或已过期");
  }
  await prisma.oAuthAccessToken.update({ where: { id: token.id }, data: { lastUsedAt: new Date() } });
  if (["banned", "deleting", "deleted"].includes(token.user.status)) throw Errors.forbidden("账号不可用");
  if (isServiceOAuthClientId(token.clientId) && !serviceOAuthClient(token.clientId)) throw Errors.unauthorized("站点授权已停用");
  return token;
}

oauthRouter.get("/authorize", authOptional, async (req, res, next) => {
  try {
    const input = authorizationQuerySchema.parse(req.query);
    if (!oauthClientIsValid(input.client_id, input.redirect_uri)) {
      throw Errors.badRequest("client_id 或 redirect_uri 无效");
    }
    const requestedScopes = new Set(input.scope.split(/\s+/).filter(Boolean));
    if (!oauthScopesAllowed(input.client_id, [...requestedScopes])) {
      return res.redirect(redirectWithError(input.redirect_uri, input.state, "invalid_scope"));
    }
    if (!req.user) return res.redirect(`/login?redirect=${encodeURIComponent(req.originalUrl)}`);
    const code = randomBytes(48).toString("base64url");
    await prisma.oAuthAuthorizationCode.create({
      data: {
        codeHash: hashToken(code),
        clientId: input.client_id,
        redirectUri: input.redirect_uri,
        userId: req.user.userId,
        scope: [...requestedScopes].join(" "),
        codeChallenge: input.code_challenge,
        codeChallengeMethod: input.code_challenge_method,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const target = new URL(input.redirect_uri);
    target.searchParams.set("code", code);
    target.searchParams.set("state", input.state);
    return res.redirect(target.toString());
  } catch (error) {
    next(error);
  }
});

oauthRouter.post("/token", async (req, res, next) => {
  try {
    const input = tokenBodySchema.parse(req.body);
    if (!oauthClientIsValid(input.client_id, input.redirect_uri)) throw Errors.badRequest("客户端参数无效");
    const service = serviceOAuthClient(input.client_id);
    if (service && !constantTimeEqual(input.client_secret || "", service.secret)) {
      throw Errors.unauthorized("站点客户端认证失败");
    }
    const record = await prisma.oAuthAuthorizationCode.findUnique({ where: { codeHash: hashToken(String(input.code)) } });
    if (!record || record.usedAt || record.expiresAt <= new Date() || record.clientId !== input.client_id || record.redirectUri !== input.redirect_uri) {
      throw Errors.badRequest("authorization code 无效或已使用");
    }
    const expectedChallenge = createHash("sha256").update(input.code_verifier).digest("base64url");
    if (!constantTimeEqual(expectedChallenge, record.codeChallenge)) throw Errors.badRequest("PKCE 校验失败");
    const account = await prisma.user.findUnique({ where: { id: record.userId }, select: { status: true } });
    if (!account || ["banned", "deleting", "deleted"].includes(account.status)) throw Errors.forbidden("账号不可用");
    if (!oauthScopesAllowed(record.clientId, record.scope.split(/\s+/).filter(Boolean))) throw Errors.forbidden("授权范围无效");
    const consumed = await prisma.oAuthAuthorizationCode.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (consumed.count !== 1) throw Errors.badRequest("authorization code 无效或已使用");
    const accessToken = randomBytes(48).toString("base64url");
    await prisma.oAuthAccessToken.create({
      data: {
        tokenHash: hashToken(accessToken),
        clientId: record.clientId,
        userId: record.userId,
        scope: record.scope,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    });
    return res.json({
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: 30 * 24 * 60 * 60,
      scope: record.scope,
    });
  } catch (error) {
    next(error);
  }
});

oauthRouter.post("/revoke", async (req, res, next) => {
  try {
    const input = revokeBodySchema.parse(req.body);
    const service = serviceOAuthClient(input.client_id);
    if (input.client_id !== config.oauthClientId && !service) throw Errors.badRequest("客户端参数无效");
    if (service && !constantTimeEqual(input.client_secret || "", service.secret)) throw Errors.unauthorized("站点客户端认证失败");
    await prisma.oAuthAccessToken.updateMany({
      where: { tokenHash: hashToken(input.token), clientId: input.client_id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return res.status(200).json({});
  } catch (error) {
    next(error);
  }
});

oauthRouter.get("/userinfo", async (req, res, next) => {
  try {
    const token = await loadAccessToken(req);
    if (!token.scope.split(/\s+/).includes("profile")) throw Errors.forbidden("token 没有 profile scope");
    res.setHeader("Cache-Control", "no-store");
    if (serviceOAuthClient(token.clientId)) {
      if (token.clientId === config.cpudateOAuthClientId) {
        return ok(res, buildCpudateUserInfo(token.user, getSiteOrigin() || "https://cputime.cn"));
      }
      return ok(res, { sub: String(token.userId), user: { id: token.userId, nickname: token.user.nickname, avatar: token.user.avatar } });
    }
    const quota = await getCampusAssistantQuotaStatus(token.userId);
    return ok(res, {
      sub: String(token.userId),
      user: {
        id: token.user.id,
        nickname: token.user.nickname,
        avatar: token.user.avatar,
        ...buildUserTrustSnapshot(token.user),
      },
      level: quota.level,
      levelName: quota.levelName,
      aiBalance: quota.totalRemaining,
      dailyQuota: quota.dailyQuota,
      usedToday: quota.used,
      dailyRemaining: quota.remaining,
      assistantPoints: quota.points,
    });
  } catch (error) {
    next(error);
  }
});

oauthRouter.post("/v1/responses", securityRateLimit("oauth-ai", 20, 60_000), async (req, res, next) => {
  let quotaReservation: CampusAssistantQuotaReservation | null = null;
  let userId = 0;
  let quotaRefunded = false;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let responseCompleted = false;
  try {
    const token = await loadAccessToken(req);
    userId = token.userId;
    if (!token.scope.split(/\s+/).includes("ai")) throw Errors.forbidden("token 没有 ai scope");
    if (isLearningAnswerAppealBody(req.body)) {
      // 答案申诉：AI 三轮复核，不扣额度；返还的点数在复核里按判决发放
      const appeal = learningAnswerAppealBodySchema.parse(req.body);
      const controller = new AbortController();
      timeout = setTimeout(() => controller.abort(), 120_000);
      res.on("close", () => {
        if (!responseCompleted) controller.abort();
      });
      const outcome = await handleLearningAnswerAppeal(token.userId, appeal, controller.signal);
      clearTimeout(timeout);
      timeout = undefined;
      responseCompleted = true;
      res.setHeader("Cache-Control", "no-store");
      return res.json(learningAnswerAppealResponse(outcome));
    }
    const body = learningAssistantAiBodySchema.parse(req.body);
    const requestedPointCost = learningAssistantPointCost(body.reasoningEffort);
    const consumedQuota = await consumeCampusAssistantQuota(token.userId, new Date(), requestedPointCost);
    quotaReservation = consumedQuota.reservation;
    // 同一道客观题已有答案：照常扣额度，只是不再调用模型
    const cached = await readLearningAnswerCache(body);
    if (cached) {
      responseCompleted = true;
      res.setHeader("Cache-Control", "no-store");
      return res.json(learningAssistantAiResponse(cached.outputText, cached.meta));
    }
    const controller = new AbortController();
    timeout = setTimeout(() => controller.abort(), 120_000);
    res.on("close", () => {
      if (!responseCompleted) controller.abort();
    });
    const aiResult = await runWithAiMeter(createAiMeter(quotaReservation?.source === "points"), () => requestLearningAssistantAi(body, token.clientId, controller.signal, {
      createdById: token.userId,
      targetLabel: "学习通答题 · 已登录客户端",
      pointCost: quotaReservation?.source === "points" ? (quotaReservation.pointCost ?? requestedPointCost) : 0,
    }));
    res.status(aiResult.status);
    res.setHeader("Content-Type", aiResult.contentType);
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("X-Accel-Buffering", "no");
    if (!aiResult.ok) {
      await refundCampusAssistantQuota(token.userId, quotaReservation);
      quotaRefunded = true;
      if (timeout) clearTimeout(timeout);
      timeout = undefined;
      responseCompleted = true;
      return res.send(aiResult.errorBody);
    }
    if (timeout) clearTimeout(timeout);
    timeout = undefined;
    const cacheMeta = await writeLearningAnswerCache(body, aiResult.outputText || "");
    const result = res.json(learningAssistantAiResponse(aiResult.outputText || "", cacheMeta));
    responseCompleted = true;
    return result;
  } catch (error) {
    if (timeout) clearTimeout(timeout);
    if (quotaReservation && !quotaRefunded && !responseCompleted) {
      await refundCampusAssistantQuota(userId, quotaReservation).catch(() => {});
    }
    next(error);
  }
});

registerPersonalNodeRoutes(oauthRouter, loadAccessToken);

export function buildOAuthAiRequestBody(body: LearningAssistantAiBody, model: string, endpoint: string) {
  return buildLearningAssistantAiRequestBody(body, model, endpoint);
}
