import { freeAiUnavailableMessage } from "./aiCost";
import { reviewContentKeywords } from "./contentKeywordReview";
import crypto from "node:crypto";
import { prisma } from "../prisma";
import { Errors } from "../utils/response";
import { parseMessageBindToken } from "./bindToken";
import { claimOnce, runWithDistributedLock } from "./cache";
import { ensureForumAccessEnabled } from "./forumAccess";
import { ensureForumImageAssetsForContent } from "./imageModeration";
import { getFeatures, getSiteConfig, getSiteOrigin, isBoardTypeEnabled, isFeatureOn, featureForBoardType, featureClosedMessage } from "./siteSettings";
import { refreshBoardTopicCounts, refreshUserPostCount } from "./forumStats";
import { ensureUserCanSpeak } from "./userModeration";
import { ensureForumVideoAssetsForContent } from "./videoModeration";
import { visibleBoardSlugFilter } from "./retiredBoards";
import {
  assertQqBotMessageActionAllowed,
  callQqBotAction,
  configureQqBotConnection,
  connectQqBotWebSocket,
  getQqBotConnectionError,
  getQqBotConnectionStatus,
  isWebSocketUrl,
  normalizeQqBotConnectionMode,
  QQBOT_INBOUND_WS_PATH,
  resetQqBotWebSocket,
  sendQqMessageByWebSocket,
} from "./qqbot/connection";
import { shouldNotifyQqBotAdReport } from "./qqbot/adReportPolicy";
import { isQqBotExternalGroup, qqBotExternalGroupIds } from "./qqbot/externalGroups";
import {
  extractConversationBoardSwitchTarget,
  extractConversationTitleCommandValue,
  extractFinishCommandPayload,
  isBoardListCommand,
  isCancelMessage,
  isCommandMessage,
  isConfirmPublishMessage,
  isConversationPreviewCommand,
  isConversationRetitleCommand,
  isConversationStatusCommand,
  isGreetingMessage,
  isHelpCommand,
  isLikelyConversationCommandMessage,
  isMyPostsCommand,
  parseQqGroupAdminCommand,
  isPrivatePlainCommand,
  isSelfMuteCommand,
  isStatusCommand,
  isUnbindCommand,
  normalizeInboundCommandText,
  normalizeShortReplyText,
} from "./qqbot/commands";
import {
  buildGroupNotificationDeliveryKey,
  isNotificationVisibleToQq,
  parseNotificationPayload,
  shouldDeliverQqNotificationToGroup,
  shouldDeliverQqNotificationToUser,
  toPositiveInt,
} from "./qqbot/notifications";
import {
  createConversationRenderer,
  getConversationDraftBlocks,
  mergeConversationContent,
  normalizeConversationDraftBlocks,
  parseConversationMetadata,
  type QqConversationScene,
  type QqConversationStep,
} from "./qqbot/conversationRendering";
import { buildQqBotDebugExport } from "./qqbot/forwardDebug";
import { DEFAULT_SCHOOL_ID } from "../schools/registry";
import { boardSlugKey } from "../schools/forumScope";

import {
  appendSourceFooter,
  extractForwardNodeId,
  extractForwardPayload,
  extractMessageText,
  extractQqForwardModerationPayload,
  extractQqImageUrls,
  extractQqVideoModerationSummary,
  extractReplyMessageId,
  normalizeRenderedMessage,
  QQBOT_POST_SUBMIT_PENDING_MESSAGE,
  shouldUseLightForwardExtraction,
  splitQqMessageForDelivery,
  type ForwardSource,
  type ParsedForwardPayload,
  type QqMessageExtractOptions,
} from "./qqbot/messageRendering";
import {
  ensureUserCanSubmitTopic,
  generateTopicAiTags,
  notifyTopicAiBlocked,
  reviewTopicContent,
  notifyKeywordManualReview,
  shouldBypassAiReviewForUser,
  shouldRunAiReview,
  syncTopicAiTags,
} from "./topicAiReview";
import {
  prepareQqGroupAdImagePayloads,
  reviewQqGroupMessageForAd,
  resolveQqGroupWhitelistReviewPlan,
} from "./qqbotGroupAdReview";
export { resolveQqGroupWhitelistReviewPlan };
import { containsQqGroupCard } from "./qqbot/groupCard";
import { matchJoinAutoApproveKeyword, normalizeJoinAutoApproveKeywords } from "./qqbot/joinRequestAutoApprove";
import {
  appendQqBotAiDisclosure,
  getQqBotDailyAssistantDebounceMs,
  mergeQqBotDailyAssistantMessages,
  shouldHandleQqBotPrivateAssistant,
} from "./qqbot/dailyAssistant";
import {
  buildQqGroupAssistantQuestion,
  cleanQqGroupAssistantText,
  closeQqGroupAssistantSession,
  collectQqAtTargets,
  countRecentQqGroupAssistantAnswers,
  decideQqGroupAssistant,
  isQqAssistantFillerMessage,
  isQqGroupProactiveCoolingDown,
  lookupQqGroupAssistantReply,
  markQqGroupProactiveReply,
  normalizeQqAssistantQuestionKey,
  openQqGroupAssistantSession,
  parseQqBotNameCall,
  QQBOT_GROUP_FOLLOW_UP_WINDOW_MS,
  QQBOT_GROUP_SUMMON_ACK,
  readQqGroupAssistantSession,
  recordQqGroupAssistantAnswer,
  rememberQqAssistantAnsweredQuestion,
  rememberQqGroupAssistantReply,
  wasQqAssistantQuestionAnswered,
  type QqGroupAssistantDecision,
  type QqGroupAssistantTrigger,
  type QqGroupQuotedMessage,
} from "./qqbot/groupAssistantTrigger";
import {
  normalizeQqBotAiReplyText,
  renderQqBotAiReplyAsQqMessage,
  type QqBotAiReplyImageOptions,
} from "./qqbot/aiReplyImage";
import {
  createQqBotAiReplyShare,
  type QqBotAiReplyShareAction,
} from "./qqbot/aiReplyShare";
import {
  askCampusAssistant,
  type CampusAssistantMessage,
  type CampusAssistantResponse,
} from "./campusAssistant";
import { createWindowBudget } from "../utils/loadShield";

/** QQ 群机器人只服务药大的群，投稿都进药大论坛。 */
const QQBOT_SCHOOL_ID = DEFAULT_SCHOOL_ID;

export { buildQqBotDebugExport };
export { connectQqBotWebSocket };

export type QqBotConfigView = {
  id: number;
  enabled: boolean;
  botQqId: string;
  connectionMode: "outbound" | "inbound";
  napcatBaseUrl: string;
  hasAccessToken: boolean;
  accessTokenMasked: string;
  connectionStatus: "disabled" | "http" | "inbound" | "idle" | "connecting" | "connected" | "error";
  connectionError: string;
  webhookSecret: string;
  defaultBoardSlug: string;
  allowPrivatePost: boolean;
  allowGroupPost: boolean;
  notificationEnabled: boolean;
  qrCodeSendingEnabled: boolean;
  notifyCategories: string[];
  superAdminQqIds: string[];
  peerBotQqIds: string[];
  webhookPath: string;
  inboundWebSocketPath: string;
  createdAt: Date;
  updatedAt: Date;
};

export type QqBotGroupNotifyCategory = "system" | "school-feed";
export type QqBotGroupNotifyAudience = "public" | "staff";

export type QqBotGroupView = {
  id: number;
  groupId: string;
  name: string | null;
  enabled: boolean;
  allowPosting: boolean;
  defaultBoardSlug: string | null;
  notificationEnabled: boolean;
  notifyCategories: QqBotGroupNotifyCategory[];
  notifyAudiences: QqBotGroupNotifyAudience[];
  memberWelcomeEnabled: boolean;
  memberWelcomeMessage: string;
  adFilterEnabled: boolean;
  assistantProactiveReplyEnabled: boolean;
  assistantReplyQrCodeEnabled: boolean;
  adFilterGroupNoticeEnabled: boolean;
  adFilterBlockQrCodeEnabled: boolean;
  adFilterBlockGroupCardEnabled: boolean;
  adFilterWhitelistBlockQrCodeEnabled: boolean;
  adFilterWhitelistBlockGroupCardEnabled: boolean;
  adFilterReportThreshold: number;
  joinReviewEnabled: boolean;
  joinAutoApproveKeywords: string[];
  allowMute: boolean;
  allowKick: boolean;
  allowKickAndBlock: boolean;
  commandUserQqIds: string[];
  createdAt: Date;
  updatedAt: Date;
};

export type UserQqBotProfileView = {
  enabled: boolean;
  botQqId: string;
  defaultBoardSlug: string;
  allowPrivatePost: boolean;
  allowGroupPost: boolean;
  binding: null | {
    id: number;
    qqId: string;
    nickname: string;
    enabled: boolean;
    createdAt: Date;
    updatedAt: Date;
  };
  activeBindToken: null | {
    token: string;
    expiresAt: Date;
  };
  recentTopics: Array<{
    id: number;
    title: string;
    boardSlug: string;
    boardName: string;
    hidden: boolean;
    createdAt: Date;
  }>;
};

type OneBotEvent = {
  post_type?: string;
  self_id?: number | string;
  message_type?: "private" | "group";
  request_type?: "friend" | "group";
  notice_type?: string;
  sub_type?: string;
  user_id?: number | string;
  group_id?: number | string;
  message_id?: number | string;
  flag?: string;
  comment?: string;
  request_id?: number | string;
  message?: unknown;
  raw_message?: string;
  sender?: { nickname?: string; card?: string; user_id?: number | string; role?: string };
  messageId?: number | string;
  message_seq?: number | string;
  data?: Record<string, any>;
};

type QqBotDoubtFriendRequest = {
  user_id?: number | string;
  nickname?: string;
  age?: number;
  sex?: string;
  reason?: string;
  flag?: string | number;
};

type QqMessageTarget = {
  qqId?: string;
  groupId?: string;
  tempGroupId?: string;
};

type QqBotSplitMessageLogRow = {
  id: number;
  groupId: string | null;
  content: string;
  result: string;
  createdAt: Date;
  status?: string;
};

const qqBotCooldowns = new Map<string, { cancelledAt?: number }>();
const qqBotAssistantHistories = new Map<string, { messages: CampusAssistantMessage[]; updatedAt: number }>();
type QqBotDailyAssistantContext = {
  config: { qrCodeSendingEnabled?: boolean };
  event: OneBotEvent;
  qqId: string;
  groupId?: string;
  messageText: string;
};
type QqBotAssistantTrigger = "private" | QqGroupAssistantTrigger;
type QqBotAssistantQuotedMessage = QqGroupQuotedMessage & { imageMessage: unknown; forward: boolean };
type QqBotDailyAssistantBatch = {
  context: QqBotDailyAssistantContext;
  trigger: QqBotAssistantTrigger;
  messages: string[];
  imageMessages: unknown[];
  quoted: QqBotAssistantQuotedMessage | null;
  /** Message ids collected into this batch, so a member quoting one can be detected. */
  sourceMessageIds: string[];
  processing: boolean;
  debounceMs: number;
  timer?: ReturnType<typeof setTimeout>;
};
const qqBotDailyAssistantBatches = new Map<string, QqBotDailyAssistantBatch>();
const QQBOT_ASSISTANT_HISTORY_TTL_MS = 30 * 60_000;
/** A member asking the identical question again this soon double-sent it. */
const QQBOT_ASSISTANT_REPEAT_WINDOW_MS = 60_000;
/** One proactive answer per question per group, however many members ask it. */
const QQBOT_GROUP_PROACTIVE_REPEAT_WINDOW_MS = 10 * 60_000;
const QQBOT_INBOUND_CLAIM_TTL_MS = 10 * 60_000;
const QQBOT_ASSISTANT_HISTORY_MAX_MESSAGES = 8;

const CONFIG_ID = 1;
const DEFAULT_NOTIFY_CATEGORIES = ["reply", "mention", "like", "system", "service-tool", "lost-found", "school-feed", "treehole"];
const LEGACY_PERSONAL_NOTIFY_CORE = ["reply", "mention", "like", "system"];
const REQUIRED_PERSONAL_NOTIFY_CATEGORIES = ["service-tool", "lost-found", "school-feed"];
const GROUP_NOTIFY_CATEGORY_OPTIONS = ["system", "school-feed"] as const;
const GROUP_NOTIFY_AUDIENCE_OPTIONS = ["public", "staff"] as const;
const DEFAULT_GROUP_NOTIFY_CATEGORIES = ["system", "school-feed"];
const DEFAULT_GROUP_NOTIFY_AUDIENCES = ["public"];
const DEFAULT_MEMBER_WELCOME_MESSAGE = "欢迎加入本群，请先查看群公告了解群内规则和使用说明。\n\n如果想把课表添加到手机桌面，可以先打开站内课表页，再按页面提示完成添加。\n\n也欢迎前往个人中心绑定本 QQBot，绑定后可在 QQ 同步接收站内通知。建议顺手把本 QQBot 添加为好友，消息接收和后续操作体验会更顺畅。后续还会陆续接入更多实用功能，敬请期待。";
const QQ_GROUP_AD_VERIFICATION_TTL_MS = 10 * 60_000;
const QQ_GROUP_AD_WHITELIST_TTL_MS = 30 * 24 * 60 * 60_000;
const QQ_GROUP_AD_REPORT_TTL_MS = 12 * 60 * 60_000;
// 每个入站 WebSocket 帧和出站消息都会读取配置；短时进程内缓存，本进程写入时立即失效。
const CONFIG_CACHE_TTL_MS = 5_000;
let pollerStarted = false;
let configCache: { config: Awaited<ReturnType<typeof loadQqBotConfigRaw>>; expiresAt: number } | null = null;
let configCacheGeneration = 0;

const {
  renderConversationCommandHelp,
  renderConversationDraftPreview,
  renderConversationPrompt,
  renderConversationStageNudge,
  renderConversationStatus,
} = createConversationRenderer({ resolveBoardDisplayName });

configureQqBotConnection({
  getConfig: getQqBotConfigRaw,
  handleWebhook: handleQqBotWebhook,
  logMessage: logQqBotMessage,
  pendingWork: () => qqBotDailyAssistantBatches.size
});

export async function getQqBotConfigRaw() {
  const cached = configCache;
  if (cached && cached.expiresAt > Date.now()) return { ...cached.config };
  const generation = configCacheGeneration;
  const config = await loadQqBotConfigRaw();
  // 读取期间本进程更新过配置时不回填，避免旧值覆盖新值。
  if (generation === configCacheGeneration) configCache = { config, expiresAt: Date.now() + CONFIG_CACHE_TTL_MS };
  return { ...config };
}

function invalidateQqBotConfigCache() {
  configCacheGeneration += 1;
  configCache = null;
}

async function loadQqBotConfigRaw() {
  const config = await prisma.qqBotConfig.findUnique({ where: { id: CONFIG_ID } })
    ?? await prisma.qqBotConfig.upsert({
      where: { id: CONFIG_ID },
      create: { id: CONFIG_ID },
      update: {},
    });
  const backfilledCategories = backfillLegacyPersonalNotifyCategories(config.notifyCategories);
  if (!backfilledCategories) return config;
  return prisma.qqBotConfig.update({
    where: { id: config.id },
    data: { notifyCategories: JSON.stringify(backfilledCategories) },
  });
}

function readConfigBotQqId(config: any) {
  return String(config?.botQqId || "").trim();
}

/** Other bots sharing groups with 拾间AI, as configured by administrators. */
function readConfigPeerBotQqIds(config: any) {
  return normalizeQqBotQqIdList(parseStringArray(config?.peerBotQqIds || "", []));
}

export function formatQqBotConfig(config: Awaited<ReturnType<typeof getQqBotConfigRaw>>): QqBotConfigView {
  return {
    id: config.id,
    enabled: config.enabled,
    botQqId: readConfigBotQqId(config),
    connectionMode: normalizeQqBotConnectionMode(config.connectionMode),
    napcatBaseUrl: config.napcatBaseUrl,
    hasAccessToken: Boolean(config.accessToken),
    accessTokenMasked: maskSecret(config.accessToken),
    connectionStatus: getQqBotConnectionStatus(config),
    connectionError: getQqBotConnectionError(config),
    webhookSecret: config.webhookSecret,
    defaultBoardSlug: config.defaultBoardSlug || "general",
    allowPrivatePost: config.allowPrivatePost,
    allowGroupPost: config.allowGroupPost,
    notificationEnabled: config.notificationEnabled,
    qrCodeSendingEnabled: config.qrCodeSendingEnabled ?? false,
    notifyCategories: parseQqBotNotifyCategories(config.notifyCategories),
    superAdminQqIds: normalizeQqBotQqIdList(parseStringArray(config.superAdminQqIds || "", [])),
    peerBotQqIds: readConfigPeerBotQqIds(config),
    webhookPath: "/api/qqbot/webhook",
    inboundWebSocketPath: QQBOT_INBOUND_WS_PATH,
    createdAt: config.createdAt,
    updatedAt: config.updatedAt,
  };
}

function parseQqBotNotifyCategories(value: string | null | undefined) {
  return normalizePersonalNotifyCategories(parseStringArray(value || "", DEFAULT_NOTIFY_CATEGORIES));
}

function normalizePersonalNotifyCategories(input?: readonly string[] | null) {
  return normalizeAllowedStringArray(input, DEFAULT_NOTIFY_CATEGORIES, DEFAULT_NOTIFY_CATEGORIES);
}

function backfillLegacyPersonalNotifyCategories(value: string | null | undefined) {
  const parsed = normalizeAllowedStringArray(parseStringArray(value || "", []), [], DEFAULT_NOTIFY_CATEGORIES);
  const missing = REQUIRED_PERSONAL_NOTIFY_CATEGORIES.filter((category) => !parsed.includes(category));
  if (!missing.length) return null;
  const looksLikeLegacyDefault = LEGACY_PERSONAL_NOTIFY_CORE.every((category) => parsed.includes(category))
    && parsed.every((category) => DEFAULT_NOTIFY_CATEGORIES.includes(category));
  if (!looksLikeLegacyDefault) return null;
  return Array.from(new Set([...parsed, ...missing]));
}

export function normalizeQqBotGroupNotifyCategories(input?: string[] | null): QqBotGroupNotifyCategory[] {
  const normalized = normalizeAllowedStringArray(
    input,
    DEFAULT_GROUP_NOTIFY_CATEGORIES,
    GROUP_NOTIFY_CATEGORY_OPTIONS,
  );
  return normalized as QqBotGroupNotifyCategory[];
}

export function normalizeQqBotGroupNotifyAudiences(input?: string[] | null): QqBotGroupNotifyAudience[] {
  const normalized = normalizeAllowedStringArray(
    input,
    DEFAULT_GROUP_NOTIFY_AUDIENCES,
    GROUP_NOTIFY_AUDIENCE_OPTIONS,
  );
  return normalized as QqBotGroupNotifyAudience[];
}

export function formatQqBotGroup(group: {
  id: number;
  groupId: string;
  name: string | null;
  enabled: boolean;
  allowPosting: boolean;
  defaultBoardSlug: string | null;
  notificationEnabled: boolean;
  notifyCategories?: string | null;
  notifyAudiences?: string | null;
  memberWelcomeEnabled: boolean;
  memberWelcomeMessage: string | null;
  adFilterEnabled: boolean;
  assistantProactiveReplyEnabled?: boolean;
  assistantReplyQrCodeEnabled?: boolean;
  adFilterGroupNoticeEnabled?: boolean;
  adFilterBlockQrCodeEnabled?: boolean;
  adFilterBlockGroupCardEnabled?: boolean;
  adFilterWhitelistBlockQrCodeEnabled?: boolean;
  adFilterWhitelistBlockGroupCardEnabled?: boolean;
  adFilterReportThreshold?: number;
  joinReviewEnabled: boolean;
  joinAutoApproveKeywords?: string | null;
  allowMute: boolean;
  allowKick: boolean;
  allowKickAndBlock: boolean;
  commandUserQqIds?: string | null;
  createdAt: Date;
  updatedAt: Date;
}): QqBotGroupView {
  return {
    id: group.id,
    groupId: group.groupId,
    name: group.name,
    enabled: group.enabled,
    allowPosting: group.allowPosting,
    defaultBoardSlug: group.defaultBoardSlug,
    notificationEnabled: group.notificationEnabled,
    notifyCategories: normalizeQqBotGroupNotifyCategories(parseStringArray(group.notifyCategories || "", DEFAULT_GROUP_NOTIFY_CATEGORIES)),
    notifyAudiences: normalizeQqBotGroupNotifyAudiences(parseStringArray(group.notifyAudiences || "", DEFAULT_GROUP_NOTIFY_AUDIENCES)),
    memberWelcomeEnabled: group.memberWelcomeEnabled,
    memberWelcomeMessage: group.memberWelcomeMessage || DEFAULT_MEMBER_WELCOME_MESSAGE,
    adFilterEnabled: group.adFilterEnabled,
    assistantProactiveReplyEnabled: group.assistantProactiveReplyEnabled ?? false,
    assistantReplyQrCodeEnabled: group.assistantReplyQrCodeEnabled ?? true,
    // Old rows/fixtures may not have the field until the schema is pushed.
    // Treat an absent value as enabled so existing moderation behavior is preserved.
    adFilterGroupNoticeEnabled: group.adFilterGroupNoticeEnabled ?? true,
    adFilterBlockQrCodeEnabled: group.adFilterBlockQrCodeEnabled ?? false,
    adFilterBlockGroupCardEnabled: group.adFilterBlockGroupCardEnabled ?? false,
    adFilterWhitelistBlockQrCodeEnabled: group.adFilterWhitelistBlockQrCodeEnabled ?? false,
    adFilterWhitelistBlockGroupCardEnabled: group.adFilterWhitelistBlockGroupCardEnabled ?? false,
    adFilterReportThreshold: Math.max(0, Number(group.adFilterReportThreshold || 0)),
    joinReviewEnabled: group.joinReviewEnabled,
    joinAutoApproveKeywords: normalizeJoinAutoApproveKeywords(parseStringArray(group.joinAutoApproveKeywords || "", [])),
    allowMute: group.allowMute,
    allowKick: group.allowKick,
    allowKickAndBlock: group.allowKickAndBlock,
    commandUserQqIds: normalizeQqBotQqIdList(parseStringArray(group.commandUserQqIds || "", [])),
    createdAt: group.createdAt,
    updatedAt: group.updatedAt,
  };
}

export async function updateQqBotConfig(input: {
  enabled?: boolean;
  botQqId?: string;
  connectionMode?: "outbound" | "inbound";
  napcatBaseUrl?: string;
  accessToken?: string;
  clearAccessToken?: boolean;
  webhookSecret?: string;
  defaultBoardSlug?: string;
  allowPrivatePost?: boolean;
  allowGroupPost?: boolean;
  notificationEnabled?: boolean;
  qrCodeSendingEnabled?: boolean;
  notifyCategories?: string[];
  superAdminQqIds?: string[];
  peerBotQqIds?: string[];
}) {
  const current = await loadQqBotConfigRaw();
  const nextConnectionMode = normalizeQqBotConnectionMode(input.connectionMode ?? current.connectionMode);
  const nextAccessToken = input.clearAccessToken
    ? ""
    : String(input.accessToken || current.accessToken || "").trim();
  if (nextConnectionMode === "inbound" && !nextAccessToken) {
    throw Errors.badRequest("NapCat 主动连接本站模式必须配置 Access Token");
  }
  const data: any = {};
  if (input.enabled !== undefined) data.enabled = input.enabled;
  if (input.botQqId !== undefined) data.botQqId = String(input.botQqId || "").trim().slice(0, 40);
  if (input.connectionMode !== undefined) data.connectionMode = normalizeQqBotConnectionMode(input.connectionMode);
  if (input.napcatBaseUrl !== undefined) data.napcatBaseUrl = normalizeBaseUrl(input.napcatBaseUrl);
  if (input.clearAccessToken) data.accessToken = "";
  else if (input.accessToken !== undefined && input.accessToken.trim()) data.accessToken = input.accessToken.trim();
  if (input.webhookSecret !== undefined) data.webhookSecret = input.webhookSecret.trim();
  if (input.defaultBoardSlug !== undefined) {
    const slug = input.defaultBoardSlug.trim() || "general";
    const board = await prisma.board.findUnique({ where: boardSlugKey(QQBOT_SCHOOL_ID, slug), select: { slug: true } });
    if (!board) throw Errors.badRequest("默认投稿板块不存在");
    data.defaultBoardSlug = slug;
  }
  if (input.allowPrivatePost !== undefined) data.allowPrivatePost = input.allowPrivatePost;
  if (input.allowGroupPost !== undefined) data.allowGroupPost = input.allowGroupPost;
  if (input.notificationEnabled !== undefined) data.notificationEnabled = input.notificationEnabled;
  if (input.qrCodeSendingEnabled !== undefined) data.qrCodeSendingEnabled = input.qrCodeSendingEnabled;
  if (input.notifyCategories !== undefined) {
    data.notifyCategories = JSON.stringify(normalizePersonalNotifyCategories(input.notifyCategories));
  }
  if (input.superAdminQqIds !== undefined) {
    data.superAdminQqIds = JSON.stringify(normalizeQqBotQqIdList(input.superAdminQqIds));
  }
  if (input.peerBotQqIds !== undefined) {
    data.peerBotQqIds = JSON.stringify(normalizeQqBotQqIdList(input.peerBotQqIds));
  }
  const updated = await prisma.qqBotConfig.upsert({
    where: { id: CONFIG_ID },
    create: { id: CONFIG_ID, ...data },
    update: data,
  });
  invalidateQqBotConfigCache();
  resetQqBotWebSocket();
  setTimeout(() => connectQqBotWebSocket().catch(() => undefined), 300);
  return formatQqBotConfig(updated);
}

export async function createQqBindToken(userId: number) {
  const existingBinding = await prisma.qqBotBinding.findFirst({
    where: { userId, enabled: true },
    select: { id: true },
  });
  if (existingBinding) throw Errors.badRequest("当前账号已绑定 QQ，如需更换请先解绑。");
  const activeToken = await prisma.qqBotBindToken.findFirst({
    where: {
      userId,
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
  });
  if (activeToken) return { token: activeToken.token, expiresAt: activeToken.expiresAt };
  const token = crypto.randomBytes(4).toString("hex").toUpperCase();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  await prisma.qqBotBindToken.create({ data: { userId, token, expiresAt } });
  return { token, expiresAt };
}

export async function getUserQqBotProfile(userId: number): Promise<UserQqBotProfileView> {
  const [config, binding, activeToken, recentTopics] = await Promise.all([
    getQqBotConfigRaw(),
    prisma.qqBotBinding.findFirst({
      where: { userId },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.qqBotBindToken.findFirst({
      where: {
        userId,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.topic.findMany({
      where: {
        authorId: userId,
        metadata: { contains: "\"source\":\"qqbot\"" },
      },
      orderBy: { createdAt: "desc" },
      take: 5,
      include: {
        board: { select: { slug: true, name: true } },
      },
    }),
  ]);

  return {
    enabled: config.enabled,
    botQqId: readConfigBotQqId(config),
    defaultBoardSlug: config.defaultBoardSlug || "general",
    allowPrivatePost: config.allowPrivatePost,
    allowGroupPost: config.allowGroupPost,
    binding: binding ? {
      id: binding.id,
      qqId: binding.qqId,
      nickname: binding.nickname || "",
      enabled: binding.enabled,
      createdAt: binding.createdAt,
      updatedAt: binding.updatedAt,
    } : null,
    activeBindToken: !binding && activeToken ? {
      token: activeToken.token,
      expiresAt: activeToken.expiresAt,
    } : null,
    recentTopics: recentTopics.map((topic) => ({
      id: topic.id,
      title: topic.title,
      boardSlug: topic.board.slug,
      boardName: topic.board.name,
      hidden: topic.hidden,
      createdAt: topic.createdAt,
    })),
  };
}

export async function deleteUserQqBinding(userId: number, bindingId?: number) {
  const binding = await prisma.qqBotBinding.findFirst({
    where: {
      userId,
      ...(bindingId ? { id: bindingId } : {}),
    },
    orderBy: { updatedAt: "desc" },
  });
  if (!binding) throw Errors.notFound("当前没有可解绑的 QQ 绑定");
  await prisma.qqBotBinding.delete({ where: { id: binding.id } });
  return { ok: true };
}

const takeRejectedWebhookLogBudget = createWindowBudget(30, 60_000);

export async function handleQqBotWebhook(event: OneBotEvent, secret?: string | null) {
  const config = await getQqBotConfigRaw();
  if (config.webhookSecret && secret !== config.webhookSecret) {
    // 鉴权失败的请求谁都能发：只抽样记录，避免洪泛逐条把载荷写进日志表。
    if (takeRejectedWebhookLogBudget()) await logQqBotMessage({
      direction: "inbound",
      eventType: "webhook",
      status: "error",
      result: "webhook secret 不匹配",
      rawPayload: event,
    });
    throw Errors.unauthorized("QQBot webhook 鉴权失败");
  }
  if (!config.enabled) {
    await logQqBotMessage({ direction: "inbound", eventType: "webhook", status: "ignored", result: "QQBot 未启用", rawPayload: event });
    return { ignored: true };
  }
  // 外部群的事件由共用 QQ 号的其他服务处理；不写日志，避免对方群的闲聊撑大日志表。
  if (isQqBotExternalGroup(event.group_id)) {
    return { ignored: true };
  }
  if (event.post_type === "request") {
    return handleQqBotRequestEvent(event, config);
  }
  if (event.post_type === "notice") {
    return handleQqBotNoticeEvent(event, config);
  }
  if (event.post_type !== "message") {
    // OneBot 心跳/生命周期帧每隔几十秒就有一条，不写入日志表，避免表无限膨胀。
    if (event.post_type !== "meta_event") {
      await logQqBotMessage({ direction: "inbound", eventType: event.post_type || "event", status: "ignored", rawPayload: event });
    }
    return { ignored: true };
  }
  if (!(await claimQqBotInboundMessage(event))) return { ignored: true, duplicate: true };

  const qqId = normalizeQqBotIdentity(event.user_id);
  const groupId = normalizeQqBotIdentity(event.group_id) || undefined;
  const messageExtractOptions = shouldUseLightForwardExtraction(event.message)
    ? ({ forwardMode: "placeholder", imageMode: "placeholder", videoMode: "placeholder" } satisfies QqMessageExtractOptions)
    : {};
  const messageText = await extractMessageText(event.message ?? event.raw_message ?? "", messageExtractOptions);
  const commandText = normalizeInboundCommandText(messageText);
  const context = { config, event, qqId, groupId, messageText, forwardPayload: null as (ParsedForwardPayload & { source: ForwardSource }) | null };
  if (!qqId) {
    await logQqBotMessage({ direction: "inbound", eventType: "message", status: "ignored", qqId, groupId, rawPayload: event });
    return { ignored: true };
  }
  cancelQqGroupProactiveAnswersRepliedBy(context);

  // This easter egg also works without @bot and during an active posting conversation.
  if (isSelfMuteCommand(commandText)) {
    await handleQqBotSelfMuteCommand(context);
    return { ok: true };
  }

  const verificationHandled = await maybeHandleQqGroupAdVerification({
    event,
    qqId,
    groupId,
    messageText,
    commandText,
  });
  if (verificationHandled) return { ok: true };

  const activeConversation = await getActiveConversation(qqId, groupId);
  if (activeConversation) {
    const handled = await handleConversationMessage(activeConversation, context);
    if (handled) return handled;
  }
  const canHandlePlainCommand = event.message_type !== "group"
    || isExplicitBotMention(event, messageText)
    || parseQqBotNameCall(messageText).called;
  const groupAdminCommand = event.message_type === "group" && groupId && canHandlePlainCommand
    ? parseQqGroupAdminCommand(commandText)
    : null;

  if (groupAdminCommand && groupId) {
    const handled = await handleQqBotGroupAdminCommand({
      config,
      event,
      qqId,
      groupId,
      messageText,
      commandText,
      command: groupAdminCommand,
    });
    if (handled) return { ok: true };
  }

  if (canHandlePlainCommand && isHelpCommand(commandText)) {
    if (event.message_type === "group" && groupId) {
      await logHandledInboundMessage(context, "message", "assistant:group-help");
      await replyToEvent(context, await renderGroupHelp(config, groupId, event));
      return { ok: true };
    }
    await logHandledInboundMessage(context, "message", "assistant:help");
    await replyToEvent(context, await renderHelp(config.defaultBoardSlug, config.qrCodeSendingEnabled));
    return { ok: true };
  }
  if (canHandlePlainCommand && isBoardListCommand(commandText)) {
    await logHandledInboundMessage(context, "message", "assistant:boards");
    await replyToEvent(context, await renderBoardList(config.defaultBoardSlug, groupId));
    return { ok: true };
  }
  if (canHandlePlainCommand && isMyPostsCommand(commandText)) {
    if (event.message_type === "group") {
      await replyToEvent(context, "这个功能只支持私聊使用。请私聊我后发送“我的投稿”。");
      return { ok: true };
    }
    await logHandledInboundMessage(context, "message", "assistant:recent-posts");
    await replyToEvent(context, await renderRecentQqTopics(qqId));
    return { ok: true };
  }
  if (canHandlePlainCommand && isStatusCommand(commandText)) {
    if (event.message_type === "group") {
      await logHandledInboundMessage(context, "message", "assistant:group-status");
      await replyToEvent(context, await renderGroupStatus(config, groupId, event));
      return { ok: true };
    }
    await logHandledInboundMessage(context, "message", "assistant:status");
    await replyToEvent(context, await renderBindingStatus(qqId, config, groupId));
    return { ok: true };
  }
  if (canHandlePlainCommand && isUnbindCommand(commandText)) {
    if (event.message_type === "group") {
      await replyToEvent(context, "这个功能只支持私聊使用。请私聊我后发送“解绑”。");
      return { ok: true };
    }
    await logHandledInboundMessage(context, "message", "assistant:unbind");
    await replyToEvent(context, await unbindQqAccount(qqId));
    return { ok: true };
  }
  const bindToken = canHandlePlainCommand ? parseMessageBindToken(commandText) : "";
  if (bindToken) {
    if (event.message_type === "group") {
      await replyToEvent(context, "绑定码只支持私聊发送。请私聊我后再发送“绑定 绑定码”。");
      return { ok: true };
    }
    const result = await bindQqAccount({
      qqId,
      nickname: event.sender?.card || event.sender?.nickname || "",
      token: bindToken,
    });
    await logHandledInboundMessage(context, "message", "assistant:bind");
    await replyToEvent(context, result);
    return { ok: true };
  }
  if (canHandlePlainCommand && commandText.trim().match(/^(?:[/／])?绑定(?:码)?(?:\s|[：:,，-]|$)/i)) {
    if (event.message_type === "group") {
      await replyToEvent(context, "绑定码只支持私聊发送。请先私聊我，再发送“绑定 绑定码”。");
      return { ok: true };
    }
    await logHandledInboundMessage(context, "message", "assistant:bind-hint");
    await replyToEvent(context, [
      "绑定需要使用站内生成的绑定码。",
      "请先到个人中心生成绑定码，再私聊发送：",
      "绑定 绑定码",
    ].join("\n"));
    return { ok: true };
  }
  const isSlashPostCommand = canHandlePlainCommand && isCommandMessage(commandText) && /^[/／]投稿(?:\s|$)/.test(commandText.trim());
  const isPlainPrivatePostCommand = event.message_type !== "group" && isPrivatePlainCommand(commandText, "投稿");
  const isQuickPostTrigger = isSlashPostCommand || isPlainPrivatePostCommand;
  const forwardPayload = await maybeExtractForwardPayloadForPosting(event.message, messageText, event);
  // A bare "@拾间AI" carries no text but still summons the group assistant.
  const bareGroupCall = event.message_type === "group" && !messageText.trim()
    && isMessageAtBot(event.message ?? event.raw_message, event.self_id);
  if (!messageText.trim() && !forwardPayload && !bareGroupCall) {
    await logQqBotMessage({ direction: "inbound", eventType: "message", status: "ignored", qqId, groupId, rawPayload: event });
    return { ignored: true };
  }
  context.forwardPayload = forwardPayload;
  if (isQuickPostTrigger && forwardPayload) {
    let conversation: Awaited<ReturnType<typeof startForwardPostConversation>>;
    try {
      conversation = await startForwardPostConversation(context, forwardPayload);
    } catch (error: any) {
      await logHandledInboundMessage(context, "message", "assistant:forward-start-blocked");
      await replyToEvent(context, getQqBotUserFacingErrorMessage(error, "暂时无法开始投稿，请稍后再试。"));
      return { ok: true };
    }
    await logHandledInboundMessage(context, "message", "assistant:forward-detected");
    await replyToPostingConversation(conversation, context, await renderConversationPrompt(conversation));
    return { ok: true };
  }
  if (isSlashPostCommand) {
    if (event.message_type === "group") {
      await replyToPrivateForPosting(
        context,
        [
          "群聊投稿请这样发：",
          "回复你想投稿的那条消息（可以是文字、图片、分享卡片或合并转发），并在同一条消息里 @我 说明要投稿。",
          "如果不方便这样操作，也可以改用私聊投稿。",
        ].join("\n"),
        "已收到，请查看私信了解投稿方式。",
      );
      return { ok: true };
    }
    let conversation: Awaited<ReturnType<typeof startPostConversation>>;
    try {
      conversation = await startPostConversation(context);
    } catch (error: any) {
      await logHandledInboundMessage(context, "message", "assistant:start-post-blocked");
      await replyToEvent(context, getQqBotUserFacingErrorMessage(error, "暂时无法开始投稿，请稍后再试。"));
      return { ok: true };
    }
    await logHandledInboundMessage(context, "message", "assistant:start-post");
    await replyToEvent(context, await renderConversationPrompt(conversation, "如果方便，建议前往客户端完成投稿，编辑体验会更好。"));
    return { ok: true };
  }
  if (isPlainPrivatePostCommand) {
    let conversation: Awaited<ReturnType<typeof startPostConversation>>;
    try {
      conversation = await startPostConversation(context);
    } catch (error: any) {
      await logHandledInboundMessage(context, "message", "assistant:start-post-blocked");
      await replyToEvent(context, getQqBotUserFacingErrorMessage(error, "暂时无法开始投稿，请稍后再试。"));
      return { ok: true };
    }
    await logHandledInboundMessage(context, "message", "assistant:start-post");
    await replyToEvent(context, await renderConversationPrompt(conversation, "如果方便，建议前往客户端完成投稿，编辑体验会更好。"));
    return { ok: true };
  }
  if (
    !isCommandMessage(messageText)
    && forwardPayload
    && shouldHandleForwardPostInContext(context)
    && hasExplicitQqGroupPostIntent(messageText)
  ) {
    let conversation: Awaited<ReturnType<typeof startForwardPostConversation>>;
    try {
      conversation = await startForwardPostConversation(context, forwardPayload);
    } catch (error: any) {
      await logHandledInboundMessage(context, "message", "assistant:forward-start-blocked");
      await replyToEvent(context, getQqBotUserFacingErrorMessage(error, "暂时无法开始投稿，请稍后再试。"));
      return { ok: true };
    }
    await logHandledInboundMessage(context, "message", "assistant:forward-detected");
    await replyToPostingConversation(conversation, context, await renderConversationPrompt(conversation));
    return { ok: true };
  }

  if (event.message_type !== "group") {
    if (!isCommandMessage(messageText) && isGreetingMessage(messageText)) {
      await logHandledInboundMessage(context, "message", "assistant:greeting");
      await replyToEvent(context, await renderGreetingReply(context.config.defaultBoardSlug));
      return { ok: true };
    }
    if (await maybeHandleQqBotPrivateAssistant(context)) return { ok: true };
    await logHandledInboundMessage(context, "message", "assistant:fallback");
    await replyToEvent(context, renderPrivateFallbackReply());
    return { ok: true };
  }
  if (!groupId) {
    await logQqBotMessage({
      direction: "inbound",
      eventType: "message",
      status: "ignored",
      qqId,
      result: "group message 缺少 group_id",
      rawPayload: event,
    });
    return { ignored: true };
  }

  const groupContext = { ...context, groupId };
  const assistantPlan = await planQqGroupAssistant(groupContext);
  const adFiltered = await maybeHandleQqGroupAdFilter({
    config,
    event,
    qqId,
    groupId,
    messageText,
    assistantIntentCandidate: assistantPlan.decision.action === "proactive-candidate",
  });
  if (adFiltered === "blocked") return { ok: true };

  if (await dispatchQqGroupAssistant(groupContext, assistantPlan, adFiltered === "assistant")) return { ok: true };

  await logQqBotMessage({
    direction: "inbound",
    eventType: "message",
    status: "ignored",
    qqId,
    groupId,
    messageId: event.message_id ? String(event.message_id) : undefined,
    content: messageText.slice(0, 500),
    rawPayload: event,
  });
  return { ignored: true };
}

/**
 * NapCat can deliver one message twice: over HTTP and WebSocket at once, or
 * to the old and the new release while a deploy overlaps. Handle it once.
 */
async function claimQqBotInboundMessage(event: OneBotEvent) {
  const messageId = getQqBotMessageId(event);
  if (!messageId) return true;
  const chat = event.message_type === "group"
    ? `group:${normalizeQqBotIdentity(event.group_id)}`
    : `private:${normalizeQqBotIdentity(event.user_id)}`;
  return claimOnce(`qqbot-inbound:${normalizeQqBotIdentity(event.self_id)}:${chat}:${messageId}`, QQBOT_INBOUND_CLAIM_TTL_MS);
}

async function handleQqBotRequestEvent(
  event: OneBotEvent,
  config: Awaited<ReturnType<typeof getQqBotConfigRaw>>,
) {
  const qqId = event.user_id ? String(event.user_id) : "";
  const groupId = event.group_id ? String(event.group_id) : undefined;
  const requestType = String(event.request_type || "").trim();
  const subType = String(event.sub_type || "").trim();
  const flag = String(event.flag || "").trim();
  if (!flag || !requestType) {
    await logQqBotMessage({
      direction: "inbound",
      eventType: "request",
      status: "ignored",
      qqId,
      groupId,
      result: "request 缺少 flag 或 request_type",
      rawPayload: event,
    });
    return { ignored: true };
  }
  if (requestType === "friend") {
    const approvedVia = await approveQqFriendRequest({ flag, qqId, rawPayload: event });
    await logQqBotMessage({
      direction: "inbound",
      eventType: "friend-request",
      status: "ok",
      qqId,
      result: approvedVia === "doubt" ? "已自动通过可疑好友申请" : "已自动通过好友申请",
      rawPayload: event,
    });
    return { ok: true, autoAccepted: "friend" };
  }
  if (requestType === "group" && subType === "invite") {
    await callQqBotAction("set_group_add_request", {
      flag,
      sub_type: "invite",
      approve: true,
    });
    await ensureQqBotPostingGroup({
      groupId,
      config,
      preferredName: extractQqBotGroupName(event),
      source: "invite-request",
    });
    await logQqBotMessage({
      direction: "inbound",
      eventType: "group-invite",
      status: "ok",
      qqId,
      groupId,
      result: "已自动通过群聊邀请，并设为投稿群",
      rawPayload: event,
    });
    return { ok: true, autoAccepted: "group-invite" };
  }
  if (requestType === "group" && subType === "add" && groupId && qqId) {
    return handleQqBotGroupJoinRequestEvent(event, {
      flag,
      qqId,
      groupId,
      nickname: extractQqRequesterNickname(event),
      comment: String(event.comment || "").trim(),
    });
  }
  await logQqBotMessage({
    direction: "inbound",
    eventType: "request",
    status: "ignored",
    qqId,
    groupId,
    result: `未处理的 request：${requestType}${subType ? `/${subType}` : ""}`,
    rawPayload: event,
  });
  return { ignored: true };
}

async function handleQqBotNoticeEvent(
  event: OneBotEvent,
  config: Awaited<ReturnType<typeof getQqBotConfigRaw>>,
) {
  const qqId = event.user_id ? String(event.user_id) : "";
  const groupId = event.group_id ? String(event.group_id) : undefined;
  const botQqId = readConfigBotQqId(config);
  const isBotUser = Boolean(
    (event.self_id && String(event.user_id || "") === String(event.self_id))
    || (botQqId && qqId === botQqId),
  );
  if (
    event.notice_type === "group_increase"
    && groupId
    && isBotUser
  ) {
    await ensureQqBotPostingGroup({
      groupId,
      config,
      preferredName: extractQqBotGroupName(event),
      source: "group-increase",
    });
    await logQqBotMessage({
      direction: "inbound",
      eventType: "group-increase",
      status: "ok",
      qqId,
      groupId,
      result: "机器人已入群，已同步为投稿群",
      rawPayload: event,
    });
    return { ok: true, synced: "group" };
  }
  if (event.notice_type === "group_increase" && groupId && qqId) {
    return handleQqBotGroupMemberIncrease(event, { qqId, groupId });
  }
  await logQqBotMessage({
    direction: "inbound",
    eventType: event.notice_type || "notice",
    status: "ignored",
    qqId,
    groupId,
    rawPayload: event,
  });
  return { ignored: true };
}

async function handleQqBotGroupMemberIncrease(
  event: OneBotEvent,
  target: { qqId: string; groupId: string },
) {
  const group = await prisma.qqBotGroup.findUnique({ where: { groupId: target.groupId } });
  if (!group?.enabled) {
    await logQqBotMessage({
      direction: "inbound",
      eventType: "group-member-increase",
      status: "ignored",
      qqId: target.qqId,
      groupId: target.groupId,
      result: group ? "QQ群配置已停用" : "QQ群未配置",
      rawPayload: event,
    });
    return { ignored: true };
  }
  if (!group.memberWelcomeEnabled) {
    await logQqBotMessage({
      direction: "inbound",
      eventType: "group-member-increase",
      status: "ignored",
      qqId: target.qqId,
      groupId: target.groupId,
      result: "该群新成员私聊欢迎未开启",
      rawPayload: event,
    });
    return { ignored: true };
  }
  const message = renderMemberWelcomeMessage(group.memberWelcomeMessage, event, group);
  if (!message) {
    await logQqBotMessage({
      direction: "inbound",
      eventType: "group-member-welcome",
      status: "ignored",
      qqId: target.qqId,
      groupId: target.groupId,
      result: "欢迎消息为空",
      rawPayload: event,
    });
    return { ignored: true };
  }
  try {
    await sendQqMessage({ qqId: target.qqId, tempGroupId: target.groupId }, message);
    await logQqBotMessage({
      direction: "inbound",
      eventType: "group-member-welcome",
      status: "ok",
      qqId: target.qqId,
      groupId: target.groupId,
      content: message.slice(0, 1000),
      result: "已向新成员发送私聊欢迎",
      rawPayload: event,
    });
    return { ok: true, welcomeSent: true };
  } catch (error: any) {
    await logQqBotMessage({
      direction: "inbound",
      eventType: "group-member-welcome",
      status: "error",
      qqId: target.qqId,
      groupId: target.groupId,
      content: message.slice(0, 1000),
      result: String(error?.message || error || "私聊欢迎发送失败").slice(0, 500),
      rawPayload: event,
    });
    return { ok: true, welcomeSent: false };
  }
}

async function handleQqBotGroupJoinRequestEvent(
  event: OneBotEvent,
  target: { flag: string; qqId: string; groupId: string; nickname?: string | null; comment?: string | null },
) {
  const group = await prisma.qqBotGroup.findUnique({ where: { groupId: target.groupId } });
  if (!group?.enabled) {
    await logQqBotMessage({
      direction: "inbound",
      eventType: "group-join-request",
      status: "ignored",
      qqId: target.qqId,
      groupId: target.groupId,
      result: group ? "QQ群配置已停用" : "QQ群未配置",
      rawPayload: event,
    });
    return { ignored: true };
  }
  const blockedUser = await prisma.qqBotGroupBlockedUser.findUnique({
    where: {
      groupId_qqId: {
        groupId: target.groupId,
        qqId: target.qqId,
      },
    },
  });
  if (blockedUser) {
    await callQqBotAction("set_group_add_request", {
      flag: target.flag,
      sub_type: "add",
      approve: false,
    }).catch(() => undefined);
    await prisma.qqBotGroupJoinRequest.upsert({
      where: { flag: target.flag },
      create: {
        groupId: target.groupId,
        qqId: target.qqId,
        nickname: target.nickname || blockedUser.nickname || null,
        comment: target.comment || null,
        flag: target.flag,
        status: "rejected",
        handledAction: "blacklist",
        handledByQqId: blockedUser.blockedByQqId || null,
        handledAt: new Date(),
        rawPayload: JSON.stringify(event).slice(0, 8000),
      },
      update: {
        qqId: target.qqId,
        nickname: target.nickname || blockedUser.nickname || null,
        comment: target.comment || null,
        status: "rejected",
        handledAction: "blacklist",
        handledByQqId: blockedUser.blockedByQqId || null,
        handledAt: new Date(),
        rawPayload: JSON.stringify(event).slice(0, 8000),
      },
    });
    await logQqBotMessage({
      direction: "inbound",
      eventType: "group-join-request",
      status: "ok",
      qqId: target.qqId,
      groupId: target.groupId,
      content: `${target.nickname || blockedUser.nickname || ""} ${target.comment || ""}`.trim().slice(0, 500),
      result: "命中本群黑名单，已自动拒绝加群申请",
      rawPayload: event,
    });
    return { ok: true, autoRejected: "blacklist" };
  }
  if (!group.joinReviewEnabled) {
    await logQqBotMessage({
      direction: "inbound",
      eventType: "group-join-request",
      status: "ignored",
      qqId: target.qqId,
      groupId: target.groupId,
      result: "该群未开启快速审核加群",
      rawPayload: event,
    });
    return { ignored: true };
  }

  const matchedKeyword = matchJoinAutoApproveKeyword(
    target.comment,
    normalizeJoinAutoApproveKeywords(parseStringArray(group.joinAutoApproveKeywords || "", [])),
  );
  if (matchedKeyword) {
    const autoApproved = await callQqBotAction("set_group_add_request", {
      flag: target.flag,
      sub_type: "add",
      approve: true,
    }).then(() => true).catch(async (error) => {
      await logQqBotMessage({
        direction: "outbound",
        eventType: "group-join-request",
        status: "error",
        qqId: target.qqId,
        groupId: target.groupId,
        content: `${target.nickname || ""} ${target.comment || ""}`.trim().slice(0, 500),
        result: `命中关键词“${matchedKeyword}”但自动通过失败，转人工审核：${String((error as any)?.message || error || "")}`.slice(0, 500),
        rawPayload: event,
      });
      return false;
    });
    if (autoApproved) {
      const handledAt = new Date();
      const record = {
        qqId: target.qqId,
        nickname: target.nickname || null,
        comment: target.comment || null,
        status: "approved",
        handledAction: "auto-keyword",
        handledByQqId: null,
        handledAt,
        rawPayload: JSON.stringify(event).slice(0, 8000),
      };
      await prisma.qqBotGroupJoinRequest.upsert({
        where: { flag: target.flag },
        create: { ...record, groupId: target.groupId, flag: target.flag },
        update: record,
      });
      await logQqBotMessage({
        direction: "inbound",
        eventType: "group-join-request",
        status: "ok",
        qqId: target.qqId,
        groupId: target.groupId,
        content: `${target.nickname || ""} ${target.comment || ""}`.trim().slice(0, 500),
        result: `回答命中关键词“${matchedKeyword}”，已自动通过加群申请`,
        rawPayload: event,
      });
      return { ok: true, autoApproved: "keyword" };
    }
  }

  await prisma.qqBotGroupJoinRequest.upsert({
    where: { flag: target.flag },
    create: {
      groupId: target.groupId,
      qqId: target.qqId,
      nickname: target.nickname || null,
      comment: target.comment || null,
      flag: target.flag,
      status: "pending",
      rawPayload: JSON.stringify(event).slice(0, 8000),
    },
    update: {
      qqId: target.qqId,
      nickname: target.nickname || null,
      comment: target.comment || null,
      status: "pending",
      handledAction: null,
      handledByQqId: null,
      handledAt: null,
      rawPayload: JSON.stringify(event).slice(0, 8000),
    },
  });

  const groupView = formatQqBotGroup(group);
  const noticeMessage = [
    "收到新的加群申请",
    `申请 QQ：${target.qqId}`,
    `申请昵称：${target.nickname || "未提供"}`,
    `验证信息：${target.comment || "无"}`,
    "可用命令：待审加群 / 通过加群 QQ号 / 拒绝加群 QQ号",
  ].join("\n");

  await sendQqMessage({ groupId: target.groupId }, noticeMessage).catch(async (error) => {
    await logQqBotMessage({
      direction: "outbound",
      eventType: "group-join-request-notice",
      status: "error",
      qqId: target.qqId,
      groupId: target.groupId,
      content: noticeMessage.slice(0, 1000),
      result: String((error as any)?.message || error || "发送加群审核通知失败").slice(0, 500),
      rawPayload: event,
    });
    return null;
  });

  await logQqBotMessage({
    direction: "inbound",
    eventType: "group-join-request",
    status: "ok",
    qqId: target.qqId,
    groupId: target.groupId,
    content: `${target.nickname || ""} ${target.comment || ""}`.trim().slice(0, 500),
    result: `已记录待审申请并通知群内管理员（${groupView.name || target.groupId}）`,
    rawPayload: event,
  });
  return { ok: true, pendingJoinRequest: true };
}

async function ensureQqBotPostingGroup(input: {
  groupId?: string;
  config: Awaited<ReturnType<typeof getQqBotConfigRaw>>;
  preferredName?: string | null;
  source: "invite-request" | "group-increase";
}) {
  const groupId = String(input.groupId || "").trim();
  if (!groupId) return null;
  const boardSlug = String(input.config.defaultBoardSlug || "").trim() || "general";
  const groupName = await resolveQqBotGroupName(groupId, input.preferredName);
  return prisma.qqBotGroup.upsert({
    where: { groupId },
    create: {
      groupId,
      name: groupName,
      enabled: true,
      allowPosting: true,
      defaultBoardSlug: boardSlug,
      notificationEnabled: true,
      notifyCategories: JSON.stringify(DEFAULT_GROUP_NOTIFY_CATEGORIES),
      notifyAudiences: JSON.stringify(DEFAULT_GROUP_NOTIFY_AUDIENCES),
    },
    update: {
      name: groupName ?? undefined,
      enabled: true,
      allowPosting: true,
      defaultBoardSlug: boardSlug,
    },
  });
}

function extractQqBotGroupName(event: OneBotEvent) {
  const payload = event as Record<string, any>;
  return String(
    payload?.group_name
    || payload?.group?.group_name
    || payload?.group?.name
    || payload?.name
    || "",
  ).trim() || null;
}

function extractQqRequesterNickname(event: OneBotEvent) {
  const payload = event as Record<string, any>;
  return String(
    event.sender?.card
    || event.sender?.nickname
    || payload?.nickname
    || payload?.user?.nickname
    || payload?.requester_nickname
    || "",
  ).trim() || null;
}

async function resolveQqBotGroupName(groupId: string, fallback?: string | null) {
  const preferred = String(fallback || "").trim();
  if (preferred) return preferred.slice(0, 80);
  const payload = await callQqBotAction("get_group_info", { group_id: Number(groupId) || groupId, no_cache: true }).catch(() => null);
  const name = String(
    payload?.data?.group_name
    || payload?.data?.groupName
    || payload?.group_name
    || "",
  ).trim();
  return name ? name.slice(0, 80) : null;
}

function renderMemberWelcomeMessage(
  template: string | null | undefined,
  event: OneBotEvent,
  group: { groupId: string; name: string | null },
) {
  const qqId = event.user_id ? String(event.user_id) : "";
  const nickname = extractQqBotMemberNickname(event) || "同学";
  const groupName = group.name || extractQqBotGroupName(event) || group.groupId;
  const values: Record<string, string> = {
    qq: qqId,
    nickname,
    groupId: group.groupId,
    groupName,
  };
  return String(template || DEFAULT_MEMBER_WELCOME_MESSAGE)
    .trim()
    .replace(/\{\{\s*(qq|nickname|groupId|groupName)\s*\}\}|\{(qq|nickname|groupId|groupName)\}/g, (_match, doubleKey, singleKey) => {
      const key = String(doubleKey || singleKey);
      return values[key] ?? "";
    });
}

function extractQqBotMemberNickname(event: OneBotEvent) {
  const payload = event as Record<string, any>;
  return String(
    event.sender?.card
    || event.sender?.nickname
    || payload?.card
    || payload?.nickname
    || payload?.user_nickname
    || payload?.member?.card
    || payload?.member?.nickname
    || "",
  ).trim();
}

async function bindQqAccount(input: { qqId: string; nickname?: string; token: string }) {
  const row = await prisma.qqBotBindToken.findUnique({
    where: { token: input.token },
    include: { user: { select: { id: true, nickname: true, status: true } } },
  });
  if (!row || row.usedAt || row.expiresAt.getTime() < Date.now()) return "绑定码不存在或已过期，请在站内重新生成。";
  if (row.user.status === "banned") return "这个站内账号已被封禁，不能绑定 QQ。";
  const existingBinding = await prisma.qqBotBinding.findFirst({
    where: { userId: row.userId, enabled: true },
    select: { qqId: true },
  });
  if (existingBinding && existingBinding.qqId !== input.qqId) {
    return `该站内账号已绑定 QQ ${existingBinding.qqId}，如需更换请先在站内解绑。`;
  }
  await prisma.$transaction([
    prisma.qqBotBinding.upsert({
      where: { qqId: input.qqId },
      create: { qqId: input.qqId, userId: row.userId, nickname: input.nickname || null },
      update: { userId: row.userId, nickname: input.nickname || null, enabled: true },
    }),
    prisma.qqBotBindToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
  ]);
  return [
    `绑定成功：${row.user.nickname}`,
    "现在可以直接在 QQ 里这样用我：",
    "帮助：查看全部命令",
    "状态：查看绑定状态和投稿开关",
    "板块：查看可投稿板块",
    "我的投稿：查看最近投稿",
    "投稿：开始分步投稿",
  ].join("\n");
}

async function unbindQqAccount(qqId: string) {
  const binding = await prisma.qqBotBinding.findUnique({ where: { qqId } });
  if (!binding) return "当前 QQ 还没有绑定站内账号。";
  await prisma.qqBotBinding.delete({ where: { id: binding.id } });
  return "已解绑当前 QQ。之后如需继续投稿，请回站内重新生成绑定码。";
}

function buildConversationMetadata(
  context: { event: OneBotEvent; groupId?: string },
  extra: Record<string, unknown> = {},
) {
  const metadata: Record<string, unknown> = { ...extra };
  if (context.event.message_type === "group" && context.groupId) {
    metadata.delivery = "private";
    metadata.originGroupId = context.groupId;
  }
  return JSON.stringify(metadata);
}

function updateConversationMetadata(metadataText: string | null | undefined, patch: Record<string, unknown>) {
  return JSON.stringify({
    ...parseConversationMetadata(metadataText),
    ...patch,
  });
}

function conversationStorageGroupId(context: { event: OneBotEvent; groupId?: string }) {
  return context.event.message_type === "group" ? undefined : context.groupId;
}

async function moveConversationToPrivate(conversation: any, originGroupId?: string | null) {
  const normalizedGroupId = String(originGroupId || conversation.groupId || "").trim();
  if (!normalizedGroupId || !conversation.groupId) return conversation;
  const metadata = {
    ...parseConversationMetadata(conversation.metadata),
    delivery: "private",
    originGroupId: normalizedGroupId,
  };
  return prisma.qqBotConversation.update({
    where: { id: conversation.id },
    data: {
      groupId: null,
      metadata: JSON.stringify(metadata),
    },
  });
}

async function replyToPostingConversation(
  conversation: any,
  context: { event: OneBotEvent; qqId: string; groupId?: string },
  message: string,
  groupHint = "已收到，请查看私信完成投稿。",
) {
  const metadata = parseConversationMetadata(conversation?.metadata);
  const shouldReplyPrivately = Boolean(
    context.event.message_type === "group"
    || metadata.delivery === "private"
    || metadata.originGroupId,
  );
  if (!shouldReplyPrivately) {
    await replyToEvent(context, message);
    return;
  }
  await replyToPrivateForPosting(context, message, groupHint);
}

async function startPostConversation(context: {
  config: Awaited<ReturnType<typeof getQqBotConfigRaw>>;
  event: OneBotEvent;
  qqId: string;
  groupId?: string;
  messageText: string;
}) {
  await ensureQqPostingAllowed(context);
  await ensureQqBinding(context.qqId);
  const defaultBoardSlug = await resolveDefaultBoardSlug(context.config.defaultBoardSlug, context.groupId);
  return upsertConversation(context.qqId, conversationStorageGroupId(context), {
    scene: "post",
    step: "await-title",
    draftTitle: "",
    draftContent: "",
    draftBoardSlug: defaultBoardSlug,
    sourceMessageId: context.event.message_id ? String(context.event.message_id) : undefined,
    sourceSummary: "",
    metadata: buildConversationMetadata(context, { draftBlocks: [] }),
  });
}

async function startForwardPostConversation(
  context: {
    config: Awaited<ReturnType<typeof getQqBotConfigRaw>>;
    event: OneBotEvent;
    qqId: string;
    groupId?: string;
    messageText: string;
  },
  forwardPayload: ParsedForwardPayload & { source: ForwardSource },
) {
  await ensureQqPostingAllowed(context);
  await ensureQqBinding(context.qqId);
  const defaultBoardSlug = await resolveDefaultBoardSlug(context.config.defaultBoardSlug, context.groupId);
  return upsertConversation(context.qqId, conversationStorageGroupId(context), {
    scene: "forward-post",
    step: "await-forward-confirm",
    draftTitle: "",
    draftContent: forwardPayload.content,
    draftBoardSlug: defaultBoardSlug,
    sourceMessageId: forwardPayload.sourceMessageId || (context.event.message_id ? String(context.event.message_id) : undefined),
    sourceSummary: forwardPayload.summary,
    metadata: buildConversationMetadata(context, {
      draftBlocks: forwardPayload.content.trim() ? [forwardPayload.content.trim()] : [],
      source: forwardPayload.source === "reply-message" ? "reply-message" : "forward",
      quotedPayloadSource: forwardPayload.source,
      forwardDraftTemplate: forwardPayload.content,
      forwardDraftMode: forwardPayload.source === "reply-message" ? "reply" : "placeholder",
    }),
  });
}

async function submitQqPost(context: {
  config: Awaited<ReturnType<typeof getQqBotConfigRaw>>;
  event: OneBotEvent;
  qqId: string;
  groupId?: string;
  messageText: string;
}) {
  if (context.event.message_type === "group" && !context.config.allowGroupPost) {
    return { message: "群内投稿暂未开启，请私聊投稿。", topicId: null };
  }
  if (context.event.message_type === "group") {
    try {
      await ensureQqGroupPostingEnabled(context.groupId);
    } catch (error) {
      return {
        message: getQqBotUserFacingErrorMessage(error, "当前群暂不支持投稿。"),
        topicId: null,
      };
    }
  }
  if (context.event.message_type !== "group" && !context.config.allowPrivatePost) {
    return { message: "私聊投稿暂未开启。", topicId: null };
  }

  const binding = await prisma.qqBotBinding.findUnique({
    where: { qqId: context.qqId },
    include: { user: { select: { id: true, username: true, nickname: true, role: true, status: true } } },
  });
  if (!binding?.enabled) {
    return { message: "还没有绑定站内账号。请先在站内生成绑定码，再私聊发送：绑定 绑定码", topicId: null };
  }
  const parsed = await parsePostCommand(context.messageText, context.config.defaultBoardSlug, context.groupId);
  const topic = await createTopicFromQq({
    user: {
      userId: binding.user.id,
      studentId: binding.user.username,
      role: binding.user.role,
      campus: "",
    },
    boardSlug: parsed.boardSlug,
    title: parsed.title,
    content: appendSourceFooter(parsed.content, context),
    qqId: context.qqId,
    groupId: context.groupId,
    messageId: context.event.message_id ? String(context.event.message_id) : undefined,
    rawPayload: context.event,
  });
  await logQqBotMessage({
    direction: "inbound",
    eventType: "post",
    status: topic.hidden ? "ok" : "ok",
    qqId: context.qqId,
    groupId: context.groupId,
    messageId: context.event.message_id ? String(context.event.message_id) : undefined,
    userId: binding.user.id,
    topicId: topic.id,
    command: "投稿",
    content: context.messageText.slice(0, 1000),
    result: topic.hidden ? `AI 初审未通过：${topic.aiReviewReason || ""}` : "已发布",
    rawPayload: context.event,
  });
  if (topic.hidden) {
    const topicLink = buildTopicLink(topic.id);
    return {
      message: [
        "已搬运到平台，但暂未通过 AI 初审",
        `原因：${topic.aiReviewReason || "需要人工复核"}`,
        topicLink ? `链接：${topicLink}` : `/forum/topic/${topic.id}`,
        "打开链接后可申请人工复核。",
      ].join("\n"),
      topicId: topic.id,
    };
  }
  const topicLink = buildTopicLink(topic.id);
  return {
    message: [
      `已投稿到「${topic.board.name}」`,
      topic.title,
      topicLink ? `链接：${topicLink}` : `/forum/topic/${topic.id}`,
    ].join("\n"),
    topicId: topic.id,
  };
}

async function normalizeConversationForSimpleFlow(conversation: any) {
  if (conversation.step !== "await-ai-post-confirm") return conversation;
  return prisma.qqBotConversation.update({
    where: { id: conversation.id },
    data: {
      step: String(conversation.draftContent || "").trim() ? "await-submit-confirm" : "collect-content",
    },
  });
}

async function handleConversationMessage(
  conversation: any,
  context: {
    config: Awaited<ReturnType<typeof getQqBotConfigRaw>>;
    event: OneBotEvent;
    qqId: string;
    groupId?: string;
    messageText: string;
    forwardPayload?: (ParsedForwardPayload & { source: ForwardSource }) | null;
  },
) {
  if (conversation.groupId) {
    conversation = await moveConversationToPrivate(conversation, context.groupId || conversation.groupId);
  }
  conversation = await normalizeConversationForSimpleFlow(conversation);
  const text = context.messageText.trim();
  const shortReply = normalizeShortReplyText(text);
  if (isCancelMessage(text)) {
    markConversationCancelled(context.qqId, context.groupId);
    await finishConversation(conversation.id, "cancelled");
    await replyToPostingConversation(conversation, context, "已取消这次投稿。");
    return { ok: true, cancelled: true };
  }
  const utilityHandled = await handleConversationUtilityCommand(conversation, context);
  if (utilityHandled) return utilityHandled;

  if (conversation.step === "await-forward-confirm") {
    if (/^(是|要|好的|确认|投稿)$/.test(shortReply)) {
      const next = await prisma.qqBotConversation.update({
        where: { id: conversation.id },
        data: { step: "await-forward-title" },
      });
      await replyToPostingConversation(conversation, context, await renderConversationPrompt(next));
      return { ok: true };
    }
    if (/^(否|不要|取消|算了)$/.test(shortReply)) {
      markConversationCancelled(context.qqId, context.groupId);
      await finishConversation(conversation.id, "cancelled");
      await replyToPostingConversation(conversation, context, "好的，这条内容我先不投稿。");
      return { ok: true, cancelled: true };
    }
    await replyToPostingConversation(
      conversation,
      context,
      "如果要投稿，请回复“是”；不想投稿就回复“否”或“取消”。我会把你刚才回复的那条消息内容当作投稿素材。",
    );
    return { ok: true };
  }

  if (conversation.step === "await-title" || conversation.step === "await-forward-title") {
    const normalizedText = context.messageText.trim();
    if (normalizedText.length < 2) {
      await replyToPostingConversation(conversation, context, "标题至少 2 个字，请重新发送标题。");
      return { ok: true };
    }
    const colonParsed = await detectBoardAndTitleInSingleLine(
      normalizedText,
      conversation.draftBoardSlug || context.config.defaultBoardSlug,
      context.groupId,
    );
    if (colonParsed) {
      const next = await prisma.qqBotConversation.update({
        where: { id: conversation.id },
        data: {
          draftBoardSlug: colonParsed.board.slug,
          draftTitle: colonParsed.title,
          step: conversation.step === "await-forward-title" || (conversation.draftContent || "").trim()
            ? "await-submit-confirm"
            : "collect-content",
        },
      });
      await replyToPostingConversation(
        conversation,
        context,
        await renderConversationPrompt(next, `我会把这篇稿子发到「${colonParsed.board.name}」，标题记成「${colonParsed.title}」。`),
      );
      return { ok: true };
    }
    const boardSelection = await detectBoardSelectionInTitleStep(
      normalizedText,
      conversation.draftBoardSlug || context.config.defaultBoardSlug,
      context.groupId,
    );
    if (boardSelection) {
      const next = await prisma.qqBotConversation.update({
        where: { id: conversation.id },
        data: { draftBoardSlug: boardSelection.slug },
      });
      await replyToPostingConversation(
        conversation,
        context,
        await renderConversationPrompt(next, `好的，这篇稿子会发到「${boardSelection.name}」。现在请发送标题。`),
      );
      return { ok: true };
    }
    const [firstLine, ...restLines] = normalizedText.split(/\r?\n/);
    const titleCandidate = firstLine.trim();
    if (titleCandidate.length < 2) {
      await replyToPostingConversation(conversation, context, "标题至少 2 个字，请重新发送标题。");
      return { ok: true };
    }
    const parsed = await parseConversationTitle(titleCandidate, conversation.draftBoardSlug || context.config.defaultBoardSlug, context.groupId);
    const draftContent = restLines.join("\n").trim();
    const mergedDraftContent = mergeConversationContent(conversation.draftContent || "", draftContent);
    const mergedDraftBlocks = draftContent
      ? [...getConversationDraftBlocks(conversation), draftContent]
      : getConversationDraftBlocks(conversation);
    const shouldReturnToConfirm = Boolean((conversation.draftContent || "").trim()) || conversation.step === "await-forward-title" || Boolean(draftContent);
    const next = await prisma.qqBotConversation.update({
      where: { id: conversation.id },
      data: {
        draftTitle: parsed.title,
        draftBoardSlug: parsed.boardSlug,
        draftContent: mergedDraftContent,
        step: shouldReturnToConfirm ? "await-submit-confirm" : "collect-content",
        metadata: updateConversationMetadata(conversation.metadata, { draftBlocks: mergedDraftBlocks }),
      },
    });
    await replyToPostingConversation(conversation, context, await renderConversationPrompt(
      next,
      conversation.step === "await-forward-title"
        ? `标题我记成「${parsed.title}」了，正文我会直接使用你刚才回复的那条消息内容。`
        : shouldReturnToConfirm
        ? `标题我已经改成「${parsed.title}」了，正文我继续沿用你刚才整理好的内容。`
        : draftContent
        ? `我把第一行当标题，后面的内容也一起收进正文了。标题是「${parsed.title}」。`
        : `我先帮你把标题定为「${parsed.title}」。`,
    ));
    return { ok: true };
  }

  if (conversation.step === "collect-content") {
    const finishPayload = extractFinishCommandPayload(context.messageText);
    if (finishPayload !== null) {
      const normalizedText = finishPayload;
      const mergedContent = normalizedText
        ? mergeConversationContent(conversation.draftContent || "", normalizedText)
        : (conversation.draftContent || "");
      const next = await updateConversationDraftContent(conversation, mergedContent, {
        step: "await-submit-confirm",
        appendBlock: normalizedText || undefined,
      });
      await replyToPostingConversation(conversation, context, await renderConversationPrompt(next, "我先帮你整理好，确认后再正式发布。"));
      return { ok: true };
    }

    if (isLikelyConversationCommandMessage(normalizeInboundCommandText(text))) {
      await replyToPostingConversation(
        conversation,
        context,
        renderConversationStageNudge(conversation, "没认出这个会话命令。"),
      );
      return { ok: true };
    }

    const nextContent = mergeConversationContent(conversation.draftContent || "", context.messageText);
    const next = await updateConversationDraftContent(conversation, nextContent, {
      appendBlock: context.messageText,
    });
    await replyToPostingConversation(
      conversation,
      context,
      await renderConversationPrompt(next, "已收到这段正文。你可以继续补充，写完后发送“结束”。"),
    );
    return { ok: true };
  }

  if (conversation.step === "await-submit-confirm" || conversation.step === "await-ai-post-confirm") {
    if (isConfirmPublishMessage(text)) {
      try {
        await replyToPostingConversation(conversation, context, QQBOT_POST_SUBMIT_PENDING_MESSAGE).catch(() => null);
        const result = await submitConversationPost(conversation.id, context);
        await replyToPostingConversation(conversation, context, result.message);
        return { ok: true, topicId: result.topicId };
      } catch (error: any) {
        return cancelConversationAfterSubmitFailure(conversation, context, error);
      }
    }
    if (/^(改标题|重新标题|换标题)$/.test(shortReply)) {
      const next = await prisma.qqBotConversation.update({
        where: { id: conversation.id },
        data: { step: "await-title" },
      });
      await replyToPostingConversation(conversation, context, await renderConversationPrompt(next, "好的，请发送新的标题。"));
      return { ok: true };
    }
    if (/^(补充|继续写|继续补充|改正文|继续修改|补充一下)$/.test(shortReply)) {
      const next = await prisma.qqBotConversation.update({
        where: { id: conversation.id },
        data: { step: "collect-content" },
      });
      await replyToPostingConversation(conversation, context, await renderConversationPrompt(next, "好的，继续把正文补充给我。"));
      return { ok: true };
    }
    if (!isCommandMessage(text)) {
      const nextContent = mergeConversationContent(conversation.draftContent || "", context.messageText);
      const next = await updateConversationDraftContent(conversation, nextContent, {
        appendBlock: context.messageText,
        step: "collect-content",
      });
      await replyToPostingConversation(conversation, context, await renderConversationPrompt(next, "我把这段也补进正文里了。"));
      return { ok: true };
    }
    await replyToPostingConversation(conversation, context, renderConversationStageNudge(
      conversation,
      "没太看懂你这一步想做什么。",
    ));
    return { ok: true };
  }

  return null;
}

async function handleConversationUtilityCommand(
  conversation: any,
  context: {
    config: Awaited<ReturnType<typeof getQqBotConfigRaw>>;
    event: OneBotEvent;
    qqId: string;
    groupId?: string;
    messageText: string;
  },
) {
  const text = context.messageText.trim();
  if (!text) return null;
  const commandText = normalizeInboundCommandText(text);
  if (!isCommandMessage(commandText)) return null;
  const boardSwitchTarget = extractConversationBoardSwitchTarget(commandText);
  if (boardSwitchTarget) {
    const boardSelection = await detectBoardSelectionInTitleStep(`投稿到${boardSwitchTarget}`, context.config.defaultBoardSlug, context.groupId);
    if (!boardSelection) {
      await replyToPostingConversation(
        conversation,
        context,
        "没认出你想切到哪个板块。你可以先发送“/板块”看列表，再用“/板块 树洞”这样的格式切换。",
      );
      return { ok: true, utility: "board-switch-invalid" };
    }
    const next = await prisma.qqBotConversation.update({
      where: { id: conversation.id },
      data: { draftBoardSlug: boardSelection.slug },
    });
    await replyToPostingConversation(
      conversation,
      context,
      await renderConversationPrompt(next, `好的，这篇稿子会发到「${boardSelection.name}」。`),
    );
    return { ok: true, utility: "board-switch" };
  }
  const titleCommandValue = extractConversationTitleCommandValue(commandText);
  if (titleCommandValue) {
    try {
      const next = await applyConversationTitleUpdate(conversation, titleCommandValue);
      await replyToPostingConversation(
        conversation,
        context,
        await renderConversationPrompt(next, `好的，标题我改成「${next.draftTitle}」了。`),
      );
      return { ok: true, utility: "title-set" };
    } catch (error: any) {
      await replyToPostingConversation(conversation, context, error?.message || "标题还不太对，请重新发送。");
      return { ok: true, utility: "title-set-invalid" };
    }
  }
  if (isConversationRetitleCommand(commandText)) {
    return performConversationRetitle(conversation, context);
  }
  if (isHelpCommand(commandText)) {
    await replyToPostingConversation(conversation, context, await renderConversationCommandHelp(conversation));
    return { ok: true, utility: "help" };
  }
  if (isConversationPreviewCommand(commandText)) {
    await replyToPostingConversation(conversation, context, await renderConversationDraftPreview(conversation));
    return { ok: true, utility: "draft-preview" };
  }
  if (isBoardListCommand(commandText)) {
    const boardList = await renderBoardList(context.config.defaultBoardSlug, context.groupId);
    await replyToPostingConversation(
      conversation,
      context,
      [boardList, "", "当前这篇草稿还在，可以继续发送内容或发送“取消”。"].join("\n"),
    );
    return { ok: true, utility: "boards" };
  }
  if (isConversationStatusCommand(commandText) || isStatusCommand(commandText)) {
    await replyToPostingConversation(conversation, context, await renderConversationStatus(conversation));
    return { ok: true, utility: "conversation-status" };
  }
  if (isMyPostsCommand(commandText)) {
    const recent = await renderRecentQqTopics(context.qqId);
    await replyToPostingConversation(
      conversation,
      context,
      [recent, "", "当前这篇草稿还在，可以继续发送内容或发送“取消”。"].join("\n"),
    );
    return { ok: true, utility: "recent-posts" };
  }
  if (isUnbindCommand(commandText)) {
    await replyToPostingConversation(
      conversation,
      context,
      "当前有进行中的投稿草稿。请先发送“取消”结束这次投稿，再执行解绑。",
    );
    return { ok: true, utility: "unbind-blocked" };
  }
  return null;
}

async function cancelConversationAfterSubmitFailure(
  conversation: any,
  context: {
    config: Awaited<ReturnType<typeof getQqBotConfigRaw>>;
    event: OneBotEvent;
    qqId: string;
    groupId?: string;
    messageText: string;
  },
  error: any,
) {
  const message = error?.message || "投稿失败";
  markConversationCancelled(context.qqId, context.groupId);
  await finishConversation(conversation.id, "cancelled");
  await replyToPostingConversation(
    conversation,
    context,
    `投稿失败：${message}\n这次投稿已自动取消。如需继续，请重新发送“投稿”或重新提供投稿内容。`,
  );
  return { ok: false, error: message, cancelled: true };
}

async function submitConversationPost(
  conversationId: number,
  context: {
    config: Awaited<ReturnType<typeof getQqBotConfigRaw>>;
    event: OneBotEvent;
    qqId: string;
    groupId?: string;
    messageText: string;
  },
) {
  const conversation = await prisma.qqBotConversation.findUnique({ where: { id: conversationId } });
  if (!conversation || conversation.status !== "active") throw Errors.badRequest("当前没有进行中的投稿会话");
  if (!conversation.draftTitle?.trim()) throw Errors.badRequest("标题为空，请先发送标题");
  const content = (await refreshForwardDraftContent(conversation)) || conversation.draftTitle.trim();
  const metadata = parseConversationMetadata(conversation.metadata);
  const originGroupId = String(metadata.originGroupId || "").trim() || undefined;
  const submitDefaultBoardSlug = await resolveDefaultBoardSlug(context.config.defaultBoardSlug, originGroupId);
  const result = await submitQqPost({
    ...context,
    event: {
      ...context.event,
      message_type: originGroupId ? "group" : context.event.message_type,
      group_id: originGroupId || context.event.group_id,
      message_id: conversation.sourceMessageId || context.event.message_id,
    },
    groupId: originGroupId,
    messageText: buildPostCommandFromDraft(
      conversation.draftBoardSlug || context.config.defaultBoardSlug,
      conversation.draftTitle,
      content,
      submitDefaultBoardSlug,
    ),
  });
  if (!result.topicId || !Number.isFinite(result.topicId) || result.topicId <= 0) {
    throw Errors.badRequest(result.message || "投稿失败");
  }
  await finishConversation(conversationId, "done");
  return result;
}

async function getActiveConversation(qqId: string, groupId?: string) {
  return prisma.qqBotConversation.findFirst({
    where: {
      qqId,
      groupId: groupId || null,
      status: "active",
    },
    orderBy: { updatedAt: "desc" },
  });
}

async function upsertConversation(
  qqId: string,
  groupId: string | undefined,
  input: {
    scene: QqConversationScene;
    step: QqConversationStep;
    draftTitle?: string;
    draftContent?: string;
    draftBoardSlug?: string;
    sourceMessageId?: string;
    sourceSummary?: string;
    metadata?: string;
  },
) {
  const current = await getActiveConversation(qqId, groupId);
  if (current) {
    return prisma.qqBotConversation.update({
      where: { id: current.id },
      data: {
        scene: input.scene,
        step: input.step,
        draftTitle: input.draftTitle || null,
        draftContent: input.draftContent || "",
        draftBoardSlug: input.draftBoardSlug || null,
        sourceMessageId: input.sourceMessageId || null,
        sourceSummary: input.sourceSummary || null,
        metadata: input.metadata || "{}",
        status: "active",
      },
    });
  }
  return prisma.qqBotConversation.create({
    data: {
      qqId,
      groupId: groupId || null,
      scene: input.scene,
      step: input.step,
      draftTitle: input.draftTitle || null,
      draftContent: input.draftContent || "",
      draftBoardSlug: input.draftBoardSlug || null,
      sourceMessageId: input.sourceMessageId || null,
      sourceSummary: input.sourceSummary || null,
      metadata: input.metadata || "{}",
    },
  });
}

async function finishConversation(id: number, status: "done" | "cancelled") {
  await prisma.qqBotConversation.update({
    where: { id },
    data: { status },
  }).catch(() => null);
}

async function ensureQqPostingAllowed(context: {
  config: Awaited<ReturnType<typeof getQqBotConfigRaw>>;
  event: OneBotEvent;
  qqId: string;
  groupId?: string;
}) {
  if (context.event.message_type === "group" && !context.config.allowGroupPost) {
    throw Errors.badRequest("群内投稿暂未开启，请私聊投稿。");
  }
  if (context.event.message_type === "group") {
    await ensureQqGroupPostingEnabled(context.groupId);
  }
  if (context.event.message_type !== "group" && !context.config.allowPrivatePost) {
    throw Errors.badRequest("私聊投稿暂未开启。");
  }
}

async function ensureQqGroupPostingEnabled(groupId?: string) {
  const normalizedGroupId = String(groupId || "").trim();
  if (!normalizedGroupId) throw Errors.badRequest("当前群上下文缺失，暂时无法群内投稿。");
  const group = await prisma.qqBotGroup.findUnique({ where: { groupId: normalizedGroupId } });
  if (!group?.enabled) throw Errors.badRequest("当前群未启用 QQBot 群配置，暂不支持群内投稿。");
  if (!group.allowPosting) throw Errors.badRequest("当前群未开启投稿功能，请私聊投稿。");
  return group;
}

async function ensureQqBinding(qqId: string) {
  const binding = await prisma.qqBotBinding.findUnique({
    where: { qqId },
    include: { user: { select: { id: true } } },
  });
  if (!binding?.enabled) throw Errors.badRequest("还没有绑定站内账号。请先在站内生成绑定码，再私聊发送：绑定 绑定码");
  return binding;
}

async function updateConversationDraftContent(
  conversation: any,
  nextContent: string,
  options: {
    step?: QqConversationStep;
    manualContentEdit?: boolean;
    appendBlock?: string;
    replaceBlocks?: string[];
  } = {},
) {
  const metadata = parseConversationMetadata(conversation.metadata);
  const currentBlocks = getConversationDraftBlocks(conversation);
  const nextBlocks = options.replaceBlocks
    ? normalizeConversationDraftBlocks(options.replaceBlocks)
    : options.appendBlock
    ? [...currentBlocks, String(options.appendBlock || "").trim()].filter(Boolean)
    : currentBlocks;
  if (options.manualContentEdit && conversation.scene === "forward-post") {
    metadata.forwardDraftTemplate = "";
  }
  metadata.draftBlocks = nextBlocks;
  return prisma.qqBotConversation.update({
    where: { id: conversation.id },
    data: {
      draftContent: nextContent,
      step: options.step ?? conversation.step,
      metadata: JSON.stringify(metadata),
    },
  });
}

async function performConversationRetitle(
  conversation: any,
  context: {
    event: OneBotEvent;
    qqId: string;
    groupId?: string;
  },
) {
  const next = await prisma.qqBotConversation.update({
    where: { id: conversation.id },
    data: { step: "await-title" },
  });
  await replyToPostingConversation(conversation, context, await renderConversationPrompt(next, "好的，请发送新的标题。"));
  return { ok: true, utility: "title-edit" } as const;
}

async function applyConversationTitleUpdate(conversation: any, title: string) {
  const normalizedTitle = title
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(" ")
    .trim()
    .slice(0, 120);
  if (normalizedTitle.length < 2) throw Errors.badRequest("标题至少 2 个字，请重新发送。");
  const shouldAdvanceFromTitleStep = conversation.step === "await-title" || conversation.step === "await-forward-title";
  const nextStep = shouldAdvanceFromTitleStep
    ? (conversation.step === "await-forward-title" || String(conversation.draftContent || "").trim()
      ? "await-submit-confirm"
      : "collect-content")
    : conversation.step;
  return prisma.qqBotConversation.update({
    where: { id: conversation.id },
    data: {
      draftTitle: normalizedTitle,
      step: nextStep,
    },
  });
}

function replaceForwardDraftTemplate(currentDraft: string, template: string, nextForwardContent: string) {
  const current = String(currentDraft || "").trim();
  const previous = String(template || "").trim();
  const next = String(nextForwardContent || "").trim();
  if (!next) return current;
  if (!current) return next;
  if (!previous) return current;
  if (current === previous) return next;
  const index = current.indexOf(previous);
  if (index < 0) return current;
  return normalizeRenderedMessage(`${current.slice(0, index)}${next}${current.slice(index + previous.length)}`);
}

function hasForwardMediaPlaceholders(content: string) {
  const normalized = String(content || "");
  return normalized.includes("[图片]")
    || normalized.includes("[视频]")
    || normalized.includes("qq-forward-placeholder");
}

async function refreshForwardDraftContent(conversation: any) {
  const currentDraft = String(conversation?.draftContent || "").trim();
  const metadata = parseConversationMetadata(conversation?.metadata);
  const forwardId = String(conversation?.sourceMessageId || "").trim();
  if (conversation?.scene !== "forward-post" || !forwardId) return currentDraft;
  const forwardDraftTemplate = String(metadata.forwardDraftTemplate || "");
  if (!hasForwardMediaPlaceholders(forwardDraftTemplate) && !hasForwardMediaPlaceholders(currentDraft)) return currentDraft;
  const payloadSource = String(metadata.quotedPayloadSource || "").trim();
  let refreshed = "";
  if (payloadSource === "reply-message") {
    const replied = await callQqBotAction("get_msg", { message_id: Number(forwardId) || forwardId }).catch(() => null);
    refreshed = await extractMessageText(replied?.data?.message ?? replied?.data?.content, {
      imageMode: "upload",
      videoMode: "upload",
    }).catch(() => "");
  } else {
    const payload = await extractForwardPayload([{ type: "forward", data: { id: forwardId } }], {
      imageMode: "upload",
      videoMode: "upload",
    }).catch(() => null);
    refreshed = String(payload?.content || "").trim();
  }
  if (!refreshed) return currentDraft;
  return replaceForwardDraftTemplate(currentDraft, String(metadata.forwardDraftTemplate || ""), refreshed);
}

async function parseConversationTitle(text: string, defaultBoardSlug: string, groupId?: string) {
  return parsePostCommand(`/投稿 ${text}`, defaultBoardSlug, groupId);
}

async function detectBoardSelectionInTitleStep(text: string, defaultBoardSlug: string, groupId?: string) {
  const normalized = text.trim();
  const match = normalized.match(/^(?:发到|投稿到|发去|投到|发在|放到)\s*(.+)$/);
  if (!match) return null;
  const target = match[1].trim().replace(/^到/, "").trim();
  if (!target) return null;
  const currentDefaultSlug = await resolveDefaultBoardSlug(defaultBoardSlug, groupId);
  if (/^(默认板块|默认投稿区|默认区|默认)$/i.test(target)) {
    const board = await prisma.board.findUnique({ where: boardSlugKey(QQBOT_SCHOOL_ID, currentDefaultSlug), select: { slug: true, name: true } });
    return board ? { slug: board.slug, name: board.name } : null;
  }
  const boards = await prisma.board.findMany({
    where: {
      schoolId: QQBOT_SCHOOL_ID,
      readOnly: false,
      type: { in: ["normal", "question", "coursereview"] },
      ...visibleBoardSlugFilter(),
    },
    select: { slug: true, name: true },
    take: 50,
  });
  const aliasMap = buildBoardAliasMap(boards);
  const aliasHit = aliasMap.get(normalizeBoardAliasKey(target));
  if (aliasHit) return aliasHit;
  const exact = boards.find((board) => board.name === target || board.slug === target);
  if (exact) return exact;
  const fuzzy = boards.find((board) => target.includes(board.name) || board.name.includes(target));
  return fuzzy ?? null;
}

async function detectBoardAndTitleInSingleLine(text: string, defaultBoardSlug: string, groupId?: string) {
  const normalized = text.trim();
  const match = normalized.match(/^(.+?)[：:]\s*(.+)$/);
  if (!match) return null;
  const boardHint = match[1].trim();
  const title = match[2].trim();
  if (title.length < 2) return null;
  const board = await detectBoardSelectionInTitleStep(`投稿到${boardHint}`, defaultBoardSlug, groupId);
  if (!board) return null;
  return { board, title: title.slice(0, 120) };
}

async function detectBoardAndTitleInCommandLine(text: string, defaultBoardSlug: string, groupId?: string) {
  const normalized = text.trim();
  const match = normalized.match(/^(?:到|发到|投稿到|发去|投到|发在|放到)\s*(\S+)\s+(.+)$/);
  if (!match) return null;
  const boardHint = match[1].trim();
  const title = match[2].trim();
  if (title.length < 2) return null;
  const board = await detectBoardSelectionInTitleStep(`投稿到${boardHint}`, defaultBoardSlug, groupId);
  if (!board) return null;
  return { board, title: title.slice(0, 120) };
}

function buildBoardAliasMap(boards: Array<{ slug: string; name: string }>) {
  const map = new Map<string, { slug: string; name: string }>();
  for (const board of boards) {
    const keys = new Set<string>([
      normalizeBoardAliasKey(board.slug),
      normalizeBoardAliasKey(board.name),
    ]);
    for (const alias of boardAliasCandidates(board.slug, board.name)) {
      keys.add(normalizeBoardAliasKey(alias));
    }
    for (const key of keys) {
      if (key) map.set(key, board);
    }
  }
  return map;
}

function normalizeBoardAliasKey(value: string) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, "");
}

function boardAliasCandidates(slug: string, name: string) {
  const out = new Set<string>([slug, name]);
  if (slug === "general") {
    out.add("默认板块");
    out.add("默认投稿区");
    out.add("默认区");
    out.add("总板块");
    out.add("灌水");
    out.add("灌水广场");
  }
  if (slug === "treehole") {
    out.add("树洞");
  }
  if (slug === "life") {
    out.add("校园生活");
    out.add("生活");
  }
  if (slug === "freshman") {
    out.add("新生");
    out.add("新生入学");
  }
  if (slug === "question") {
    out.add("提问");
    out.add("提问广场");
    out.add("求助");
  }
  if (slug === "coursereview") {
    out.add("课评");
    out.add("课程点评");
  }
  return [...out];
}

function buildPostCommandFromDraft(boardSlug: string, title: string, content: string, defaultBoardSlug?: string) {
  const useBoardPrefix = !defaultBoardSlug || boardSlug !== defaultBoardSlug;
  const firstLine = useBoardPrefix ? `${boardSlug} ${title}` : title;
  return `投稿 ${firstLine}\n${content}`;
}

async function parsePostCommand(text: string, defaultBoardSlug: string, groupId?: string) {
  const normalized = text.trim().replace(/^\/?#?投稿\s*/, "");
  const lines = normalized.split(/\r?\n/);
  const firstLine = (lines.shift() || "").trim();
  if (!firstLine) {
    throw Errors.badRequest([
      "投稿格式不太对。",
      "可以这样发：",
      "投稿 标题",
      "正文",
      "也可以发：投稿 树洞 标题",
    ].join("\n"));
  }
  const defaultSlug = await resolveDefaultBoardSlug(defaultBoardSlug, groupId);
  const colonParsed = await detectBoardAndTitleInSingleLine(firstLine, defaultBoardSlug, groupId);
  if (colonParsed) {
    const content = lines.join("\n").trim() || colonParsed.title;
    return {
      boardSlug: colonParsed.board.slug,
      title: colonParsed.title.slice(0, 120),
      content: content.slice(0, 20000),
    };
  }
  const prefixedParsed = await detectBoardAndTitleInCommandLine(firstLine, defaultBoardSlug, groupId);
  if (prefixedParsed) {
    const content = lines.join("\n").trim() || prefixedParsed.title;
    return {
      boardSlug: prefixedParsed.board.slug,
      title: prefixedParsed.title.slice(0, 120),
      content: content.slice(0, 20000),
    };
  }
  const tokens = firstLine.split(/\s+/);
  let boardSlug = defaultSlug;
  let title = firstLine;
  if (tokens.length >= 2) {
    const maybeBoard = await detectBoardSelectionInTitleStep(`投稿到${tokens[0]}`, defaultBoardSlug, groupId);
    if (maybeBoard) {
      boardSlug = maybeBoard.slug;
      title = tokens.slice(1).join(" ").trim();
    }
  }
  const content = lines.join("\n").trim() || title;
  if (title.length < 2) throw Errors.badRequest("标题至少 2 个字");
  return { boardSlug, title: title.slice(0, 120), content: content.slice(0, 20000) };
}

async function resolveDefaultBoardSlug(defaultBoardSlug: string, groupId?: string) {
  const group = groupId ? await prisma.qqBotGroup.findUnique({ where: { groupId } }) : null;
  return group?.defaultBoardSlug || defaultBoardSlug || "general";
}

async function createTopicFromQq(input: {
  user: { userId: number; studentId: string; role: string; campus: string };
  boardSlug: string;
  title: string;
  content: string;
  qqId: string;
  groupId?: string;
  messageId?: string;
  rawPayload: unknown;
}) {
  const userId = input.user.userId;
  await ensureForumAccessEnabled(userId, input.user.role);
  await ensureUserCanSpeak(userId);
  await ensureUserCanSubmitTopic(userId);
  const board = await prisma.board.findUnique({ where: boardSlugKey(QQBOT_SCHOOL_ID, input.boardSlug) });
  if (!board) throw Errors.notFound("板块不存在");
  if (board.readOnly && input.user.role !== "bot" && input.user.role !== "admin") throw Errors.forbidden("该板块为只读公告板，禁止发帖");
  if (board.type !== "announce" && input.user.role !== "admin") {
    const featureKey = featureForBoardType(board.type) ?? "forum";
    if (!isFeatureOn(featureKey)) throw Errors.forbidden("该板块当前不可发帖，已被站方临时关闭");
  }
  const metadata = {
    source: "qqbot",
    qq: {
      qqId: input.qqId,
      groupId: input.groupId || null,
      messageId: input.messageId || null,
    },
  };
  const now = new Date();
  const keywordReview = reviewContentKeywords({ title: input.title, content: input.content });
  const bypassAiReview = await shouldBypassAiReviewForUser(userId, input.user.role);
  const shouldReview = Boolean(keywordReview) || (shouldRunAiReview() && !bypassAiReview);
  const aiResult = shouldReview
    ? await reviewTopicContent({
        title: input.title,
        content: input.content,
        boardName: board.name,
        boardType: board.type,
        metadata,
      })
    : null;
  const hiddenByAi = Boolean(aiResult && aiResult.status !== "auto_passed");
  const topic = await prisma.$transaction(async (tx) => {
    const created = await tx.topic.create({
      data: {
        boardId: board.id,
        authorId: userId,
        title: input.title,
        content: input.content,
        metadata: JSON.stringify(metadata),
        aiReviewStatus: aiResult?.status ?? "auto_passed",
        aiRiskLevel: aiResult?.riskLevel ?? "low",
        aiRiskScore: aiResult?.riskScore ?? 0,
        aiReviewReason: aiResult?.reason ?? "",
        aiReviewDetail: aiResult?.detail ?? "",
        aiModel: aiResult?.model ?? null,
        aiReviewedAt: aiResult ? now : null,
        hidden: hiddenByAi,
        lastReplyAt: now,
        lastReplyById: userId,
      },
    });
    if (!hiddenByAi) {
      await tx.user.update({ where: { id: userId }, data: { postCount: { increment: 1 } } });
      await tx.board.update({ where: { id: board.id }, data: { topicCount: { increment: 1 } } });
    }
    return created;
  });
  void generateTopicAiTags({
    title: input.title,
    content: input.content,
    boardName: board.name,
    boardType: board.type,
    metadata,
  })
    .then((aiTags) => syncTopicAiTags(topic.id, aiTags))
    .catch(() => undefined);
  if (aiResult?.status === "manual_requested") {
    await notifyKeywordManualReview({ kind: "topic", id: topic.id, topicId: topic.id, userId, preview: input.title, reason: aiResult.reason });
  } else if (hiddenByAi && aiResult) {
    await notifyTopicAiBlocked({
      topicId: topic.id,
      userId,
      title: input.title,
      reason: aiResult.reason,
      riskScore: aiResult.riskScore,
    });
  }
  if (hiddenByAi) await refreshUserPostCount(userId).catch(() => {});
  await refreshBoardTopicCounts([board.id]).catch(() => {});
  await Promise.all([
    ensureForumImageAssetsForContent(input.content, userId).catch(() => null),
    ensureForumVideoAssetsForContent(input.content, userId).catch(() => null),
  ]);
  return { ...topic, board };
}

export async function sendQqMessage(target: QqMessageTarget, message: string, userInitiated = false) {
  const chunks = splitQqMessageForSend(message);
  let messageId: string | undefined;
  for (let index = 0; index < chunks.length; index += 1) {
    const chunk = chunks[index];
    const decorated = chunks.length > 1 ? `（${index + 1}/${chunks.length}）\n${chunk}` : chunk;
    messageId = (await sendSingleQqMessage(target, decorated, userInitiated)) || messageId;
  }
  return messageId;
}

export function splitQqMessageForSend(message: string) {
  const normalizedMessage = String(message || "").trim();
  return isSingleQqImageMessage(normalizedMessage)
    ? [normalizedMessage]
    : splitQqMessageForDelivery(normalizedMessage);
}

export function findQqBotSplitMessageIncidentRows(rows: QqBotSplitMessageLogRow[]) {
  const groups = new Map<string, Array<QqBotSplitMessageLogRow & { index: number; total: number }>>();
  for (const row of rows) {
    const match = String(row.content || "").match(/^（(\d+)\/(\d+)）(?:\r?\n|$)/u);
    if (!match) continue;
    const index = Number(match[1]);
    const total = Number(match[2]);
    if (!row.groupId || !Number.isSafeInteger(index) || !Number.isSafeInteger(total) || total < 50 || index < 1 || index > total) continue;
    const key = `${row.groupId}:${total}`;
    const group = groups.get(key) || [];
    group.push({ ...row, index, total });
    groups.set(key, group);
  }
  return [...groups.values()].flatMap((group) => {
    const indexes = new Set(group.map((row) => row.index));
    const times = group.map((row) => row.createdAt.getTime()).filter(Number.isFinite);
    const duration = times.length ? Math.max(...times) - Math.min(...times) : Number.POSITIVE_INFINITY;
    return indexes.size >= 50 && duration <= 10 * 60 * 1000 ? group : [];
  });
}

function isSingleQqImageMessage(value: string) {
  return /^(?:\[CQ:reply,[^\]]+\])?\[CQ:image,[^\]]+\]$/i.test(String(value || "").trim());
}

async function sendSingleQqMessage(target: QqMessageTarget, message: string, userInitiated: boolean) {
  const endpoint = target.groupId ? "send_group_msg" : "send_private_msg";
  assertQqBotMessageActionAllowed(endpoint, userInitiated);
  const config = await getQqBotConfigRaw();
  const connectionMode = normalizeQqBotConnectionMode(config.connectionMode);
  if (!config.enabled || (connectionMode === "outbound" && !config.napcatBaseUrl)) {
    throw Errors.badRequest("QQBot 未启用或 NapCat 连接未配置");
  }
  const body = target.groupId
    ? { group_id: Number(target.groupId) || target.groupId, message }
    : {
      user_id: Number(target.qqId) || target.qqId,
      message,
      ...(target.tempGroupId ? { group_id: Number(target.tempGroupId) || target.tempGroupId } : {}),
    };
  if (connectionMode === "inbound" || isWebSocketUrl(config.napcatBaseUrl)) {
    try {
      const result = await sendQqMessageByWebSocket(endpoint, body, target, message, userInitiated);
      return extractNapCatMessageId(result);
    } catch (error: any) {
      await logQqBotMessage({
        direction: "outbound",
        eventType: target.groupId ? "group-message" : "private-message",
        status: "error",
        qqId: target.qqId,
        groupId: target.groupId || target.tempGroupId,
        content: message.slice(0, 1000),
        result: String(error?.message || error || "NapCat WebSocket 发送失败").slice(0, 500),
      });
      throw error;
    }
    return;
  }
  const response = await fetch(`${config.napcatBaseUrl.replace(/\/+$/, "")}/${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(config.accessToken ? { Authorization: `Bearer ${config.accessToken}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const text = await response.text().catch(() => "");
  await logQqBotMessage({
    direction: "outbound",
    eventType: target.groupId ? "group-message" : "private-message",
    status: response.ok ? "ok" : "error",
    qqId: target.qqId,
    groupId: target.groupId || target.tempGroupId,
    content: message.slice(0, 1000),
    result: text.slice(0, 500),
  });
  if (!response.ok) throw Errors.server(`NapCat 发送失败：${response.status} ${text.slice(0, 120)}`);
  const data = parseJsonObject(text);
  return extractNapCatMessageId(data);
}

function extractNapCatMessageId(payload: any) {
  const value = payload?.data?.message_id ?? payload?.message_id ?? payload?.data?.messageId ?? payload?.messageId;
  const normalized = String(value ?? "").trim();
  return normalized || undefined;
}

function parseJsonObject(value: string) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

async function maybeHandleQqBotPrivateAssistant(context: QqBotDailyAssistantContext) {
  const shouldHandle = shouldHandleQqBotPrivateAssistant({
    messageText: context.messageText,
    message: context.event.message ?? context.event.raw_message ?? "",
  });
  if (!shouldHandle) return false;
  const batchKey = qqBotDailyAssistantBatchKey(context.qqId);
  if (isRepeatOfAnsweredQuestion(batchKey, context, context.messageText)) return true;
  enqueueQqBotDailyAssistant(batchKey, context, {
    trigger: "private",
    question: context.messageText,
  });
  return true;
}

/**
 * The same member sending the identical question right after it was
 * answered (a double send, or an impatient repeat) gets no second answer.
 */
function isRepeatOfAnsweredQuestion(batchKey: string, context: QqBotDailyAssistantContext, question: string) {
  if (qqBotDailyAssistantBatches.has(batchKey)) return false;
  if (!wasQqAssistantQuestionAnswered(batchKey, question, QQBOT_ASSISTANT_REPEAT_WINDOW_MS)) return false;
  void logHandledInboundMessage(context, "message", "assistant:repeat-skipped").catch(() => undefined);
  return true;
}

type QqGroupAssistantPlan = {
  decision: QqGroupAssistantDecision;
  question: string;
  quoted: QqBotAssistantQuotedMessage | null;
};

/**
 * Works out whether a group message is meant for 拾间AI. It runs before the
 * ad filter so the filter only spends its intent check on messages that could
 * become a proactive answer.
 */
async function planQqGroupAssistant(
  context: QqBotDailyAssistantContext & {
    groupId: string;
    forwardPayload?: (ParsedForwardPayload & { source: ForwardSource }) | null;
  },
): Promise<QqGroupAssistantPlan> {
  const { event, groupId, qqId } = context;
  const rawMessage = event.message ?? event.raw_message ?? "";
  const selfId = normalizeQqBotIdentity(event.self_id) || readConfigBotQqId(context.config);
  const nameCall = parseQqBotNameCall(context.messageText);
  if (selfId && qqId === selfId) {
    return { decision: { action: "ignore", reason: "not-addressed" }, question: nameCall.text, quoted: null };
  }
  // Two bots that answer each other's quotes and @s never stop on their own.
  if (readConfigPeerBotQqIds(context.config).includes(qqId)) {
    return { decision: { action: "ignore", reason: "peer-bot" }, question: nameCall.text, quoted: null };
  }
  const atTargets = collectQqAtTargets(rawMessage);
  const quotedId = extractReplyMessageId(rawMessage);
  const quoted = quotedId ? await resolveQqGroupQuotedMessage(quotedId, groupId, selfId) : null;
  const decision = decideQqGroupAssistant({
    text: nameCall.text,
    message: rawMessage,
    mentionsBot: Boolean(selfId) && atTargets.includes(selfId),
    calledByName: nameCall.called,
    mentionsOthers: atTargets.some((target) => target !== selfId),
    quoted: quoted ? (quoted.fromBot ? "bot" : "other") : "none",
    quotedHasContent: Boolean(quoted && (cleanQqGroupAssistantText(quoted.text) || quoted.imageMessage || quoted.forward)),
    session: readQqGroupAssistantSession(groupId, qqId),
    collecting: isQqBotAssistantCollecting(qqBotDailyAssistantBatchKey(qqId, groupId)),
    recentAnswers: countRecentQqGroupAssistantAnswers(groupId, qqId),
    proactiveCoolingDown: isQqGroupProactiveCoolingDown(groupId),
  });
  // Expand a quoted merged forward only when it will be answered, so
  // "@拾间AI 总结一下" sees the conversation rather than a placeholder.
  if (quoted?.forward && decision.action === "answer") {
    const expanded = context.forwardPayload?.source === "reply-forward"
      ? context.forwardPayload
      : await extractForwardPayload(rawMessage, { imageMode: "placeholder", videoMode: "placeholder" }).catch(() => null);
    if (expanded?.source === "reply-forward" && expanded.content.trim()) quoted.text = expanded.content.trim();
  }
  // Turning to another member ends the follow-up conversation with the bot.
  if (decision.action === "ignore" && decision.reason === "addressed-to-others") {
    closeQqGroupAssistantSession(groupId, qqId);
  }
  return { decision, question: nameCall.text, quoted };
}

function isQqBotAssistantCollecting(batchKey: string) {
  const batch = qqBotDailyAssistantBatches.get(batchKey);
  return Boolean(batch && !batch.processing && batch.timer);
}

async function canSendQqGroupImplicitReply(groupId: string) {
  const group = await prisma.qqBotGroup.findUnique({ where: { groupId } });
  return group?.enabled === true && group.assistantProactiveReplyEnabled === true;
}

async function dispatchQqGroupAssistant(
  context: QqBotDailyAssistantContext & { groupId: string },
  plan: QqGroupAssistantPlan,
  assistantIntent: boolean,
) {
  const { decision } = plan;
  if (decision.action === "ignore") return false;
  if (decision.action === "proactive-candidate" && !assistantIntent) return false;
  const batchKey = qqBotDailyAssistantBatchKey(context.qqId, context.groupId);
  const trigger = decision.action === "proactive-candidate" ? "proactive" : decision.trigger;
  const pendingTrigger = qqBotDailyAssistantBatches.get(batchKey)?.trigger;
  // Moderation may finish after the collecting timer or after an administrator
  // disables replies. Recheck both instead of trusting the earlier plan.
  if (trigger === "proactive" || trigger === "follow-up"
    || (trigger === "continuation" && (pendingTrigger === "proactive" || pendingTrigger === "follow-up"))) {
    if (!await canSendQqGroupImplicitReply(context.groupId)) return false;
  }
  if (trigger === "continuation" && !isQqBotAssistantCollecting(batchKey)) return false;
  if (decision.action === "summon") {
    // Listen for the question right away, so it may quote what it asks about.
    openQqGroupAssistantSession(context.groupId, context.qqId, "summoned");
    enqueueQqBotDailyAssistant(batchKey, context, { trigger: decision.trigger, question: "" });
    return true;
  }
  // A question quoting something new is a new question even if the words match.
  if (!plan.quoted && isRepeatOfAnsweredQuestion(batchKey, context, plan.question)) return true;
  if (
    trigger === "proactive"
    && wasQqAssistantQuestionAnswered(qqGroupAnsweredScope(context.groupId), plan.question, QQBOT_GROUP_PROACTIVE_REPEAT_WINDOW_MS)
  ) {
    return false;
  }
  if (trigger === "summoned") closeQqGroupAssistantSession(context.groupId, context.qqId);
  enqueueQqBotDailyAssistant(batchKey, context, { trigger, question: plan.question, quoted: plan.quoted });
  return true;
}

function qqGroupAnsweredScope(groupId: string) {
  return `group:${groupId}`;
}

async function resolveQqGroupQuotedMessage(
  messageId: string,
  groupId: string,
  selfId: string,
): Promise<QqBotAssistantQuotedMessage> {
  const rememberedAnswer = lookupQqGroupAssistantReply(messageId, groupId);
  if (rememberedAnswer !== null) {
    return { messageId, fromBot: true, senderName: "", text: rememberedAnswer, imageMessage: null, forward: false };
  }
  const replied = await callQqBotAction("get_msg", { message_id: Number(messageId) || messageId }).catch(() => null);
  const data = replied?.data;
  if (!data || typeof data !== "object") {
    return { messageId, fromBot: false, senderName: "", text: "", imageMessage: null, forward: false };
  }
  const message = data.message ?? data.raw_message ?? "";
  const text = await extractMessageText(message, {
    forwardMode: "placeholder",
    imageMode: "placeholder",
    videoMode: "placeholder",
  }).catch(() => "");
  const senderId = normalizeQqBotIdentity(data.sender?.user_id ?? data.user_id);
  return {
    messageId,
    fromBot: Boolean(selfId) && senderId === selfId,
    senderName: String(data.sender?.card || data.sender?.nickname || "").trim(),
    text: text.trim(),
    imageMessage: containsQqImage(message) ? message : null,
    forward: Boolean(extractForwardNodeId(data)),
  };
}

/**
 * A proactive answer waits so members can reply first. Drop it once someone
 * else quotes the question or @-s the person who asked.
 */
function cancelQqGroupProactiveAnswersRepliedBy(context: { event: OneBotEvent; qqId: string; groupId?: string }) {
  if (context.event.message_type !== "group" || !context.groupId) return;
  const rawMessage = context.event.message ?? context.event.raw_message ?? "";
  const replyId = extractReplyMessageId(rawMessage);
  const atTargets = collectQqAtTargets(rawMessage);
  if (!replyId && !atTargets.length) return;
  for (const [batchKey, batch] of qqBotDailyAssistantBatches) {
    if (batch.trigger !== "proactive" || batch.processing) continue;
    if (batch.context.groupId !== context.groupId || batch.context.qqId === context.qqId) continue;
    const answered = (replyId && batch.sourceMessageIds.includes(replyId)) || atTargets.includes(batch.context.qqId);
    if (!answered) continue;
    if (batch.timer) clearTimeout(batch.timer);
    qqBotDailyAssistantBatches.delete(batchKey);
    void logHandledInboundMessage(batch.context, "message", "assistant:proactive-yielded").catch(() => undefined);
  }
}

function enqueueQqBotDailyAssistant(
  batchKey: string,
  context: QqBotDailyAssistantContext,
  input: { trigger: QqBotAssistantTrigger; question: string; quoted?: QqBotAssistantQuotedMessage | null },
) {
  const message = input.question.trim().slice(0, 2_000);
  const rawMessage = context.event.message ?? context.event.raw_message ?? "";
  const hasImage = containsQqImage(rawMessage);
  let batch = qqBotDailyAssistantBatches.get(batchKey);
  if (!batch) {
    batch = {
      context,
      trigger: input.trigger,
      messages: [],
      imageMessages: [],
      quoted: null,
      sourceMessageIds: [],
      processing: false,
      debounceMs: getQqBotDailyAssistantDebounceMs(input.trigger),
    };
    qqBotDailyAssistantBatches.set(batchKey, batch);
  } else if (!batch.messages.length && !batch.imageMessages.length && !batch.quoted) {
    // A summon was waiting for its question; answer by quoting the question.
    batch.context = context;
    // A new explicitly addressed question during generation starts a new turn;
    // it must not inherit the previous turn's proactive/direct authorization.
    if (batch.processing) {
      batch.trigger = input.trigger;
      batch.debounceMs = getQqBotDailyAssistantDebounceMs(input.trigger);
      batch.sourceMessageIds = [];
    }
  }
  // An explicit call makes a queued proactive batch respond on the shorter
  // direct-message delay. Continuation lines keep the batch's own delay.
  if ((batch.trigger === "proactive" || batch.trigger === "follow-up")
    && input.trigger !== "proactive" && input.trigger !== "follow-up" && input.trigger !== "continuation") {
    batch.trigger = input.trigger;
    batch.debounceMs = getQqBotDailyAssistantDebounceMs(input.trigger);
  }
  if (message) batch.messages.push(message);
  if (hasImage) batch.imageMessages.push(rawMessage);
  if (input.quoted && !batch.quoted) batch.quoted = input.quoted;
  const messageId = getQqBotMessageId(context.event);
  if (messageId) batch.sourceMessageIds.push(messageId);
  if (!batch.processing) scheduleQqBotDailyAssistantFlush(batchKey, batch);
}

function scheduleQqBotDailyAssistantFlush(batchKey: string, batch: QqBotDailyAssistantBatch) {
  if (batch.timer) clearTimeout(batch.timer);
  batch.timer = setTimeout(() => {
    batch.timer = undefined;
    void flushQqBotDailyAssistantBatch(batchKey, batch);
  }, batch.debounceMs);
}

async function flushQqBotDailyAssistantBatch(batchKey: string, batch: QqBotDailyAssistantBatch) {
  if (batch.processing) return;
  if (!batch.messages.length && !batch.imageMessages.length && !batch.quoted) {
    // A bare call and no question yet: say we are here and keep listening.
    qqBotDailyAssistantBatches.delete(batchKey);
    if (batch.context.groupId) await acknowledgeQqGroupAssistantSummon(batch.context, batch.context.groupId);
    return;
  }
  batch.processing = true;
  const messages = batch.messages.splice(0);
  const imageMessages = batch.imageMessages.splice(0);
  const quoted = batch.quoted;
  batch.quoted = null;
  const message = mergeQqBotDailyAssistantMessages(messages);
  try {
    await processQqBotDailyAssistantBatch(batch.context, message, imageMessages, { trigger: batch.trigger, quoted });
  } catch (error) {
    console.warn("[qqbot] daily assistant batch failed", error instanceof Error ? error.message : error);
  } finally {
    batch.processing = false;
    // Lines sent while the answer was being written ("？", "在吗", "快点", or
    // the same question again) would only get the same answer a second time.
    const answeredKey = normalizeQqAssistantQuestionKey(message);
    batch.messages = batch.messages.filter((line) => (
      !isQqAssistantFillerMessage(line) && normalizeQqAssistantQuestionKey(line) !== answeredKey
    ));
    if (batch.messages.length || batch.imageMessages.length || batch.quoted) {
      scheduleQqBotDailyAssistantFlush(batchKey, batch);
    } else {
      qqBotDailyAssistantBatches.delete(batchKey);
    }
  }
}

async function acknowledgeQqGroupAssistantSummon(context: QqBotDailyAssistantContext, groupId: string) {
  openQqGroupAssistantSession(groupId, context.qqId, "summoned");
  try {
    await logHandledInboundMessage(context, "message", "assistant:group-summoned");
    await replyToEvent(context, QQBOT_GROUP_SUMMON_ACK);
  } catch (error) {
    console.warn("[qqbot] group assistant summon reply failed", error instanceof Error ? error.message : error);
  }
}

async function processQqBotDailyAssistantBatch(
  context: QqBotDailyAssistantContext,
  message: string,
  imageMessages: unknown[] = [],
  options: { trigger: QqBotAssistantTrigger; quoted?: QqBotAssistantQuotedMessage | null } = { trigger: "private" },
) {
  const canReply = () => context.event.message_type === "group"
    && (options.trigger === "proactive" || options.trigger === "follow-up")
    ? (context.groupId ? canSendQqGroupImplicitReply(context.groupId) : Promise.resolve(false))
    : Promise.resolve(true);
  if (!await canReply()) return false;
  const historyKey = `qqbot-assistant:${context.qqId}::${context.groupId || "private"}`;
  // A fresh group question only carries history while the member is still
  // mid-conversation; an old answer in the prompt gets re-answered or read
  // in place of the new question.
  const continuing = options.trigger === "private"
    || options.trigger === "follow-up"
    || options.trigger === "reply-to-bot"
    || options.trigger === "continuation";
  const history = getQqBotAssistantHistory(
    historyKey,
    continuing ? QQBOT_ASSISTANT_HISTORY_TTL_MS : QQBOT_GROUP_FOLLOW_UP_WINDOW_MS,
  );
  // Quoting the answer the member is already talking about adds nothing the
  // history does not carry.
  const quoted = options.quoted && !(options.quoted.fromBot && history.some((entry) => (
    entry.role === "assistant" && entry.content.trim() === options.quoted?.text.trim()
  )))
    ? options.quoted
    : null;
  const visionMessages = quoted?.imageMessage ? [...imageMessages, quoted.imageMessage] : imageMessages;
  const imageUrls = visionMessages.length
    ? await extractQqImageUrls(visionMessages)
    : [];
  const preparedImages = imageUrls.length
    ? await prepareQqGroupAdImagePayloads(imageUrls.slice(0, 4))
    : [];
  // A member's own image, or one in a quoted member message, is what they
  // ask about; answering without it would describe a picture nobody saw. A
  // quoted answer image of the bot's is only a rendering of text the history
  // already carries.
  const needsImage = imageMessages.length > 0 || Boolean(quoted?.imageMessage && !quoted.fromBot);
  if (needsImage && !preparedImages.length) {
    if (!await canReply()) return false;
    await logHandledInboundMessage(context, "message", "assistant:vision-image-unavailable");
    await replyToEvent(context, appendQqBotAiDisclosure("图片暂时无法读取，请重新发送原图后再试。"), {
      renderMarkdownImage: true,
    });
    return true;
  }
  const assistantMessage = normalizeQqBotAssistantVisionMessage(
    buildQqGroupAssistantQuestion(message, quoted),
    preparedImages.length,
  );
  // 当天的免费预算发完了：被叫到才说一声，主动回答直接不出声
  const budgetMessage = await freeAiUnavailableMessage();
  if (budgetMessage) {
    if (options.trigger === "proactive" || options.trigger === "follow-up" || !await canReply()) return false;
    await logHandledInboundMessage(context, "message", "assistant:budget-exhausted");
    await replyToEvent(context, budgetMessage);
    return true;
  }
  let response: CampusAssistantResponse;
  try {
    response = await askCampusAssistant({
      message: assistantMessage,
      history,
      images: preparedImages.map((image) => ({ dataUrl: image.dataUrl, detail: "auto" })),
      context: {
        features: getFeatures(),
        forumAccessEnabled: true,
        loggedIn: false,
      },
    });
  } catch (error) {
    if (!await canReply()) return false;
    await logHandledInboundMessage(context, "message", "assistant:daily-chat-error");
    console.warn("[qqbot] daily assistant request failed", error instanceof Error ? error.message : error);
    await replyToEvent(
      context,
      appendQqBotAiDisclosure("拾间AI暂时不可用，请稍后再试。"),
      {
        renderMarkdownImage: true,
      },
    );
    return true;
  }

  if (!await canReply()) return false;
  rememberQqBotAssistantHistory(historyKey, [
    ...history,
    { role: "user", content: assistantMessage },
    { role: "assistant", content: response.answer },
  ]);
  await logHandledInboundMessage(
    context,
    "message",
    options.trigger === "private" ? "assistant:daily-chat" : `assistant:daily-chat:${options.trigger}`,
  );
  const generatedImageMessage = buildQqBotGeneratedImageMessage(response.images?.[0]?.url);
  let replyMessageId: string | undefined;
  if (generatedImageMessage) {
    if (!await canReply()) return false;
    replyMessageId = await replyToEvent(context, generatedImageMessage);
  } else {
    const qrCodeEnabled = shouldSendQqBotQrCode(context.config);
    const renderedReply = await renderQqBotDailyAssistantReply(assistantMessage, response, { includeQrCode: qrCodeEnabled });
    if (!await canReply()) return false;
    replyMessageId = await replyToEvent(context, renderedReply.message, {
      renderMarkdownImage: true,
      sourcePageUrl: qrCodeEnabled ? renderedReply.sourcePageUrl ?? undefined : undefined,
      qrCodeEnabled,
    });
  }
  if (message) rememberQqAssistantAnsweredQuestion(qqBotDailyAssistantBatchKey(context.qqId, context.groupId), message);
  if (context.event.message_type === "group" && context.groupId) {
    if (message) rememberQqAssistantAnsweredQuestion(qqGroupAnsweredScope(context.groupId), message);
    if (replyMessageId) rememberQqGroupAssistantReply(replyMessageId, context.groupId, response.answer);
    recordQqGroupAssistantAnswer(context.groupId, context.qqId);
    if (options.trigger === "proactive") markQqGroupProactiveReply(context.groupId);
    openQqGroupAssistantSession(context.groupId, context.qqId, "follow-up");
  }
  return true;
}

function qqBotDailyAssistantBatchKey(qqId: string, groupId?: string) {
  return `${qqId}::${groupId || "private"}`;
}

export function shouldSendQqBotQrCode(config: { qrCodeSendingEnabled?: boolean | null }) {
  return config.qrCodeSendingEnabled === true;
}

export function buildQqBotGeneratedImageMessage(value: unknown, siteOrigin = getSiteOrigin()) {
  const imageUrl = String(value || "").trim();
  if (!/^\/uploads\/assistant-generated\/\d{4}\/\d{2}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:png|jpg)$/u.test(imageUrl)) return "";
  const origin = String(siteOrigin || "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\/[^\s,[\]]+$/iu.test(origin)) return "";
  return `[CQ:image,file=${origin}${imageUrl}]`;
}

/**
 * Strips image placeholders but keeps line breaks: a numbered list, a
 * timetable or several merged messages read as one run-on line otherwise,
 * and the model answers the wrong line.
 */
export function normalizeQqBotAssistantVisionMessage(message: string, imageCount: number) {
  const normalized = String(message || "")
    .replace(/!\[[^\]]*\]\([^\r\n)]*\)/gu, " ")
    .replace(/\[图片\]/gu, " ")
    .replace(/\r\n?/gu, "\n")
    .split("\n")
    .map((line) => line.replace(/\s+/gu, " ").trim())
    .join("\n")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
  if (normalized) return normalized;
  if (imageCount > 1) return "请描述并分析这些图片中的内容。";
  if (imageCount === 1) return "请描述并分析这张图片中的内容。";
  return "请回答用户的问题。";
}

export function buildQqBotReplyMessage(message: string, messageId: unknown) {
  const normalizedMessage = String(message || "").trim();
  const normalizedMessageId = String(messageId ?? "").trim().slice(0, 128);
  if (!normalizedMessageId || /^\[CQ:reply,/iu.test(normalizedMessage)) return normalizedMessage;
  const escapedMessageId = normalizedMessageId
    .replace(/&/gu, "&amp;")
    .replace(/\[/gu, "&#91;")
    .replace(/\]/gu, "&#93;")
    .replace(/,/gu, "&#44;");
  return `[CQ:reply,id=${escapedMessageId}]${normalizedMessage}`;
}

function getQqBotAssistantHistory(key: string, maxAgeMs = QQBOT_ASSISTANT_HISTORY_TTL_MS): CampusAssistantMessage[] {
  const record = qqBotAssistantHistories.get(key);
  if (!record || Date.now() - record.updatedAt > QQBOT_ASSISTANT_HISTORY_TTL_MS) {
    qqBotAssistantHistories.delete(key);
    return [];
  }
  if (Date.now() - record.updatedAt > maxAgeMs) return [];
  return record.messages.slice(-QQBOT_ASSISTANT_HISTORY_MAX_MESSAGES);
}

function rememberQqBotAssistantHistory(key: string, messages: CampusAssistantMessage[]) {
  qqBotAssistantHistories.set(key, {
    messages: messages.slice(-QQBOT_ASSISTANT_HISTORY_MAX_MESSAGES),
    updatedAt: Date.now(),
  });
  if (qqBotAssistantHistories.size <= 1_000) return;
  const oldest = [...qqBotAssistantHistories.entries()]
    .sort((left, right) => left[1].updatedAt - right[1].updatedAt)[0];
  if (oldest) qqBotAssistantHistories.delete(oldest[0]);
}

export async function renderQqBotDailyAssistantReply(
  question: string,
  response: CampusAssistantResponse,
  options: { includeQrCode?: boolean } = {},
) {
  const includeQrCode = options.includeQrCode !== false;
  const normalizedAnswer = normalizeQqBotAiReplyText(response.answer || "").trim();
  const lines = [normalizedAnswer || "我暂时没有找到合适的答案。"];
  const seenSourceUrls = new Set<string>();
  const sources = (response.sources || [])
    .filter((source) => /^https?:\/\/[^\s<>"']+$/iu.test(String(source?.url || "")))
    .map((source) => ({
      title: String(source.title || "网页来源").trim().replace(/[\[\]()`]/gu, " ").replace(/\s+/gu, " ").slice(0, 80) || "网页来源",
      url: String(source.url || "").trim(),
    }))
    .filter((source) => {
      if (seenSourceUrls.has(source.url)) return false;
      seenSourceUrls.add(source.url);
      return true;
    })
    .slice(0, 3);
  if (sources.length) {
    lines.push(
      "",
      "参考来源：",
      ...sources.map((source) => `· ${source.title}：${source.url}`),
    );
  }
  const actions = (response.actions || []).slice(0, 3);
  const actionEntries: QqBotAiReplyShareAction[] = actions.map((action) => ({
    label: String(action.label || "相关入口").trim() || "相关入口",
    url: resolveQqBotAssistantActionUrl(action.id, action.url),
  }));

  // Keep the action links together with the full answer on a public page.
  // The image only carries one QR code, so it remains readable and never
  // points at an arbitrary action such as the site home page.
  const sourcePageUrl = includeQrCode
    ? await createQqBotAiReplyShare({
      question,
      answer: lines.join("\n"),
      actions: actionEntries,
    })
    : undefined;
  if (!sourcePageUrl && actionEntries.length) {
    lines.push(
      "",
      "相关入口：",
      ...actionEntries.map((entry) => `· ${entry.label}：${entry.url}`),
    );
  }
  return {
    message: appendQqBotAiDisclosure(lines.join("\n")),
    sourcePageUrl,
  };
}

function resolveQqBotAssistantActionUrl(actionId: string, url: string) {
  const origin = getSiteOrigin().replace(/\/+$/, "");
  if (/^https?:\/\//i.test(url)) return url;
  if (!origin) return url;
  if (actionId === "home") return origin;
  return `${origin}/${String(url || "").replace(/^\/+/, "")}`;
}

async function replyToEvent(
  context: { event: OneBotEvent; qqId: string; groupId?: string },
  message: string,
  options: QqBotAiReplyImageOptions & { renderMarkdownImage?: boolean } = {},
) {
  let outboundMessage = message;
  if (options.renderMarkdownImage) {
    try {
      outboundMessage = renderQqBotAiReplyAsQqMessage(message, options) || message;
    } catch (error) {
      console.warn(
        "[qqbot] failed to render daily assistant reply as image",
        error instanceof Error ? error.message : error,
      );
    }
  }
  outboundMessage = buildQqBotReplyMessage(outboundMessage, getQqBotMessageId(context.event));
  if (context.event.message_type === "group" && context.groupId) {
    return sendQqMessage({ groupId: context.groupId }, outboundMessage);
  }
  return sendQqMessage({ qqId: context.qqId, tempGroupId: context.groupId }, outboundMessage, true);
}

async function replyToPrivateForPosting(
  context: { event: OneBotEvent; qqId: string; groupId?: string },
  message: string,
  groupHint = "已收到，请查看私信完成投稿。",
) {
  try {
    await sendQqMessage({ qqId: context.qqId, tempGroupId: context.groupId }, message, true);
  } catch {
    if (context.event.message_type === "group" && context.groupId) {
      await sendQqMessage(
        { groupId: context.groupId },
        "已收到，但私信发送失败。请先私聊我，确认能收到消息后再继续投稿。",
      ).catch(() => undefined);
    }
    return false;
  }
  if (context.event.message_type === "group" && context.groupId) {
    await sendQqMessage({ groupId: context.groupId }, groupHint).catch(() => undefined);
  }
  return true;
}

export function startQqNotificationPoller() {
  if (pollerStarted) return;
  pollerStarted = true;
  scheduleQqBotSplitMessageRecovery();
  const tick = () => runWithDistributedLock("qqbot-notification-dispatch:tick", 25_000, async () => {
    await Promise.all([
      dispatchRecentQqNotifications(),
      syncPendingDoubtFriendRequests({ reason: "poller" }),
    ]);
  }).catch((error) => {
    console.warn("[qqbot] notification dispatch failed", error);
  });
  connectQqBotWebSocket().catch((error) => {
    console.warn("[qqbot] websocket connect failed", error);
  });
  setTimeout(tick, 5000);
  setInterval(tick, 30_000);
  setInterval(() => connectQqBotWebSocket().catch(() => undefined), 30_000);
}

let qqBotSplitMessageRecoveryStarted = false;

function scheduleQqBotSplitMessageRecovery() {
  if (qqBotSplitMessageRecoveryStarted) return;
  qqBotSplitMessageRecoveryStarted = true;
  let attempts = 0;
  const run = async () => {
    attempts += 1;
    const summary = await recallRecentQqBotSplitMessageIncidents().catch((error) => {
      console.warn("[qqbot] split-message recovery failed", error instanceof Error ? error.message : error);
      return { candidates: 1, recalled: 0 };
    });
    if (summary.candidates > summary.recalled && attempts < 20) setTimeout(run, 15_000);
  };
  setTimeout(run, 5_000);
}

async function recallRecentQqBotSplitMessageIncidents() {
  const rows = await prisma.qqBotMessageLog.findMany({
    where: {
      direction: "outbound",
      eventType: "group-message",
      status: { in: ["ok", "recalled"] },
      createdAt: { gte: new Date(Date.now() - 2 * 60 * 60 * 1000) },
    },
    orderBy: { createdAt: "desc" },
    take: 500,
    select: { id: true, groupId: true, content: true, result: true, createdAt: true, status: true },
  });
  // Recalled rows still prove that a large split-message incident happened.
  // Keep them in incident detection, then retry only the messages still marked ok.
  const candidates = findQqBotSplitMessageIncidentRows(rows).filter((row) => row.status === "ok");
  let recalled = 0;
  let firstFailure = "";
  for (let offset = 0; offset < candidates.length; offset += 8) {
    const batch = candidates.slice(offset, offset + 8);
    const results = await Promise.all(batch.map(async (row) => {
      const messageId = extractNapCatMessageId(parseJsonObject(row.result));
      if (!messageId) return false;
      try {
        await deleteQqBotMessageWithRetry(messageId);
        await prisma.qqBotMessageLog.update({
          where: { id: row.id },
          data: { status: "recalled", messageId },
        });
        return true;
      } catch (error) {
        if (!firstFailure) firstFailure = String((error as any)?.message || error || "撤回失败").slice(0, 200);
        return false;
      }
    }));
    recalled += results.filter(Boolean).length;
  }
  if (candidates.length) {
    console.warn(
      `[qqbot] split-message recovery recalled ${recalled}/${candidates.length} messages${firstFailure ? `; first failure: ${firstFailure}` : ""}`,
    );
  }
  return { candidates: candidates.length, recalled };
}

export async function dispatchRecentQqNotifications() {
  const config = await getQqBotConfigRaw();
  if (!config.enabled || !config.notificationEnabled
    || (normalizeQqBotConnectionMode(config.connectionMode) === "outbound" && !config.napcatBaseUrl)) return { sent: 0 };
  const personalCategories = parseQqBotNotifyCategories(config.notifyCategories);
  const since = new Date(Date.now() - 10 * 60 * 1000);
  const externalGroupIds = qqBotExternalGroupIds();
  const rawGroups = (await prisma.qqBotGroup.findMany({ where: { enabled: true, notificationEnabled: true } }))
    .filter((group) => !externalGroupIds.has(group.groupId));
  const groups = rawGroups.map((group) => formatQqBotGroup(group));
  const groupCategorySet = new Set<string>();
  groups.forEach((group) => {
    group.notifyCategories.forEach((category) => groupCategorySet.add(category));
  });
  const categories = Array.from(new Set([
    ...personalCategories,
    ...groupCategorySet,
  ]));
  if (!categories.length) return { sent: 0 };
  const [notifications, bindings] = await Promise.all([
    prisma.notification.findMany({
      where: {
        createdAt: { gte: since },
        category: { in: categories },
        OR: [
          { userId: { not: null }, readAt: null },
          // QQ 机器人目前只服务默认学校，外校的全站公告不转发。
          { userId: null, schoolId: DEFAULT_SCHOOL_ID },
        ],
      },
      orderBy: { createdAt: "asc" },
      take: 50,
    }),
    prisma.qqBotBinding.findMany({
      where: { enabled: true },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        userId: true,
        qqId: true,
        user: {
          select: {
            messageSetting: {
              select: {
                subscribeReply: true,
                subscribeLike: true,
                subscribeSchool: true,
                subscribeSystem: true,
                qqBotNotifyEnabled: true,
              },
            },
            role: true,
          },
        },
      },
    }),
  ]);
  const bindingByUserId = new Map<number, (typeof bindings)[number]>();
  for (const binding of bindings) {
    if (!bindingByUserId.has(binding.userId)) bindingByUserId.set(binding.userId, binding);
  }
  const uniqueBindings = Array.from(bindingByUserId.values());
  const notificationUserIds = Array.from(new Set(
    notifications
      .map((item) => item.userId)
      .filter((item): item is number => Number.isFinite(item)),
  ));
  const notificationUsers = notificationUserIds.length
    ? await prisma.user.findMany({
        where: { id: { in: notificationUserIds } },
        select: { id: true, role: true },
      })
    : [];
  const notificationUserRoleById = new Map(notificationUsers.map((user) => [user.id, user.role]));
  let sent = 0;
  for (const item of notifications) {
    if (item.userId) {
      const recipientRole = notificationUserRoleById.get(item.userId) || null;
      const binding = bindingByUserId.get(item.userId);
      if (binding && shouldDeliverQqNotificationToUser(item, binding.user.messageSetting)) {
        const existed = await prisma.qqBotMessageLog.findFirst({
          where: { eventType: "notification", notificationId: item.id, userId: item.userId, status: "ok" },
          select: { id: true },
        });
        if (!existed && await sendNotificationMessage({ qqId: binding.qqId }, item, item.userId)) {
          sent += 1;
        }
      }
      for (const group of groups) {
        if (!shouldDeliverQqNotificationToGroup(group, item, recipientRole)) continue;
        const groupDeliveryKey = buildGroupNotificationDeliveryKey(item);
        const existedInGroup = await prisma.qqBotMessageLog.findFirst({
          where: { eventType: "notification", groupId: group.groupId, command: groupDeliveryKey, status: "ok" },
          select: { id: true },
        });
        if (existedInGroup) continue;
        if (await sendNotificationMessage({ groupId: group.groupId }, item, null, { command: groupDeliveryKey })) {
          sent += 1;
        }
      }
    } else {
      if (!isNotificationVisibleToQq(item)) continue;
      for (const binding of uniqueBindings) {
        if (!shouldDeliverQqNotificationToUser(item, binding.user.messageSetting)) continue;
        const existed = await prisma.qqBotMessageLog.findFirst({
          where: { eventType: "notification", notificationId: item.id, userId: binding.userId, status: "ok" },
          select: { id: true },
        });
        if (existed) continue;
        if (await sendNotificationMessage({ qqId: binding.qqId }, item, binding.userId)) {
          sent += 1;
        }
      }
      for (const group of groups) {
        if (!shouldDeliverQqNotificationToGroup(group, item, null)) continue;
        const groupDeliveryKey = buildGroupNotificationDeliveryKey(item);
        const existed = await prisma.qqBotMessageLog.findFirst({
          where: { eventType: "notification", groupId: group.groupId, command: groupDeliveryKey, status: "ok" },
          select: { id: true },
        });
        if (existed) continue;
        if (await sendNotificationMessage({ groupId: group.groupId }, item, null, { command: groupDeliveryKey })) {
          sent += 1;
        }
      }
    }
  }
  return { sent };
}

async function sendNotificationMessage(
  target: QqMessageTarget,
  notification: any,
  userId: number | null,
  options?: { command?: string },
) {
  const link = resolveNotificationLink(notification);
  const message = [
    `【${notification.source || "药大拾间"}】${notification.title}`,
    "",
    notification.content,
    link ? "" : null,
    link ? `链接：${link}` : "",
  ].filter(Boolean).join("\n");
  try {
    await sendQqMessage(target, message);
    await logQqBotMessage({
      direction: "outbound",
      eventType: "notification",
      status: "ok",
      qqId: target.qqId,
      groupId: target.groupId,
      userId,
      notificationId: notification.id,
      command: options?.command,
      content: message.slice(0, 1000),
      result: "sent",
    });
    return true;
  } catch (error: any) {
    await logQqBotMessage({
      direction: "outbound",
      eventType: "notification",
      status: "error",
      qqId: target.qqId,
      groupId: target.groupId,
      userId,
      notificationId: notification.id,
      command: options?.command,
      content: message.slice(0, 1000),
      result: error?.message || "发送失败",
    });
    return false;
  }
}

export async function logQqBotMessage(input: {
  direction: string;
  eventType: string;
  status?: string;
  qqId?: string;
  groupId?: string;
  messageId?: string;
  userId?: number | null;
  topicId?: number | null;
  notificationId?: number | null;
  command?: string;
  content?: string;
  result?: string;
  rawPayload?: unknown;
}) {
  return prisma.qqBotMessageLog.create({
    data: {
      direction: input.direction,
      eventType: input.eventType,
      status: input.status ?? "ok",
      qqId: input.qqId || null,
      groupId: input.groupId || null,
      messageId: input.messageId || null,
      userId: input.userId ?? null,
      topicId: input.topicId ?? null,
      notificationId: input.notificationId ?? null,
      command: input.command || null,
      content: input.content || "",
      result: input.result || "",
      rawPayload: input.rawPayload === undefined ? "{}" : JSON.stringify(input.rawPayload).slice(0, 8000),
    },
  }).catch((error) => {
    const summary = {
      direction: input.direction,
      eventType: input.eventType,
      status: input.status ?? "ok",
      qqId: input.qqId || null,
      groupId: input.groupId || null,
      topicId: input.topicId ?? null,
      notificationId: input.notificationId ?? null,
    };
    console.error("[qqbot] message log write failed", summary, error);
    return null;
  });
}

async function maybeExtractForwardPayloadForPosting(
  message: unknown,
  messageText: string,
  event: OneBotEvent,
): Promise<(ParsedForwardPayload & { source: ForwardSource }) | null> {
  if (!shouldAttemptForwardPayloadExtraction(message, messageText, event)) return null;
  return extractForwardPayload(message, {
    imageMode: "placeholder",
    videoMode: "placeholder",
  }).catch(() => null);
}

function shouldAttemptForwardPayloadExtraction(message: unknown, messageText: string, event: OneBotEvent) {
  const hasForwardLikeSource = Boolean(extractForwardNodeId(message) || extractReplyMessageId(message));
  if (!hasForwardLikeSource) return false;
  if (event.message_type !== "group") return true;
  return isExplicitBotMention(event, messageText)
    || /^[/／]投稿(?:\s|$)/.test(messageText.trim())
    || /^投稿(?:\s|$)/.test(messageText.trim());
}
async function renderHelp(defaultBoardSlug: string, qrCodeSendingEnabled = false) {
  const defaultBoardName = await resolveBoardDisplayName(defaultBoardSlug);
  const lines = [
    "QQBot 帮助",
    "",
    "账号与状态",
    "• 帮助 / 命令 / 功能：查看全部命令",
    "• 绑定 绑定码：绑定站内账号",
    "• 状态：查看绑定状态、默认投稿区和投稿开关",
    "• 解绑：解除当前 QQ 绑定",
    "",
    "查询",
    "• 板块 / 版块 / 分区：查看可投稿板块",
    "• 我的投稿 / 最近投稿：查看最近投稿记录",
    "",
    "投稿",
    "• 投稿：开始分步投稿",
    "• 先发标题，再逐条发正文",
    "• 写完发送“结束”，最后回复“确认发布”",
    "• 取消：取消当前投稿",
    "",
    `默认投稿区：${defaultBoardName}`,
  ];
  return lines.join("\n");
}

async function renderGroupHelp(
  config: Awaited<ReturnType<typeof getQqBotConfigRaw>>,
  groupId: string,
  event?: OneBotEvent,
) {
  const group = await resolveQqBotGroupViewForReply(groupId, event);
  const defaultBoardName = await resolveBoardDisplayName(group.defaultBoardSlug || config.defaultBoardSlug || "general");
  const postingStatus = describeQqGroupPostingStatus(config, group);
  const adminCommandLines = buildQqGroupAdminCommandLines(group);
  return [
    "QQBot 群聊帮助",
    "",
    "群聊里请先 @我，再发送下面这些命令。",
    "",
    `当前群：${group.name || group.groupId}`,
    `群内投稿：${postingStatus}`,
    `默认投稿区：${defaultBoardName}`,
    "",
    "群聊可用",
    "• 提问：@我 或以“拾间AI”开头直接问；回复我的消息可以继续追问",
    "• 帮助：查看当前群可用命令",
    "• 状态：查看当前群开关状态",
    "• 板块 / 版块 / 分区：查看当前群可投稿板块",
    group.enabled && config.allowGroupPost && group.allowPosting
      ? "• 投稿：开始群内投稿"
      : "• 投稿：当前群未开启",
    "",
    "群管命令",
    "• 群管帮助 / 管理命令：查看群管命令",
    ...adminCommandLines,
    "",
    "私聊专用",
    "• 绑定 绑定码：绑定站内账号",
    "• 我的投稿：查看最近投稿记录",
    "• 解绑：解除当前 QQ 绑定",
    "• 个人绑定状态请私聊发送“状态”查看",
  ].join("\n");
}

async function renderGroupStatus(
  config: Awaited<ReturnType<typeof getQqBotConfigRaw>>,
  groupId?: string,
  event?: OneBotEvent,
) {
  const normalizedGroupId = String(groupId || "").trim();
  if (!normalizedGroupId) {
    return "当前消息不在已识别的群上下文里，请稍后再试。";
  }
  const group = await resolveQqBotGroupViewForReply(normalizedGroupId, event);
  const defaultBoardName = await resolveBoardDisplayName(group.defaultBoardSlug || config.defaultBoardSlug || "general");
  return [
    "当前群状态",
    `群名：${group.name || group.groupId}`,
    `群内投稿：${describeQqGroupPostingStatus(config, group)}`,
    `默认投稿区：${defaultBoardName}`,
    `站内通知：${group.enabled && group.notificationEnabled ? "已开启" : "未开启"}`,
    `新成员欢迎：${group.enabled && group.memberWelcomeEnabled ? "已开启" : "未开启"}`,
    `广告过滤：${group.enabled && group.adFilterEnabled ? "已开启" : "未开启"}`,
    `白名单规则：${describeQqGroupWhitelistPolicy(group)}`,
    `快速审核加群：${group.enabled && group.joinReviewEnabled ? "已开启" : "未开启"}`,
    `加群自动通过：${group.enabled && group.joinReviewEnabled && group.joinAutoApproveKeywords.length ? `已开启（${group.joinAutoApproveKeywords.length} 个关键词）` : "未开启"}`,
    `禁言：${group.enabled && group.allowMute ? "已开启" : "未开启"}`,
    `踢出：${group.enabled && group.allowKick ? "已开启" : "未开启"}`,
    `踢黑：${group.enabled && group.allowKickAndBlock ? "已开启" : "未开启"}`,
    "",
    "个人绑定状态、最近投稿、解绑请私聊使用。",
  ].join("\n");
}

async function renderGreetingReply(defaultBoardSlug: string) {
  const defaultBoardName = await resolveBoardDisplayName(defaultBoardSlug);
  return [
    "我在。",
    `默认投稿区：${defaultBoardName}`,
    "想投稿就直接发送“投稿”。",
    "常用命令：帮助 / 状态 / 板块 / 我的投稿",
  ].join("\n");
}

function renderPrivateFallbackReply() {
  return [
    "我收到啦。",
    "你可以直接发：帮助 / 投稿 / 状态 / 板块 / 我的投稿。",
    "安全微伴可使用 QQ 用户群群文件中的程序，详情建议加群了解。",
    "如果不确定怎么说，发“帮助”就行。",
  ].join("\n");
}

function cooldownKey(qqId: string, groupId?: string) {
  return `${qqId}::${groupId || "private"}`;
}

function markConversationCancelled(qqId: string, groupId?: string) {
  qqBotCooldowns.set(cooldownKey(qqId, groupId), { cancelledAt: Date.now() });
}

function isExplicitBotMention(event: OneBotEvent, text: string): boolean {
  const raw = text.trim();
  if (!raw) return false;
  return isMessageAtBot(event.message, event.self_id) || isMessageAtBot(event.raw_message, event.self_id);
}

function isMessageAtBot(message: unknown, selfId?: number | string): boolean {
  if (!selfId) return false;
  const target = String(selfId);
  if (typeof message === "string") {
    return Array.from(message.matchAll(/\[CQ:at,([^\]]+)\]/gi)).some((at) => {
      const params = new URLSearchParams(at[1].replace(/,/g, "&"));
      return String(params.get("qq") || "") === target;
    });
  }
  if (Array.isArray(message)) {
    return message.some((seg: any) => isMessageAtBot(seg, target));
  }
  if (!message || typeof message !== "object") return false;
  const segment = message as any;
  if (segment.type === "at" && String(segment.data?.qq || "") === target) return true;
  return isMessageAtBot(segment.message, target)
    || isMessageAtBot(segment.content, target)
    || isMessageAtBot(segment.data?.message, target)
    || isMessageAtBot(segment.data?.content, target);
}

function shouldHandleForwardPostInContext(context: {
  event: OneBotEvent;
  messageText: string;
  forwardPayload?: (ParsedForwardPayload & { source: ForwardSource }) | null;
}) {
  if (!context.forwardPayload) return false;
  if (context.event.message_type !== "group") return true;
  return isExplicitBotMention(context.event, context.messageText);
}

/**
 * Whitelists are scoped to a single group. Keep the exact effective policy in
 * user-facing status/verification messages so a user does not assume that a
 * whitelist granted in one group automatically changes another group.
 */
export function describeQqGroupWhitelistPolicy(group: Pick<
  QqBotGroupView,
  | "enabled"
  | "adFilterEnabled"
  | "adFilterWhitelistBlockQrCodeEnabled"
  | "adFilterWhitelistBlockGroupCardEnabled"
>) {
  if (!group.enabled || !group.adFilterEnabled) return "本群广告过滤未开启。";
  const restrictions = [
    group.adFilterWhitelistBlockQrCodeEnabled ? "二维码" : "",
    group.adFilterWhitelistBlockGroupCardEnabled ? "群卡片" : "",
  ].filter(Boolean);
  if (!restrictions.length) return "本群独立生效；普通广告、二维码和群卡片均不再拦截。";
  return `本群独立生效；普通广告免检，但仍拦截${restrictions.join("、")}。`;
}

/**
 * Automatic group forwarding is intentionally conservative. A reply alone is
 * not a posting request: normal conversations often quote the bot while
 * asking about settings, moderation, or other help. Require an explicit
 * posting phrase before opening the private posting flow.
 */
export function hasExplicitQqGroupPostIntent(text: string) {
  const normalized = String(text || "")
    .replace(/\[CQ:[^\]]+\]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) return false;
  return /^(?:我要|我想|想|请|麻烦)?\s*(?:投稿|投递|发帖|发文|发布|提交)(?:一下|这条|这个)?[。！!？?\s]*$/iu.test(normalized)
    || /(?:帮我|帮忙|请|麻烦|能否|可以).{0,16}(?:投稿|投递|发帖|发文|发布|提交)/iu.test(normalized)
    || /(?:投稿到|发布到|提交到|发到|投到|发去|发在|放到)\s*(?:论坛|站内|板块|版块|分区|社区|树洞)?/iu.test(normalized)
    || /(?:把|将|这条|这段|上面|该消息).{0,20}(?:投稿|投递|发帖|发文|发布|提交)/iu.test(normalized)
    || /(?:论坛|站内|板块|版块|分区|社区|树洞).{0,16}(?:投稿|投递|发帖|发文|发布|提交)/iu.test(normalized);
}

async function handleQqBotSelfMuteCommand(input: {
  config: Awaited<ReturnType<typeof getQqBotConfigRaw>>;
  event: OneBotEvent;
  qqId: string;
  groupId?: string;
  messageText: string;
}) {
  const replyAndLog = async (message: string | null, result: string, status: "ok" | "ignored" | "error" = "ok") => {
    await logQqBotMessage({
      direction: "inbound",
      eventType: "self-mute-command",
      status,
      qqId: input.qqId,
      groupId: input.groupId,
      messageId: input.event.message_id ? String(input.event.message_id) : undefined,
      command: "banme",
      content: input.messageText.slice(0, 500),
      result,
      rawPayload: input.event,
    });
    if (message) await replyToEvent(input, message).catch(() => undefined);
  };

  if (input.event.message_type !== "group" || !input.groupId) {
    return replyAndLog("这个彩蛋只能在群聊里使用：发送 /banme，让自己安静 1 分钟。", "group-only", "ignored");
  }

  try {
    const group = await prisma.qqBotGroup.findUnique({ where: { groupId: input.groupId } });
    // The easter egg needs no @, so a group that has not enabled muting hears nothing.
    if (!group?.enabled || !group.allowMute) {
      return replyAndLog(null, "mute-disabled", "ignored");
    }
    ensureModerationTargetAllowed(input.qqId, input.config, input.event);
    await callQqBotAction("set_group_ban", {
      group_id: Number(input.groupId) || input.groupId,
      user_id: Number(input.qqId) || input.qqId,
      duration: 60,
    });
  } catch (error) {
    return replyAndLog(
      `自助禁言失败：${getQqBotUserFacingErrorMessage(error, "请确认机器人有群管理权限后再试。")}`,
      getQqBotActionErrorMessage(error).slice(0, 500),
      "error",
    );
  }
  return replyAndLog("好，休息一下～已将你禁言 1 分钟。", "assistant:banme");
}

async function handleQqBotGroupAdminCommand(input: {
  config: Awaited<ReturnType<typeof getQqBotConfigRaw>>;
  event: OneBotEvent;
  qqId: string;
  groupId: string;
  messageText: string;
  commandText: string;
  command: NonNullable<ReturnType<typeof parseQqGroupAdminCommand>>;
}) {
  const group = await prisma.qqBotGroup.findUnique({ where: { groupId: input.groupId } });
  const replyAndLog = async (message: string, result: string, status: "ok" | "ignored" | "error" = "ok") => {
    await sendQqMessage({ groupId: input.groupId }, message).catch(() => undefined);
    await logQqBotMessage({
      direction: "inbound",
      eventType: "group-command",
      status,
      qqId: input.qqId,
      groupId: input.groupId,
      messageId: input.event.message_id ? String(input.event.message_id) : undefined,
      command: input.command.type,
      content: input.messageText.slice(0, 500),
      result,
      rawPayload: input.event,
    });
    return true;
  };

  if (input.command.type === "help") {
    return replyAndLog(
      renderQqGroupAdminHelp(
        group ? formatQqBotGroup(group) : buildQqBotGroupFallbackView(input.groupId, input.event),
        input.config.qrCodeSendingEnabled,
      ),
      "assistant:group-admin-help",
    );
  }

  if (!group?.enabled) {
    return replyAndLog("当前群还没有启用 QQBot 群管配置，请先在后台开启对应群功能。", "group-disabled", "ignored");
  }

  const permission = await resolveQqGroupCommandPermission({
    config: input.config,
    group,
    qqId: input.qqId,
    event: input.event,
  });
  if (!permission.allowed) {
    return replyAndLog("只有群管理员、已授权用户或 QQBot 超级管理员可以执行群管命令。", "permission-denied", "ignored");
  }

  try {
    if (input.command.type === "list-join-requests") {
      if (!group.joinReviewEnabled) {
        return replyAndLog("当前群未开启快速审核加群。", "join-review-disabled", "ignored");
      }
      const rows = await prisma.qqBotGroupJoinRequest.findMany({
        where: { groupId: input.groupId, status: "pending" },
        orderBy: { createdAt: "asc" },
        take: 10,
      });
      return replyAndLog(renderPendingJoinRequests(rows), "assistant:list-join-requests");
    }

    if (input.command.type === "approve-join" || input.command.type === "reject-join") {
      if (!group.joinReviewEnabled) {
        return replyAndLog("当前群未开启快速审核加群。", "join-review-disabled", "ignored");
      }
      const target = extractCommandTarget(input.command.argText, input.event);
      if (!target?.qqId) {
        return replyAndLog("请带上待审核的 QQ 号，例如：通过加群 123456789。", "join-target-missing", "ignored");
      }
      const request = await prisma.qqBotGroupJoinRequest.findFirst({
        where: { groupId: input.groupId, qqId: target.qqId, status: "pending" },
        orderBy: { createdAt: "desc" },
      });
      if (!request) {
        return replyAndLog(`没有找到 QQ ${target.qqId} 的待审加群申请。`, "join-request-not-found", "ignored");
      }
      const approve = input.command.type === "approve-join";
      await callQqBotAction("set_group_add_request", {
        flag: request.flag,
        sub_type: "add",
        approve,
      });
      await prisma.qqBotGroupJoinRequest.update({
        where: { id: request.id },
        data: {
          status: approve ? "approved" : "rejected",
          handledAction: approve ? "approve" : "reject",
          handledByQqId: input.qqId,
          handledAt: new Date(),
        },
      });
      return replyAndLog(
        approve ? `已通过 QQ ${target.qqId} 的加群申请。` : `已拒绝 QQ ${target.qqId} 的加群申请。`,
        `assistant:${input.command.type}`,
      );
    }

    if (input.command.type === "mute" || input.command.type === "unmute") {
      if (!group.allowMute) {
        return replyAndLog("当前群未开启禁言功能。", "mute-disabled", "ignored");
      }
      const target = extractCommandTarget(input.command.argText, input.event);
      if (!target?.qqId) {
        return replyAndLog(
          input.command.type === "mute"
            ? "请带上目标 QQ 号或直接 @对方，例如：禁言 123456789 10m 或 禁言@某某 10m。"
            : "请带上目标 QQ 号或直接 @对方，例如：解除禁言 123456789 或 解除禁言@某某。",
          `${input.command.type}-target-missing`,
          "ignored",
        );
      }
      let durationSeconds = 0;
      if (input.command.type === "mute") {
        durationSeconds = parseMuteDurationSeconds(target.restText);
        if (!durationSeconds) {
          return replyAndLog("请填写禁言时长，例如：禁言 123456789 10m / 禁言@某某 1h / 1天。", "mute-duration-missing", "ignored");
        }
      }
      ensureModerationTargetAllowed(target.qqId, input.config, input.event);
      await callQqBotAction("set_group_ban", {
        group_id: Number(input.groupId) || input.groupId,
        user_id: Number(target.qqId) || target.qqId,
        duration: durationSeconds,
      });
      return replyAndLog(
        input.command.type === "mute"
          ? `已禁言 QQ ${target.qqId}，时长 ${formatMuteDuration(durationSeconds)}。`
          : `已解除 QQ ${target.qqId} 的禁言。`,
        `assistant:${input.command.type}`,
      );
    }

    if (input.command.type === "list-blocked-users") {
      if (!group.allowKickAndBlock) {
        return replyAndLog("当前群未开启踢出并拉黑功能。", "kick-block-disabled", "ignored");
      }
      const rows = await prisma.qqBotGroupBlockedUser.findMany({
        where: { groupId: input.groupId },
        orderBy: { createdAt: "desc" },
        take: 20,
      });
      return replyAndLog(renderBlockedUserList(rows), "assistant:list-blocked-users");
    }

    if (input.command.type === "kick" || input.command.type === "kick-block") {
      const featureEnabled = input.command.type === "kick" ? group.allowKick : group.allowKickAndBlock;
      if (!featureEnabled) {
        return replyAndLog(
          input.command.type === "kick" ? "当前群未开启踢出功能。" : "当前群未开启踢出并拉黑功能。",
          `${input.command.type}-disabled`,
          "ignored",
        );
      }
      const target = extractCommandTarget(input.command.argText, input.event);
      if (!target?.qqId) {
        return replyAndLog(
          input.command.type === "kick"
            ? "请带上目标 QQ 号或直接 @对方，例如：踢出 123456789 或 踢出@某某。"
            : "请带上目标 QQ 号或直接 @对方，例如：踢黑 123456789 或 踢黑@某某。",
          `${input.command.type}-target-missing`,
          "ignored",
        );
      }
      ensureModerationTargetAllowed(target.qqId, input.config, input.event);
      await callQqBotAction("set_group_kick", {
        group_id: Number(input.groupId) || input.groupId,
        user_id: Number(target.qqId) || target.qqId,
        reject_add_request: false,
      });
      if (input.command.type === "kick-block") {
        await prisma.qqBotGroupBlockedUser.upsert({
          where: {
            groupId_qqId: {
              groupId: input.groupId,
              qqId: target.qqId,
            },
          },
          create: {
            groupId: input.groupId,
            qqId: target.qqId,
            blockedByQqId: input.qqId,
            source: "command",
          },
          update: {
            blockedByQqId: input.qqId,
            source: "command",
          },
        });
      }
      return replyAndLog(
        input.command.type === "kick"
          ? `已将 QQ ${target.qqId} 踢出群聊。`
          : `已将 QQ ${target.qqId} 踢出群聊，并加入本群黑名单。`,
        `assistant:${input.command.type}`,
      );
    }

    if (input.command.type === "remove-blocked-user") {
      if (!group.allowKickAndBlock) {
        return replyAndLog("当前群未开启踢出并拉黑功能。", "kick-block-disabled", "ignored");
      }
      const target = extractCommandTarget(input.command.argText, input.event);
      if (!target?.qqId) {
        return replyAndLog(
          "请带上要移出黑名单的 QQ 号或直接 @对方，例如：移出黑名单 123456789 或 移出黑名单@某某。",
          "remove-blocked-user-target-missing",
          "ignored",
        );
      }
      const removed = await prisma.qqBotGroupBlockedUser.deleteMany({
        where: { groupId: input.groupId, qqId: target.qqId },
      });
      if (!removed.count) {
        return replyAndLog(`QQ ${target.qqId} 当前不在本群黑名单里。`, "remove-blocked-user-not-found", "ignored");
      }
      return replyAndLog(`已将 QQ ${target.qqId} 从本群黑名单移出。`, "assistant:remove-blocked-user");
    }

    if (input.command.type === "remove-ad-whitelist-user") {
      const target = extractCommandTarget(input.command.argText, input.event);
      if (!target?.qqId) {
        return replyAndLog(
          "请带上要移出的 QQ 号或直接 @对方，例如：移出白名单 123456789 或 移出白名单@某某。仅移出当前群白名单。",
          "remove-ad-whitelist-user-target-missing",
          "ignored",
        );
      }
      const removed = await prisma.qqBotGroupAdWhitelist.deleteMany({
        where: { groupId: input.groupId, qqId: target.qqId },
      });
      if (!removed.count) {
        return replyAndLog(`QQ ${target.qqId} 当前不在本群广告过滤白名单里。`, "remove-ad-whitelist-user-not-found", "ignored");
      }
      return replyAndLog(
        `已将 QQ ${target.qqId} 从本群广告过滤白名单移出。`,
        "assistant:remove-ad-whitelist-user",
      );
    }

    if (input.command.type === "add-command-user" || input.command.type === "remove-command-user") {
      if (!permission.canManageCommandUsers) {
        return replyAndLog("只有群管理员或 QQBot 超级管理员可以维护群管授权用户。", "command-user-manage-denied", "ignored");
      }
      const target = extractCommandTarget(input.command.argText, input.event);
      if (!target?.qqId) {
        return replyAndLog(
          input.command.type === "add-command-user"
            ? "请带上要授权的 QQ 号或直接 @对方，例如：添加群管 123456789 或 添加群管@某某。"
            : "请带上要移除的 QQ 号或直接 @对方，例如：移除群管 123456789 或 移除群管@某某。",
          "command-user-target-missing",
          "ignored",
        );
      }
      const next = new Set(normalizeQqBotQqIdList(parseStringArray(group.commandUserQqIds || "", [])));
      if (input.command.type === "add-command-user") next.add(target.qqId);
      else next.delete(target.qqId);
      await prisma.qqBotGroup.update({
        where: { id: group.id },
        data: { commandUserQqIds: JSON.stringify(Array.from(next)) },
      });
      return replyAndLog(
        input.command.type === "add-command-user"
          ? `已把 QQ ${target.qqId} 加入本群授权用户。`
          : `已把 QQ ${target.qqId} 从本群授权用户中移除。`,
        `assistant:${input.command.type}`,
      );
    }

    if (input.command.type === "list-command-users") {
      const commandUsers = normalizeQqBotQqIdList(parseStringArray(group.commandUserQqIds || "", []));
      return replyAndLog(renderCommandUserList(commandUsers), "assistant:list-command-users");
    }
  } catch (error) {
    return replyAndLog(
      getQqBotUserFacingErrorMessage(error, "群管命令执行失败，请稍后再试。"),
      String((error as any)?.message || error || "group-command-error").slice(0, 500),
      "error",
    );
  }

  return false;
}

async function maybeHandleQqGroupAdFilter(input: {
  config: Awaited<ReturnType<typeof getQqBotConfigRaw>>;
  event: OneBotEvent;
  qqId: string;
  groupId: string;
  messageText: string;
  /** The group assistant could answer this message proactively if the model sees a real question. */
  assistantIntentCandidate?: boolean;
}) {
  const qqId = normalizeQqBotIdentity(input.qqId);
  const groupId = normalizeQqBotIdentity(input.groupId);
  if (!qqId || !groupId) return false;
  const messageText = String(input.messageText || "").trim();
  const rawMessage = input.event.message ?? input.event.raw_message ?? "";
  let hasImage = containsQqImage(rawMessage);
  let hasVideo = containsQqVideo(rawMessage);
  let hasGroupCard = containsQqGroupCard(rawMessage);
  const hasForwardReference = Boolean(extractForwardNodeId(rawMessage) || extractReplyMessageId(rawMessage));
  const botQqId = readConfigBotQqId(input.config);
  if (!messageText && !hasImage && !hasVideo && !hasGroupCard && !hasForwardReference) return false;
  if (isCommandMessage(messageText) || isExplicitBotMention(input.event, messageText)) return false;
  if (qqId === botQqId || normalizeQqBotIdentity(input.event.self_id) === qqId) return false;

  const group = await prisma.qqBotGroup.findUnique({ where: { groupId } });
  if (!group?.enabled || (!group.adFilterEnabled && !group.assistantProactiveReplyEnabled)) return false;
  const proactiveCandidate = group.assistantProactiveReplyEnabled === true
    && input.assistantIntentCandidate === true
    && Boolean(messageText)
    && !hasImage
    && !hasVideo
    && !hasGroupCard
    && !hasForwardReference;
  const moderationConfigured = group.adFilterEnabled === true;
  if (!moderationConfigured && !proactiveCandidate) return false;
  const senderNickname = input.event.sender?.card || input.event.sender?.nickname || null;
  const whitelist = moderationConfigured ? await getQqGroupAdWhitelist(groupId, qqId) : null;
  const whitelisted = Boolean(whitelist && whitelist.expiresAt.getTime() > Date.now());
  const whitelistBlocksQrCode = whitelisted && group.adFilterWhitelistBlockQrCodeEnabled === true;
  const whitelistBlocksGroupCard = whitelisted && group.adFilterWhitelistBlockGroupCardEnabled === true;
  let reviewRoute = whitelisted ? "whitelist-bypass" : "full";
  // When neither whitelist restriction is enabled, every message shape can
  // bypass before any forward/media expansion or model request.
  if (whitelisted && !whitelistBlocksQrCode && !whitelistBlocksGroupCard && !proactiveCandidate) return false;

  try {
    const expandedForward = await extractQqForwardModerationPayload(rawMessage).catch(() => null);
    const moderationMessage = expandedForward?.message ?? rawMessage;
    hasImage = containsQqImage(moderationMessage);
    hasVideo = containsQqVideo(moderationMessage);
    hasGroupCard = containsQqGroupCard(moderationMessage);
    const cardBlockedByPolicy = moderationConfigured && hasGroupCard && (
      whitelisted ? whitelistBlocksGroupCard : group.adFilterBlockGroupCardEnabled === true
    );
    const blockQrCodes = !moderationConfigured
      ? false
      : whitelisted
      ? whitelistBlocksQrCode
      : group.adFilterBlockQrCodeEnabled === true;
    const imageUrls = hasImage && !cardBlockedByPolicy
      ? await extractQqImageUrls(moderationMessage)
      : [];
    const videoSummary = hasVideo && !cardBlockedByPolicy
      ? await extractQqVideoModerationSummary(moderationMessage)
      : { posterUrls: [], detectedCount: 0, reviewedCount: 0, skippedCount: 0 };
    const reviewImageUrls = Array.from(new Set([...imageUrls, ...videoSummary.posterUrls])).slice(0, 4);
    const mediaFallback = [
      hasImage ? (imageUrls.length ? "图片消息" : "图片消息，图片暂时无法加载") : "",
      hasVideo ? (videoSummary.reviewedCount ? "视频抽帧" : "视频消息，视频超过 10MB 或暂时无法加载") : "",
    ].filter(Boolean).join("；");
    const reviewContent = expandedForward?.content.trim()
      || messageText
      || `[${hasGroupCard ? "QQ群卡片" : mediaFallback || "多媒体消息"}]`;
    const whitelistReviewPlan = resolveQqGroupWhitelistReviewPlan({
      whitelisted,
      hasGroupCard,
      hasReviewableMedia: reviewImageUrls.length > 0,
      blockQrCode: whitelistBlocksQrCode,
      blockGroupCard: whitelistBlocksGroupCard,
    });
    reviewRoute = whitelisted ? `whitelist-${whitelistReviewPlan}` : "full";
    if (whitelistReviewPlan === "bypass" && !proactiveCandidate) return false;
    const moderationEnabled = moderationConfigured && !whitelisted;
    const cardBlocked = cardBlockedByPolicy;
    const review = cardBlocked
      ? {
          action: "block" as const,
          riskScore: 100,
          riskLevel: "high" as const,
          reason: "QQ群卡片",
          detail: "QQ 群卡片消息",
          model: "local-signal",
          modelDecision: "block",
          assistantIntent: false,
        }
      : await reviewQqGroupMessageForAd({
          groupId,
          groupName: group.name,
          qqId,
          nickname: senderNickname,
          content: reviewContent,
          imageUrls: reviewImageUrls,
          blockQrCodes,
          reviewMode: whitelistReviewPlan === "qr-only" ? "qr-only" : "full",
          moderationEnabled,
          detectAssistantIntent: proactiveCandidate,
          metadata: {
            messageId: getQqBotMessageId(input.event),
            reviewRoute,
            whitelisted,
            whitelistBlocksQrCode,
            whitelistBlocksGroupCard,
            hasImage,
            imageCount: imageUrls.length,
            hasVideo,
            videoCount: videoSummary.detectedCount,
            videoReviewedCount: videoSummary.reviewedCount,
            videoSkippedCount: videoSummary.skippedCount,
            hasGroupCard,
            forwardSource: expandedForward?.source || "",
            videoMaxBytes: 10 * 1024 * 1024,
          },
        });
    if (review.action !== "block") return proactiveCandidate && review.assistantIntent ? "assistant" : false;
    const messageId = getQqBotMessageId(input.event);
    if (!messageId) {
      await logQqBotMessage({
        direction: "inbound",
        eventType: "group-ad-filter",
        status: "error",
        qqId,
        groupId,
        content: reviewContent.slice(0, 500),
        result: `命中广告过滤，但缺少 message_id，无法撤回。审核路径：${reviewRoute}；白名单：${whitelisted ? "是" : "否"}；原因：${review.reason}`,
        rawPayload: input.event,
      });
      return false;
    }

    await deleteQqBotMessageWithRetry(messageId);
    const verification = whitelisted
      ? null
      : await createQqGroupAdVerification({
          groupId,
          qqId,
          nickname: senderNickname,
        });
    const whitelistRestriction = whitelisted
      ? (cardBlocked ? "群卡片" : "二维码")
      : undefined;
    const strike = await recordQqGroupAdStrikeHit({
      groupId,
      qqId,
      nickname: senderNickname,
      review,
    });
    const penalty = await applyQqGroupAdPenalty({
      config: input.config,
      event: input.event,
      group,
      qqId,
      hitCount: strike.hitCount,
    });
    if (group.adFilterGroupNoticeEnabled !== false) {
      await sendQqMessage(
        { groupId },
        renderQqGroupAdFilterGroupNotice({
          qqId,
          nickname: senderNickname,
          review,
          verificationPrompt: verification?.prompt,
          whitelistRestriction,
        }),
      ).catch(() => undefined);
    }
    await maybeSendQqGroupAdReport({
      group,
      qqId,
      nickname: senderNickname,
      hitCount: strike.hitCount,
      reason: review.reason,
    }).catch(() => undefined);
    await logQqBotMessage({
      direction: "inbound",
      eventType: "group-ad-filter",
      status: "ok",
      qqId,
      groupId,
      messageId,
      content: reviewContent.slice(0, 500),
      result: [
        `已撤回疑似广告消息（第${strike.hitCount}次，${review.riskScore}分，${review.reason}；${verification ? "已生成白名单验证码" : `白名单仍限制${whitelistRestriction || "当前群组规则"}`})`,
        `审核路径：${reviewRoute}；白名单：${whitelisted ? "是" : "否"}；消息 ID：${messageId}`,
        penalty.logSummary,
      ].filter(Boolean).join("；"),
      rawPayload: input.event,
    });
    return "blocked";
  } catch (error) {
    await logQqBotMessage({
      direction: "inbound",
      eventType: "group-ad-filter",
      status: "error",
      qqId: input.qqId,
      groupId: input.groupId,
      messageId: getQqBotMessageId(input.event) || undefined,
      content: messageText.slice(0, 500) || (hasGroupCard ? "[QQ群卡片]" : hasImage ? "[图片消息]" : ""),
      result: `审核路径：${reviewRoute}；${String((error as any)?.message || error || "group ad filter failed")}`.slice(0, 500),
      rawPayload: input.event,
    });
    return false;
  }
}

function getQqBotMessageId(event: OneBotEvent) {
  const payload = event as OneBotEvent & { data?: Record<string, any> };
  const candidates = [
    event.message_id,
    event.messageId,
    event.message_seq,
    payload.data?.message_id,
    payload.data?.messageId,
    payload.data?.message_seq,
  ];
  for (const candidate of candidates) {
    const value = String(candidate ?? "").trim();
    if (value) return value;
  }
  return "";
}

async function deleteQqBotMessageWithRetry(messageId: string) {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await callQqBotAction("delete_msg", {
        message_id: Number(messageId) || messageId,
      });
    } catch (error) {
      lastError = error;
      if (attempt === 0) await new Promise<void>((resolve) => setTimeout(resolve, 250));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("NapCat 撤回消息失败");
}

function renderQqGroupAdFilterGroupNotice(
  input: {
    qqId: string;
    nickname?: string | null;
    review: Awaited<ReturnType<typeof reviewQqGroupMessageForAd>>;
    verificationPrompt?: string;
    whitelistRestriction?: string;
  },
) {
  const who = [`[CQ:at,qq=${input.qqId}]`, `（QQ：${input.qqId}${input.nickname ? `，${input.nickname}` : ""}）`].join("");
  return [
    `${who} 的消息已被广告过滤撤回。`,
    `原因：${input.review.reason}`,
    input.whitelistRestriction
      ? `该用户白名单有效，但本群设置为白名单用户也不能发送${input.whitelistRestriction}；无需重复申请。`
      : `误判或需申请 30 天白名单？请在 10 分钟内私聊我或 @我完成验证：${input.verificationPrompt || ""}`,
  ].join("\n");
}

function containsQqImage(message: unknown): boolean {
  if (typeof message === "string") return /\[CQ:image(?:,|\])/i.test(message);
  if (Array.isArray(message)) return message.some((item) => containsQqImage(item));
  if (!message || typeof message !== "object") return false;
  const item = message as any;
  if (String(item.type || "").trim() === "image") return true;
  return containsQqImage(item.data?.content)
    || containsQqImage(item.data?.message)
    || containsQqImage(item.message)
    || containsQqImage(item.content);
}

function containsQqVideo(message: unknown): boolean {
  if (typeof message === "string") return /\[CQ:video(?:,|\])/i.test(message);
  if (Array.isArray(message)) return message.some((item) => containsQqVideo(item));
  if (!message || typeof message !== "object") return false;
  const item = message as any;
  if (String(item.type || "").trim() === "video") return true;
  return containsQqVideo(item.data?.content)
    || containsQqVideo(item.data?.message)
    || containsQqVideo(item.message)
    || containsQqVideo(item.content);
}

async function maybeSendQqGroupAdReport(input: {
  group: {
    groupId: string;
    name: string | null;
    adFilterReportThreshold: number;
  };
  qqId: string;
  nickname?: string | null;
  hitCount: number;
  reason: string;
}) {
  const threshold = Math.max(0, Number(input.group.adFilterReportThreshold || 0));
  if (!shouldNotifyQqBotAdReport(input.hitCount, threshold)) return;

  const now = new Date();
  const existing = await prisma.qqBotGroupAdReport.findFirst({
    where: {
      groupId: input.group.groupId,
      offenderQqId: input.qqId,
      status: "open",
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, reportMessageId: true },
  });

  const token = crypto.randomBytes(18).toString("base64url");
  const tokenHash = crypto.createHash("sha256").update(`qqbot-ad-report:${token}`).digest("hex");
  const report = await prisma.qqBotGroupAdReport.create({
    data: {
      tokenHash,
      groupId: input.group.groupId,
      groupName: input.group.name,
      offenderQqId: input.qqId,
      offenderNickname: input.nickname || null,
      reason: input.reason.slice(0, 500),
      hitCount: input.hitCount,
      expiresAt: new Date(now.getTime() + QQ_GROUP_AD_REPORT_TTL_MS),
    },
  });
  const origin = getSiteOrigin() || "https://cputime.cn";
  const actionUrl = `${origin.replace(/\/+$/, "")}/qqbot/ad-report/${token}`;
  try {
    const messageId = await sendQqMessage(
      { groupId: input.group.groupId },
      [
        `[CQ:at,qq=${input.qqId}] 广告过滤累计命中 ${input.hitCount} 次，相关消息已自动撤回。`,
        `管理员处理：${actionUrl}`,
      ].join("\n"),
    );
    if (messageId) {
      await prisma.qqBotGroupAdReport.update({
        where: { id: report.id },
        data: { reportMessageId: messageId },
      });
    }
    if (existing) {
      await prisma.qqBotGroupAdReport.update({
        where: { id: existing.id },
        data: {
          status: "handled",
          handledAt: now,
          handledAction: "refreshed",
        },
      });
      if (existing.reportMessageId) {
        await callQqBotAction("delete_msg", {
          message_id: Number(existing.reportMessageId) || existing.reportMessageId,
        }).catch(() => undefined);
      }
    }
  } catch (error) {
    await prisma.qqBotGroupAdReport.delete({ where: { id: report.id } }).catch(() => undefined);
    throw error;
  }
}

function hashQqGroupAdVerificationCode(code: string) {
  return crypto.createHash("sha256").update(`qqbot-group-ad-verification:${code}`).digest("hex");
}

export function extractQqGroupAdVerificationCode(text: string) {
  const normalized = String(text || "")
    .trim()
    .toUpperCase()
    .replace(/[\s\u3000]+/gu, "");
  const match = normalized.match(/^(?:验证码|白名单验证)[:：]?([A-Z0-9\u4E00-\u9FFF]{2,12})$/i)
    || normalized.match(/^([A-Z0-9\u4E00-\u9FFF]{2,12})$/i);
  return match?.[1] || "";
}

export function renderQqGroupAdVerificationPrompt(word: string, suffix: number) {
  return `请直接发送文字答案：把“${word}”两个字调换顺序，再接数字 ${suffix}。空格可有可无，不要发手写图片。`;
}

function createFunQqGroupAdVerificationChallenge() {
  const words = ["烧麦", "银杏", "晚风", "药大", "奶茶", "实验"];
  const word = words[crypto.randomInt(words.length)];
  const suffix = crypto.randomInt(10, 100);
  const reversed = Array.from(word).reverse().join("");
  return {
    code: `${reversed}${suffix}`.toUpperCase(),
    prompt: renderQqGroupAdVerificationPrompt(word, suffix),
  };
}

async function createQqGroupAdVerification(input: {
  groupId: string;
  qqId: string;
  nickname?: string | null;
}) {
  const groupId = normalizeQqBotIdentity(input.groupId);
  const qqId = normalizeQqBotIdentity(input.qqId);
  if (!groupId || !qqId) return null;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + QQ_GROUP_AD_VERIFICATION_TTL_MS);
  await prisma.qqBotGroupAdVerification.updateMany({
    where: {
      groupId,
      qqId,
      usedAt: null,
      expiresAt: { gt: now },
    },
    data: { usedAt: now },
  });

  const challenge = createFunQqGroupAdVerificationChallenge();
  await prisma.qqBotGroupAdVerification.create({
    data: {
      groupId,
      qqId,
      nickname: input.nickname || null,
      codeHash: hashQqGroupAdVerificationCode(challenge.code),
      expiresAt,
    },
  });
  return { ...challenge, expiresAt };
}

async function getQqGroupAdWhitelist(groupId: string, qqId: string) {
  const normalizedGroupId = normalizeQqBotIdentity(groupId);
  const normalizedQqId = normalizeQqBotIdentity(qqId);
  if (!normalizedGroupId || !normalizedQqId) return null;
  return prisma.qqBotGroupAdWhitelist.findUnique({
    where: { groupId_qqId: { groupId: normalizedGroupId, qqId: normalizedQqId } },
    select: { expiresAt: true },
  });
}

/** Grant or extend the per-group ad-filter whitelist from an authenticated admin action. */
export async function grantQqGroupAdWhitelist(input: {
  groupId: string;
  qqId: string;
  nickname?: string | null;
  now?: Date;
}) {
  const groupId = normalizeQqBotIdentity(input.groupId);
  const qqId = normalizeQqBotIdentity(input.qqId);
  if (!groupId || !qqId) throw Errors.badRequest("白名单目标 QQ 或群号无效");
  const now = input.now || new Date();
  const expiresAt = new Date(now.getTime() + QQ_GROUP_AD_WHITELIST_TTL_MS);
  return prisma.qqBotGroupAdWhitelist.upsert({
    where: { groupId_qqId: { groupId, qqId } },
    create: {
      groupId,
      qqId,
      nickname: input.nickname || null,
      expiresAt,
    },
    update: {
      nickname: input.nickname || undefined,
      expiresAt,
    },
  });
}

async function maybeHandleQqGroupAdVerification(input: {
  event: OneBotEvent;
  qqId: string;
  groupId?: string;
  messageText: string;
  commandText: string;
}) {
  const isGroup = input.event.message_type === "group";
  // The notice asks to @ the bot, but quoting the notice or calling the bot by
  // name is just as clearly an answer to it.
  const addressed = isExplicitBotMention(input.event, input.messageText)
    || parseQqBotNameCall(input.messageText).called
    || Boolean(extractReplyMessageId(input.event.message ?? input.event.raw_message ?? ""));
  if (isGroup && !addressed) return false;
  const code = extractQqGroupAdVerificationCode(input.commandText);
  if (!code) return false;

  const now = new Date();
  const verification = await prisma.qqBotGroupAdVerification.findFirst({
    where: {
      qqId: input.qqId,
      codeHash: hashQqGroupAdVerificationCode(code),
      usedAt: null,
      expiresAt: { gt: now },
      ...(isGroup && input.groupId ? { groupId: input.groupId } : {}),
    },
    orderBy: { createdAt: "desc" },
  });
  if (!verification) return false;

  const used = await prisma.$transaction(async (tx) => {
    const claim = await tx.qqBotGroupAdVerification.updateMany({
      where: { id: verification.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (claim.count !== 1) return false;
    const expiresAt = new Date(now.getTime() + QQ_GROUP_AD_WHITELIST_TTL_MS);
    await tx.qqBotGroupAdWhitelist.upsert({
      where: { groupId_qqId: { groupId: verification.groupId, qqId: input.qqId } },
      create: {
        groupId: verification.groupId,
        qqId: input.qqId,
        nickname: input.event.sender?.card || input.event.sender?.nickname || verification.nickname,
        expiresAt,
      },
      update: {
        nickname: input.event.sender?.card || input.event.sender?.nickname || verification.nickname,
        expiresAt,
      },
    });
    return true;
  });
  if (!used) return true;

  const group = await prisma.qqBotGroup.findUnique({
    where: { groupId: verification.groupId },
    select: {
      name: true,
      enabled: true,
      adFilterEnabled: true,
      adFilterWhitelistBlockQrCodeEnabled: true,
      adFilterWhitelistBlockGroupCardEnabled: true,
    },
  });
  const message = [
    `验证成功：你已加入群 ${group?.name || verification.groupId} 的广告过滤白名单，有效期 30 天。`,
    `本白名单仅对当前群生效。${group ? describeQqGroupWhitelistPolicy(group) : "请以当前群的设置为准。"}`,
  ].join("\n");
  await logQqBotMessage({
    direction: "inbound",
    eventType: "group-ad-verification",
    status: "ok",
    qqId: input.qqId,
    groupId: verification.groupId,
    messageId: input.event.message_id ? String(input.event.message_id) : undefined,
    content: "已提交广告过滤验证码",
    result: "广告过滤白名单已生效 30 天",
    rawPayload: input.event,
  });
  await replyToEvent({
    event: input.event,
    qqId: input.qqId,
    groupId: input.groupId,
  }, message);
  return true;
}

async function recordQqGroupAdStrikeHit(input: {
  groupId: string;
  qqId: string;
  nickname?: string | null;
  review: Awaited<ReturnType<typeof reviewQqGroupMessageForAd>>;
}) {
  const now = new Date();
  return prisma.qqBotGroupAdStrike.upsert({
    where: {
      groupId_qqId: {
        groupId: input.groupId,
        qqId: input.qqId,
      },
    },
    create: {
      groupId: input.groupId,
      qqId: input.qqId,
      nickname: input.nickname || null,
      hitCount: 1,
      lastReason: input.review.reason,
      lastRiskScore: input.review.riskScore,
      lastModel: input.review.model,
      lastHitAt: now,
    },
    update: {
      nickname: input.nickname || undefined,
      hitCount: { increment: 1 },
      lastReason: input.review.reason,
      lastRiskScore: input.review.riskScore,
      lastModel: input.review.model,
      lastHitAt: now,
    },
  });
}

async function applyQqGroupAdPenalty(input: {
  config: Awaited<ReturnType<typeof getQqBotConfigRaw>>;
  event: OneBotEvent;
  group: {
    groupId: string;
    name: string | null;
    allowMute: boolean;
    allowKick: boolean;
    allowKickAndBlock: boolean;
  };
  qqId: string;
  hitCount: number;
}) {
  void input;
  return {
    logSummary: "",
  };
}

async function resolveQqGroupCommandPermission(input: {
  config: Awaited<ReturnType<typeof getQqBotConfigRaw>>;
  group: { groupId: string; commandUserQqIds: string | null };
  qqId: string;
  event: OneBotEvent;
}) {
  const superAdminQqIds = normalizeQqBotQqIdList(parseStringArray(input.config.superAdminQqIds || "", []));
  const commandUserQqIds = normalizeQqBotQqIdList(parseStringArray(input.group.commandUserQqIds || "", []));
  // A super administrator needs no lookup in the group's member list.
  const role = superAdminQqIds.includes(input.qqId)
    ? ""
    : await resolveQqGroupMemberRole(input.group.groupId, input.qqId, input.event);
  return decideQqGroupCommandPermission({ qqId: input.qqId, role, superAdminQqIds, commandUserQqIds });
}

export function decideQqGroupCommandPermission(input: {
  qqId: string;
  role: string;
  superAdminQqIds: string[];
  commandUserQqIds: string[];
}) {
  if (input.superAdminQqIds.includes(input.qqId)) {
    return { allowed: true, canManageCommandUsers: true, source: "super-admin" as const };
  }
  if (input.role === "owner" || input.role === "admin") {
    return { allowed: true, canManageCommandUsers: true, source: input.role };
  }
  if (input.commandUserQqIds.includes(input.qqId)) {
    return { allowed: true, canManageCommandUsers: false, source: "command-user" as const };
  }
  return { allowed: false, canManageCommandUsers: false, source: "member" as const };
}

/**
 * Whether a QQ may handle a group's ad reports on the web page: the same people who may run the
 * group's commands, so QQBot super administrators and authorized users are included.
 */
export async function verifyQqBotGroupManager(group: { groupId: string; commandUserQqIds: string | null }, qqId: string) {
  return resolveQqGroupCommandPermission({ config: await getQqBotConfigRaw(), group, qqId, event: {} });
}

async function resolveQqGroupMemberRole(groupId: string, qqId: string, event: OneBotEvent) {
  const senderRole = normalizeQqGroupMemberRole(event.sender?.role);
  if (senderRole) return senderRole;
  const payload = await callQqBotAction("get_group_member_info", {
    group_id: Number(groupId) || groupId,
    user_id: Number(qqId) || qqId,
    no_cache: true,
  }).catch(() => null);
  return normalizeQqGroupMemberRole(
    (payload as any)?.data?.role
      || (payload as any)?.role
      || (payload as any)?.data?.member?.role,
  );
}

export async function verifyQqBotGroupAdminIdentity(groupId: string, qqId: string) {
  const role = await resolveQqGroupMemberRole(groupId, qqId, {});
  return { verified: role === "owner" || role === "admin", role };
}

function normalizeQqGroupMemberRole(value: unknown) {
  const role = String(value || "").trim().toLowerCase();
  if (role === "owner" || role === "admin" || role === "member") return role;
  return "";
}

function buildQqBotGroupFallbackView(groupId: string, event?: OneBotEvent) {
  return formatQqBotGroup({
    id: 0,
    groupId,
    name: extractQqBotGroupName(event || {}),
    enabled: false,
    allowPosting: false,
    defaultBoardSlug: null,
    notificationEnabled: false,
    notifyCategories: JSON.stringify(DEFAULT_GROUP_NOTIFY_CATEGORIES),
    notifyAudiences: JSON.stringify(DEFAULT_GROUP_NOTIFY_AUDIENCES),
    memberWelcomeEnabled: false,
    memberWelcomeMessage: DEFAULT_MEMBER_WELCOME_MESSAGE,
    adFilterEnabled: false,
    assistantProactiveReplyEnabled: false,
    assistantReplyQrCodeEnabled: true,
    adFilterGroupNoticeEnabled: true,
    adFilterBlockQrCodeEnabled: false,
    adFilterBlockGroupCardEnabled: false,
    adFilterWhitelistBlockQrCodeEnabled: false,
    adFilterWhitelistBlockGroupCardEnabled: false,
    adFilterReportThreshold: 0,
    joinReviewEnabled: false,
    joinAutoApproveKeywords: "[]",
    allowMute: false,
    allowKick: false,
    allowKickAndBlock: false,
    commandUserQqIds: "[]",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

async function resolveQqBotGroupViewForReply(groupId: string, event?: OneBotEvent) {
  const group = await prisma.qqBotGroup.findUnique({ where: { groupId } });
  return group ? formatQqBotGroup(group) : buildQqBotGroupFallbackView(groupId, event);
}

function describeQqGroupPostingStatus(
  config: Awaited<ReturnType<typeof getQqBotConfigRaw>>,
  group: QqBotGroupView,
) {
  if (!group.enabled) return "未开启（当前群未启用 QQBot 群配置）";
  if (!config.allowGroupPost) return "未开启（总站群内投稿开关关闭）";
  if (!group.allowPosting) return "未开启（当前群未开启投稿）";
  return "已开启";
}

function buildQqGroupAdminCommandLines(group: QqBotGroupView) {
  const lines = [`• 当前群管开关：${group.enabled ? "已启用" : "未启用"}`];
  if (group.joinReviewEnabled) {
    lines.push("• 待审加群：查看待审核列表");
    lines.push("• 通过加群 QQ号 / 拒绝加群 QQ号");
    if (group.joinAutoApproveKeywords.length) lines.push("• 入群回答命中后台关键词会自动通过，未命中仍等待人工");
  } else {
    lines.push("• 快速审核加群：未开启");
  }
  if (group.allowMute) {
    lines.push("• 禁言 QQ号/@某人 10m：支持 10m / 1h / 1天");
    lines.push("• 解除禁言 QQ号/@某人");
  }
  else lines.push("• 禁言：未开启");
  if (group.allowKick) lines.push("• 踢出 QQ号/@某人");
  else lines.push("• 踢出：未开启");
  if (group.allowKickAndBlock) {
    lines.push("• 踢黑 QQ号/@某人");
    lines.push("• 黑名单列表：查看本群黑名单");
    lines.push("• 移出黑名单 QQ号/@某人");
  }
  else lines.push("• 踢黑：未开启");
  lines.push("• 移出白名单 QQ号/@某人：移出本群广告过滤白名单");
  lines.push("• 群管列表：查看本群授权用户");
  lines.push("• 添加群管 QQ号/@某人 / 移除群管 QQ号/@某人：维护授权用户");
  return lines;
}

function extractCommandTarget(argText: string, event: OneBotEvent) {
  const mentionedQqIds = Array.from(new Set([
    ...extractMentionedQqIds(event.message, event.self_id),
    ...extractMentionedQqIds(event.raw_message, event.self_id),
  ]));
  if (mentionedQqIds.length) {
    return { qqId: mentionedQqIds[0], restText: String(argText || "").trim() };
  }
  const cqMention = String(argText || "").match(/\[CQ:at,qq=(\d{5,20})[^\]]*\]/i);
  if (cqMention) {
    return {
      qqId: cqMention[1],
      restText: String(argText || "").replace(cqMention[0], "").trim(),
    };
  }
  const match = String(argText || "").trim().match(/^(\d{5,20})(?:\s+([\s\S]+))?$/);
  if (match) {
    return { qqId: match[1], restText: String(match[2] || "").trim() };
  }
  const fallback = String(argText || "").trim().match(/(\d{5,20})/);
  if (!fallback) return null;
  return {
    qqId: fallback[1],
    restText: String(argText || "").replace(fallback[1], "").trim(),
  };
}

function extractMentionedQqIds(message: unknown, selfId?: number | string) {
  const botId = String(selfId || "").trim();
  const found: string[] = [];
  const visit = (value: unknown) => {
    if (typeof value === "string") {
      for (const match of value.matchAll(/\[CQ:at,([^\]]+)\]/gi)) {
        const params = new URLSearchParams(match[1].replace(/,/g, "&"));
        const qqId = String(params.get("qq") || "").trim();
        if (qqId && qqId !== "all" && qqId !== botId) found.push(qqId);
      }
      return;
    }
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== "object") return;
    const segment = value as any;
    if (segment.type === "at") {
      const qqId = String(segment.data?.qq || "").trim();
      if (qqId && qqId !== "all" && qqId !== botId) found.push(qqId);
    }
    visit(segment.message);
    visit(segment.content);
    visit(segment.data?.message);
    visit(segment.data?.content);
  };
  visit(message);
  return Array.from(new Set(found));
}

function parseMuteDurationSeconds(value: string) {
  const match = String(value || "").trim().match(/(\d+)\s*(秒钟?|分钟?|分|小时|时|天|d|h|m|s)(?:\s|$)/i);
  if (!match) return 0;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const unit = match[2].toLowerCase();
  let seconds = amount;
  if (["m", "分", "分钟"].includes(unit)) seconds = amount * 60;
  else if (["h", "时", "小时"].includes(unit)) seconds = amount * 3600;
  else if (["d", "天"].includes(unit)) seconds = amount * 86400;
  return Math.max(60, Math.min(30 * 86400, seconds));
}

function formatMuteDuration(seconds: number) {
  if (seconds % 86400 === 0) return `${seconds / 86400}天`;
  if (seconds % 3600 === 0) return `${seconds / 3600}小时`;
  if (seconds % 60 === 0) return `${seconds / 60}分钟`;
  return `${seconds}秒`;
}

function ensureModerationTargetAllowed(targetQqId: string, config: Awaited<ReturnType<typeof getQqBotConfigRaw>>, event: OneBotEvent) {
  const botQqId = readConfigBotQqId(config);
  const selfQqId = String(event.self_id || "").trim();
  if (targetQqId === botQqId || (selfQqId && targetQqId === selfQqId)) {
    throw Errors.badRequest("不能对 QQBot 自己执行这个操作");
  }
}

function renderQqGroupAdminHelp(group: QqBotGroupView, qrCodeSendingEnabled = false) {
  const parts = [
    "群管命令",
    ...buildQqGroupAdminCommandLines(group),
    "",
    `当前群：${group.name || group.groupId}`,
    `群管配置：${group.enabled ? "开" : "关"}`,
    `加群快审：${group.joinReviewEnabled ? "开" : "关"}`,
    `加群自动通过：${group.joinReviewEnabled && group.joinAutoApproveKeywords.length ? "开" : "关"}`,
    `禁言：${group.allowMute ? "开" : "关"}`,
    `踢出：${group.allowKick ? "开" : "关"}`,
    `踢黑：${group.allowKickAndBlock ? "开" : "关"}`,
    `广告过滤：${group.adFilterEnabled ? "开" : "关"}`,
    `群聊主动回答：${group.assistantProactiveReplyEnabled ? "开" : "关"}`,
    `二维码发送（群聊与私聊统一）：${qrCodeSendingEnabled ? "开" : "关"}`,
  ];
  return parts.join("\n");
}

function renderPendingJoinRequests(
  rows: Array<{ qqId: string; nickname: string | null; comment: string | null; createdAt: Date }>,
) {
  if (!rows.length) return "当前没有待审核的加群申请。";
  return [
    "待审核加群申请：",
    "",
    rows.map((row, index) => [
      `${index + 1}. QQ ${row.qqId}${row.nickname ? ` · ${row.nickname}` : ""}`,
      `验证：${row.comment || "无"}`,
      `时间：${row.createdAt.toLocaleString("zh-CN", { hour12: false })}`,
    ].join("\n")).join("\n\n"),
  ].join("\n");
}

function renderBlockedUserList(
  rows: Array<{ qqId: string; nickname: string | null; blockedByQqId: string | null; createdAt: Date }>,
) {
  if (!rows.length) return "当前群黑名单为空。";
  return [
    "本群黑名单：",
    "",
    rows.map((row, index) => [
      `${index + 1}. QQ ${row.qqId}${row.nickname ? ` · ${row.nickname}` : ""}`,
      `加入时间：${row.createdAt.toLocaleString("zh-CN", { hour12: false })}`,
      row.blockedByQqId ? `操作人：${row.blockedByQqId}` : "",
    ].filter(Boolean).join("\n")).join("\n\n"),
  ].join("\n");
}

function renderCommandUserList(commandUsers: string[]) {
  if (!commandUsers.length) return "当前群还没有授权用户。";
  return [
    "当前群授权用户：",
    "",
    commandUsers.map((qqId, index) => `${index + 1}. ${qqId}`).join("\n"),
  ].join("\n");
}

async function renderBindingStatus(
  qqId: string,
  config: Awaited<ReturnType<typeof getQqBotConfigRaw>>,
  groupId?: string,
) {
  const binding = await prisma.qqBotBinding.findUnique({
    where: { qqId },
    include: { user: { select: { nickname: true, username: true } } },
  });
  const group = groupId ? await prisma.qqBotGroup.findUnique({ where: { groupId } }) : null;
  const defaultBoardSlug = group?.defaultBoardSlug || config.defaultBoardSlug || "general";
  const defaultBoardName = await resolveBoardDisplayName(defaultBoardSlug);
  if (!binding?.enabled) {
    return [
      "当前状态：未绑定",
      "先到站内个人中心生成绑定码，再私聊发送：绑定 绑定码",
      `默认投稿区：${defaultBoardName}`,
      `私聊投稿：${config.allowPrivatePost ? "已开启" : "未开启"}`,
      `群内投稿：${config.allowGroupPost ? "已开启" : "未开启"}`,
      "提示：绑定后才能投稿、查状态和查看最近投稿。",
    ].join("\n");
  }
  return [
    `当前状态：已绑定 ${binding.user.nickname}（${binding.user.username}）`,
    `默认投稿区：${defaultBoardName}`,
    `私聊投稿：${config.allowPrivatePost ? "已开启" : "未开启"}`,
    `群内投稿：${config.allowGroupPost ? "已开启" : "未开启"}`,
    "常用命令：板块 / 我的投稿 / 投稿 / 解绑",
  ].join("\n");
}

async function renderBoardList(defaultBoardSlug: string, groupId?: string) {
  const group = groupId ? await prisma.qqBotGroup.findUnique({ where: { groupId } }) : null;
  const currentDefaultSlug = group?.defaultBoardSlug || defaultBoardSlug || "general";
  const boards = await getAvailableBoardOptions();
  const availableBoards = boards.filter((board) => isBoardTypeEnabled(board.type));
  if (!availableBoards.length) {
    return "当前没有可投稿板块，请稍后再试。";
  }
  const lines = [
    "可投稿板块",
    ...availableBoards.slice(0, 12).map((board) => {
      const suffix = board.slug === currentDefaultSlug ? "（默认投稿区）" : "";
      const desc = board.description ? `：${board.description}` : "";
      return `• ${board.name}${suffix}${desc}`;
    }),
  ];
  const closedHints = boards
    .filter((board) => !isBoardTypeEnabled(board.type))
    .map((board) => `• ${board.name}：${featureClosedMessage(board.type)}`);
  if (closedHints.length) {
    lines.push("", "当前暂不可投");
    lines.push(...closedHints.slice(0, 4));
  }
  lines.push("", "怎么发");
  lines.push("• 发送“投稿”开始分步投稿");
  lines.push("• 先发标题，再逐条发正文，写完发送“结束”");
  return lines.join("\n");
}

async function getAvailableBoardOptions() {
  return prisma.board.findMany({
    where: {
      schoolId: QQBOT_SCHOOL_ID,
      readOnly: false,
      type: { in: ["normal", "question", "coursereview"] },
    },
    orderBy: { order: "asc" },
    select: {
      slug: true,
      name: true,
      description: true,
      type: true,
    },
  });
}

function buildTopicLink(topicId: number) {
  const origin = getSiteOrigin();
  if (!origin) return "";
  return `${origin}/forum/topic/${topicId}`;
}

function buildReplyLink(topicId: number, replyId?: number | null) {
  const topicLink = buildTopicLink(topicId);
  if (!topicLink) return "";
  return replyId && Number.isFinite(replyId) && replyId > 0
    ? `${topicLink}#reply-${replyId}`
    : topicLink;
}

function resolveNotificationLink(notification: { link?: string | null; payload?: unknown }) {
  const payload = parseNotificationPayload(notification.payload);
  const topicId = toPositiveInt(payload.topicId);
  const replyId = toPositiveInt(payload.replyId);
  const rawLink = String(notification.link || "").trim();
  if (rawLink) {
    if (/^https?:\/\//i.test(rawLink)) return rawLink;
    if (rawLink.startsWith("/")) {
      const suffix = !rawLink.includes("#") && replyId && /^\/forum\/topic\/\d+$/i.test(rawLink)
        ? `#reply-${replyId}`
        : "";
      const origin = getSiteOrigin();
      return origin ? `${origin}${rawLink}${suffix}` : `${rawLink}${suffix}`;
    }
    return rawLink;
  }
  if (topicId) {
    const replyLink = buildReplyLink(topicId, replyId);
    if (replyLink) return replyLink;
  }
  return "";
}

async function resolveBoardDisplayName(slug?: string | null) {
  const normalized = String(slug || "").trim();
  if (!normalized) return "默认投稿区";
  const board = await prisma.board.findUnique({ where: boardSlugKey(QQBOT_SCHOOL_ID, normalized), select: { name: true } }).catch(() => null);
  return board?.name || normalized;
}

async function renderRecentQqTopics(qqId: string) {
  const binding = await prisma.qqBotBinding.findUnique({
    where: { qqId },
    include: {
      user: { select: { id: true } },
    },
  });
  if (!binding?.enabled) {
    return "当前 QQ 尚未绑定站内账号，暂时无法查看投稿记录。";
  }
  const topics = await prisma.topic.findMany({
    where: {
      authorId: binding.user.id,
      hidden: false,
      board: { type: { in: ["announce", "normal", "question", "market", "coursereview"] }, ...visibleBoardSlugFilter() },
    },
    orderBy: { createdAt: "desc" },
    take: 5,
    include: {
      board: { select: { name: true } },
    },
  });
  if (!topics.length) return "最近还没有可见的投稿记录。";
  return [
    "最近投稿：",
    "",
    topics.map((topic, index) => {
      const topicLink = buildTopicLink(topic.id) || `/forum/topic/${topic.id}`;
      return `${index + 1}. ${topic.title}\n板块：${topic.board.name}\n链接：${topicLink}`;
    }).join("\n\n"),
  ].join("\n");
}

async function logHandledInboundMessage(
  context: {
    event: OneBotEvent;
    qqId: string;
    groupId?: string;
    messageText: string;
  },
  eventType: string,
  result: string,
) {
  await logQqBotMessage({
    direction: "inbound",
    eventType,
    status: "ok",
    qqId: context.qqId,
    groupId: context.groupId,
    messageId: context.event.message_id ? String(context.event.message_id) : undefined,
    content: context.messageText.slice(0, 500),
    result,
    rawPayload: context.event,
  });
}

function getQqBotUserFacingErrorMessage(error: unknown, fallback: string) {
  if (error && typeof error === "object" && "message" in error) {
    const message = String((error as { message?: unknown }).message || "").trim();
    if (message) return message;
  }
  return fallback;
}

function getQqBotActionErrorMessage(error: unknown) {
  return String(
    (error && typeof error === "object" && "message" in error && (error as { message?: unknown }).message)
      || error
      || "",
  ).trim();
}

function isQqBotDoubtFriendRequestError(error: unknown) {
  const text = getQqBotActionErrorMessage(error);
  return /频繁|可疑|异常|风控|suspicious|frequent/i.test(text);
}

async function approveQqFriendRequest(input: { flag: string; qqId: string; rawPayload?: unknown }) {
  try {
    await callQqBotAction("set_friend_add_request", {
      flag: input.flag,
      approve: true,
    });
    return "friend" as const;
  } catch (error) {
    if (!isQqBotDoubtFriendRequestError(error)) throw error;
    const synced = await syncPendingDoubtFriendRequests({
      targetQqId: input.qqId,
      reason: "friend-request-fallback",
      rawPayload: input.rawPayload,
    });
    if (synced.acceptedCount > 0) return "doubt" as const;
    throw error;
  }
}

async function syncPendingDoubtFriendRequests(input?: {
  targetQqId?: string;
  reason?: string;
  rawPayload?: unknown;
}) {
  const config = await getQqBotConfigRaw();
  if (!config.enabled
    || (normalizeQqBotConnectionMode(config.connectionMode) === "outbound" && !config.napcatBaseUrl)) {
    return { acceptedCount: 0, scannedCount: 0 };
  }
  const reason = input?.reason || "manual";
  let result: any;
  try {
    result = await callQqBotAction("get_doubt_friends_add_request", { count: 20 });
  } catch (error) {
    const message = getQqBotActionErrorMessage(error);
    if (/未实现|not implemented|unknown action/i.test(message)) return { acceptedCount: 0, scannedCount: 0 };
    throw error;
  }
  const rows = normalizeQqBotDoubtFriendRequests(result?.data ?? result);
  const matched = input?.targetQqId
    ? rows.filter((row) => String(row.user_id || "") === input.targetQqId)
    : rows;
  let acceptedCount = 0;
  for (const row of matched) {
    const flag = String(row.flag || "").trim();
    if (!flag) continue;
    await callQqBotAction("set_doubt_friends_add_request", {
      flag,
      approve: true,
    });
    acceptedCount += 1;
    await logQqBotMessage({
      direction: "inbound",
      eventType: "friend-request",
      status: "ok",
      qqId: row.user_id ? String(row.user_id) : input?.targetQqId,
      result: `已自动通过可疑好友申请（${reason}）`,
      rawPayload: input?.rawPayload || row,
    });
  }
  return { acceptedCount, scannedCount: rows.length };
}

function normalizeQqBotDoubtFriendRequests(value: unknown): QqBotDoubtFriendRequest[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item) => item && typeof item === "object")
    .map((item) => item as QqBotDoubtFriendRequest);
}

function parseStringArray(value: string, fallback: string[]) {
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map((item) => String(item)).filter(Boolean);
  } catch {
    /* ignore */
  }
  return [...fallback];
}

export function normalizeQqBotQqIdList(input: readonly string[] | null | undefined) {
  const values = Array.isArray(input) ? input : [];
  return Array.from(new Set(
    values
      .map((item) => String(item || "").trim())
      .filter((item) => /^\d{5,20}$/.test(item)),
  ));
}

/** Normalize OneBot identity fields before using them in composite database keys. */
function normalizeQqBotIdentity(value: unknown) {
  return String(value ?? "").trim();
}

function normalizeAllowedStringArray(
  input: readonly string[] | null | undefined,
  fallback: readonly string[],
  allowed: readonly string[],
) {
  const allowedSet = new Set(allowed);
  const values = Array.isArray(input) ? input : fallback;
  const normalized = Array.from(new Set(values.map((item) => String(item || "").trim()).filter((item) => allowedSet.has(item))));
  return normalized.length ? normalized : [...fallback];
}

function normalizeBaseUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (!/^(https?|wss?):\/\//i.test(trimmed)) throw Errors.badRequest("NapCat 地址必须以 ws://、wss://、http:// 或 https:// 开头");
  return trimmed.replace(/\/+$/, "");
}

function maskSecret(value: string) {
  if (!value) return "";
  if (value.length <= 8) return "********";
  return `${value.slice(0, 4)}****${value.slice(-4)}`;
}
