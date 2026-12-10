// 站内抽奖活动：发码、打卡、活动页数据、领奖、开奖与补抽。
import type { LuckyDrawCampaign, Prisma } from "@prisma/client";
import { prisma } from "../../prisma";
import { Errors } from "../../utils/response";
import { getSchool } from "../../schools/registry";
import {
  generateDrawSeed,
  generateTicketCode,
  runDraw,
  ticketListHash,
} from "./draw";
import {
  isLuckyDrawTaskKey,
  taskForRequest,
  tasksForSchool,
  ticketSourceLabel,
  type LuckyDrawTaskKey,
} from "./tasks";

export type LuckyDrawPhase = "draft" | "upcoming" | "running" | "ended" | "drawn";

export function parseStringList(value: string | null | undefined): string[] {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export function campaignPhase(campaign: Pick<LuckyDrawCampaign, "status" | "startsAt" | "endsAt">, now = new Date()): LuckyDrawPhase {
  if (campaign.status === "drawn") return "drawn";
  if (campaign.status !== "published") return "draft";
  if (now < campaign.startsAt) return "upcoming";
  if (now > campaign.endsAt) return "ended";
  return "running";
}

export function campaignOpenToSchool(campaign: Pick<LuckyDrawCampaign, "schoolIds">, schoolId: string | null | undefined) {
  const schoolIds = parseStringList(campaign.schoolIds);
  return !schoolIds.length || (Boolean(schoolId) && schoolIds.includes(String(schoolId)));
}

function campaignTasksFor(campaign: Pick<LuckyDrawCampaign, "tasks">, schoolId: string | null | undefined) {
  return tasksForSchool(parseStringList(campaign.tasks), schoolId ? getSchool(schoolId).academicViews : null);
}

/** 奖项名：1 → 一等奖。 */
export function prizeRankLabel(rank: number) {
  const names = ["特等奖", "一等奖", "二等奖", "三等奖", "四等奖", "五等奖", "六等奖", "七等奖", "八等奖", "九等奖"];
  return names[rank] ?? `${rank} 等奖`;
}

/** 公布中奖名单时的昵称：只留第一个字。 */
export function maskNickname(nickname: string | null | undefined) {
  const chars = Array.from(String(nickname || "").trim());
  if (!chars.length) return "拾间同学";
  return `${chars[0]}${"*".repeat(Math.min(Math.max(chars.length - 1, 1), 3))}`;
}

export function claimDeadline(winner: { createdAt: Date }, campaign: { claimDays: number }) {
  return new Date(winner.createdAt.getTime() + campaign.claimDays * 24 * 60 * 60 * 1000);
}

// ---------------------------------------------------------------------------
// 进行中的活动：每个请求结束时都可能要查，缓存一会儿。

let runningCache: { at: number; list: LuckyDrawCampaign[] } | null = null;
const RUNNING_CACHE_MS = 30_000;

export function invalidateLuckyDrawCache() {
  runningCache = null;
}

async function runningCampaigns(now = new Date()) {
  if (!runningCache || now.getTime() - runningCache.at > RUNNING_CACHE_MS) {
    const list = await prisma.luckyDrawCampaign.findMany({
      where: { status: "published", endsAt: { gte: now } },
      orderBy: { startsAt: "asc" },
    });
    runningCache = { at: now.getTime(), list };
  }
  return runningCache.list.filter((campaign) => campaignPhase(campaign, now) === "running");
}

// ---------------------------------------------------------------------------
// 发码

function isUniqueViolation(error: unknown) {
  return String((error as { code?: unknown })?.code || "") === "P2002";
}

/** 给这个人发一个来源为 source 的码；已经有了就不再发，到每人上限也不发。返回是否新发了。 */
export async function grantTicket(campaign: Pick<LuckyDrawCampaign, "id" | "maxTicketsPerUser">, userId: number, source: string) {
  const where = { campaignId_userId_source: { campaignId: campaign.id, userId, source } };
  if (await prisma.luckyDrawTicket.findUnique({ where, select: { id: true } })) return false;
  const held = await prisma.luckyDrawTicket.count({ where: { campaignId: campaign.id, userId } });
  if (held >= campaign.maxTicketsPerUser) return false;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      await prisma.luckyDrawTicket.create({
        data: { campaignId: campaign.id, userId, source, code: generateTicketCode() },
      });
      return true;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // 同一来源被并发的另一个请求抢先发了，或者码撞了：前者结束，后者换个码重试。
      if (await prisma.luckyDrawTicket.findUnique({ where, select: { id: true } })) return false;
    }
  }
  throw new Error("抽奖码生成失败");
}

async function agendaAddedSince(userId: number, since: Date) {
  const count = await prisma.nextSyncRecord.count({
    where: { userId, collection: "agenda", deletedAt: null, createdAt: { gte: since } },
  });
  return count > 0;
}

async function wechatBound(userId: number) {
  const binding = await prisma.wechatBinding.findUnique({ where: { userId }, select: { enabled: true, subscribed: true } });
  return Boolean(binding?.enabled && binding.subscribed);
}

/** 只能查库确认的任务。 */
async function taskVerified(task: LuckyDrawTaskKey, userId: number, campaign: LuckyDrawCampaign) {
  if (task === "agenda") return agendaAddedSince(userId, campaign.startsAt);
  if (task === "wechat") return wechatBound(userId);
  return true;
}

/**
 * 每个接口请求成功结束后调用：如果它完成了进行中活动的某项任务，就发码。
 * 出错只记日志，不影响请求本身。
 */
export async function observeLuckyDrawRequest(input: { method: string; path: string; userId: number; schoolId?: string | null }) {
  const task = taskForRequest(input.method, input.path);
  if (!task) return;
  const campaigns = await runningCampaigns();
  for (const campaign of campaigns) {
    if (!campaignOpenToSchool(campaign, input.schoolId)) continue;
    if (!campaignTasksFor(campaign, input.schoolId).some((item) => item.key === task)) continue;
    if (!(await taskVerified(task, input.userId, campaign))) continue;
    await grantTicket(campaign, input.userId, `task:${task}`);
  }
}

/** 打开活动页时补发：报到，以及只能查库确认的任务。 */
async function reconcileTasks(campaign: LuckyDrawCampaign, userId: number, schoolId: string) {
  if (campaignPhase(campaign) !== "running" || !campaignOpenToSchool(campaign, schoolId)) return;
  for (const task of campaignTasksFor(campaign, schoolId)) {
    if (task.key !== "join" && task.key !== "agenda" && task.key !== "wechat") continue;
    if (await taskVerified(task.key, userId, campaign)) await grantTicket(campaign, userId, `task:${task.key}`);
  }
}

// ---------------------------------------------------------------------------
// 活动页

type Viewer = { userId: number; schoolId: string; isAdmin: boolean } | null;

async function findCampaignForViewer(slug: string | undefined, viewer: Viewer) {
  if (slug) {
    const campaign = await prisma.luckyDrawCampaign.findUnique({ where: { slug } });
    if (!campaign || (campaign.status === "draft" && !viewer?.isAdmin)) throw Errors.notFound("活动不存在");
    return campaign;
  }
  // 不带名字时给最近的一个公开活动（推文里放短地址 /campaign）。
  const campaign = await prisma.luckyDrawCampaign.findFirst({
    where: { status: { in: ["published", "drawn"] } },
    orderBy: [{ startsAt: "desc" }, { id: "desc" }],
  });
  if (!campaign) throw Errors.notFound("现在没有进行中的活动");
  return campaign;
}

function visibleCheckpoints<T extends { schoolId: string | null; enabled: boolean }>(checkpoints: T[], schoolId: string | null) {
  return checkpoints.filter((spot) => spot.enabled && (!spot.schoolId || !schoolId || spot.schoolId === schoolId));
}

export async function campaignDetail(slug: string | undefined, viewer: Viewer) {
  let campaign = await findCampaignForViewer(slug, viewer);
  if (viewer) await reconcileTasks(campaign, viewer.userId, viewer.schoolId);
  const [prizes, checkpoints, participants, ticketCount] = await Promise.all([
    prisma.luckyDrawPrize.findMany({ where: { campaignId: campaign.id }, orderBy: [{ rank: "asc" }, { id: "asc" }] }),
    prisma.luckyDrawCheckpoint.findMany({ where: { campaignId: campaign.id }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
    prisma.luckyDrawTicket.groupBy({ by: ["userId"], where: { campaignId: campaign.id } }).then((rows) => rows.length),
    prisma.luckyDrawTicket.count({ where: { campaignId: campaign.id } }),
  ]);
  const checkpointNames = new Map(checkpoints.map((spot) => [spot.id, spot.name]));
  const schoolId = viewer?.schoolId ?? null;
  const phase = campaignPhase(campaign);

  let me: Record<string, unknown> | null = null;
  if (viewer) {
    const [tickets, win] = await Promise.all([
      prisma.luckyDrawTicket.findMany({ where: { campaignId: campaign.id, userId: viewer.userId }, orderBy: { id: "asc" } }),
      prisma.luckyDrawWinner.findUnique({
        where: { campaignId_userId: { campaignId: campaign.id, userId: viewer.userId } },
        include: { prize: true, ticket: { select: { code: true } } },
      }),
    ]);
    const sources = new Set(tickets.map((ticket) => ticket.source));
    me = {
      eligible: campaignOpenToSchool(campaign, viewer.schoolId),
      tickets: tickets.map((ticket) => ({
        code: ticket.code,
        source: ticket.source,
        label: ticketSourceLabel(ticket.source, checkpointNames),
        createdAt: ticket.createdAt,
      })),
      doneTasks: [...sources].filter((source) => source.startsWith("task:")).map((source) => source.slice(5)),
      doneCheckpoints: [...sources].filter((source) => source.startsWith("spot:")).map((source) => Number(source.slice(5))),
      win: win ? {
        prizeName: win.prize.name,
        prizeRank: win.prize.rank,
        prizeRankLabel: prizeRankLabel(win.prize.rank),
        code: win.ticket.code,
        status: win.status,
        claimMethod: win.claimMethod,
        recipientName: win.recipientName,
        recipientPhone: win.recipientPhone,
        recipientAddress: win.recipientAddress,
        claimNote: win.claimNote,
        deliveryNote: win.deliveryNote,
        claimDeadline: claimDeadline(win, campaign),
      } : null,
    };
  }

  let results: Record<string, unknown> | null = null;
  if (campaign.status === "drawn") {
    const winners = await prisma.luckyDrawWinner.findMany({
      where: { campaignId: campaign.id },
      include: { prize: true, ticket: { select: { code: true } }, user: { select: { nickname: true } } },
      orderBy: { drawIndex: "asc" },
    });
    results = {
      drawnAt: campaign.drawnAt,
      seed: campaign.drawSeed,
      ticketCount: campaign.drawTicketCount,
      listHash: campaign.drawListHash,
      winners: winners.map((winner) => ({
        drawIndex: winner.drawIndex,
        prizeRank: winner.prize.rank,
        prizeRankLabel: prizeRankLabel(winner.prize.rank),
        prizeName: winner.prize.name,
        code: winner.ticket.code,
        name: maskNickname(winner.user.nickname),
        forfeited: winner.status === "forfeited",
      })),
    };
  }

  return {
    slug: campaign.slug,
    title: campaign.title,
    summary: campaign.summary,
    rules: campaign.rules,
    phase,
    startsAt: campaign.startsAt,
    endsAt: campaign.endsAt,
    drawAt: campaign.drawAt,
    claimDays: campaign.claimDays,
    checkpointBonusAt: campaign.checkpointBonusAt,
    maxTicketsPerUser: campaign.maxTicketsPerUser,
    participants,
    ticketCount,
    prizes: prizes.map((prize) => ({
      rank: prize.rank,
      rankLabel: prizeRankLabel(prize.rank),
      name: prize.name,
      quantity: prize.quantity,
      note: prize.note,
      imageUrl: prize.imageUrl,
    })),
    tasks: campaignTasksFor(campaign, schoolId).map((task) => ({ key: task.key, title: task.title, detail: task.detail, link: task.link })),
    checkpoints: visibleCheckpoints(checkpoints, schoolId).map((spot) => ({ id: spot.id, name: spot.name, place: spot.place })),
    me,
    results,
  };
}

// ---------------------------------------------------------------------------
// 打卡

export async function checkIn(slug: string | undefined, token: string, user: { userId: number; schoolId: string }) {
  const spot = await prisma.luckyDrawCheckpoint.findUnique({ where: { token }, include: { campaign: true } });
  if (!spot || (slug && spot.campaign.slug !== slug)) throw Errors.notFound("这个打卡码无效，换一个打卡点试试");
  const campaign = spot.campaign;
  const phase = campaignPhase(campaign);
  if (phase === "upcoming") throw Errors.badRequest("活动还没开始，开始后再来扫");
  if (phase !== "running") throw Errors.badRequest("活动已经结束了");
  if (!spot.enabled) throw Errors.badRequest("这个打卡点已经停用");
  if (!campaignOpenToSchool(campaign, user.schoolId)) throw Errors.forbidden("这个活动没有对你的学校开放");
  const granted = await grantTicket(campaign, user.userId, `spot:${spot.id}`);
  let bonus = false;
  if (campaign.checkpointBonusAt > 0) {
    const spotCount = await prisma.luckyDrawTicket.count({
      where: { campaignId: campaign.id, userId: user.userId, source: { startsWith: "spot:" } },
    });
    if (spotCount >= campaign.checkpointBonusAt) bonus = await grantTicket(campaign, user.userId, "bonus:spots");
  }
  const already = !granted && Boolean(await prisma.luckyDrawTicket.findUnique({
    where: { campaignId_userId_source: { campaignId: campaign.id, userId: user.userId, source: `spot:${spot.id}` } },
    select: { id: true },
  }));
  return { slug: campaign.slug, checkpoint: spot.name, granted, already, bonus };
}

// ---------------------------------------------------------------------------
// 领奖

export type ClaimInput = { method: "mail" | "pickup"; name: string; phone: string; address?: string | null; note?: string | null };

export async function submitClaim(slug: string, userId: number, input: ClaimInput) {
  const campaign = await prisma.luckyDrawCampaign.findUnique({ where: { slug } });
  if (!campaign || campaign.status !== "drawn") throw Errors.notFound("活动还没开奖");
  const winner = await prisma.luckyDrawWinner.findUnique({ where: { campaignId_userId: { campaignId: campaign.id, userId } } });
  if (!winner || winner.status === "forfeited") throw Errors.notFound("没有找到你的中奖记录");
  if (winner.status === "delivered") throw Errors.conflict("奖品已经发放，不能再改");
  if (winner.status === "pending" && new Date() > claimDeadline(winner, campaign)) throw Errors.badRequest("已经过了领奖期限");
  if (input.method === "mail" && !input.address?.trim()) throw Errors.badRequest("寄送要填收件地址");
  await prisma.luckyDrawWinner.update({
    where: { id: winner.id },
    data: {
      status: "submitted",
      claimMethod: input.method,
      recipientName: input.name.trim(),
      recipientPhone: input.phone.trim(),
      recipientAddress: input.method === "mail" ? input.address!.trim() : null,
      claimNote: input.note?.trim() || null,
      submittedAt: new Date(),
    },
  });
}

// ---------------------------------------------------------------------------
// 开奖

async function notifyWinner(userId: number, campaign: LuckyDrawCampaign, prizeLabel: string) {
  await prisma.notification.create({
    data: {
      userId,
      category: "system",
      level: "strong",
      title: `你在「${campaign.title}」中了${prizeLabel}`,
      content: `请在 ${campaign.claimDays} 天内打开活动页填写领奖信息，过期视为放弃。`,
      link: `/campaign/${campaign.slug}`,
      source: "拾间活动",
      payload: JSON.stringify({ type: "lucky-draw-win", campaign: campaign.slug }),
    },
  }).catch(() => null);
}

/** 被封禁、已注销的账号的码不参加开奖。 */
async function drawableTickets(campaignId: number) {
  return prisma.luckyDrawTicket.findMany({
    where: { campaignId, user: { status: { in: ["active", "muted"] } } },
    select: { id: true, userId: true, code: true },
    orderBy: { id: "asc" },
  });
}

export async function drawCampaign(campaignId: number, now = new Date()) {
  const campaign = await prisma.luckyDrawCampaign.findUnique({ where: { id: campaignId }, include: { prizes: true } });
  if (!campaign) throw Errors.notFound("活动不存在");
  if (campaign.status === "drawn") throw Errors.conflict("这个活动已经开过奖了");
  if (campaign.status !== "published") throw Errors.badRequest("活动发布后才能开奖");
  if (now < campaign.endsAt) throw Errors.badRequest("活动还没结束，结束后才能开奖");
  if (!campaign.prizes.length) throw Errors.badRequest("还没有设置奖品");
  const tickets = await drawableTickets(campaign.id);
  if (!tickets.length) throw Errors.badRequest("没有人领到抽奖码");
  const seed = generateDrawSeed();
  const results = runDraw({ seed, tickets, prizes: campaign.prizes });
  const prizeById = new Map(campaign.prizes.map((prize) => [prize.id, prize]));

  await prisma.$transaction(async (tx) => {
    const locked = await tx.luckyDrawCampaign.updateMany({
      where: { id: campaign.id, status: "published" },
      data: {
        status: "drawn",
        drawSeed: seed,
        drawTicketCount: tickets.length,
        drawListHash: ticketListHash(tickets.map((ticket) => ticket.code)),
        drawnAt: now,
      },
    });
    if (locked.count !== 1) throw Errors.conflict("这个活动已经开过奖了");
    await tx.luckyDrawWinner.createMany({
      data: results.map((result) => ({
        campaignId: campaign.id,
        prizeId: result.prizeId,
        userId: result.userId,
        ticketId: result.ticketId,
        drawIndex: result.drawIndex,
      })),
    });
  });
  invalidateLuckyDrawCache();
  for (const result of results) {
    const prize = prizeById.get(result.prizeId)!;
    await notifyWinner(result.userId, campaign, prizeRankLabel(prize.rank));
  }
  return { winners: results.length, tickets: tickets.length };
}

/** 中奖人过期未领或放弃：作废这一份，从还没中过奖的人里补抽一个。 */
export async function forfeitAndRedraw(winnerId: number) {
  const winner = await prisma.luckyDrawWinner.findUnique({ where: { id: winnerId }, include: { campaign: true, prize: true } });
  if (!winner) throw Errors.notFound("中奖记录不存在");
  if (winner.status === "delivered") throw Errors.conflict("已经发放的奖品不能作废");
  if (winner.status === "forfeited") throw Errors.conflict("这一份已经作废过了");
  const campaign = winner.campaign;
  if (!campaign.drawSeed) throw Errors.badRequest("活动还没开奖");
  const [tickets, previous, lastIndex] = await Promise.all([
    drawableTickets(campaign.id),
    prisma.luckyDrawWinner.findMany({ where: { campaignId: campaign.id }, select: { userId: true } }),
    prisma.luckyDrawWinner.aggregate({ where: { campaignId: campaign.id }, _max: { drawIndex: true } }),
  ]);
  const [replacement] = runDraw({
    seed: campaign.drawSeed,
    tickets,
    prizes: [{ id: winner.prizeId, rank: winner.prize.rank, quantity: 1 }],
    excludedUserIds: previous.map((row) => row.userId),
    startIndex: (lastIndex._max.drawIndex ?? 0) + 1,
  });
  await prisma.$transaction(async (tx) => {
    const changed = await tx.luckyDrawWinner.updateMany({
      where: { id: winner.id, status: { in: ["pending", "submitted"] } },
      data: { status: "forfeited", recipientName: null, recipientPhone: null, recipientAddress: null, claimNote: null },
    });
    if (changed.count !== 1) throw Errors.conflict("中奖记录已经变了，刷新后再试");
    if (replacement) {
      await tx.luckyDrawWinner.create({
        data: {
          campaignId: campaign.id,
          prizeId: winner.prizeId,
          userId: replacement.userId,
          ticketId: replacement.ticketId,
          drawIndex: replacement.drawIndex,
        },
      });
    }
  });
  if (replacement) await notifyWinner(replacement.userId, campaign, prizeRankLabel(winner.prize.rank));
  return { replaced: Boolean(replacement) };
}

/** 标记已发放：电话、地址只为发奖用，发完即清掉，只留姓名和发放备注。 */
export async function markDelivered(winnerId: number, deliveryNote: string | null) {
  const changed = await prisma.luckyDrawWinner.updateMany({
    where: { id: winnerId, status: { in: ["pending", "submitted"] } },
    data: { status: "delivered", deliveredAt: new Date(), deliveryNote, recipientPhone: null, recipientAddress: null, claimNote: null },
  });
  if (changed.count !== 1) throw Errors.conflict("这条记录不能标记为已发放");
}

// ---------------------------------------------------------------------------
// 后台

export type CampaignInput = {
  slug: string;
  title: string;
  summary: string;
  rules: string;
  startsAt: Date;
  endsAt: Date;
  drawAt: Date;
  claimDays: number;
  tasks: string[];
  schoolIds: string[];
  checkpointBonusAt: number;
  maxTicketsPerUser: number;
  prizes: Array<{ rank: number; name: string; quantity: number; note: string; imageUrl: string | null }>;
};

function campaignData(input: CampaignInput): Prisma.LuckyDrawCampaignUncheckedCreateInput {
  if (!(input.startsAt < input.endsAt)) throw Errors.badRequest("结束时间要晚于开始时间");
  if (input.drawAt < input.endsAt) throw Errors.badRequest("开奖时间不能早于结束时间");
  return {
    slug: input.slug,
    title: input.title,
    summary: input.summary,
    rules: input.rules,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    drawAt: input.drawAt,
    claimDays: input.claimDays,
    tasks: JSON.stringify(input.tasks.filter(isLuckyDrawTaskKey)),
    schoolIds: JSON.stringify([...new Set(input.schoolIds)]),
    checkpointBonusAt: input.checkpointBonusAt,
    maxTicketsPerUser: input.maxTicketsPerUser,
  };
}

export async function saveCampaign(id: number | null, input: CampaignInput) {
  const data = campaignData(input);
  const saved = await prisma.$transaction(async (tx) => {
    if (id) {
      const existing = await tx.luckyDrawCampaign.findUnique({ where: { id } });
      if (!existing) throw Errors.notFound("活动不存在");
      if (existing.status === "drawn") throw Errors.conflict("已开奖的活动不能再改");
    }
    const conflict = await tx.luckyDrawCampaign.findUnique({ where: { slug: input.slug }, select: { id: true } });
    if (conflict && conflict.id !== id) throw Errors.conflict("这个网址名已经被别的活动用了");
    const campaign = id
      ? await tx.luckyDrawCampaign.update({ where: { id }, data })
      : await tx.luckyDrawCampaign.create({ data });
    await tx.luckyDrawPrize.deleteMany({ where: { campaignId: campaign.id } });
    if (input.prizes.length) {
      await tx.luckyDrawPrize.createMany({ data: input.prizes.map((prize) => ({ ...prize, campaignId: campaign.id })) });
    }
    return campaign;
  });
  invalidateLuckyDrawCache();
  return saved;
}

export async function setCampaignPublished(id: number, published: boolean) {
  const campaign = await prisma.luckyDrawCampaign.findUnique({ where: { id } });
  if (!campaign) throw Errors.notFound("活动不存在");
  if (campaign.status === "drawn") throw Errors.conflict("已开奖的活动不能再改");
  await prisma.luckyDrawCampaign.update({ where: { id }, data: { status: published ? "published" : "draft" } });
  invalidateLuckyDrawCache();
}

export async function adminCampaignList() {
  const campaigns = await prisma.luckyDrawCampaign.findMany({
    orderBy: [{ startsAt: "desc" }, { id: "desc" }],
    include: { prizes: { orderBy: [{ rank: "asc" }, { id: "asc" }] } },
  });
  const [participants, tickets] = await Promise.all([
    prisma.luckyDrawTicket.groupBy({ by: ["campaignId", "userId"], where: { campaignId: { in: campaigns.map((item) => item.id) } } }),
    prisma.luckyDrawTicket.groupBy({ by: ["campaignId"], _count: { _all: true }, where: { campaignId: { in: campaigns.map((item) => item.id) } } }),
  ]);
  const participantsBy = new Map<number, number>();
  for (const row of participants) participantsBy.set(row.campaignId, (participantsBy.get(row.campaignId) ?? 0) + 1);
  const ticketsBy = new Map(tickets.map((row) => [row.campaignId, row._count._all]));
  return campaigns.map((campaign) => ({
    id: campaign.id,
    slug: campaign.slug,
    title: campaign.title,
    summary: campaign.summary,
    rules: campaign.rules,
    status: campaign.status,
    phase: campaignPhase(campaign),
    startsAt: campaign.startsAt,
    endsAt: campaign.endsAt,
    drawAt: campaign.drawAt,
    claimDays: campaign.claimDays,
    tasks: parseStringList(campaign.tasks),
    schoolIds: parseStringList(campaign.schoolIds),
    checkpointBonusAt: campaign.checkpointBonusAt,
    maxTicketsPerUser: campaign.maxTicketsPerUser,
    drawnAt: campaign.drawnAt,
    prizes: campaign.prizes.map((prize) => ({ rank: prize.rank, name: prize.name, quantity: prize.quantity, note: prize.note, imageUrl: prize.imageUrl })),
    participants: participantsBy.get(campaign.id) ?? 0,
    tickets: ticketsBy.get(campaign.id) ?? 0,
  }));
}

/** 后台的活动数据：各来源发了多少码、每天新增多少人、各打卡点扫了多少次。 */
export async function campaignStats(id: number) {
  const campaign = await prisma.luckyDrawCampaign.findUnique({ where: { id }, include: { checkpoints: true } });
  if (!campaign) throw Errors.notFound("活动不存在");
  const [bySource, firstTickets] = await Promise.all([
    prisma.luckyDrawTicket.groupBy({ by: ["source"], where: { campaignId: id }, _count: { _all: true } }),
    prisma.luckyDrawTicket.groupBy({ by: ["userId"], where: { campaignId: id }, _min: { createdAt: true } }),
  ]);
  const names = new Map(campaign.checkpoints.map((spot) => [spot.id, spot.name]));
  const dayKey = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(date);
  const daily = new Map<string, number>();
  for (const row of firstTickets) {
    if (!row._min.createdAt) continue;
    const key = dayKey(row._min.createdAt);
    daily.set(key, (daily.get(key) ?? 0) + 1);
  }
  return {
    sources: bySource
      .map((row) => ({ source: row.source, label: ticketSourceLabel(row.source, names), count: row._count._all }))
      .sort((left, right) => right.count - left.count),
    dailyNewParticipants: [...daily.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([date, count]) => ({ date, count })),
  };
}

export async function adminWinners(id: number) {
  const campaign = await prisma.luckyDrawCampaign.findUnique({ where: { id } });
  if (!campaign) throw Errors.notFound("活动不存在");
  const winners = await prisma.luckyDrawWinner.findMany({
    where: { campaignId: id },
    include: { prize: true, ticket: { select: { code: true } }, user: { select: { id: true, nickname: true, username: true, schoolId: true } } },
    orderBy: { drawIndex: "asc" },
  });
  return winners.map((winner) => ({
    id: winner.id,
    drawIndex: winner.drawIndex,
    prizeRankLabel: prizeRankLabel(winner.prize.rank),
    prizeName: winner.prize.name,
    code: winner.ticket.code,
    user: winner.user,
    status: winner.status,
    claimMethod: winner.claimMethod,
    recipientName: winner.recipientName,
    recipientPhone: winner.recipientPhone,
    recipientAddress: winner.recipientAddress,
    claimNote: winner.claimNote,
    submittedAt: winner.submittedAt,
    deliveredAt: winner.deliveredAt,
    deliveryNote: winner.deliveryNote,
    claimDeadline: claimDeadline(winner, campaign),
  }));
}
