import { request, type RequestOptions } from "./request";
import type { TopNavigationItem } from "./site";
import type { ForumAdPlacement } from "./forumAds";

export type AiServiceConfig = {
  id: string;
  name: string;
  provider: string;
  apiUrl: string;
  apiKey: string;
  assistantContextMaxMessages: number;
  assistantContextMaxCharsPerMessage: number;
  /** 已手动停用：所有场景跳过它，改用线路里的下一个服务。 */
  disabled?: boolean;
};
/** 线路上的一环；回退环的模型留空表示沿用主模型名。 */
export type AiRouteEntry = { serviceId: string; model: string };
export type AiLearningTierModels = Record<"low" | "high" | "max", string>;
export type AiRoutingScene = {
  scene: AiServiceScene;
  label: string;
  featureEnabled: boolean;
  chain: AiRouteEntry[];
  tierModels?: AiLearningTierModels;
  /** 主服务上的备选模型（逗号分隔），只读。 */
  fallbackModels: string;
};
export type AiServiceTraffic = {
  serviceId: string;
  success: number;
  error: number;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastError: string;
  lastErrorModel: string;
  shared: boolean;
};
export type AiRoutingOverview = {
  services: AiServiceConfig[];
  scenes: AiRoutingScene[];
  traffic: { windowMinutes: number; services: AiServiceTraffic[] };
};
export type AiRoutingUpdate = {
  services: AiServiceConfig[];
  scenes: Record<string, { chain: AiRouteEntry[]; tierModels?: AiLearningTierModels }>;
};
export type AiServiceProbe = {
  serviceId: string;
  ok: boolean;
  latencyMs: number;
  checkedAt: string;
  endpoint: string;
  models: string[];
  error: string;
};
export type AiRouteTest = {
  key: string;
  ok: boolean;
  status: number;
  latencyMs: number;
  checkedAt: string;
  message: string;
};

export type AiServiceScene = "assistant" | "learning-assistant" | "smart-post" | "song-review" | "text-review" | "qq-group-ad" | "image-review" | "video-review";
export type AiServiceFallbackRoute = {
  serviceId: string;
  model: string;
};
export type AiServiceFallbackMap = Record<AiServiceScene, AiServiceFallbackRoute[]>;

export type SiteConfig = {
  siteOrigin: string;
  siteFilingNumber: string;
  assistantModel: string;
  learningAssistantModel: string;
  learningAssistantTiers: Record<"low" | "high" | "max", {
    model: string;
    reasoningEffort: "low" | "medium" | "high" | "xhigh" | "max";
    pointMultiplier: number;
    freeInUnlimited: boolean;
  }>;
  learningAssistantAccessMode: "guest-unlimited" | "account-quota";
  learningPlatforms: LearningPlatformAvailability;
  aiServices: AiServiceConfig[];
  aiServiceFallbacks: AiServiceFallbackMap;
  assistantServiceId: string;
  learningAssistantServiceId: string;
  smartPostServiceId: string;
  songReviewEnabled: boolean;
  songReviewServiceId: string;
  songReviewModel: string;
  songReviewFallbackModels: string;
  songReviewRules: string;
  smartPostEnabled: boolean;
  smartPostModel: string;
  smartPostFallbackModels: string;
  smartPostTokensPerQuota: number;
  forumAiAnswerEnabled: boolean;
  forumAiAnswerMinConfidence: number;
  aiReviewServiceId: string;
  aiReviewEnabled: boolean;
  aiReviewProvider: string;
  aiReviewApiUrl: string;
  aiReviewModel: string;
  aiReviewFallbackModels: string;
  aiReviewApiKey: string;
  qqGroupAdReviewServiceId: string;
  qqGroupAdReviewEnabled: boolean;
  qqGroupAdReviewProvider: string;
  qqGroupAdReviewApiUrl: string;
  qqGroupAdReviewModel: string;
  qqGroupAdReviewFallbackModels: string;
  qqGroupAdReviewApiKey: string;
  qqGroupAdReviewPeakEnabled: boolean;
  qqGroupAdReviewPeakStart: string;
  qqGroupAdReviewPeakEnd: string;
  qqGroupAdReviewPeakServiceId: string;
  qqGroupAdReviewPeakModel: string;
  qqGroupAdReviewSystemPrompt: string;
  qqGroupAdReviewUserPrompt: string;
  imageReviewServiceId: string;
  imageReviewProvider: string;
  imageReviewEnabled: boolean;
  imageReviewApiUrl: string;
  imageReviewModel: string;
  imageReviewFallbackModels: string;
  imageReviewApiKey: string;
  imageReviewSystemPrompt: string;
  imageReviewUserPrompt: string;
  imageReviewConcurrency: number;
  imageReviewRequestGroupSize: number;
  videoReviewServiceId: string;
  videoReviewProvider: string;
  videoReviewEnabled: boolean;
  videoReviewApiUrl: string;
  videoReviewModel: string;
  videoReviewFallbackModels: string;
  videoReviewApiKey: string;
  videoReviewSystemPrompt: string;
  videoReviewUserPrompt: string;
  videoReviewConcurrency: number;
  aiReviewThreshold: number;
  qqGroupAdReviewThreshold: number;
  imageReviewThreshold: number;
  videoReviewThreshold: number;
  aiEditSimilarityThreshold: number;
  aiTopicReviewSystemPrompt: string;
  aiTopicReviewUserPrompt: string;
  aiReplyReviewSystemPrompt: string;
  aiReplyReviewUserPrompt: string;
  aiEditSimilaritySystemPrompt: string;
  aiEditSimilarityUserPrompt: string;
  anonymousMinReputation: number;
  accountAgeDaysPerStep: number;
  accountAgePointsPerStep: number;
  accountAgePointsCap: number;
  postPointsPerTopic: number;
  postPointsCap: number;
  replyPointsPerReply: number;
  replyPointsCap: number;
  forumEnabledBonus: number;
  anonymousTiers: Array<{ reputation: number; quota: number }>;
  reputationLevels: Array<{ level: number; name: string; minReputation: number }>;
  assistantDailyQuotas: Array<{ level: number; quota: number }>;
};

export type ApnsConfig = {
  keyPath: string;
  keyID: string;
  teamID: string;
  bundleID: string;
  tickSeconds: number;
  channels: Record<string, string>;
  configured: boolean;
  updatedAt: string | null;
  channelErrors?: Array<{ environment: string; message: string }>;
};

export type LearningPlatformAvailability = Record<
  "chaoxing" | "zhihuishu" | "icve" | "zjy" | "icourse" | "yuketang" | "weban",
  boolean
>;

export type AiModelCatalog = {
  endpoint: string;
  models: string[];
};

export type CampusAssistantQuotaResetResult = {
  dateKey: string;
  resetUsers: number;
};

export type AssistantPointUser = {
  id: number;
  username: string;
  nickname: string;
  avatar?: string | null;
  assistantPoints: number;
};

export type AssistantPointLedgerRow = {
  id: number;
  userId: number;
  delta: number;
  balanceAfter: number;
  source: "admin_grant" | "sponsor_reward" | "question_bounty_reward" | "answer_appeal_refund" | "ai_usage" | "ai_refund";
  reason: string;
  referenceType?: string | null;
  referenceId?: string | null;
  createdAt: string;
  user: Pick<AssistantPointUser, "id" | "username" | "nickname" | "avatar">;
  operator?: { id: number; username: string; nickname: string } | null;
};

export type AssistantPointOverview = {
  totalPoints: number;
  holderCount: number;
  eligibleUserCount: number;
  transactionCount: number;
  recent: AssistantPointLedgerRow[];
};

export type AssistantPointLedgerPage = {
  page: number;
  size: number;
  total: number;
  list: AssistantPointLedgerRow[];
  summary: {
    transactions: number;
    income: number;
    expense: number;
    net: number;
  };
};

export type AssistantPointLedgerParams = {
  q?: string;
  source?: "" | AssistantPointLedgerRow["source"];
  direction?: "" | "income" | "expense";
  from?: string;
  to?: string;
  page?: number;
  size?: number;
};

export type MediaStorageBackend = "local" | "onedrive-cn" | "cos" | "oss";
export type WebStaticProvider = "cos" | "oss";

export type MediaStorageConfig = {
  mediaStorageProvider: MediaStorageBackend;
  mediaStorageImageProvider: MediaStorageBackend;
  mediaStorageVideoProvider: MediaStorageBackend;
  webStaticProvider: WebStaticProvider;
  mediaStorageRemotePrefixes: string[];
  oneDriveChinaClientId: string;
  oneDriveChinaClientSecretConfigured: boolean;
  oneDriveChinaSharepointUrl: string;
  oneDriveChinaSharepointHost: string;
  oneDriveChinaSharepointPath: string;
  oneDriveChinaSiteId: string;
  oneDriveChinaSiteName: string;
  oneDriveChinaDriveId: string;
  oneDriveChinaDriveName: string;
  oneDriveChinaRootPath: string;
  oneDriveChinaRefreshTokenConfigured: boolean;
  oneDriveChinaAuthorizedAt: string;
  oneDriveChinaLastError: string;
  tencentCosSecretId: string;
  tencentCosSecretKeyConfigured: boolean;
  tencentCosBucket: string;
  tencentCosRegion: string;
  tencentCosRootPath: string;
  tencentCosPublicBaseUrl: string;
  aliyunOssAccessKeyId: string;
  aliyunOssAccessKeySecretConfigured: boolean;
  aliyunOssBucket: string;
  aliyunOssRegion: string;
  aliyunOssRootPath: string;
  aliyunOssPublicBaseUrl: string;
};

export type WebStaticBackendStatus = {
  provider: WebStaticProvider;
  configured: boolean;
  publicBaseUrl: string;
  expectedCount: number;
  presentCount: number;
  missingCount: number;
  mismatchedCount: number;
  missingExamples: string[];
  mismatchedExamples: string[];
  deliveryReachable: boolean;
  ready: boolean;
  error: string;
};

export type WebStaticSwitchStatus = {
  generatedAt: string;
  activeProvider: WebStaticProvider;
  expectedCount: number;
  backends: Record<WebStaticProvider, WebStaticBackendStatus>;
};

export type IosClientStatsRange = "1d" | "7d" | "30d" | "90d" | "all";

export type IosClientFlagCounts = { yes: number; no: number; unknown: number };

export type IosClientStackFrame = { binaryName: string; offset: number };

export type IosClientVersionStability = {
  version: string;
  launches: number;
  launchMsAvg: number | null;
  resumeMsAvg: number | null;
  hangEvents: number;
  foregroundExits: number;
  foregroundAbnormalExits: number;
  foregroundAbnormalRate: number | null;
  backgroundAbnormalExits: number;
  crashes: number;
  crashInstalls: number;
  hangReports: number;
};

export type IosClientDiagnosticGroup = {
  signature: string;
  kind: "crash" | "hang";
  count: number;
  installs: number;
  versions: string[];
  lastSeenAt: string | null;
  summary: string;
  topFrames: IosClientStackFrame[];
  sampleId: string | null;
};

export type IosClientDiagnosticDetail = {
  id: string;
  kind: "crash" | "hang";
  appVersion: string;
  appBuild: string;
  deviceModel: string;
  deviceName: string;
  systemVersion: string;
  summary: string;
  hangDurationMs: number | null;
  occurredAt: string;
  callStack: string;
  topFrames: IosClientStackFrame[];
};

export type IosClientStats = {
  range: IosClientStatsRange;
  totals: { allTime: number; active1d: number; active7d: number; active30d: number };
  installs: number;
  signedInUsers: number;
  /** One row per model; `deviceModels` lists its identifiers, most common first. */
  byDeviceModel: { deviceModel: string; deviceModels: string[]; name: string; named: boolean; count: number }[];
  byAppVersion: { version: string; count: number }[];
  bySystemVersion: { version: string; count: number }[];
  features: {
    widgets: {
      reported: number;
      installsWithWidget: number;
      byKind: { kind: string; name: string; installs: number; count: number }[];
      byFamily: { family: string; name: string; count: number }[];
    };
    liveActivitySystemEnabled: IosClientFlagCounts;
    liveActivityAppEnabled: IosClientFlagCounts;
    notificationStatus: { status: string; count: number }[];
    watchPaired: IosClientFlagCounts;
    watchAppInstalled: IosClientFlagCounts;
  };
  trend: {
    dates: string[];
    active: number[];
    newInstalls: number[];
    versions: { version: string; counts: number[] }[];
  };
  stability: {
    byVersion: IosClientVersionStability[];
    groups: IosClientDiagnosticGroup[];
  };
  recent: {
    deviceModel: string;
    deviceName: string;
    systemVersion: string;
    appVersion: string;
    appBuild: string;
    firstSeenAt: string;
    lastSeenAt: string;
    user: { id: number; nickname: string; username: string } | null;
  }[];
};

export type AndroidClientVersionStability = {
  version: string;
  launches: number;
  launchMsAvg: number | null;
  crashExits: number;
  nativeCrashExits: number;
  crashRate: number | null;
  anrExits: number;
  foregroundKills: number;
  rendererCrashes: number;
  rendererKills: number;
  crashReports: number;
  crashInstalls: number;
  anrReports: number;
};

export type AndroidClientDiagnosticGroup = {
  signature: string;
  kind: "crash" | "anr";
  count: number;
  installs: number;
  versions: string[];
  lastSeenAt: string | null;
  summary: string;
  topFrames: string[];
  sampleId: string | null;
};

export type AndroidClientDiagnosticDetail = {
  id: string;
  kind: "crash" | "anr";
  appVersion: string;
  appBuild: string;
  deviceBrand: string;
  brandName: string;
  deviceModel: string;
  deviceName: string;
  systemVersion: string;
  summary: string;
  occurredAt: string;
  stackTrace: string;
  topFrames: string[];
};

export type HarmonyClientStats = {
  range: IosClientStatsRange;
  totals: { allTime: number; active1d: number; active7d: number; active30d: number };
  installs: number;
  signedInUsers: number;
  byDeviceType: { type: string; name: string; count: number }[];
  /** One row per market name; `deviceModels` lists its codes, most common first. */
  byDeviceModel: { deviceModel: string; deviceModels: string[]; name: string; named: boolean; brand: string; count: number }[];
  otherDeviceModels: { models: number; count: number };
  unnamedDeviceModels: { models: number; count: number; top: { deviceModel: string; brand: string; count: number }[] };
  byAppVersion: { version: string; count: number }[];
  bySystemVersion: { version: string; count: number }[];
  byApiVersion: { version: string; count: number }[];
  features: {
    appearanceMode: { mode: string; count: number }[];
    scheduleStyle: { style: string; name: string; count: number }[];
    schedulePalette: { palette: string; count: number }[];
    customBackground: { yes: number; no: number; unknown: number };
    customDisplay: { yes: number; no: number; unknown: number };
  };
  trend: { dates: string[]; active: number[]; newInstalls: number[]; versions: { version: string; counts: number[] }[] };
  recent: {
    deviceBrand: string;
    deviceModel: string;
    deviceName: string;
    deviceType: string;
    brandName: string;
    typeName: string;
    systemVersion: string;
    appVersion: string;
    appBuild: string;
    firstSeenAt: string;
    lastSeenAt: string;
    user: { id: number; nickname: string; username: string } | null;
  }[];
};

export type AndroidClientStats = {
  range: IosClientStatsRange;
  totals: { allTime: number; active1d: number; active7d: number; active30d: number };
  installs: number;
  signedInUsers: number;
  byBrand: { brand: string; name: string; count: number }[];
  /** One row per market name; `deviceModels` lists its codes, most common first. */
  byDeviceModel: { deviceModel: string; deviceModels: string[]; name: string; named: boolean; brand: string; count: number }[];
  otherDeviceModels: { models: number; count: number };
  unnamedDeviceModels: { models: number; count: number; top: { deviceModel: string; brand: string; count: number }[] };
  byAppVersion: { version: string; count: number }[];
  bySystemVersion: { version: string; count: number }[];
  byWebView: { version: string; count: number }[];
  features: {
    widgets: {
      reported: number;
      installsWithWidget: number;
      byKind: { kind: string; name: string; installs: number; count: number }[];
    };
    appearanceMode: { mode: string; count: number }[];
    scheduleStyle: { style: string; name: string; count: number }[];
    customBackground: IosClientFlagCounts;
    installPermission: IosClientFlagCounts;
  };
  trend: {
    dates: string[];
    active: number[];
    newInstalls: number[];
    versions: { version: string; counts: number[] }[];
  };
  stability: {
    byVersion: AndroidClientVersionStability[];
    groups: AndroidClientDiagnosticGroup[];
  };
  recent: {
    deviceBrand: string;
    brandName: string;
    deviceModel: string;
    deviceName: string;
    systemVersion: string;
    appVersion: string;
    appBuild: string;
    webViewVersion: string | null;
    firstSeenAt: string;
    lastSeenAt: string;
    user: { id: number; nickname: string; username: string } | null;
  }[];
};

export type DesktopInstallOutcome = "failed" | "retried" | "elevated";

/** `failed` is the subset of `count` the installer could not recover from. */
export type DesktopInstallGroupCount = { key: string; count: number; failed: number };

export type DesktopInstallReportItem = {
  id: string;
  appVersion: string;
  previousVersion: string | null;
  osRelease: string;
  windows: string;
  arch: "x64" | "arm64" | "ia32";
  mode: "install" | "upgrade" | "auto-update";
  elevated: boolean;
  outcome: DesktopInstallOutcome;
  stage: string;
  errorCode: string | null;
  fileName: string | null;
  message: string | null;
  antivirus: string[];
  retries: number;
  durationMs: number;
  createdAt: string;
};

export type DesktopInstallReports = {
  range: IosClientStatsRange;
  totals: { allTime: number };
  reports: number;
  byOutcome: Record<DesktopInstallOutcome, number>;
  byErrorCode: DesktopInstallGroupCount[];
  byStage: DesktopInstallGroupCount[];
  byAntivirus: DesktopInstallGroupCount[];
  byAppVersion: DesktopInstallGroupCount[];
  byWindows: DesktopInstallGroupCount[];
  trend: { dates: string[]; failed: number[]; recovered: number[] };
  recent: DesktopInstallReportItem[];
};

export type CloudUsageRange = "today" | "7d" | "30d";

export type CloudUsagePoint = {
  timestamp: string;
  trafficBytes: number;
  requests: number;
};

export type CloudResourcePackage = {
  id: string;
  name: string;
  kind: "traffic" | "requests" | "storage" | "other";
  status: string;
  total: number | null;
  used: number | null;
  remaining: number | null;
  unit: string;
  effectiveAt: string;
  expiresAt: string;
};

export type CloudRatePlan = {
  id: string;
  name: string;
  status: string;
  billingMode: string;
  coverage: string;
  expiresAt: string;
  sites: string[];
  includedTrafficGb: number | null;
  usedTrafficGb: number | null;
  remainingTrafficGb: number | null;
  trafficUsageStartAt: string;
  trafficUsageEndAt: string;
  includedRequests: number | null;
};

export type CloudStorageUsage = {
  bucket: string;
  storageBytes: number;
  objectCount: number;
  standardStorageBytes: number;
  standardObjectCount: number;
  monthlyGetRequests: number | null;
  monthlyPutRequests: number | null;
  monthlyInternetEgressBytes: number | null;
  meteringMeasuredAt: string;
  measuredAt: string;
};

export type CloudProviderUsage = {
  provider: "tencent" | "aliyun";
  configured: boolean;
  available: boolean;
  target: string;
  trafficBytes: number;
  requestTrafficBytes: number;
  requests: number;
  trafficHitRate: number | null;
  requestHitRate: number | null;
  samplingRate: number | null;
  points: CloudUsagePoint[];
  packages: CloudResourcePackage[];
  plans: CloudRatePlan[];
  storage: CloudStorageUsage | null;
  warnings: string[];
};

export type CloudUsageSummary = {
  range: CloudUsageRange;
  startTime: string;
  endTime: string;
  generatedAt: string;
  expiresAt: string;
  cacheTtlSeconds: number;
  cached: boolean;
  providers: Record<"tencent" | "aliyun", CloudProviderUsage>;
};

export type FilestoreStorageConfig = {
  enabled: boolean;
  minSizeMb: number;
  minSizeBytes: number;
  remoteReady: boolean;
  remoteConfigured: boolean;
  mediaStorageProvider: "local" | "onedrive-cn";
  imageProvider: "local" | "onedrive-cn";
  videoProvider: "local" | "onedrive-cn";
  remotePrefixes: string[];
  fileCollectPrefix: string;
  oneDriveChinaSiteName: string;
  oneDriveChinaDriveName: string;
  oneDriveChinaRootPath: string;
  oneDriveChinaAuthorizedAt: string;
  oneDriveChinaLastError: string;
};

export type OneDriveChinaDriveOption = {
  id: string;
  name: string;
  webUrl: string;
  driveType: string;
};

export type MediaStorageAdminFileEntry = {
  relativePath: string;
  url: string;
  mediaKind: "image" | "video" | "unknown";
  configuredBackend: MediaStorageBackend;
  inRemotePrefix: boolean;
  localExists: boolean;
  cacheExists: boolean;
  remoteExists: boolean;
  localSizeBytes: number | null;
  cacheSizeBytes: number | null;
  remoteSizeBytes: number | null;
  localUpdatedAt: string;
  cacheUpdatedAt: string;
  remoteUpdatedAt: string;
  oneDriveExists: boolean;
  oneDriveSizeBytes: number | null;
  oneDriveUpdatedAt: string;
  cosExists: boolean;
  cosSizeBytes: number | null;
  cosUpdatedAt: string;
  ossExists: boolean;
  ossSizeBytes: number | null;
  ossUpdatedAt: string;
};

export type MediaStorageAdminInventory = {
  generatedAt: string;
  mediaStorageProvider: MediaStorageBackend | "mixed";
  mediaStorageImageProvider: MediaStorageBackend;
  mediaStorageVideoProvider: MediaStorageBackend;
  remotePrefixes: string[];
  remoteConfigured: boolean;
  remoteReachable: boolean;
  remoteError: string;
  oneDriveConfigured: boolean;
  oneDriveReachable: boolean;
  oneDriveError: string;
  cosConfigured: boolean;
  cosReachable: boolean;
  cosError: string;
  ossConfigured: boolean;
  ossReachable: boolean;
  ossError: string;
  summary: {
    total: number;
    localCount: number;
    cacheCount: number;
    remoteCount: number;
    oneDriveCount: number;
    cosCount: number;
    ossCount: number;
    legacyAvatarCount: number;
    eligibleMigrationCount: number;
    syncedCount: number;
    migratedCount: number;
    outOfScopeLocalCount: number;
  };
  list: MediaStorageAdminFileEntry[];
};

export type MediaStorageMigrationResult = {
  startedAt: string;
  finishedAt: string;
  mediaStorageProvider: MediaStorageBackend | "mixed";
  mediaStorageImageProvider: MediaStorageBackend;
  mediaStorageVideoProvider: MediaStorageBackend;
  remotePrefixes: string[];
  eligible: number;
  processed: number;
  remaining: number;
  batchLimit: number;
  migrated: number;
  failed: number;
  list: Array<{
    relativePath: string;
    status: "migrated" | "failed";
    message: string;
  }>;
  avatarMigration?: {
    eligible: number;
    processed: number;
    remaining: number;
    migrated: number;
    failed: number;
  };
};

export type MediaStorageCleanupResult = {
  startedAt: string;
  finishedAt: string;
  mediaStorageProvider: MediaStorageBackend | "mixed";
  mediaStorageImageProvider: MediaStorageBackend;
  mediaStorageVideoProvider: MediaStorageBackend;
  remotePrefixes: string[];
  eligible: number;
  removed: number;
  failed: number;
  list: Array<{
    relativePath: string;
    status: "removed" | "failed";
    message: string;
  }>;
};

export type SitePromptDefaults = Pick<
  SiteConfig,
  | "qqGroupAdReviewSystemPrompt"
  | "qqGroupAdReviewUserPrompt"
  | "imageReviewSystemPrompt"
  | "imageReviewUserPrompt"
  | "videoReviewSystemPrompt"
  | "videoReviewUserPrompt"
  | "aiTopicReviewSystemPrompt"
  | "aiTopicReviewUserPrompt"
  | "aiReplyReviewSystemPrompt"
  | "aiReplyReviewUserPrompt"
  | "aiEditSimilaritySystemPrompt"
  | "aiEditSimilarityUserPrompt"
>;

export interface AiCostConfig {
  prices: Array<{ match: string; input: number; cached: number; output: number }>;
  imageYuan: number;
  webSearchYuan: number;
  freeDailyYuan: number;
  hardDailyYuan: number;
  tokensPerQuota: number;
  maxUnitsPerQuestion: number;
}

export interface AgentTaskAdminRelay {
  name: string;
  baseUrl: string;
  /** 用户去注册的链接：填自己的邀请链接。 */
  signupUrl: string;
  keyUrl: string;
  topupUrl: string;
  defaultModel: string;
  models: string[];
  restrictModels: boolean;
}

export interface AgentTaskAdminConfig {
  audience: "off" | "admin" | "all";
  relay: AgentTaskAdminRelay;
  platformForAdmins: boolean;
  serviceId: string;
  model: string;
  /** 0 表示“不设上限”这个选项。 */
  tokenLimitChoices: number[];
  maxSteps: number;
  maxMinutes: number;
  maxConcurrent: number;
  dailyTasksPerUser: number;
  maxSchedulesPerUser: number;
}

export interface AgentTaskAdminSetup {
  relay: AgentTaskAdminRelay;
  platform: { ready: boolean; model: string; serviceName: string };
  savedKeys: number;
  activeSchedules: number;
}

export interface AgentTaskAdminRow {
  id: string;
  user: { id: number; nickname: string };
  title: string;
  status: string;
  pauseReason: string;
  keySource: "own" | "platform";
  model: string;
  tokenLimit: number;
  usedTokens: number;
  /** 只有站内线路的任务有：上游账单口径。 */
  costYuan: number;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  modelCalls: number;
  stepCount: number;
  usesNode: boolean;
  scheduled: boolean;
  createdAt: string;
  finishedAt: string | null;
}

export interface AgentTaskAdminOverview {
  config: AgentTaskAdminConfig;
  setup: AgentTaskAdminSetup;
  tasks: AgentTaskAdminRow[];
  services: Array<{ id: string; name: string; disabled: boolean }>;
  assistantModel: string;
}

export interface AiCostOverview {
  config: AiCostConfig;
  rows: Array<{ dateKey: string; scene: string; model: string; paid: boolean; calls: number; inputTokens: number; cachedTokens: number; outputTokens: number; costMicros: number }>;
  state: { freePaused: boolean; stopped: boolean; freeYuan: number; totalYuan: number };
  today: string;
  days: number;
  paidYuan: number;
  pointsSpent: number;
  pointsPerYuan: number;
}

export type AiReviewLogRow = {
  inputTokens?: number | null;
  outputTokens?: number | null;
  costMicros?: number | null;
  id: number;
  kind: string;
  targetId?: number | null;
  targetLabel?: string | null;
  targetUrl?: string | null;
  provider: string;
  model: string;
  endpoint?: string | null;
  status: string;
  requestSummary: string;
  responseSummary: string;
  errorMessage?: string | null;
  createdById?: number | null;
  startedAt: string;
  finishedAt?: string | null;
  durationMs?: number | null;
  pointCost: number;
  createdBy?: { id: number; nickname: string; username?: string } | null;
};

export type AiUsageLogPage = {
  page: number;
  size: number;
  total: number;
  list: AiReviewLogRow[];
  summary: {
    success: number;
    error: number;
    cancelled: number;
    started: number;
    averageDurationMs: number;
    pointCost: number;
  };
};

export type ForumImageSweepResult = {
  reviewEnabled: boolean;
  scannedTopics: number;
  scannedReplies: number;
  imageReferences: number;
  uniqueImageUrls: number;
  createdAssets: number;
  requeuedAssets: number;
  alreadyTracked: number;
  skippedAssets: number;
  pendingAfterScan: number;
  moderationTriggered: boolean;
};

export type ForumVideoSweepResult = {
  reviewEnabled: boolean;
  scannedTopics: number;
  scannedReplies: number;
  videoReferences: number;
  uniqueVideoUrls: number;
  createdAssets: number;
  requeuedAssets: number;
  alreadyTracked: number;
  skippedAssets: number;
  pendingAfterScan: number;
  moderationTriggered: boolean;
};

export type ReviewTargetKind = "topic" | "reply";

export type ForumImageReviewAsset = {
  id: number;
  url: string;
  status: string;
  reason?: string | null;
  detail?: string | null;
  reviewModel?: string | null;
  reviewEndpoint?: string | null;
  reviewedAt?: string | null;
  lastError?: string | null;
  manualReviewedAt?: string | null;
  manualReviewNote?: string | null;
  manualReviewedBy?: { id: number; nickname: string; username?: string } | null;
};

export type ForumVideoReviewAsset = {
  id: number;
  url: string;
  status: string;
  reason?: string | null;
  detail?: string | null;
  reviewModel?: string | null;
  reviewEndpoint?: string | null;
  reviewedAt?: string | null;
  lastError?: string | null;
  durationMs?: number | null;
  width?: number | null;
  height?: number | null;
  hasAudio?: boolean;
  transcriptStatus?: string | null;
  manualReviewedAt?: string | null;
  manualReviewNote?: string | null;
  manualReviewedBy?: { id: number; nickname: string; username?: string } | null;
};

export type ForumVideoQueueRow = {
  id: number;
  url: string;
  status: string;
  reason?: string | null;
  detail?: string | null;
  reviewedAt?: string | null;
  lastError?: string | null;
  durationMs?: number | null;
  width?: number | null;
  height?: number | null;
  hasAudio?: boolean;
  transcriptStatus?: string | null;
  createdAt: string;
  targetKind: "topic" | "reply" | "unknown";
  targetId?: number | null;
  targetLabel: string;
  targetUrl: string;
};

export type AdminOverview = {
  users: number;
  banned: number;
  todayLogins: number;
  topics: number;
  todayTopics: number;
  hiddenTopics: number;
  replies: number;
  iosClients: number;
  iosNativeClients: number;
  iosPwaClients: number;
  iosUnclassifiedClients: number;
  androidClients: number;
  harmonyClients: number;
  desktopClients: number;
  todayDesktopLogins: number;
  todayIosNativeLogins: number;
  todayIosPwaLogins: number;
  feeds: number;
  boards: number;
  dailyActiveSeries: Array<{
    date: string;
    count: number;
  }>;
};

export type DatabaseBackupStatus = {
  supported: boolean;
  provider: "postgresql" | "unsupported";
  backupMethod: "pg-dump" | null;
  restoreSupported: boolean;
  restoreMethod: "pg-restore" | null;
  exists: boolean;
  maintenanceActive: boolean;
  maintenanceMessage: string;
  databasePathLabel: string | null;
  sizeBytes: number | null;
  updatedAt: string | null;
  downloadFileName: string | null;
  reason: string | null;
  restoreReason: string | null;
  maxRestoreUploadBytes: number | null;
  restoreUploadAccept: string;
};

export type DatabaseRestoreResult = {
  restoredAt: string;
  durationMs: number;
  fileName: string;
  fileSizeBytes: number;
  provider: "postgresql";
};

export type EpayConfig = {
  id: number;
  enabled: boolean;
  gatewayUrl: string;
  submitUrl: string;
  pid: string;
  hasMerchantKey: boolean;
  merchantKeyMasked: string;
  signType: "MD5";
  defaultType: "alipay" | "wxpay" | "qqpay" | "bank" | "jdpay";
  enabledTypes: Array<"alipay" | "wxpay" | "qqpay" | "bank" | "jdpay">;
  notifyUrl: string;
  returnUrl: string;
  siteOrigin: string;
  createdAt: string;
  updatedAt: string;
};

export type EpayPreview = {
  submitUrl: string;
  method: "POST";
  params: Record<string, string>;
};

export type SponsorConfig = {
  title: string;
  description: string;
  presetAmounts: number[];
  minAmount: string;
  maxAmount: string;
  wallEnabled: boolean;
  allowMessage: boolean;
  assistantPointsPerYuan: number;
  categories: Array<{
    id: string;
    title: string;
    description: string;
    goalAmount: string | null;
    deadline: string | null;
    enabled: boolean;
    featured: boolean;
  }>;
};

export type QqBotConfig = {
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
  createdAt: string;
  updatedAt: string;
};

export type QqBotGroup = {
  id: number;
  groupId: string;
  name?: string | null;
  enabled: boolean;
  allowPosting: boolean;
  defaultBoardSlug?: string | null;
  notificationEnabled: boolean;
  notifyCategories: Array<"system" | "school-feed">;
  notifyAudiences: Array<"public" | "staff">;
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
  createdAt: string;
  updatedAt: string;
};

export type JwxtAgentConnection = {
  configured: boolean;
  online: boolean;
  ready: boolean;
  inFlight: number;
  maxConcurrent: number;
  connectedAt: number | null;
  lastPongAt: number | null;
  jwxtEnabled: boolean;
  crawlEnabled: boolean;
  /** 节点握手时上报的构建提交；旧版本或开发环境为空。 */
  buildCommit?: string;
  platform?: string;
  /** 节点认得的后加动作；经旧版网关转发时没有这一项。 */
  features?: string[];
};

export type JwxtAgentUpdateView = {
  status: "none" | "pending" | "succeeded" | "current" | "unchanged" | "failed" | "timeout";
  requestedAt?: number;
  finishedAt?: number;
  fromCommit?: string;
  toCommit?: string;
  step?: "queued" | "preparing" | "switching" | "restarting" | "reconnected";
  message?: string;
  rolledBack?: boolean;
};

export type WechatServiceConfig = {
  id: number;
  enabled: boolean;
  accountName: string;
  wechatId: string;
  appId: string;
  hasAppSecret: boolean;
  appSecretMasked: string;
  token: string;
  encodingAesKey: string;
  messageMode: "plaintext" | "compatible" | "safe";
  notificationEnabled: boolean;
  assistantEnabled: boolean;
  notifyCategories: string[];
  notificationTemplateId: string;
  workOrderTemplateId: string;
  paymentSuccessTemplateId: string;
  templateTitleField: string;
  templateContentField: string;
  templateTimeField: string;
  templateRemarkField: string;
  subscriptionEnabled: boolean;
  subscriptionTemplateId: string;
  subscriptionTitleField: string;
  subscriptionContentField: string;
  subscriptionTimeField: string;
  subscriptionRemarkField: string;
  callbackUrl: string;
  oauthCallbackUrl: string;
  oauthDomain: string;
  createdAt: string;
  updatedAt: string;
};

export type TopNavigationAdminPayload = {
  items: TopNavigationItem[];
  defaults: TopNavigationItem[];
};

export type JwxtAgentAdminItem = {
  id: string;
  name: string;
  enabled: boolean;
  jwxtEnabled: boolean;
  crawlEnabled: boolean;
  weight: number;
  maxConcurrent: number;
  tokenConfigured: boolean;
  replicaIdentityPinned: boolean;
  replicaKeyFingerprint: string;
  connection: JwxtAgentConnection;
  update?: JwxtAgentUpdateView;
  pool: null | {
    id: string;
    name: string;
    kind: "local" | "agent";
    weight: number;
    inFlight: number;
    cooldownRemainingMs: number;
    consecutiveFailures: number;
  };
  loginPool: JwxtLoginPoolNode | null;
};

export type JwxtLoginPoolNode = {
  id: string;
  name: string;
  kind: "local" | "remote" | "agent";
  enabled: boolean;
  weight: number;
  inFlight: number;
  available: boolean;
  consecutiveFailures: number;
  lastError: string;
};

export type JwxtAgentsAdminConfig = {
  source: "environment" | "database";
  agentPath: string;
  /** 主站自己的构建提交，用来对照各节点。 */
  serverCommit?: string;
  knownFeatures?: string[];
  localJwxtEnabled: boolean;
  localJwxtWeight: number;
  crawlAgentId: string;
  local: unknown | null;
  localLoginPool: JwxtLoginPoolNode | null;
  loginPool: {
    dedicated: boolean;
    queryTransport: "local" | "remote" | "agent";
  };
  agents: JwxtAgentAdminItem[];
};

export type ForumAdAdmin = {
  id: number;
  title: string;
  description: string | null;
  imageUrl: string | null;
  linkUrl: string;
  buttonText: string | null;
  placement: ForumAdPlacement;
  placements: ForumAdPlacement[];
  sortOrder: number;
  enabled: boolean;
  vipExempt: boolean;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
  updatedAt: string;
  metrics: {
    all: ForumAdMetricCounter;
    last7Days: ForumAdMetricCounter;
    last30Days: ForumAdMetricCounter;
    mobile: ForumAdMetricCounter;
    desktop: ForumAdMetricCounter;
    daily: Array<{ day: string; impressions: number; clicks: number; ctr: number }>;
  };
};

export type ForumReportAdminRow = {
  id: number;
  reporterId: number;
  targetAuthorId?: number | null;
  targetType: "topic" | "reply" | "direct_message" | "user";
  targetId: number;
  targetLabel: string;
  targetUrl?: string | null;
  contentSnapshot: string;
  reason: string;
  reasonLabel: string;
  detail: string;
  status: "pending" | "resolved" | "rejected";
  targetReportCount: number;
  activeTargetReportCount: number;
  reporterReportCount: number;
  reporterRejectedCount: number;
  handledNote: string;
  handledAt?: string | null;
  createdAt: string;
  updatedAt: string;
  reporter: { id: number; username: string; nickname: string; avatar?: string | null; role: string };
  targetAuthor?: { id: number; username: string; nickname: string; avatar?: string | null; role: string } | null;
  handledBy?: { id: number; username: string; nickname: string; avatar?: string | null; role: string } | null;
};

export type ForumReportAdminPage = {
  page: number;
  size: number;
  total: number;
  counts: Record<string, number>;
  list: ForumReportAdminRow[];
};

export type ForumAdMetricCounter = {
  impressions: number;
  clicks: number;
  ctr: number;
};

export type VipGiftCodeAdmin = {
  id: number;
  codePreview: string;
  maxUses: number;
  usedCount: number;
  enabled: boolean;
  note: string | null;
  createdAt: string;
  updatedAt: string;
};

export type JwxtAgentsAdminPatch = {
  localJwxtEnabled: boolean;
  localJwxtWeight: number;
  crawlAgentId: string;
  agents: Array<{
    id: string;
    name: string;
    token?: string;
    enabled: boolean;
    jwxtEnabled: boolean;
    crawlEnabled: boolean;
    weight: number;
    maxConcurrent: number;
  }>;
};

export type JwxtAgentUpdateResult = {
  accepted: true;
  alreadyScheduled: boolean;
  requestedAt: string;
  update?: JwxtAgentUpdateView;
};

export type JwxtAgentUpdateStatus = {
  connection: JwxtAgentConnection;
  update: JwxtAgentUpdateView;
};

export type AdminDeploymentStatus = {
  available: boolean;
  unavailableReason: string;
  phase: "idle" | "running" | "success" | "failed";
  id: string;
  requestedAt: string;
  startedAt: string;
  finishedAt: string | null;
  operatorId: number | null;
  pid: number | null;
  exitCode: number | null;
  currentCommit: string;
  successfulDeployCommit: string;
  branch: string;
  deployedCommit: string;
  message: string;
  logs: string[];
};

export type ScheduleTermConfig = {
  semester: string;
  semesterStartMonday: string;
  weekCount: number;
  periods: Array<{ id: number; name: string; start: string; end: string }>;
  adjustments: Array<{ date: string; kind: "off" | "swap"; source?: string; note?: string }>;
  timezone: string;
  note: string;
  version: number;
  updatedAt?: string;
};

export type LearningAnswerBankType = "single" | "multiple" | "judgement" | "blank";
export type LearningAnswerBankSource = "ai" | "appeal" | "admin";
export type LearningAnswerAppealVerdict = "pending" | "claim-correct" | "both-wrong" | "original-correct" | "inconclusive";

export interface LearningAnswerBankOverview {
  entries: number;
  missingText: number;
  bySource: Partial<Record<LearningAnswerBankSource, number>>;
  hits: number;
  appeals: Partial<Record<LearningAnswerAppealVerdict, number>>;
  refundedPoints: number;
}

export interface LearningAnswerBankEntry {
  id: number;
  questionType: LearningAnswerBankType;
  questionText: string;
  imageCount: number;
  answer: string;
  explanation: string;
  source: LearningAnswerBankSource;
  hitCount: number;
  appealCount: number;
  lastHitAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LearningAnswerBankPage {
  total: number;
  page: number;
  size: number;
  items: LearningAnswerBankEntry[];
}

export type LearningAnswerBankParams = {
  q?: string;
  type?: LearningAnswerBankType | "";
  source?: LearningAnswerBankSource | "";
  appealed?: "" | "yes";
  page?: number;
  size?: number;
};

export interface LearningAnswerAppealRecord {
  id: number;
  userId: number;
  originalAnswer: string;
  claimedAnswer: string;
  verdict: LearningAnswerAppealVerdict;
  judgedAnswer: string;
  refundPoints: number;
  createdAt: string;
  user: { id: number; username: string; nickname: string } | null;
}

/** 最近 24 小时教务接口错误分类（server/src/services/jwxtErrors.ts）。 */
export interface JwxtErrorStats {
  windowHours: number;
  requests: number;
  errors: number;
  kinds: Array<{
    status: number;
    code: number;
    message: string;
    count: number;
    lastAt: string;
    paths: Array<{ path: string; count: number }>;
  }>;
  /** 授权失效后有没有恢复；旧服务端没有。 */
  recovery?: {
    windowMinutes: number;
    people: number;
    episodes: number;
    recovered: number;
    unrecovered: number;
    pending: number;
    loginAttempts: number;
    unrecoveredReasons: { noAttempt: number; captcha: number; mfa: number; failed: number; error: number };
    recoveryDelays: { under10s: number; under1m: number; under5m: number; under15m: number };
  };
}

export type SchoolModuleIsolation = "school" | "global" | "pending";

export interface AdminSchoolModuleState {
  key: string;
  label: string;
  isolation: SchoolModuleIsolation;
  available: boolean;
  defaultEnabled: boolean;
  override: boolean | null;
  enabled: boolean;
}

export interface AdminSchool {
  id: string;
  name: string;
  shortName: string;
  brandName: string;
  tagline: string;
  enabled: boolean;
  academicSystem: string | null;
  ssoLogin: boolean;
  /** 默认学校不能关闭。 */
  isDefault?: boolean;
  modules: AdminSchoolModuleState[];
}

export interface AdminSchoolList {
  /** 平台管理员管所有学校、能新建学校；其他学校的管理员只看到本校。 */
  platformAdmin: boolean;
  schools: AdminSchool[];
}

export type AdminSchoolInput = Partial<Pick<AdminSchool, "id" | "name" | "shortName" | "brandName" | "tagline" | "enabled">>;

export interface HarmonyLiveViewTester {
  id: number;
  username: string;
  nickname: string;
}

export interface HarmonyLiveViewSettings {
  mode: "off" | "admin" | "on";
  testers: HarmonyLiveViewTester[];
  keyPath: string;
  testMessage: boolean;
  configured: boolean;
  devices: number;
  lastError: string | null;
  lastErrorAt: string | null;
}

export const adminApi = {
  aiCost: () => request.get<AiCostOverview>("/admin/ai-cost", undefined, { cacheTtlMs: 0 }),
  saveAiCost: (config: AiCostConfig) => request.put<AiCostConfig>("/admin/ai-cost", config),
  aiAgentTasks: () => request.get<AgentTaskAdminOverview>("/admin/ai-agent-tasks", undefined, { cacheTtlMs: 0 }),
  saveAiAgentTaskConfig: (config: AgentTaskAdminConfig) =>
    request.put<{ config: AgentTaskAdminConfig; setup: AgentTaskAdminSetup }>("/admin/ai-agent-tasks/config", config),
  harmonyLiveView: (options?: RequestOptions) => request.get<HarmonyLiveViewSettings>("/admin/harmony-live-view", undefined, options),
  updateHarmonyLiveView: (payload: Pick<HarmonyLiveViewSettings, "mode" | "keyPath" | "testMessage"> & { testers: string[] }) =>
    request.patch<Partial<HarmonyLiveViewSettings>>("/admin/harmony-live-view", payload),
  apnsConfig: (options?: RequestOptions) => request.get<ApnsConfig>("/admin/apns-config", undefined, options),
  updateApnsConfig: (payload: Pick<ApnsConfig, "keyPath" | "keyID" | "teamID" | "bundleID" | "tickSeconds">) =>
    request.patch<ApnsConfig>("/admin/apns-config", payload, { timeout: 75000 }),
  ensureApnsChannels: () => request.post<ApnsConfig>("/admin/apns-config/channels", {}, { timeout: 75000 }),

  // 概览
  overview: (options?: RequestOptions) => request.get<AdminOverview>("/admin/overview", undefined, options),
  deploymentStatus: (options?: RequestOptions) =>
    request.get<AdminDeploymentStatus>("/admin/deployment", undefined, { cacheTtlMs: 0, ...options }),
  startDeploymentUpdate: () =>
    request.post<AdminDeploymentStatus>(
      "/admin/deployment/update",
      { confirmation: "UPDATE_AND_DEPLOY", allowSchemaExpand: true },
      { preserveResponseCache: true },
    ),
  jwxtAgents: (options?: RequestOptions) =>
    request.get<JwxtAgentsAdminConfig>("/admin/jwxt-agents", undefined, options),
  jwxtErrors: (options?: RequestOptions) =>
    request.get<JwxtErrorStats>("/admin/jwxt-errors", undefined, options),
  updateJwxtAgents: (payload: JwxtAgentsAdminPatch) =>
    request.patch<JwxtAgentsAdminConfig>("/admin/jwxt-agents", payload),
  generateJwxtAgentToken: () =>
    request.post<{ token: string }>("/admin/jwxt-agents/generate-token", {}),
  resetJwxtAgentIdentity: (agentId: string) =>
    request.post<JwxtAgentsAdminConfig>(`/admin/jwxt-agents/${encodeURIComponent(agentId)}/reset-identity`, {}),
  updateJwxtAgent: (agentId: string) =>
    request.post<JwxtAgentUpdateResult>(`/admin/jwxt-agents/${encodeURIComponent(agentId)}/update`, {}),
  jwxtAgentUpdateStatus: (agentId: string, options?: RequestOptions) =>
    request.get<JwxtAgentUpdateStatus>(`/admin/jwxt-agents/${encodeURIComponent(agentId)}/update-status`, undefined, options),
  previewScheduleHolidays: (academicYear: number) =>
    request.post<{ startDate: string; endDate: string; sources: string[]; warnings: string[]; adjustments: ScheduleTermConfig['adjustments'] }>('/admin/schedule-terms/holiday-preview', { academicYear }, { timeout: 30000 }),
  scheduleTerms: (options?: RequestOptions) =>
    request.get<ScheduleTermConfig[]>('/admin/schedule-terms', undefined, options),
  schedulePeriods: (options?: RequestOptions) =>
    request.get<ScheduleTermConfig['periods']>('/admin/schedule-periods', undefined, options),
  saveSchedulePeriods: (periods: ScheduleTermConfig['periods']) =>
    request.put<ScheduleTermConfig['periods']>('/admin/schedule-periods', { periods }),
  saveScheduleTerm: (semester: string, payload: Omit<ScheduleTermConfig, 'semester' | 'version' | 'updatedAt'>) =>
    request.put<ScheduleTermConfig>(`/admin/schedule-terms/${encodeURIComponent(semester)}`, payload),
  schools: (options?: RequestOptions) =>
    request.get<AdminSchoolList>('/admin/schools', undefined, options),
  createSchool: (input: AdminSchoolInput) =>
    request.post<AdminSchool>('/admin/schools', input),
  updateSchool: (schoolId: string, input: Omit<AdminSchoolInput, "id">) =>
    request.patch<AdminSchool>(`/admin/schools/${encodeURIComponent(schoolId)}`, input),
  saveSchoolModules: (schoolId: string, modules: Record<string, boolean>) =>
    request.put<AdminSchoolModuleState[]>(`/admin/schools/${encodeURIComponent(schoolId)}/modules`, { modules }),
  // 数据库备份
  databaseStatus: (options?: RequestOptions) => request.get<DatabaseBackupStatus>("/admin/database/status", undefined, options),
  downloadDatabaseBackup: () =>
    request.get<Blob>("/admin/database/backup", undefined, {
      responseType: "blob",
      timeout: 120000,
      suppressErrorMessage: true,
    }),
  restoreDatabaseBackup: (formData: FormData, options?: RequestOptions) =>
    request.post<DatabaseRestoreResult>("/admin/database/restore", formData, options),
  // 用户
  users: (
    params: {
      q?: string;
      role?: string;
      status?: string;
      loginClient?: string;
      usedClient?: string;
      usedIosClient?: string;
      usedAndroidClient?: string;
      usedHarmonyClient?: string;
      usedDesktopClient?: string;
      loginFrom?: string;
      loginTo?: string;
      sort?: string;
      page?: number;
      size?: number;
    },
    options?: RequestOptions,
  ) =>
    request.get<{ page: number; size: number; total: number; list: any[] }>("/admin/users", params, options),
  updateUser: (id: number, patch: {
    status?: string;
    role?: string;
    voiceHubRole?: "admin" | "super_admin" | null;
    lostFoundRole?: "admin" | "super_admin" | null;
    nickname?: string;
    aiReviewWhitelisted?: boolean;
    mutedUntil?: string | null;
    anonymousCredits?: number;
    anonymousCreditsFrozen?: boolean;
    isVip?: boolean;
  }) =>
    request.patch<any>(`/admin/users/${id}`, patch),
  updateUserModuleRoles: (id: number, patch: {
    voiceHubRole?: "admin" | "super_admin" | null;
    lostFoundRole?: "admin" | "super_admin" | null;
  }) => request.patch<any>(`/admin/users/${id}/module-roles`, patch),
  createUser: (data: {
    username: string; password: string; nickname: string;
    role?: string;
    voiceHubRole?: "admin" | "super_admin" | null;
    lostFoundRole?: "admin" | "super_admin" | null;
    college?: string; enrollYear?: number;
    schoolId?: string;
  }) => request.post<any>("/admin/users", data),
  resetUserPassword: (id: number, newPassword: string) =>
    request.patch<{ ok: true }>(`/admin/users/${id}/password`, { newPassword }),
  deleteUser: (id: number) =>
    request.delete<{ deletedUserId: number; deletedTopics: number; deletedReplies: number }>(`/admin/users/${id}`),
  // 站点功能开关
  siteConfig: (options?: RequestOptions) => request.get<SiteConfig>("/admin/site-config", undefined, options),
  aiModels: (payload?: { provider?: string; apiUrl?: string; apiKey?: string }) =>
    request.post<AiModelCatalog>("/admin/ai-models", payload ?? {}),
  aiRouting: (options?: RequestOptions) => request.get<AiRoutingOverview>("/admin/ai-routing", undefined, options),
  saveAiRouting: (payload: AiRoutingUpdate) => request.put<AiRoutingOverview>("/admin/ai-routing", payload),
  setAiServiceEnabled: (serviceId: string, enabled: boolean) =>
    request.post<AiRoutingOverview>(`/admin/ai-routing/services/${encodeURIComponent(serviceId)}/enabled`, { enabled }),
  probeAiServices: (services: Array<Pick<AiServiceConfig, "id" | "provider" | "apiUrl" | "apiKey">>, options?: RequestOptions) =>
    request.post<AiServiceProbe[]>("/admin/ai-routing/probe", { services }, options),
  testAiRoutes: (routes: Array<{ key: string; provider: string; apiUrl: string; apiKey: string; model: string }>, options?: RequestOptions) =>
    request.post<AiRouteTest[]>("/admin/ai-routing/test", { routes }, options),
  topNavigation: (options?: RequestOptions) => request.get<TopNavigationAdminPayload>("/admin/top-navigation", undefined, options),
  updateTopNavigation: (items: TopNavigationItem[]) => request.patch<TopNavigationAdminPayload>("/admin/top-navigation", { items }),
  resetTopNavigation: () => request.post<TopNavigationAdminPayload>("/admin/top-navigation/reset", {}),
  sitePromptDefaults: (options?: RequestOptions) => request.get<SitePromptDefaults>("/admin/site-config/prompt-defaults", undefined, options),
  filestoreStorageConfig: (options?: RequestOptions) => request.get<FilestoreStorageConfig>("/admin/filestore-settings", undefined, options),
  updateFilestoreStorageConfig: (patch: { enabled?: boolean; minSizeMb?: number }) =>
    request.patch<FilestoreStorageConfig>("/admin/filestore-settings", patch),
  mediaStorageConfig: (options?: RequestOptions) => request.get<MediaStorageConfig>("/admin/media-storage", undefined, options),
  webStaticStatus: (options?: RequestOptions) =>
    request.get<WebStaticSwitchStatus>("/admin/media-storage/web-static", undefined, { timeout: 120000, ...options }),
  switchWebStaticProvider: (provider: WebStaticProvider) =>
    request.post<WebStaticSwitchStatus>("/admin/media-storage/web-static/switch", { provider }, { timeout: 120000 }),
  iosClientStats: (range: IosClientStatsRange, options?: RequestOptions) =>
    request.get<IosClientStats>("/admin/ios-clients", { range }, { cacheTtlMs: 0, ...options }),
  iosClientDiagnostic: (id: string) =>
    request.get<IosClientDiagnosticDetail>(`/admin/ios-clients/diagnostics/${encodeURIComponent(id)}`, undefined, { cacheTtlMs: 0 }),
  androidClientStats: (range: IosClientStatsRange, options?: RequestOptions) =>
    request.get<AndroidClientStats>("/admin/android-clients", { range }, { cacheTtlMs: 0, ...options }),
  harmonyClientStats: (range: IosClientStatsRange, options?: RequestOptions) =>
    request.get<HarmonyClientStats>("/admin/harmony-clients", { range }, { cacheTtlMs: 0, ...options }),
  androidClientDiagnostic: (id: string) =>
    request.get<AndroidClientDiagnosticDetail>(`/admin/android-clients/diagnostics/${encodeURIComponent(id)}`, undefined, { cacheTtlMs: 0 }),
  desktopInstallReports: (range: IosClientStatsRange, options?: RequestOptions) =>
    request.get<DesktopInstallReports>("/admin/desktop-install-reports", { range }, { cacheTtlMs: 0, ...options }),
  cloudUsage: (range: CloudUsageRange, refresh = false, options?: RequestOptions) =>
    request.get<CloudUsageSummary>("/admin/cloud-usage", { range, refresh: refresh ? "1" : "0" }, { timeout: 120000, cacheTtlMs: 0, ...options }),
  updateMediaStorageConfig: (patch: {
    mediaStorageProvider?: MediaStorageBackend;
    mediaStorageImageProvider?: MediaStorageBackend;
    mediaStorageVideoProvider?: MediaStorageBackend;
    mediaStorageRemotePrefixes?: string[] | string;
    oneDriveChinaClientId?: string;
    oneDriveChinaClientSecret?: string;
    clearOneDriveChinaClientSecret?: boolean;
    oneDriveChinaSharepointUrl?: string;
    oneDriveChinaRootPath?: string;
    tencentCosSecretId?: string;
    tencentCosSecretKey?: string;
    clearTencentCosSecretKey?: boolean;
    tencentCosBucket?: string;
    tencentCosRegion?: string;
    tencentCosRootPath?: string;
    tencentCosPublicBaseUrl?: string;
    aliyunOssAccessKeyId?: string;
    aliyunOssAccessKeySecret?: string;
    clearAliyunOssAccessKeySecret?: boolean;
    aliyunOssBucket?: string;
    aliyunOssRegion?: string;
    aliyunOssRootPath?: string;
    aliyunOssPublicBaseUrl?: string;
  }) => request.patch<MediaStorageConfig>("/admin/media-storage", patch),
  validateTencentCos: () =>
    request.post<{
      ok: true;
      message: string;
      bucket: string;
      region: string;
      rootPath: string;
      endpoint: string;
    }>("/admin/media-storage/cos/validate", {}),
  validateAliyunOss: () =>
    request.post<{
      ok: true;
      message: string;
      bucket: string;
      region: string;
      rootPath: string;
      endpoint: string;
    }>("/admin/media-storage/oss/validate", {}),
  beginOneDriveChinaAuth: () =>
    request.post<{ callbackUrl: string; authorizeUrl: string }>("/admin/media-storage/onedrive-cn/authorize", {}),
  validateOneDriveChinaClient: () =>
    request.post<{ ok: true; message: string; detail?: string }>("/admin/media-storage/onedrive-cn/validate-client", {}),
  oneDriveChinaDrives: (options?: RequestOptions) =>
    request.get<{
      siteId: string;
      siteName: string;
      sharepointUrl: string;
      sharepointHost: string;
      sharepointPath: string;
      selectedDriveId: string;
      selectedDriveName: string;
      list: OneDriveChinaDriveOption[];
    }>("/admin/media-storage/onedrive-cn/drives", undefined, options),
  saveOneDriveChinaDrive: (driveId: string) =>
    request.patch<{ driveId: string; driveName: string }>("/admin/media-storage/onedrive-cn/drive", { driveId }),
  clearOneDriveChinaAuthorization: () =>
    request.delete<{ ok: true }>("/admin/media-storage/onedrive-cn/authorization"),
  mediaStorageFiles: (options?: RequestOptions) =>
    request.get<MediaStorageAdminInventory>("/admin/media-storage/files", undefined, { timeout: 120000, ...options }),
  migrateMediaStorageFiles: (payload?: { limit?: number; excludePaths?: string[] }) =>
    request.post<MediaStorageMigrationResult>("/admin/media-storage/migrate", payload ?? {}, { timeout: 10 * 60 * 1000 }),
  cleanupMediaStorageLocalFiles: () =>
    request.post<MediaStorageCleanupResult>("/admin/media-storage/cleanup-local", {}, { timeout: 10 * 60 * 1000 }),
  updateSiteConfig: (patch: {
    siteOrigin?: string;
    siteFilingNumber?: string;
    assistantModel?: string;
    learningAssistantModel?: string;
    learningAssistantTiers?: SiteConfig["learningAssistantTiers"];
    learningAssistantAccessMode?: "guest-unlimited" | "account-quota";
    learningPlatforms?: LearningPlatformAvailability;
    aiServices?: AiServiceConfig[];
    aiServiceFallbacks?: AiServiceFallbackMap;
    assistantServiceId?: string;
    learningAssistantServiceId?: string;
    smartPostServiceId?: string;
    songReviewEnabled?: boolean;
    songReviewServiceId?: string;
    songReviewModel?: string;
    songReviewFallbackModels?: string;
    songReviewRules?: string;
    smartPostEnabled?: boolean;
    smartPostModel?: string;
    smartPostFallbackModels?: string;
    smartPostTokensPerQuota?: number;
    forumAiAnswerEnabled?: boolean;
    forumAiAnswerMinConfidence?: number;
    aiReviewServiceId?: string;
    aiReviewEnabled?: boolean;
    aiReviewProvider?: string;
    aiReviewApiUrl?: string;
    aiReviewModel?: string;
    aiReviewFallbackModels?: string;
    aiReviewApiKey?: string;
    qqGroupAdReviewServiceId?: string;
    qqGroupAdReviewEnabled?: boolean;
    qqGroupAdReviewProvider?: string;
    qqGroupAdReviewApiUrl?: string;
    qqGroupAdReviewModel?: string;
    qqGroupAdReviewFallbackModels?: string;
    qqGroupAdReviewApiKey?: string;
    qqGroupAdReviewPeakEnabled?: boolean;
    qqGroupAdReviewPeakStart?: string;
    qqGroupAdReviewPeakEnd?: string;
    qqGroupAdReviewPeakServiceId?: string;
    qqGroupAdReviewPeakModel?: string;
    qqGroupAdReviewSystemPrompt?: string;
    qqGroupAdReviewUserPrompt?: string;
    imageReviewServiceId?: string;
    imageReviewProvider?: string;
    imageReviewEnabled?: boolean;
    imageReviewApiUrl?: string;
    imageReviewModel?: string;
    imageReviewFallbackModels?: string;
    imageReviewApiKey?: string;
    imageReviewSystemPrompt?: string;
    imageReviewUserPrompt?: string;
    imageReviewConcurrency?: number;
    imageReviewRequestGroupSize?: number;
    videoReviewServiceId?: string;
    videoReviewProvider?: string;
    videoReviewEnabled?: boolean;
    videoReviewApiUrl?: string;
    videoReviewModel?: string;
    videoReviewFallbackModels?: string;
    videoReviewApiKey?: string;
    videoReviewSystemPrompt?: string;
    videoReviewUserPrompt?: string;
    videoReviewConcurrency?: number;
    aiReviewThreshold?: number;
    qqGroupAdReviewThreshold?: number;
    imageReviewThreshold?: number;
    videoReviewThreshold?: number;
    aiEditSimilarityThreshold?: number;
    aiTopicReviewSystemPrompt?: string;
    aiTopicReviewUserPrompt?: string;
    aiReplyReviewSystemPrompt?: string;
    aiReplyReviewUserPrompt?: string;
    aiEditSimilaritySystemPrompt?: string;
    aiEditSimilarityUserPrompt?: string;
    anonymousMinReputation?: number;
    accountAgeDaysPerStep?: number;
    accountAgePointsPerStep?: number;
    accountAgePointsCap?: number;
    postPointsPerTopic?: number;
    postPointsCap?: number;
    replyPointsPerReply?: number;
    replyPointsCap?: number;
    forumEnabledBonus?: number;
    anonymousTiers?: Array<{ reputation: number; quota: number }>;
    reputationLevels?: Array<{ level: number; name: string; minReputation: number }>;
    assistantDailyQuotas?: Array<{ level: number; quota: number }>;
  }) =>
    request.patch<SiteConfig>("/admin/site-config", patch),
  resetCampusAssistantDailyQuota: () =>
    request.post<CampusAssistantQuotaResetResult>("/admin/campus-assistant/quota/reset-today", {}),
  assistantPointUsers: (params: { q?: string; size?: number }, options?: RequestOptions) =>
    request.get<AssistantPointUser[]>("/admin/campus-assistant/points/users", params, options),
  assistantPointOverview: (options?: RequestOptions) =>
    request.get<AssistantPointOverview>("/admin/campus-assistant/points/overview", undefined, options),
  learningAnswerBankOverview: (options?: RequestOptions) =>
    request.get<LearningAnswerBankOverview>("/admin/learning-answer-bank/overview", undefined, options),
  learningAnswerBank: (params: LearningAnswerBankParams, options?: RequestOptions) =>
    request.get<LearningAnswerBankPage>("/admin/learning-answer-bank", params, options),
  learningAnswerAppeals: (id: number) =>
    request.get<LearningAnswerAppealRecord[]>(`/admin/learning-answer-bank/${id}/appeals`),
  updateLearningAnswerBankEntry: (id: number, payload: { answer: string; explanation: string }) =>
    request.put<{ id: number }>(`/admin/learning-answer-bank/${id}`, payload),
  backfillLearningQuestionText: () =>
    request.post<{ checked: number; filled: number; unmatched: number }>("/admin/learning-answer-bank/backfill-text", {}),
  deleteLearningAnswerBankEntry: (id: number) =>
    request.delete<{ deleted: boolean }>(`/admin/learning-answer-bank/${id}`),
  assistantPointLedger: (params: AssistantPointLedgerParams, options?: RequestOptions) =>
    request.get<AssistantPointLedgerPage>("/admin/campus-assistant/points/ledger", params, options),
  grantAssistantPoints: (payload: { userIds?: number[]; allUsers?: boolean; points: number; reason: string }) =>
    request.post<{
      points: number;
      recipientCount: number;
    }>("/admin/campus-assistant/points/grant", payload),
  backfillSponsorAssistantPoints: () =>
    request.post<{
      orderCount: number;
      userCount: number;
      totalPoints: number;
    }>("/admin/campus-assistant/points/backfill-sponsors", {}),
  aiReviewLogs: (params: { kind?: string; status?: string; page?: number; size?: number }, options?: RequestOptions) =>
    request.get<{ page: number; size: number; total: number; list: AiReviewLogRow[] }>("/admin/ai-review/logs", params, options),
  aiUsageLogs: (params: { kind?: string; status?: string; q?: string; from?: string; to?: string; page?: number; size?: number }, options?: RequestOptions) =>
    request.get<AiUsageLogPage>("/admin/ai-usage/logs", params, options),
  sweepForumImages: () =>
    request.post<ForumImageSweepResult>("/admin/ai-review/images/sweep", {}, { timeout: 120000 }),
  sweepForumVideos: () =>
    request.post<ForumVideoSweepResult>("/admin/ai-review/videos/sweep", {}, { timeout: 120000 }),
  features: (options?: RequestOptions) =>
    request.get<{ forumLoginRequired: boolean; assistantEntry: boolean; forum: boolean; market: boolean; coursereview: boolean; electric: boolean; sponsor: boolean }>("/admin/features", undefined, options),
  updateFeatures: (patch: { forumLoginRequired?: boolean; assistantEntry?: boolean; forum?: boolean; market?: boolean; coursereview?: boolean; electric?: boolean; sponsor?: boolean }) =>
    request.patch<{ forumLoginRequired: boolean; assistantEntry: boolean; forum: boolean; market: boolean; coursereview: boolean; electric: boolean; sponsor: boolean }>("/admin/features", patch),
  // 易支付
  epayConfig: (options?: RequestOptions) => request.get<EpayConfig>("/admin/epay-config", undefined, options),
  updateEpayConfig: (patch: Partial<{
    enabled: boolean;
    gatewayUrl: string;
    pid: string;
    merchantKey: string;
    clearMerchantKey: boolean;
    signType: "MD5";
    defaultType: "alipay" | "wxpay" | "qqpay" | "bank" | "jdpay";
    enabledTypes: Array<"alipay" | "wxpay" | "qqpay" | "bank" | "jdpay">;
  }>) => request.patch<EpayConfig>("/admin/epay-config", patch),
  previewEpayPayment: (payload: {
    outTradeNo: string;
    name: string;
    money: string;
    type?: "alipay" | "wxpay" | "qqpay" | "bank" | "jdpay";
    notifyUrl?: string;
    returnUrl?: string;
    clientIp?: string;
    device?: string;
    param?: string;
  }) => request.post<EpayPreview>("/admin/epay-config/preview", payload),
  sponsorConfig: () => request.get<SponsorConfig>("/admin/sponsor-config"),
  updateSponsorConfig: (payload: Partial<SponsorConfig>) =>
    request.patch<SponsorConfig>("/admin/sponsor-config", payload),
  sponsorOverview: () => request.get<any>("/admin/sponsor-overview"),
  sponsorOrders: (params: { q?: string; status?: string; categoryId?: string; page?: number; size?: number }) =>
    request.get<{ page: number; size: number; total: number; list: any[] }>("/admin/sponsor-orders", params),
  updateSponsorOrder: (id: number, payload: { status?: "pending" | "paid" | "closed"; categoryId?: string; message?: string; displayMode?: "public" | "anonymous" | "hidden" }) =>
    request.patch<any>(`/admin/sponsor-orders/${id}`, payload),
  sponsorLogs: (params: { q?: string; signOk?: "0" | "1"; page?: number; size?: number }) =>
    request.get<{ page: number; size: number; total: number; list: any[] }>("/admin/sponsor-logs", params),
  // QQBot / NapCat
  qqBotConfig: (options?: RequestOptions) => request.get<QqBotConfig>("/admin/qqbot/config", undefined, options),
  updateQqBotConfig: (payload: Partial<{
    enabled: boolean;
    botQqId: string;
    connectionMode: "outbound" | "inbound";
    napcatBaseUrl: string;
    accessToken: string;
    clearAccessToken: boolean;
    webhookSecret: string;
    defaultBoardSlug: string;
    allowPrivatePost: boolean;
    allowGroupPost: boolean;
    notificationEnabled: boolean;
    qrCodeSendingEnabled: boolean;
    notifyCategories: string[];
    superAdminQqIds: string[];
    peerBotQqIds: string[];
  }>) => request.patch<QqBotConfig>("/admin/qqbot/config", payload),
  qqBotBindings: (params?: { q?: string }, options?: RequestOptions) => request.get<any[]>("/admin/qqbot/bindings", params, options),
  updateQqBotBinding: (id: number, payload: { enabled: boolean }) => request.patch<any>(`/admin/qqbot/bindings/${id}`, payload),
  deleteQqBotBinding: (id: number) => request.delete<{ ok: true }>(`/admin/qqbot/bindings/${id}`),
  qqBotGroups: (options?: RequestOptions) => request.get<QqBotGroup[]>("/admin/qqbot/groups", undefined, options),
  upsertQqBotGroup: (payload: {
    groupId: string;
    name?: string;
    enabled?: boolean;
    allowPosting?: boolean;
    defaultBoardSlug?: string | null;
    notificationEnabled?: boolean;
    notifyCategories?: Array<"system" | "school-feed">;
    notifyAudiences?: Array<"public" | "staff">;
    memberWelcomeEnabled?: boolean;
    memberWelcomeMessage?: string;
    adFilterEnabled?: boolean;
    assistantProactiveReplyEnabled?: boolean;
    assistantReplyQrCodeEnabled?: boolean;
    adFilterGroupNoticeEnabled?: boolean;
    adFilterBlockQrCodeEnabled?: boolean;
    adFilterBlockGroupCardEnabled?: boolean;
    adFilterWhitelistBlockQrCodeEnabled?: boolean;
    adFilterWhitelistBlockGroupCardEnabled?: boolean;
    adFilterReportThreshold?: number;
    joinReviewEnabled?: boolean;
    joinAutoApproveKeywords?: string[];
    allowMute?: boolean;
    allowKick?: boolean;
    allowKickAndBlock?: boolean;
    commandUserQqIds?: string[];
  }) => request.post<QqBotGroup>("/admin/qqbot/groups", payload),
  deleteQqBotGroup: (id: number) => request.delete<{ ok: true }>(`/admin/qqbot/groups/${id}`),
  qqBotLogs: (params: { status?: string; eventType?: string; page?: number; size?: number }, options?: RequestOptions) =>
    request.get<{ page: number; size: number; total: number; list: any[] }>("/admin/qqbot/logs", params, options),
  sendQqBotTestMessage: (payload: { qqId?: string; groupId?: string; message: string }) =>
    request.post<{ ok: true }>("/admin/qqbot/test-message", payload),
  dispatchQqBotNotifications: () => request.post<{ sent: number }>("/admin/qqbot/dispatch-notifications"),
  createQqBotBindToken: () => request.post<{ token: string; expiresAt: string }>("/qqbot/bind-token"),
  wechatConfig: (options?: RequestOptions) => request.get<WechatServiceConfig>("/admin/wechat/config", undefined, options),
  updateWechatConfig: (payload: Partial<{
    enabled: boolean;
    accountName: string;
    wechatId: string;
    appId: string;
    appSecret: string;
    clearAppSecret: boolean;
    token: string;
    encodingAesKey: string;
    messageMode: "plaintext" | "compatible" | "safe";
    notificationEnabled: boolean;
    assistantEnabled: boolean;
    notifyCategories: string[];
    notificationTemplateId: string;
    workOrderTemplateId: string;
    paymentSuccessTemplateId: string;
    templateTitleField: string;
    templateContentField: string;
    templateTimeField: string;
    templateRemarkField: string;
    subscriptionEnabled: boolean;
    subscriptionTemplateId: string;
    subscriptionTitleField: string;
    subscriptionContentField: string;
    subscriptionTimeField: string;
    subscriptionRemarkField: string;
  }>) => request.patch<WechatServiceConfig>("/admin/wechat/config", payload),
  generateWechatCredentials: (target: "token" | "encodingAesKey" | "both") =>
    request.post<WechatServiceConfig>("/admin/wechat/credentials", { target }),
  wechatBindings: (params?: { q?: string }, options?: RequestOptions) => request.get<any[]>("/admin/wechat/bindings", params, options),
  updateWechatBinding: (id: number, payload: { enabled: boolean }) => request.patch<any>(`/admin/wechat/bindings/${id}`, payload),
  deleteWechatBinding: (id: number) => request.delete<{ ok: true }>(`/admin/wechat/bindings/${id}`),
  sendWechatTestMessage: (id: number, message: string) => request.post<{ ok: true }>(`/admin/wechat/bindings/${id}/test-message`, { message }),
  sendWechatTemplateTestMessage: (id: number) => request.post<{ ok: true; status: string; callbackExpected: boolean }>(`/admin/wechat/bindings/${id}/test-template`),
  dispatchWechatNotifications: () => request.post<{ sent: number; skipped: number }>("/admin/wechat/dispatch-notifications"),
  publishWechatMenu: () => request.post<{ ok: true; taggedCount: number; conditionalMenuId: string }>("/admin/wechat/menu/publish"),
  wechatLogs: (params: { status?: string; eventType?: string; page?: number; size?: number }, options?: RequestOptions) =>
    request.get<{ page: number; size: number; total: number; list: any[] }>("/admin/wechat/logs", params, options),
  // 帖子
  topics: (
    params: { q?: string; board?: string; hidden?: "0" | "1"; reviewStatus?: string; page?: number; size?: number },
    options?: RequestOptions,
  ) =>
    request.get<{ page: number; size: number; total: number; list: any[] }>("/admin/topics", params, options),
  manualReviews: (options?: RequestOptions) =>
    request.get<{ total: number; topicCount: number; replyCount: number; topics: any[]; replies: any[] }>("/admin/manual-reviews", undefined, options),
  forumReports: (
    params: { status?: "pending" | "resolved" | "rejected" | "all"; targetType?: "topic" | "reply" | "direct_message" | "user" | "all"; page?: number; size?: number },
    options?: RequestOptions,
  ) => request.get<ForumReportAdminPage>("/admin/forum-reports", params, options),
  handleForumReport: (id: number, payload: { status: "resolved" | "rejected"; note?: string }) =>
    request.patch<ForumReportAdminRow>(`/admin/forum-reports/${id}`, payload),
  updateTopic: (id: number, patch: {
    hidden?: boolean;
    pinned?: boolean;
    globalPinned?: boolean;
    locked?: boolean;
    boardSlug?: string;
    aiReviewStatus?: "manual_reviewing" | "approved_manual" | "rejected_manual";
    manualReviewNote?: string;
  }) =>
    request.patch<any>(`/admin/topics/${id}`, patch),
  updateReply: (id: number, patch: {
    aiReviewStatus?: "manual_reviewing" | "approved_manual" | "rejected_manual";
    manualReviewNote?: string;
  }) =>
    request.patch<any>(`/admin/replies/${id}`, patch),
  reviewTarget: (kind: ReviewTargetKind, id: number) =>
    request.get<{ kind: ReviewTargetKind; id: number; title: string; aiReviewStatus: string; hidden: boolean; topicId?: number; reviewable: boolean }>(`/admin/review-targets/${kind}/${id}`),
  retryAiReview: (kind: ReviewTargetKind, id: number) =>
    request.post<{ kind: ReviewTargetKind; id: number; topicId?: number; aiReviewStatus: "checking" }>(`/admin/review-targets/${kind}/${id}/retry-ai`, {}),
  reviewTargetImages: (kind: ReviewTargetKind, id: number) =>
    request.get<{ kind: ReviewTargetKind; id: number; topicId?: number; list: ForumImageReviewAsset[] }>(`/admin/review-targets/${kind}/${id}/images`),
  reviewTargetVideos: (kind: ReviewTargetKind, id: number) =>
    request.get<{ kind: ReviewTargetKind; id: number; topicId?: number; list: ForumVideoReviewAsset[] }>(`/admin/review-targets/${kind}/${id}/videos`),
  updateForumImage: (id: number, patch: {
    status: "approved" | "rejected";
    manualReviewNote?: string;
  }) =>
    request.patch<ForumImageReviewAsset>(`/admin/forum-images/${id}`, patch),
  forumVideos: (
    params?: {
      status?: "pending" | "manual_review" | "rejected" | "approved" | "error";
      page?: number;
      size?: number;
    },
    options?: RequestOptions,
  ) =>
    request.get<{ page: number; size: number; total: number; list: ForumVideoQueueRow[] }>("/admin/forum-videos", params, options),
  updateForumVideo: (id: number, patch: {
    status: "approved" | "rejected";
    manualReviewNote?: string;
  }) =>
    request.patch<ForumVideoReviewAsset>(`/admin/forum-videos/${id}`, patch),
  deleteTopic: (id: number) => request.delete<any>(`/admin/topics/${id}`),
  destroyTopic: (id: number) => request.delete<any>(`/admin/topics/${id}?hard=1`),
  // 板块
  boards: (options?: RequestOptions) => request.get<any[]>("/admin/boards", undefined, options),
  createBoard: (payload: {
    slug: string;
    name: string;
    description?: string;
    icon?: string;
    color?: string;
    order?: number;
    type: "normal" | "question" | "market" | "coursereview";
    anonymousEnabled?: boolean;
  }) => request.post<any>("/admin/boards", payload),
  updateBoard: (id: number, payload: Partial<{
    slug: string;
    name: string;
    description: string;
    icon: string;
    color: string;
    order: number;
    type: "normal" | "question" | "market" | "coursereview";
    anonymousEnabled: boolean;
  }>) => request.patch<any>(`/admin/boards/${id}`, payload),
  deleteBoard: (id: number) => request.delete<any>(`/admin/boards/${id}`),
  // 爬虫
  feeds: (options?: RequestOptions) => request.get<any[]>("/admin/feeds", undefined, options),
  updateFeed: (id: number, patch: { enabled?: boolean; cronMinutes?: number; maxPages?: number }) =>
    request.patch<any>(`/admin/feeds/${id}`, patch),
  runFeed: (id: number) => request.post<any>(`/admin/feeds/${id}/run`),
  resetRunFeed: (id: number) => request.post<any>(`/admin/feeds/${id}/reset-run`),
  runAllFeeds: () => request.post<any>("/admin/feeds/run-all"),
  bindPortalFeedSession: () => request.post<{ sourceId: number; total: number }>("/admin/feeds/portal/session"),
  bindPortalFeedCredentials: (payload: { username: string; password: string }) =>
    request.post<{ sourceId: number; total: number }>("/admin/feeds/portal/credentials", payload),
  unbindPortalFeedSession: () => request.delete<any>("/admin/feeds/portal/session"),
  feedDepartments: (options?: RequestOptions) => request.get<any[]>("/admin/feeds/departments", undefined, options),
  updateFeedDepartment: (id: number, patch: { announceDefault: boolean }) =>
    request.patch<any>(`/admin/feeds/departments/${id}`, patch),
  // 公告
  announcements: (options?: RequestOptions) => request.get<any[]>("/admin/announcements", undefined, options),
  createAnnouncement: (p: { title: string; content: string; level?: string; link?: string; source?: string; targetClient?: "all" | "ios" | "android" | "harmony" | "web" | Array<"ios" | "android" | "harmony" | "web"> }) =>
    request.post<any>("/admin/announcements", p),
  updateAnnouncement: (id: number, p: { title?: string; content?: string; level?: string; link?: string | null; source?: string | null; targetClient?: "all" | "ios" | "android" | "harmony" | "web" | Array<"ios" | "android" | "harmony" | "web"> }) =>
    request.patch<any>(`/admin/announcements/${id}`, p),
  deleteAnnouncement: (id: number) => request.delete<any>(`/admin/announcements/${id}`),
  // 论坛广告
  forumAds: (options?: RequestOptions) => request.get<ForumAdAdmin[]>("/admin/forum-ads", undefined, options),
  uploadForumAdImage: (file: File) => {
    const data = new FormData();
    data.append("file", file);
    return request.post<{ url: string; size: number; transcoded: boolean }>("/admin/forum-ads/image", data);
  },
  createForumAd: (payload: Partial<Omit<ForumAdAdmin, "id" | "createdAt" | "updatedAt" | "metrics">> & Pick<ForumAdAdmin, "title" | "linkUrl" | "placements">) =>
    request.post<ForumAdAdmin>("/admin/forum-ads", payload),
  updateForumAd: (id: number, payload: Partial<Omit<ForumAdAdmin, "id" | "createdAt" | "updatedAt" | "metrics">>) =>
    request.patch<ForumAdAdmin>(`/admin/forum-ads/${id}`, payload),
  deleteForumAd: (id: number) => request.delete<{ ok: true }>(`/admin/forum-ads/${id}`),
  // VIP 礼品码
  vipGiftCodes: (options?: RequestOptions) => request.get<VipGiftCodeAdmin[]>("/admin/vip-gift-codes", undefined, options),
  createVipGiftCodes: (payload: {
    quantity?: number;
    maxUses?: number;
    note?: string | null;
  }) => request.post<{ items: VipGiftCodeAdmin[]; codes: string[]; redemptionPaths: string[] }>("/admin/vip-gift-codes", payload),
  updateVipGiftCode: (id: number, payload: Partial<Pick<VipGiftCodeAdmin, "enabled" | "maxUses" | "note">>) =>
    request.patch<VipGiftCodeAdmin>(`/admin/vip-gift-codes/${id}`, payload),
};
