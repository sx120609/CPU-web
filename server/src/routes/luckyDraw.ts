import { Router, type Request } from "express";
import { z } from "zod";
import { authRequired } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { securityRateLimit } from "../middleware/securityRateLimit";
import { ok } from "../utils/response";
import { requestSchoolId } from "../schools/modules";
import { isPlatformAdmin } from "../schools/store";
import { campaignDetail, checkIn, submitClaim } from "../services/luckyDraw/service";

/** 站内抽奖活动（/campaign 页）。挂在 authOptional 后面：没登录也能看奖品和规则。 */
export const luckyDrawRouter = Router();

luckyDrawRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

function viewerOf(req: Request) {
  if (!req.user) return null;
  return { userId: req.user.userId, schoolId: requestSchoolId(req), isAdmin: isPlatformAdmin(req.user) };
}

const slugSchema = z.string().trim().regex(/^[a-z0-9][a-z0-9-]{0,47}$/u);

luckyDrawRouter.get("/current", securityRateLimit("lucky-draw-view", 120, 60_000), async (req, res, next) => {
  try { ok(res, await campaignDetail(undefined, viewerOf(req))); } catch (error) { next(error); }
});

luckyDrawRouter.post(
  "/checkin",
  authRequired,
  securityRateLimit("lucky-draw-checkin", 30, 60_000),
  validate(z.object({ token: z.string().trim().min(6).max(64), slug: slugSchema.optional() })),
  async (req, res, next) => {
    try {
      ok(res, await checkIn(req.body.slug, req.body.token, { userId: req.user!.userId, schoolId: requestSchoolId(req) }));
    } catch (error) { next(error); }
  },
);

luckyDrawRouter.get("/:slug", securityRateLimit("lucky-draw-view", 120, 60_000), async (req, res, next) => {
  try {
    const slug = slugSchema.parse(req.params.slug);
    ok(res, await campaignDetail(slug, viewerOf(req)));
  } catch (error) { next(error); }
});

const claimSchema = z.object({
  method: z.enum(["mail", "pickup"]),
  name: z.string().trim().min(1, "填一下收件人").max(40),
  phone: z.string().trim().regex(/^[0-9+\-\s]{6,20}$/u, "手机号格式不对"),
  address: z.string().trim().max(200).nullable().optional(),
  note: z.string().trim().max(200).nullable().optional(),
}).strict();

luckyDrawRouter.post(
  "/:slug/claim",
  authRequired,
  securityRateLimit("lucky-draw-claim", 10, 60_000),
  validate(claimSchema),
  async (req, res, next) => {
    try {
      const slug = slugSchema.parse(req.params.slug);
      await submitClaim(slug, req.user!.userId, req.body);
      ok(res, await campaignDetail(slug, viewerOf(req)));
    } catch (error) { next(error); }
  },
);
