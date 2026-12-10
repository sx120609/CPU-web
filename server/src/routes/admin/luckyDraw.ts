import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../prisma";
import { adminOnly } from "../../middleware/admin";
import { validate } from "../../middleware/validate";
import { Errors, ok } from "../../utils/response";
import { generateCheckpointToken } from "../../services/luckyDraw/draw";
import { LUCKY_DRAW_TASKS } from "../../services/luckyDraw/tasks";
import {
  adminCampaignList,
  adminWinners,
  campaignStats,
  drawCampaign,
  forfeitAndRedraw,
  markDelivered,
  saveCampaign,
  setCampaignPublished,
} from "../../services/luckyDraw/service";

/** 后台「抽奖活动」：只有平台管理员能用（活动面向所有学校，走平台服务号）。 */
export const luckyDrawAdminRouter = Router();
luckyDrawAdminRouter.use(adminOnly);

const idParam = z.coerce.number().int().positive();

const campaignSchema = z.object({
  slug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{0,47}$/u, "网址名只能用小写字母、数字和连字符"),
  title: z.string().trim().min(2).max(60),
  summary: z.string().trim().max(200).default(""),
  rules: z.string().trim().max(5000).default(""),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  drawAt: z.coerce.date(),
  claimDays: z.number().int().min(1).max(60).default(7),
  tasks: z.array(z.string()).max(20).default([]),
  schoolIds: z.array(z.string().trim().min(1).max(40)).max(50).default([]),
  checkpointBonusAt: z.number().int().min(0).max(100).default(0),
  maxTicketsPerUser: z.number().int().min(1).max(200).default(20),
  prizes: z.array(z.object({
    rank: z.number().int().min(0).max(9),
    name: z.string().trim().min(1).max(60),
    quantity: z.number().int().min(1).max(1000),
    note: z.string().trim().max(200).default(""),
    imageUrl: z.string().trim().max(500).nullable().optional().transform((value) => value || null),
  })).max(20).default([]),
}).strict();

luckyDrawAdminRouter.get("/", async (_req, res, next) => {
  try {
    ok(res, {
      campaigns: await adminCampaignList(),
      tasks: LUCKY_DRAW_TASKS.map((task) => ({ key: task.key, title: task.title, detail: task.detail })),
    });
  } catch (error) { next(error); }
});

luckyDrawAdminRouter.post("/", validate(campaignSchema), async (req, res, next) => {
  try { ok(res, await saveCampaign(null, req.body)); } catch (error) { next(error); }
});

luckyDrawAdminRouter.put("/:id", validate(campaignSchema), async (req, res, next) => {
  try { ok(res, await saveCampaign(idParam.parse(req.params.id), req.body)); } catch (error) { next(error); }
});

luckyDrawAdminRouter.post("/:id/publish", validate(z.object({ published: z.boolean() }).strict()), async (req, res, next) => {
  try {
    await setCampaignPublished(idParam.parse(req.params.id), req.body.published);
    ok(res, true);
  } catch (error) { next(error); }
});

luckyDrawAdminRouter.delete("/:id", async (req, res, next) => {
  try {
    const id = idParam.parse(req.params.id);
    const campaign = await prisma.luckyDrawCampaign.findUnique({ where: { id }, select: { status: true, _count: { select: { tickets: true } } } });
    if (!campaign) throw Errors.notFound("活动不存在");
    if (campaign.status !== "draft" || campaign._count.tickets > 0) throw Errors.conflict("只能删除没发过码的草稿；已公开的活动先撤回");
    await prisma.luckyDrawCampaign.delete({ where: { id } });
    ok(res, true);
  } catch (error) { next(error); }
});

luckyDrawAdminRouter.get("/:id/stats", async (req, res, next) => {
  try { ok(res, await campaignStats(idParam.parse(req.params.id))); } catch (error) { next(error); }
});

// ---- 打卡点 ----

const checkpointSchema = z.object({
  name: z.string().trim().min(1).max(40),
  place: z.string().trim().max(120).default(""),
  schoolId: z.string().trim().max(40).nullable().optional().transform((value) => value || null),
  enabled: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(9999).default(0),
}).strict();

luckyDrawAdminRouter.get("/:id/checkpoints", async (req, res, next) => {
  try {
    const campaignId = idParam.parse(req.params.id);
    const [checkpoints, counts] = await Promise.all([
      prisma.luckyDrawCheckpoint.findMany({ where: { campaignId }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
      prisma.luckyDrawTicket.groupBy({ by: ["source"], where: { campaignId, source: { startsWith: "spot:" } }, _count: { _all: true } }),
    ]);
    const countBy = new Map(counts.map((row) => [row.source, row._count._all]));
    ok(res, checkpoints.map((spot) => ({ ...spot, checkins: countBy.get(`spot:${spot.id}`) ?? 0 })));
  } catch (error) { next(error); }
});

luckyDrawAdminRouter.post("/:id/checkpoints", validate(checkpointSchema), async (req, res, next) => {
  try {
    const campaignId = idParam.parse(req.params.id);
    const campaign = await prisma.luckyDrawCampaign.findUnique({ where: { id: campaignId }, select: { id: true } });
    if (!campaign) throw Errors.notFound("活动不存在");
    ok(res, await prisma.luckyDrawCheckpoint.create({ data: { ...req.body, campaignId, token: generateCheckpointToken() } }));
  } catch (error) { next(error); }
});

luckyDrawAdminRouter.put("/:id/checkpoints/:spotId", validate(checkpointSchema), async (req, res, next) => {
  try {
    const campaignId = idParam.parse(req.params.id);
    const id = idParam.parse(req.params.spotId);
    const changed = await prisma.luckyDrawCheckpoint.updateMany({ where: { id, campaignId }, data: req.body });
    if (changed.count !== 1) throw Errors.notFound("打卡点不存在");
    ok(res, true);
  } catch (error) { next(error); }
});

/** 换一个二维码口令：旧卡片作废（比如卡片被拍了到处传）。 */
luckyDrawAdminRouter.post("/:id/checkpoints/:spotId/rotate", async (req, res, next) => {
  try {
    const campaignId = idParam.parse(req.params.id);
    const id = idParam.parse(req.params.spotId);
    const changed = await prisma.luckyDrawCheckpoint.updateMany({ where: { id, campaignId }, data: { token: generateCheckpointToken() } });
    if (changed.count !== 1) throw Errors.notFound("打卡点不存在");
    ok(res, true);
  } catch (error) { next(error); }
});

luckyDrawAdminRouter.delete("/:id/checkpoints/:spotId", async (req, res, next) => {
  try {
    const campaignId = idParam.parse(req.params.id);
    const id = idParam.parse(req.params.spotId);
    const used = await prisma.luckyDrawTicket.count({ where: { campaignId, source: `spot:${id}` } });
    if (used > 0) throw Errors.conflict("已经有人在这里打过卡，停用即可，不能删除");
    const removed = await prisma.luckyDrawCheckpoint.deleteMany({ where: { id, campaignId } });
    if (removed.count !== 1) throw Errors.notFound("打卡点不存在");
    ok(res, true);
  } catch (error) { next(error); }
});

// ---- 开奖与发奖 ----

luckyDrawAdminRouter.post("/:id/draw", async (req, res, next) => {
  try { ok(res, await drawCampaign(idParam.parse(req.params.id))); } catch (error) { next(error); }
});

luckyDrawAdminRouter.get("/:id/winners", async (req, res, next) => {
  try { ok(res, await adminWinners(idParam.parse(req.params.id))); } catch (error) { next(error); }
});

luckyDrawAdminRouter.post("/:id/winners/:winnerId/deliver", validate(z.object({ note: z.string().trim().max(200).nullable().optional() }).strict()), async (req, res, next) => {
  try {
    const campaignId = idParam.parse(req.params.id);
    const winnerId = idParam.parse(req.params.winnerId);
    const winner = await prisma.luckyDrawWinner.findFirst({ where: { id: winnerId, campaignId }, select: { id: true } });
    if (!winner) throw Errors.notFound("中奖记录不存在");
    await markDelivered(winnerId, req.body.note?.trim() || null);
    ok(res, true);
  } catch (error) { next(error); }
});

luckyDrawAdminRouter.post("/:id/winners/:winnerId/redraw", async (req, res, next) => {
  try {
    const campaignId = idParam.parse(req.params.id);
    const winnerId = idParam.parse(req.params.winnerId);
    const winner = await prisma.luckyDrawWinner.findFirst({ where: { id: winnerId, campaignId }, select: { id: true } });
    if (!winner) throw Errors.notFound("中奖记录不存在");
    ok(res, await forfeitAndRedraw(winnerId));
  } catch (error) { next(error); }
});
