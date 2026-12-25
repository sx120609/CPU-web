import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, nativeTheme, net, Notification, powerMonitor, session, shell, Tray, webContents } from "electron";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { FetchTextResult, isHostAllowed, parseHttpsUrl, parseWebUrl, UserScript } from "./shared";
import { asInjectableUrl, asNavigableUrl, asSiteUrl, createAuthNavigationRule, scriptMatchesUrl } from "./policy";
import { abortOAuthLogin, AuthorizeOpener, ensureOAuthSession, getOAuthStatus, logoutOAuth, OAuthStatus, startOAuthLogin } from "./oauth";
import { readOAuthSession } from "./oauth-store";
import { createPersonalNode, NodeBrowserHost, PersonalNodeService, PersonalNodeState } from "./personal-node";
import { applyLaunchOnLogin, deleteScriptPreference, readPreferences, writePreferences } from "./preferences";
import { buildScriptConfig, EDITABLE_KEYS } from "./script-config";
import { CampusNetService, CampusState } from "./campus-net/service";
import {
  clearChaoxingCredential,
  clearLearningCredential,
  maskChaoxingAccount,
  maskLearningAccount,
  readChaoxingCredential,
  readLearningCredential,
  writeChaoxingCredential,
  writeLearningCredential,
} from "./chaoxing-credentials";
import { onCampusLog, pruneCampusLogs, readCampusLogs } from "./campus-net/log";
import { checkForUpdate, openUpdateDownload } from "./updater";
import { checkAndDownload, getUpdateState, onUpdateState, restorePendingUpdate, runPendingUpdate, UpdateState } from "./auto-update";
import { CHROME_HEIGHT, TabKind, TabManager } from "./tabs";
import { sweepReplacedFiles } from "./legacy-install-cleanup";
import {
  branding,
  chaoxingLoginHost,
  injectableHosts,
  learningCredentialHosts,
  learningPlatforms,
  learningPlatformUrl,
  learningUrl,
  limits,
  oauthConfig,
  type LearningPlatformId,
} from "./config";
import {
  CHAOXING_USER_SCRIPT_CHANNEL,
  MULTIPLATFORM_USER_SCRIPT_CHANNEL,
  readCachedUserScript,
  selectPreferredUserScriptSource,
  WEBAN_USER_SCRIPT_CHANNEL,
  UserScriptUpdateChannel,
  UserScriptUpdateResult,
} from "./userscript-update";
import { flushPersistentSession } from "./session-persistence";
import { sanitizeAiBody } from "./ai-request";
import { LearningPageActions } from "./page-actions";

import { isAuthorizedZhihuishuRequest, zhihuishuPage, zhihuishuRequest, shutdownZhihuishu, prepareZhihuishu } from "./zhihuishu";

import { assistantUpdates, onAssistantState } from "./assistant-service";
import { AssistantKind } from "./assistant-updates";

// Keep the assistant renderer responsive when the desktop window is minimized.
app.commandLine.appendSwitch("disable-renderer-backgrounding");

let mainWindow: BrowserWindow | undefined;
let tray: Tray | undefined;
let quitting = false;
let exitPreparationStarted = false;
let siteLoaded = false;
let closeToTray = true;
let campusNet: CampusNetService | undefined;
let personalNode: PersonalNodeService | undefined;
let tabs: TabManager | undefined;
let siteError = "";
const supportsAutomaticInstallerUpdates = process.platform === "win32";

const flushBrowserSession = async (): Promise<void> => {
  try {
    await flushPersistentSession(session.defaultSession);
    await flushPersistentSession(session.fromPartition("persist:cpu-zhihuishu-workbench"));
    // 节点浏览器里用户自己登录过的网站
    if (personalNode) await flushPersistentSession(session.fromPartition(personalNode.partition));
  } catch (error) {
    // 落盘失败不应把用户困在应用里，但必须留下证据，便于定位系统级存储异常。
    console.error("保存网站登录状态失败：", error);
  }
};

// 一次性授权票据：主进程在注入脚本时下发 nonce，脚本每次调用特权桥都要带上。
// 页面导航或窗口销毁即回收，避免票据长期有效。
type ScriptGrant = { scriptId: string; webContentsId: number };
const grants = new Map<string, ScriptGrant>();

// 按 webContents 的临时导航放行规则。目前只有 OAuth 授权窗口用到：
// 它需要访问本机回环回调地址，那个地址不在任何站点白名单里。
const navigationOverrides = new Map<number, (url: string) => boolean>();

// 每个内容视图属于哪种标签。导航策略要按这个区分：学习通标签里页面自身的跳转
// 不能拦（超星登录会连跳好几个白名单外的域名），主站标签则必须锁在白名单内。
const contentsKind = new Map<number, TabKind>();
/** 给弹窗做中转的隐藏窗口（tabs.ts 的 createLearningPopupBridge），它们的跳转不走下面的分流。 */
const popupBridges = new Set<number>();
/** 任务此刻是不是正在用 AI 浏览器。标签可能还没开，先记着。 */
let agentActivity = { busy: false, text: "" };
const contentsLearningPlatform = new Map<number, LearningPlatformId>();
const learningPageActions = new LearningPageActions();
const injectedLearningScopes = new Map<number, string>();
const learningSpaReloadTimers = new Map<number, ReturnType<typeof setTimeout>>();
const learningSurfaceRecovery = new Map<number, string>();
const wisdomTreeGuideRecovery = new Map<number, string>();
const wisdomTreeGuideTimers = new Map<number, ReturnType<typeof setTimeout>>();

const wisdomTreeRouteScope = (value: string): "guide" | "task" | undefined => {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    if (hostname !== "zhihuishu.com" && !hostname.endsWith(".zhihuishu.com")) return undefined;
    const route = `${url.pathname}${url.hash}`.toLowerCase();
    const taskHost = /^(?:studyvideo|studyplus|smartcourseexam|studentexamcomh5|examloop)\./.test(hostname);
    const taskRoute = /(?:stuexamweb|stustudy|learnpage|sourcelearning|athomeworkexam|answer-homework|answer-exam|studentreviewtestorexam|reviewexam|\/study\/|\/exam(?:\/|$)|\/homework(?:\/|$))/.test(route);
    return taskHost || taskRoute ? "task" : "guide";
  } catch {
    return undefined;
  }
};

// 脚本回传的运行状态。脚本自己的面板只留 20 条日志且关掉面板就看不见，
// 这里存一份好让客户端界面显示。
type ScriptActivity = { at: number; kind: "status" | "log"; text: string };
const scriptActivity: ScriptActivity[] = [];
let latestScriptStatus = "";
type ScriptUpdateState = {
  stage: "loading" | "checking" | "current" | "updated" | "error";
  activeVersion: string;
  source: "builtin" | "cache" | "cloud";
  checkedAt?: number;
  message: string;
};
let scriptUpdateState: ScriptUpdateState = {
  stage: "loading",
  activeVersion: "",
  source: "builtin",
  message: "正在载入学习通助手脚本",
};
let multiplatformScriptUpdateState: ScriptUpdateState = {
  stage: "loading",
  activeVersion: "",
  source: "builtin",
  message: "正在载入多平台助手脚本",
};
let webanScriptUpdateState: ScriptUpdateState = {
  stage: "loading",
  activeVersion: "",
  source: "builtin",
  message: "正在载入安全微伴助手脚本",
};
type LearningAssistantAccessMode = "guest-unlimited" | "account-quota";
type LearningAssistantPolicy = {
  accessMode: LearningAssistantAccessMode;
  requiresLogin: boolean;
  unlimited: boolean;
  answerModes: Array<{
    key: "low" | "high" | "max";
    label: string;
    pointMultiplier: number;
    freeInUnlimited: boolean;
    available: boolean;
  }>;
};
let learningAssistantPolicyCache: { policy: LearningAssistantPolicy; expiresAt: number } | undefined;
type LearningPlatformAvailability = Record<LearningPlatformId, boolean>;
const safeLearningPlatformAvailability = Object.fromEntries(
  learningPlatforms.map((platform) => [platform.id, false])
) as LearningPlatformAvailability;
let learningPlatformAvailabilityCache: { value: LearningPlatformAvailability; expiresAt: number } | undefined;

const recordScriptActivity = (entry: ScriptActivity): void => {
  scriptActivity.push(entry);
  if (scriptActivity.length > 200) scriptActivity.splice(0, scriptActivity.length - 200);
  if (entry.kind === "status") latestScriptStatus = entry.text;
  broadcast("script:activity", entry);
};

const resolveAsset = (...segments: string[]): string => path.join(app.getAppPath(), ...segments);

const getLearningAssistantPolicy = async (force = false): Promise<LearningAssistantPolicy> => {
  if (!force && learningAssistantPolicyCache && learningAssistantPolicyCache.expiresAt > Date.now()) {
    return learningAssistantPolicyCache.policy;
  }
  const fallback: LearningAssistantPolicy = {
    accessMode: "account-quota",
    requiresLogin: true,
    unlimited: false,
    answerModes: [
      { key: "low", label: "快速判断", pointMultiplier: 1, freeInUnlimited: true, available: true },
      { key: "high", label: "深入分析", pointMultiplier: 1.5, freeInUnlimited: true, available: true },
      // 完全离线且尚无远端策略时采用保守基线：显示当前默认成本，但不开放最高档。
      { key: "max", label: "挑战难题", pointMultiplier: 5, freeInUnlimited: false, available: false }
    ]
  };
  try {
    const response = await fetch(new URL("/api/site/ai-quota-rules", oauthConfig.origin).toString(), {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) return fallback;
    const payload = await response.json() as {
      data?: { learningAssistant?: Partial<LearningAssistantPolicy> };
    };
    const remote = payload.data?.learningAssistant;
    const answerModes = Array.isArray(remote?.answerModes) && remote.answerModes.length === 3
      ? remote.answerModes
        .filter((item): item is { key: "low" | "high" | "max"; label: string; pointMultiplier: number; freeInUnlimited: boolean; available: boolean } =>
          Boolean(item) && ["low", "high", "max"].includes(String(item.key)) && Number.isFinite(Number(item.pointMultiplier)))
        .map((item) => ({
          key: item.key,
          label: String(item.label || item.key),
          pointMultiplier: Number(item.pointMultiplier),
          freeInUnlimited: item.freeInUnlimited !== false,
          available: item.available !== false,
        }))
      : fallback.answerModes;
    const policy: LearningAssistantPolicy = remote?.accessMode === "guest-unlimited"
      ? { accessMode: "guest-unlimited", requiresLogin: false, unlimited: true, answerModes }
      : { ...fallback, answerModes };
    learningAssistantPolicyCache = { policy, expiresAt: Date.now() + 15_000 };
    return policy;
  } catch {
    return fallback;
  }
};

const getLearningPlatformAvailability = async (force = false): Promise<LearningPlatformAvailability> => {
  if (!force && learningPlatformAvailabilityCache && learningPlatformAvailabilityCache.expiresAt > Date.now()) {
    return learningPlatformAvailabilityCache.value;
  }
  try {
    const response = await fetch(new URL("/api/site/learning-platforms", oauthConfig.origin).toString(), {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json() as { data?: Partial<LearningPlatformAvailability> };
    const remote = payload.data ?? {};
    const value = Object.fromEntries(learningPlatforms.map((platform) => [
      platform.id,
      typeof remote[platform.id] === "boolean" ? remote[platform.id] : safeLearningPlatformAvailability[platform.id],
    ])) as LearningPlatformAvailability;
    learningPlatformAvailabilityCache = { value, expiresAt: Date.now() + 15_000 };
    return value;
  } catch {
    return force
      ? { ...safeLearningPlatformAvailability }
      : learningPlatformAvailabilityCache?.value ?? { ...safeLearningPlatformAvailability };
  }
};

// 状态推送只发给主窗口：学习通窗口是第三方页面，不该收到应用内部事件。
const broadcast = (channel: string, payload: unknown): void => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
};

const revokeGrants = (webContentsId: number): void => {
  for (const [nonce, grant] of grants) if (grant.webContentsId === webContentsId) grants.delete(nonce);
};

/* ------------------------------------------------------------------ 地址策略 */
// 判定逻辑全部在 electron/policy.ts，这里只负责按判定结果分流。

const openExternally = (value: string): void => {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" || url.protocol === "http:") void shell.openExternal(url.href);
  } catch {
    // 非法地址直接丢弃，不做任何处理
  }
};

/** 拾间AI 页的地址。给了路径也只认 /search 这一页，别的一律回到默认。 */
const assistantUrl = (pathValue?: unknown): string => {
  const base = new URL("/search", oauthConfig.origin);
  if (typeof pathValue !== "string" || pathValue.length > 600) return base.href;
  try {
    const next = new URL(pathValue, oauthConfig.origin);
    return next.origin === base.origin && next.pathname === "/search" ? next.href : base.href;
  } catch {
    return base.href;
  }
};

/** 网页给的站内路径（/forum/123?x=1#y）换成完整地址；不是站内路径就不要。 */
const sitePathUrl = (pathValue: unknown): string | undefined => {
  if (typeof pathValue !== "string" || !pathValue.startsWith("/") || pathValue.startsWith("//") || pathValue.length > 2000) return undefined;
  try {
    const next = new URL(pathValue, oauthConfig.origin);
    return next.origin === new URL(oauthConfig.origin).origin ? next.href : undefined;
  } catch {
    return undefined;
  }
};

/** 站内地址该去哪个标签：拾间AI 页去拾间AI 标签，其余去主站标签。 */
const openSiteUrl = (value: string): void => {
  let url: URL;
  try { url = new URL(value); } catch { return; }
  if (url.pathname === "/search" && tabs?.showAssistant(url.href)) return;
  void tabs?.navigateSite(url.href);
};

// 主站链接留在主窗口，其余网页地址一律开成应用内标签。
const routeUrl = (value: string): void => {
  if (asSiteUrl(value)) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      void mainWindow.loadURL(value);
      return;
    }
  }
  if (parseWebUrl(value)) void tabs?.openLearningTab(value, { trusted: true });
};

/* --------------------------------------------------------------- 用户脚本 */

const parseUserScript = (source: string): Omit<UserScript, "id" | "values"> => {
  const header = source.match(/\/\/\s*==UserScript==([\s\S]*?)\/\/\s*==\/UserScript==/);
  if (!header) throw new Error("未找到有效的 UserScript 元数据头");
  const entries = [...header[1].matchAll(/^\s*\/\/\s*@([\w-]+)\s+(.+?)\s*$/gm)];
  const values = (name: string): string[] => entries.filter((entry) => entry[1] === name).map((entry) => entry[2].trim());
  const matches = values("match");
  if (matches.length === 0) throw new Error("用户脚本必须声明至少一个 @match 规则");
  return {
    name: values("name")[0] ?? "未命名用户脚本",
    version: values("version")[0] ?? "0.0.0",
    source,
    matches,
    requires: values("require"),
    resources: Object.fromEntries(values("resource").map((value) => value.split(/\s+/, 2)).filter(([name, url]) => name && url)),
    connects: values("connect")
  };
};

let scriptCache: Promise<UserScript[]> | undefined;
const userScriptCacheDirectory = () => path.join(app.getPath("userData"), "userscripts");

const capabilityFingerprint = (script: Omit<UserScript, "id" | "values" | "source" | "name" | "version">): string =>
  JSON.stringify({
    matches: script.matches,
    requires: script.requires,
    resources: script.resources,
    connects: script.connects,
  });

const validateCloudScriptCapabilities = (source: string, builtInSource: string): void => {
  const cloud = parseUserScript(source);
  const builtIn = parseUserScript(builtInSource);
  if (capabilityFingerprint(cloud) !== capabilityFingerprint(builtIn)) {
    throw new Error("云端脚本请求的页面、网络域名或依赖已变化，必须随客户端版本审核发布");
  }
};

const setScriptUpdateState = (patch: Partial<ScriptUpdateState>): void => {
  scriptUpdateState = { ...scriptUpdateState, ...patch };
  broadcast("script:update-state", scriptUpdateState);
  broadcast("script:update-states", {
    chaoxing: scriptUpdateState,
    multiplatform: multiplatformScriptUpdateState,
    weban: webanScriptUpdateState,
  });
};

const setMultiplatformScriptUpdateState = (patch: Partial<ScriptUpdateState>): void => {
  multiplatformScriptUpdateState = { ...multiplatformScriptUpdateState, ...patch };
  broadcast("multiplatform-script:update-state", multiplatformScriptUpdateState);
  broadcast("script:update-states", {
    chaoxing: scriptUpdateState,
    multiplatform: multiplatformScriptUpdateState,
    weban: webanScriptUpdateState,
  });
};

const setWebanScriptUpdateState = (patch: Partial<ScriptUpdateState>): void => {
  webanScriptUpdateState = { ...webanScriptUpdateState, ...patch };
  broadcast("script:update-states", {
    chaoxing: scriptUpdateState,
    multiplatform: multiplatformScriptUpdateState,
    weban: webanScriptUpdateState,
  });
};

type ScriptUpdateKind = "chaoxing" | "multiplatform" | "weban";
type ScriptChannelDefinition = {
  assetName: string;
  scriptId: string;
  label: string;
  channel: UserScriptUpdateChannel;
  getState: () => ScriptUpdateState;
  setState: (patch: Partial<ScriptUpdateState>) => void;
};

const scriptChannel = (kind: ScriptUpdateKind): ScriptChannelDefinition => {
  if (kind === "multiplatform") return {
    assetName: "multiplatform.js",
    scriptId: "builtin-multiplatform-helper",
    label: "多平台助手",
    channel: MULTIPLATFORM_USER_SCRIPT_CHANNEL,
    getState: () => multiplatformScriptUpdateState,
    setState: setMultiplatformScriptUpdateState,
  };
  if (kind === "weban") return {
    assetName: "weban.js",
    scriptId: "builtin-weban-helper",
    label: "安全微伴助手",
    channel: WEBAN_USER_SCRIPT_CHANNEL,
    getState: () => webanScriptUpdateState,
    setState: setWebanScriptUpdateState,
  };
  return {
    assetName: "monkey.js",
    scriptId: "builtin-chaoxing-helper",
    label: "学习通助手",
    channel: CHAOXING_USER_SCRIPT_CHANNEL,
    getState: () => scriptUpdateState,
    setState: setScriptUpdateState,
  };
};

const loadScriptChannel = async (kind: ScriptUpdateKind): Promise<UserScript | undefined> => {
  const definition = scriptChannel(kind);
  const filePath = resolveAsset("assets", "userscripts", definition.assetName);
  try {
    const builtInSource = await readFile(filePath, "utf8");
    await assistantUpdates().init();
    const component = assistantUpdates().selected(kind);
    const componentSource = component.source === "cache" ? await readFile(path.join(component.root, definition.assetName), "utf8") : undefined;
    if (componentSource) validateCloudScriptCapabilities(componentSource, builtInSource);
    const cached = await readCachedUserScript(
      userScriptCacheDirectory(),
      (source) => validateCloudScriptCapabilities(source, builtInSource),
      definition.channel,
    );
    const componentChoice = selectPreferredUserScriptSource(builtInSource, componentSource);
    const selected = selectPreferredUserScriptSource(componentChoice.source, cached?.source);
    if (componentChoice.origin === "cache" && selected.origin === "builtin") selected.origin = "cache";
    const source = selected.source;
    const script = { ...parseUserScript(source), id: definition.scriptId, values: {} };
    definition.setState({
      stage: "current",
      activeVersion: script.version,
      source: selected.origin,
      message: selected.origin === "cache"
        ? `正在使用云端缓存脚本 v${script.version}`
        : `正在使用内置脚本 v${script.version}`,
    });
    return script;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    definition.setState({ stage: "error", message: `${definition.label}载入失败：${message}` });
    console.error(`${definition.label}内置用户脚本加载失败：${filePath}`, error);
    return undefined;
  }
};

const loadBuiltInScripts = async (): Promise<UserScript[]> => {
  const loaded = await Promise.all([
    loadScriptChannel("chaoxing"),
    loadScriptChannel("multiplatform"),
    loadScriptChannel("weban"),
  ]);
  return loaded.filter((script): script is UserScript => Boolean(script));
};

const getScripts = (): Promise<UserScript[]> => (scriptCache ??= loadBuiltInScripts());

const applyUserScriptUpdate = (kind: ScriptUpdateKind, result: UserScriptUpdateResult): void => {
  const definition = scriptChannel(kind);
  const script = { ...parseUserScript(result.source), id: definition.scriptId, values: {} };
  const previous = scriptCache ?? loadBuiltInScripts();
  scriptCache = previous.then((current) => [script, ...current.filter((item) => item.id !== script.id)]);
  definition.setState({
    stage: result.status,
    activeVersion: script.version,
    source: result.status === "updated" ? "cloud" : definition.getState().source,
    checkedAt: Date.now(),
    message: result.status === "updated"
      ? `${definition.label}脚本已更新到 v${script.version}，下次进入页面生效`
      : `${definition.label}脚本 v${script.version} 已是最新`,
  });
};

const cloudScriptUpdateChecks: Partial<Record<ScriptUpdateKind, Promise<ScriptUpdateState>>> = {};
const normalizeScriptUpdateKind = (kind: unknown): ScriptUpdateKind =>
  kind === "multiplatform" ? "multiplatform" : kind === "weban" ? "weban" : "chaoxing";
const checkCloudUserScript = (kind: ScriptUpdateKind = "chaoxing", force = false): Promise<ScriptUpdateState> => {
  const pending = cloudScriptUpdateChecks[kind];
  if (pending) return pending;
  const definition = scriptChannel(kind);
  const check = (async () => {
    definition.setState({ stage: "checking", message: `正在检查${definition.label}脚本更新` });
    try {
      const state = await assistantUpdates().check(kind, force);
      const component = assistantUpdates().selected(kind);
      if (state.stage === "error") throw new Error(state.message);
      if (component.source === "cache") {
        const source = await readFile(path.join(component.root, definition.assetName), "utf8");
        const builtInSource = await readFile(resolveAsset("assets", "userscripts", definition.assetName), "utf8");
        validateCloudScriptCapabilities(source, builtInSource);
        const identity = parseUserScript(source);
        if (identity.version !== component.version) throw new Error("组件脚本版本不一致");
        applyUserScriptUpdate(kind, { status: state.stage === "updated" ? "updated" : "current", source,
          manifest: { name: identity.name, version: identity.version, sha256: createHash("sha256").update(source).digest("hex"), size: Buffer.byteLength(source), sourceUrl: definition.channel.sourcePath } });
      } else definition.setState({ stage: state.stage, checkedAt: Date.now(), message: state.message });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      definition.setState({
        stage: "error",
        checkedAt: Date.now(),
        message: `云端脚本检查失败，继续使用 v${definition.getState().activeVersion || "内置版本"}：${message}`,
      });
    }
    return definition.getState();
  })().finally(() => {
    delete cloudScriptUpdateChecks[kind];
  });
  cloudScriptUpdateChecks[kind] = check;
  return check;
};

// @require / @resource 依赖优先走随包分发的本地副本，避免每次启动都从 CDN 取
// 可执行代码（校园网不通即不可用，且 CDN 被投毒等于在超星会话里执行任意代码）。
// 用 npm run vendor:deps 生成。
const vendoredDependency = async (url: string): Promise<string | undefined> => {
  const name = `${createHash("sha256").update(url).digest("hex").slice(0, 40)}.txt`;
  try {
    return await readFile(resolveAsset("assets", "vendor", name), "utf8");
  } catch {
    return undefined;
  }
};

const cpuOcsAnswerer = {
  name: "药大拾间独立答题 AI",
  homepage: "https://cputime.cn/download",
  url: "https://desktop.localhost/ocs-ai",
  method: "post",
  type: "GM_xmlhttpRequest",
  contentType: "json",
  headers: { "Content-Type": "application/json" },
  data: {
    title: "${title}",
    options: "${options}",
    type: "${type}",
  },
  handler: "return (res)=>res&&res.answer?[[res.question,res.answer,{explanation:res.explanation||''}]]:[]",
};

const buildMultiplatformSeed = (
  scriptConfig: Record<string, unknown>,
  answerModes: LearningAssistantPolicy["answerModes"],
): Record<string, unknown> => {
  const config: Record<string, unknown> & { answerModes: LearningAssistantPolicy["answerModes"] } = {
    ...buildScriptConfig(scriptConfig),
    answerModes,
  };
  return {
    ...scriptConfig,
    config,
    "common.settings.answererWrappers": config["aiEnabled"] === false ? [] : [cpuOcsAnswerer],
    "common.settings.disabledAnswererWrapperNames": [],
    // 默认只暂存，不替用户正式交卷；用户显式打开自动提交后才要求全题有答案再交卷。
    "common.settings.upload": config["autoSubmit"] === true ? "100" : "save",
    "common.settings.thread": 1,
    "common.settings.period": Math.max(1, Number(config["answerIntervalMin"]) || 8),
    "common.settings.randomWork-choice": false,
    "common.settings.randomWork-complete": false,
    "common.settings.notification": "only-notify",
    "background.app.closeSync": true,
    "background.update.autoNotify": false,
  };
};

const createInjection = (script: UserScript, nonce: string, seededValues: Record<string, unknown>): string => `(() => {
  const definition = ${JSON.stringify(script)};
  const nonce = ${JSON.stringify(nonce)};
  const storagePrefix = ${JSON.stringify(`${branding.storagePrefix}:${script.id}:`)};
  const scriptHandler = ${JSON.stringify(branding.productName)};
  // 客户端下发的脚本配置。脚本自带的配置面板被隐藏了，用户只能从客户端界面改，
  // 所以这里的值必须优先于页面 localStorage 里可能残留的旧值。
  const seeded = ${JSON.stringify(seededValues)};
  const bridge = window.cpuDesktopBridge;
  if (!bridge) { console.error("脚本桥接未注入，用户脚本无法运行"); return; }
  const resourceTexts = new Map();
  const valueListeners = new Map();
  let nextValueListenerId = 1;
  const tabValues = {};
  const decodeBase64 = (data) => new TextDecoder().decode(Uint8Array.from(atob(data), (character) => character.charCodeAt(0)));
  const loadText = async (url) => {
    if (url.startsWith("data:")) {
      const separator = url.indexOf(",");
      if (separator < 0) throw new Error("无效的 data: 依赖");
      const metadata = url.slice(0, separator);
      const data = url.slice(separator + 1);
      return metadata.includes(";base64") ? decodeBase64(data) : decodeURIComponent(data);
    }
    const response = await bridge.fetchText(nonce, url);
    if (response.status < 200 || response.status >= 300) throw new Error("加载依赖失败: " + response.status);
    return response.text;
  };
  const loadDependencies = async () => {
    for (const url of definition.requires) (0, eval)(await loadText(url));
    for (const [name, url] of Object.entries(definition.resources)) resourceTexts.set(name, await loadText(url));
    return definition.requires.some((url) => /(?:^|[/.])jquery(?:[/.@-]|$)/i.test(url)) && window.jQuery?.noConflict ? window.jQuery.noConflict(true) : undefined;
  };
  const gm = {
    GM_addStyle: (css) => { const style = document.createElement("style"); style.textContent = String(css); document.head.append(style); return style; },
    GM_getResourceText: (name) => resourceTexts.get(name) ?? "",
    // 客户端下发的值优先；没下发过的键才回落到页面 localStorage。
    GM_getValue: (key, fallback) => {
      if (Object.prototype.hasOwnProperty.call(seeded, key)) return seeded[key];
      try {
        const value = localStorage.getItem(storagePrefix + key);
        return value === null ? fallback : JSON.parse(value);
      } catch {
        return fallback;
      }
    },
    // 脚本是同步调用它的，紧接着可能就 GM_getValue 读回来，所以必须先同步写内存副本，
    // 持久化再异步回传给主进程。
    GM_setValue: (key, value) => {
      const previous = Object.prototype.hasOwnProperty.call(seeded, key) ? seeded[key] : undefined;
      seeded[key] = value;
      try { localStorage.setItem(storagePrefix + key, JSON.stringify(value)); } catch { /* 存不下不影响本次运行 */ }
      try { bridge.setValue(nonce, key, JSON.stringify(value)); } catch (error) { console.error("配置回传失败", error); }
      for (const listener of valueListeners.values()) {
        if (listener.key === key) listener.callback(key, previous, value, false);
      }
    },
    GM_deleteValue: (key) => {
      const previous = seeded[key];
      delete seeded[key];
      try { localStorage.removeItem(storagePrefix + key); } catch { /* ignore */ }
      try { bridge.deleteValue(nonce, key); } catch { /* ignore */ }
      for (const listener of valueListeners.values()) {
        if (listener.key === key) listener.callback(key, previous, undefined, false);
      }
    },
    GM_listValues: () => Array.from(new Set([
      ...Object.keys(seeded),
      ...Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index) || "")
        .filter((key) => key.startsWith(storagePrefix))
        .map((key) => key.slice(storagePrefix.length))
    ])),
    GM_addValueChangeListener: (key, callback) => {
      const id = nextValueListenerId++;
      valueListeners.set(id, { key, callback });
      return id;
    },
    GM_removeValueChangeListener: (id) => valueListeners.delete(id),
    GM_getTab: (callback) => callback(tabValues),
    GM_saveTab: (value) => {
      for (const key of Object.keys(tabValues)) delete tabValues[key];
      if (value && typeof value === "object") Object.assign(tabValues, value);
    },
    GM_notification: (details, title) => {
      const payload = typeof details === "string" ? { text: details, title } : details || {};
      try { return bridge.notify(nonce, String(payload.title || definition.name), String(payload.text || payload.content || "")); }
      catch { return undefined; }
    },
    GM_info: { script: { name: definition.name, version: definition.version, matches: definition.matches }, scriptHandler },
    GM_xmlhttpRequest: (details) => {
      // 失败必须走回调：脚本大量使用 new Promise(resolve => GM_xmlhttpRequest({ onload: resolve }))，
      // 只 throw 不回调会让外层 await 永久悬挂。
      const settle = (message) => {
        const result = { readyState: 4, status: 0, statusText: message, responseText: "", response: "", responseHeaders: "", finalUrl: (details && details.url) || "", error: message };
        const timedOut = /超时|timed?\\s?out/i.test(message);
        if (timedOut && details && details.ontimeout) details.ontimeout(result);
        else if (details && details.onerror) details.onerror(result);
        if (details && details.onloadend) details.onloadend(result);
        return result;
      };
      if (!details || !details.url) return Promise.resolve(settle("缺少请求地址"));
      if (details.url === "https://desktop.localhost/ocs-ai") {
        let request;
        try { request = typeof details.data === "string" ? JSON.parse(details.data) : (details.data || {}); }
        catch { return Promise.resolve(settle("答题请求无法解析")); }
        const question = String(request.title || "").trim();
        const options = String(request.options || "").trim();
        const questionType = String(request.type || "unknown").trim();
        if (!question) return Promise.resolve(settle("题干为空"));
        const typeHint = questionType === "single"
          ? "单选题；答案填写正确选项的完整文本"
          : questionType === "multiple"
            ? "多选题；答案填写所有正确选项的完整文本，并用 # 分隔"
            : questionType === "judgement"
              ? "判断题；答案只填写 正确 或 错误"
              : questionType === "completion"
                ? "填空题；多空答案用 # 分隔"
                : "题目；直接填写可提交的答案";
        const prompt = "你是药大拾间网课助手的独立答题 AI。请按『答案：』和『解题思路：』两个字段作答；不要输出隐藏思维过程。\\n" +
          "题型：" + typeHint + "\\n题目：" + question + (options ? "\\n选项：\\n" + options : "");
        const config = seeded.config || {};
        return bridge.requestAi(nonce, JSON.stringify({
          model: config.aiModel || "deepseek-reasoner",
          reasoningEffort: ["low", "high", "max"].includes(config.answerDepth) ? config.answerDepth : "low",
          input: [{ role: "user", content: [{ type: "input_text", text: prompt }] }]
        })).then((response) => {
          let answer = "";
          let explanation = "";
          try {
            const payload = JSON.parse(response.text || "{}");
            const structured = payload.learning_answer || {};
            answer = String(structured.answer || "").trim();
            explanation = String(structured.explanation || "").trim();
          } catch { /* 非 JSON 交给状态码错误处理 */ }
          const responseText = JSON.stringify({ question, answer, explanation });
          const result = {
            readyState: 4,
            status: response.status,
            statusText: response.statusText,
            responseText,
            response: responseText,
            responseHeaders: "content-type: application/json",
            finalUrl: details.url
          };
          if (details.onload) details.onload(result);
          if (details.onloadend) details.onloadend(result);
          try { bridge.report(nonce, JSON.stringify({ kind: "log", text: answer ? "多平台 AI 已返回答案" : "多平台 AI 未取得可提交答案" })); } catch { /* ignore */ }
          return result;
        }).catch((error) => settle(error instanceof Error ? error.message : String(error)));
      }
      return bridge.fetchText(nonce, details.url, { method: details.method, headers: details.headers, body: details.data, responseType: details.responseType, timeout: details.timeout })
        .then((response) => {
          const result = { readyState: 4, status: response.status, statusText: response.statusText, responseText: response.text, response: response.text, responseHeaders: response.responseHeaders || "", finalUrl: response.url };
          if (details.onload) details.onload(result);
          if (details.onloadend) details.onloadend(result);
          return result;
        })
        .catch((error) => settle(error instanceof Error ? error.message : String(error)));
    },
    GM_cpuAIRequest: async (body) => bridge.requestAi(nonce, JSON.stringify(body)),
    GM_cpuGetLearningPolicy: async () => bridge.getLearningPolicy(nonce),
    GM_cpuCaptureArea: async (rect) => bridge.captureArea(nonce, rect),
    GM_cpuPageAction: async (action) => bridge.pageAction(nonce, action),
    // 脚本把运行状态喊出来，客户端界面才能显示。脚本自己的面板只留 20 条日志，
    // 而且关掉面板就什么都看不见。
    GM_cpuReport: (kind, text) => {
      try { bridge.report(nonce, JSON.stringify({ kind, text: String(text ?? "") })); } catch { /* 上报失败不影响刷课 */ }
    },
    unsafeWindow: window
  };
  // OCS 会从 globalThis 读取 GM_* 能力。直接把这些方法挂到真实 window 会把特权桥
  // 暴露给网课页面自身；用只在用户脚本词法作用域内可见的代理兼容其检测与存储层。
  const userscriptGlobal = new Proxy(window, {
    get: (target, property) => Object.prototype.hasOwnProperty.call(gm, property)
      ? gm[property]
      : Reflect.get(target, property, target),
    has: (target, property) => Object.prototype.hasOwnProperty.call(gm, property) || Reflect.has(target, property),
    set: (target, property, value) => Reflect.set(target, property, value, target)
  });
  try {
    bridge.report(nonce, JSON.stringify({ kind: "status", text: "正在加载 " + definition.name + " v" + definition.version }));
  } catch { /* 状态反馈失败不阻止脚本 */ }
  loadDependencies()
    .then((privateJQuery) => {
      const result = Function(...Object.keys(gm), "jQuery", "$", "globalThis", definition.source)(
        ...Object.values(gm), privateJQuery, privateJQuery, userscriptGlobal
      );
      try {
        bridge.report(nonce, JSON.stringify({
          kind: "status",
          text: definition.name + " v" + definition.version + " 已加载 · " + location.hostname
        }));
      } catch { /* 状态反馈失败不阻止脚本 */ }
      return result;
    })
    .catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      try { bridge.report(nonce, JSON.stringify({ kind: "status", text: definition.name + "加载失败：" + message })); } catch { /* ignore */ }
      console.error("用户脚本加载失败: " + definition.name, error);
    });
})()`;

// 每次页面加载完成后调用。标签管理器负责在合适的时机把 contents 交过来。
const injectMatchingScripts = async (contents: Electron.WebContents): Promise<void> => {
  if (contents.isDestroyed()) return;
  const currentUrl = contents.getURL();
  // 上一页发放的票据在这里作废
  revokeGrants(contents.id);
  const platformId = contentsLearningPlatform.get(contents.id);
  if (platformId) {
    const availability = await getLearningPlatformAvailability(true);
    if (!availability[platformId]) {
      const platform = learningPlatforms.find((item) => item.id === platformId);
      recordScriptActivity({
        at: Date.now(),
        kind: "status",
        text: `${platform?.name ?? "当前网课平台"}已由管理员暂时停用，助手不会在此页面运行`,
      });
      return;
    }
  }
  // 配置必须在注入前就绪：脚本在构造时对配置做快照，之后再改对一半的项无效
  const { scriptConfig } = await readPreferences();
  const learningPolicy = await getLearningAssistantPolicy();
  const matching = (await getScripts()).filter((script) => scriptMatchesUrl(script, currentUrl));
  // 学习通保留药大拾间长期维护的专用引擎；其余正式平台使用 OCS 多平台引擎。
  // 安全微伴使用独立的 weban 引擎。三套自动化不能同时操作同一页面。
  const hasWeban = matching.some((script) => script.id === "builtin-weban-helper");
  const hasChaoxing = matching.some((script) => script.id === "builtin-chaoxing-helper");
  const scripts = hasWeban
    ? matching.filter((script) => script.id !== "builtin-multiplatform-helper" && script.id !== "builtin-chaoxing-helper")
    : hasChaoxing
      ? matching.filter((script) => script.id !== "builtin-multiplatform-helper")
      : matching;
  if (scripts.length === 0) {
    recordScriptActivity({
      at: Date.now(),
      kind: "status",
      text: `当前页面尚未命中助手 · ${new URL(currentUrl).hostname}`,
    });
  }
  for (const script of scripts) {
    const effectiveConfig = { ...buildScriptConfig(scriptConfig), answerModes: learningPolicy.answerModes };
    const seeded = script.id === "builtin-multiplatform-helper"
      ? buildMultiplatformSeed(scriptConfig, learningPolicy.answerModes)
      : { config: effectiveConfig };
    const nonce = randomBytes(32).toString("base64url");
    grants.set(nonce, { scriptId: script.id, webContentsId: contents.id });
    const injection = createInjection(script, nonce, seeded);
    try {
      await contents.executeJavaScript(injection, false);
    } catch (error) {
      grants.delete(nonce);
      const message = error instanceof Error ? error.message : String(error);
      recordScriptActivity({
        at: Date.now(),
        kind: "status",
        text: `${script.name} 注入失败：${message}`,
      });
      console.error(`用户脚本注入失败：${script.name}`, error);
    }
  }
  const learningScope = wisdomTreeRouteScope(currentUrl);
  if (learningScope) injectedLearningScopes.set(contents.id, learningScope);
  if (scripts.some((script) => script.id === "builtin-multiplatform-helper")) {
    verifyMultiplatformSurface(contents, currentUrl);
  }
};

/* ------------------------------------------------------------ 特权桥校验 */

const senderFrameUrl = (event: Electron.IpcMainInvokeEvent): string | undefined => {
  try {
    return event.senderFrame?.url || undefined;
  } catch {
    // frame 已销毁时读取会抛错
    return undefined;
  }
};

// 光有 nonce 不算授权：还要确认发起调用的 frame 此刻确实停在脚本声明的
// @match 范围内，否则超星页面里的第三方 iframe（广告/统计）也能借道。
const authorize = async (event: Electron.IpcMainInvokeEvent, nonce: unknown): Promise<UserScript> => {
  if (typeof nonce !== "string" || nonce.length < 16) throw new Error("脚本桥接令牌无效");
  const grant = grants.get(nonce);
  if (!grant || grant.webContentsId !== event.sender.id) throw new Error("脚本桥接令牌无效");
  const script = (await getScripts()).find((item) => item.id === grant.scriptId);
  if (!script) throw new Error("用户脚本不存在");
  const frameUrl = senderFrameUrl(event);
  if (!frameUrl || !scriptMatchesUrl(script, frameUrl)) throw new Error("调用来源不在允许范围内");
  return script;
};

/* --------------------------------------------------------------- HTTP 代理 */

const ALLOWED_METHODS = new Set(["GET", "POST"]);
// 白名单而非黑名单：不允许脚本自造 Cookie / Authorization / Origin / Referer。
const ALLOWED_REQUEST_HEADERS = new Set(["accept", "accept-language", "content-type", "user-agent", "x-requested-with", "x-token"]);

const sanitizeHeaders = (input: unknown): Record<string, string> => {
  const headers: Record<string, string> = {};
  if (!input || typeof input !== "object") return headers;
  for (const [name, value] of Object.entries(input as Record<string, unknown>)) {
    if (typeof value !== "string" || /[\r\n]/.test(value)) continue;
    if (!ALLOWED_REQUEST_HEADERS.has(name.toLowerCase())) continue;
    headers[name] = value;
  }
  return headers;
};

type ProxyResponse = { status: number; statusText: string; headers: Record<string, string | string[]>; url: string; body: Buffer };

const requestWithPolicy = (
  targetSession: Electron.Session,
  target: URL,
  isAllowed: (url: URL) => boolean,
  options: { method: string; headers: Record<string, string>; body?: string; timeoutMs: number; withCookies: boolean }
): Promise<ProxyResponse> => new Promise((resolve, reject) => {
  const request = net.request({
    method: options.method,
    url: target.href,
    session: targetSession,
    useSessionCookies: options.withCookies,
    redirect: "manual"
  });
  let finalUrl = target.href;
  let hops = 0;
  let received = 0;
  let settled = false;
  const chunks: Buffer[] = [];

  const timer = setTimeout(() => fail(new Error("请求超时")), options.timeoutMs);
  function fail(error: Error): void {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    try { request.abort(); } catch { /* 已结束的请求忽略 */ }
    reject(error);
  }
  const succeed = (value: ProxyResponse): void => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    resolve(value);
  };

  // 每一跳都重新校验：白名单域一次 302 就能把请求带到任意地址。
  request.on("redirect", (_status, _method, redirectUrl) => {
    hops += 1;
    if (hops > limits.redirectHops) return fail(new Error("重定向次数过多"));
    const next = parseHttpsUrl(redirectUrl);
    if (!next || !isAllowed(next)) return fail(new Error("请求被重定向到未授权的地址"));
    finalUrl = next.href;
    request.followRedirect();
  });
  request.on("response", (response) => {
    response.on("data", (chunk: Buffer) => {
      received += chunk.length;
      if (received > limits.fetchMaxBytes) return fail(new Error("响应内容超过大小上限"));
      chunks.push(chunk);
    });
    response.on("end", () => succeed({
      status: response.statusCode,
      statusText: response.statusMessage,
      headers: response.headers,
      url: finalUrl,
      body: Buffer.concat(chunks)
    }));
    response.on("error", (error: Error) => fail(error));
  });
  request.on("error", (error) => fail(error));

  for (const [name, value] of Object.entries(options.headers)) request.setHeader(name, value);
  if (options.body !== undefined) request.write(options.body);
  request.end();
});

const formatHeaders = (headers: Record<string, string | string[]>): string => Object.entries(headers)
  .map(([name, value]) => `${name}: ${Array.isArray(value) ? value.join(", ") : value}`)
  .join("\r\n");

/* ----------------------------------------------------------------- 窗口 */

const enableClipboardMenu = (window: BrowserWindow): void => {
  window.webContents.on("context-menu", (_event, params) => {
    const items: Electron.MenuItemConstructorOptions[] = [];
    if (params.selectionText) items.push({ role: "copy", label: "复制" });
    if (params.isEditable) items.push({ role: "cut", label: "剪切" }, { role: "paste", label: "粘贴" });
    if (items.length > 0) Menu.buildFromTemplate(items).popup({ window });
  });
};

// 主站内容跑在标签里。加载不出来（没联网、校园网未认证、站点故障）时不换页面，
// 而是让外壳显示离线提示 —— 校园网登录恰恰要在主站不可达的时候用。
const loadSite = async (contents: Electron.WebContents): Promise<void> => {
  try {
    await contents.loadURL(oauthConfig.origin);
    siteLoaded = true;
    siteError = "";
  } catch (error) {
    siteLoaded = false;
    siteError = error instanceof Error ? error.message : String(error);
    console.error(`主站加载失败：${siteError}`);
  }
  broadcast("shell:site-state", { siteLoaded, siteError });
  // 主站这一刻的 cookie 是最新的，正是静默换 token 的时机
  if (siteLoaded) void syncAuth();
};

// 让工具面板的登录状态跟着主站走：没有 token、已过期、或快到期，都在这里
// 静默补一个。并发触发（首页加载 + 工具页打开）共用同一次隐藏授权，避免互相顶掉。
let authSyncInFlight: Promise<OAuthStatus> | undefined;

const requestAuthSync = async (options: { force?: boolean } = {}): Promise<OAuthStatus> => {
  if (authSyncInFlight) {
    const current = await authSyncInFlight;
    // “刚在首页登录完”是确定性信号。若之前那轮在未登录时失败了，立刻重试，
    // 不让 5 分钟冷却拖住刚完成登录的用户。
    if (!options.force || current.loggedIn) return current;
  }
  const task = ensureOAuthSession(openAuthorizeWindow, options);
  authSyncInFlight = task;
  try {
    return await task;
  } finally {
    if (authSyncInFlight === task) authSyncInFlight = undefined;
  }
};

const authStatusChanged = (before: OAuthStatus, after: OAuthStatus): boolean =>
  before.loggedIn !== after.loggedIn
  || before.expiresAt !== after.expiresAt
  || JSON.stringify(before.user) !== JSON.stringify(after.user);

const syncAuth = async (options: { force?: boolean } = {}): Promise<OAuthStatus> => {
  try {
    // before 只做差异比较，不触发 userinfo；真正的刷新由 requestAuthSync 完成
    const before = await getOAuthStatus({ refreshUser: false });
    const after = await requestAuthSync(options);
    if (authStatusChanged(before, after)) broadcast("oauth:changed", after);
    // 换了登录状态，节点的旧连接不能留着；只是续了令牌就让它醒一下
    if (before.loggedIn !== after.loggedIn) personalNode?.authChanged();
    else if (after.loggedIn) personalNode?.reconnect();
    // 拾间AI 标签和主站共用登录状态，但页面是各开各的：主站那边登录、换号之后，这边重新读一遍
    if (before.loggedIn !== after.loggedIn || JSON.stringify(before.user) !== JSON.stringify(after.user)) {
      tabs?.reloadAssistant();
    }
    return after;
  } catch (error) {
    console.error("同步登录状态失败", error);
    return getOAuthStatus({ refreshUser: false });
  }
};

// 主站标签上一次停在哪。用来识别"用户刚登录完"这一个瞬间：
// 从 /login 走到别处，就是登录成功了。
let lastSitePath = "";

const noteSiteNavigation = (contents: Electron.WebContents): void => {
  if (contentsKind.get(contents.id) !== "site") return;
  let pathname = "";
  try {
    pathname = new URL(contents.getURL()).pathname;
  } catch {
    return;
  }
  const cameFromLogin = lastSitePath.startsWith("/login") && !pathname.startsWith("/login");
  lastSitePath = pathname;
  // 这是个确定性信号，值得跳过冷却立刻换 token —— 用户登完就会去点工具页，
  // 让他等一个冷却周期等于这个机制白做了。
  if (cameFromLogin) void syncAuth({ force: true });
};

const recoverLearningAssistantAfterSpaNavigation = (contents: Electron.WebContents): void => {
  if (contentsKind.get(contents.id) !== "learning" || contents.isDestroyed()) return;
  const nextScope = wisdomTreeRouteScope(contents.getURL());
  const previousScope = injectedLearningScopes.get(contents.id);
  if (!nextScope || !previousScope || nextScope === previousScope) return;

  // 智慧树从首页进入课程时经常只做 pushState，不重新创建 document。OCS 在首次启动时
  // 已经把“当前项目”固定为首页引导，继续沿用会导致助手不出现或仍显示错误面板。
  // 只在 guide -> task 这一条边界做一次同地址重载，清掉旧实例；题目间切换不触发。
  if (previousScope !== "guide" || nextScope !== "task") return;
  const existing = learningSpaReloadTimers.get(contents.id);
  if (existing) clearTimeout(existing);
  injectedLearningScopes.set(contents.id, nextScope);
  const expectedUrl = contents.getURL();
  const timer = setTimeout(() => {
    learningSpaReloadTimers.delete(contents.id);
    if (contents.isDestroyed() || contents.getURL() !== expectedUrl) return;
    recordScriptActivity({ at: Date.now(), kind: "status", text: "已进入智慧树任务页，正在重新加载助手" });
    contents.reload();
  }, 220);
  learningSpaReloadTimers.set(contents.id, timer);
};

const verifyMultiplatformSurface = (contents: Electron.WebContents, expectedUrl: string): void => {
  setTimeout(() => {
    if (contents.isDestroyed() || contents.getURL() !== expectedUrl) return;
    void contents.executeJavaScript(
      'document.documentElement.dataset.cpuMultiplatformSurface === "ready"',
      false,
    ).then((ready) => {
      if (ready === true) {
        learningSurfaceRecovery.delete(contents.id);
        return;
      }
      // 依赖加载或智慧树首屏初始化偶发错过时，用同一地址做一次干净恢复；绝不调用
      // 返回首页，也不反复刷新。第二次仍失败会保留当前页面并在客户端状态区报错。
      if (learningSurfaceRecovery.get(contents.id) === expectedUrl) {
        recordScriptActivity({ at: Date.now(), kind: "status", text: "多平台助手未能显示，请点击标签页刷新后重试" });
        return;
      }
      learningSurfaceRecovery.set(contents.id, expectedUrl);
      recordScriptActivity({ at: Date.now(), kind: "status", text: "助手面板未完成初始化，正在自动恢复" });
      contents.reload();
    }).catch(() => undefined);
  }, 4_000);
};

const verifyWisdomTreeGuideContent = (contents: Electron.WebContents, expectedUrl: string): void => {
  let parsed: URL;
  try {
    parsed = new URL(expectedUrl);
  } catch {
    return;
  }
  if (parsed.hostname.toLowerCase() !== "onlineweb.zhihuishu.com" || wisdomTreeRouteScope(expectedUrl) !== "guide") return;

  const previous = wisdomTreeGuideTimers.get(contents.id);
  if (previous) clearTimeout(previous);
  const timer = setTimeout(() => {
    wisdomTreeGuideTimers.delete(contents.id);
    if (contents.isDestroyed() || contents.getURL() !== expectedUrl) return;
    void contents.executeJavaScript(`(() => {
      const text = String(document.body?.innerText || "").replace(/\\s+/g, " ");
      const hasCourseShell = /共享课|翻转课|兴趣课|智慧课程/.test(text);
      const hasCourseEntry = /成绩分析|作业考试|加入课程|课程退课/.test(text);
      return { ready: hasCourseShell && hasCourseEntry, textLength: text.length };
    })()`, false).then((result) => {
      if (result?.ready === true) {
        wisdomTreeGuideRecovery.delete(contents.id);
        return;
      }
      if (wisdomTreeGuideRecovery.get(contents.id) === expectedUrl) {
        recordScriptActivity({ at: Date.now(), kind: "status", text: "智慧树课程列表仍未完成加载，请点击标签页刷新" });
        return;
      }
      // 在线学堂偶发只渲染头部和页脚，课程接口初始化并未执行。只对同一地址恢复一次，
      // 不跳回公开首页，也不在正常的慢网络下无限刷新。
      wisdomTreeGuideRecovery.set(contents.id, expectedUrl);
      recordScriptActivity({ at: Date.now(), kind: "status", text: "智慧树课程列表未完成初始化，正在自动恢复" });
      contents.reload();
    }).catch(() => undefined);
  }, 4_500);
  wisdomTreeGuideTimers.set(contents.id, timer);
};

const createTabManager = (window: BrowserWindow): TabManager => new TabManager(window, {
  appVersion: app.getVersion(),
  isNavigable: (url) => asNavigableUrl(url) !== undefined,
  registerKind: (webContentsId, kind, platformId) => {
    contentsKind.set(webContentsId, kind);
    if (platformId) contentsLearningPlatform.set(webContentsId, platformId);
    const contents = webContents.fromId(webContentsId);
    if (kind === "learning" && contents) learningPageActions.attach(contents);
  },
  openExternally,
  onWindowOpen: (kind, url) => {
    // 拾间AI 标签里点出来的站内链接，去主站标签看
    if (kind !== "assistant" || !asSiteUrl(url)) return false;
    openSiteUrl(url);
    return true;
  },
  registerPopupBridge: (webContentsId) => { popupBridges.add(webContentsId); },
  onNavigation: noteSiteNavigation,
  onInPageNavigation: recoverLearningAssistantAfterSpaNavigation,
  onDidFinishLoad: (contents) => {
    verifyWisdomTreeGuideContent(contents, contents.getURL());
    void injectMatchingScripts(contents);
  },
  onChange: (tabsState, activeId) => broadcast("tabs:changed", { tabs: tabsState, activeId })
});

// 主窗口不用系统标题栏：外壳的标签栏就是标题栏。Windows 的最小化/最大化/关闭
// 由系统画在标签栏右端（底色透明，叠在外壳自己的标签栏上），macOS 的红绿灯
// 挪进标签栏左端。两端颜色与 src/shell/style.css 的 --page、--text-2 保持一致。
const shellPalette = () => nativeTheme.shouldUseDarkColors
  ? { page: "#0e1012", symbol: "#b0b7c1" }
  : { page: "#f2f3f5", symbol: "#4e5661" };

const titleBarOverlay = (): Electron.TitleBarOverlayOptions => ({
  color: "#00000000",
  symbolColor: shellPalette().symbol,
  height: CHROME_HEIGHT
});

const openMainWindow = async (options: { show?: boolean } = {}): Promise<void> => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    return;
  }
  const isMac = process.platform === "darwin";
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 860,
    minHeight: 600,
    title: branding.windowTitle,
    backgroundColor: shellPalette().page,
    show: options.show !== false,
    autoHideMenuBar: true,
    titleBarStyle: "hidden",
    ...(isMac
      ? { trafficLightPosition: { x: 14, y: Math.round((CHROME_HEIGHT - 16) / 2) } }
      : { titleBarOverlay: titleBarOverlay() }),
    webPreferences: {
      preload: path.join(__dirname, "shell-preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false
    }
  });
  const window = mainWindow;
  window.on("close", (event) => {
    if (quitting || !tray || !closeToTray) return;
    event.preventDefault();
    window.hide();
  });
  window.once("closed", () => {
    tabs?.destroy();
    tabs = undefined;
    mainWindow = undefined;
  });
  enableClipboardMenu(window);
  // 跟随系统切换深浅色时，窗口按钮的图标色与窗口底色一起换
  const applyTheme = (): void => {
    if (window.isDestroyed()) return;
    window.setBackgroundColor(shellPalette().page);
    if (!isMac) window.setTitleBarOverlay(titleBarOverlay());
  };
  nativeTheme.on("updated", applyTheme);
  window.once("closed", () => nativeTheme.off("updated", applyTheme));
  // macOS 全屏时系统收起红绿灯，标签栏左侧的留白也要撤掉
  const sendFullscreen = (fullscreen: boolean) => () => {
    if (!window.isDestroyed()) window.webContents.send("window:fullscreen", fullscreen);
  };
  window.on("enter-full-screen", sendFullscreen(true));
  window.on("leave-full-screen", sendFullscreen(false));
  await window.loadFile(resolveAsset("src", "shell", "index.html"));

  // 首启引导还没走完时先不建标签：内容视图永远盖在外壳页面之上，
  // 建了就会把引导页压住。走完引导再补建。
  const { onboarded } = await readPreferences();
  if (onboarded) await createTabs(window);
};

// 拾间AI 标签第一次切过去才加载。加载不出来就收回，人回到主站标签看离线提示，下次再切过来重试。
const loadAssistant = async (contents: Electron.WebContents): Promise<void> => {
  try {
    await contents.loadURL(assistantUrl());
  } catch (error) {
    const reason = error as { code?: string; errno?: number };
    // 页面自己又跳了一下也以 ERR_ABORTED 收尾，不算失败
    if (reason?.code === "ERR_ABORTED" || reason?.errno === -3) return;
    console.error("拾间AI 标签加载失败：", error);
    tabs?.resetAssistant();
  }
};

/** 节点要用的 AI 浏览器就是主窗口里的一个标签。主窗口被关掉了（macOS）就先悄悄建回来。 */
const nodeBrowserHost: NodeBrowserHost = {
  ensure: async (target) => {
    if (!mainWindow || mainWindow.isDestroyed()) await openMainWindow({ show: false });
    if (!tabs) throw new Error("桌面端窗口还没准备好");
    const contents = tabs.ensureAgentTab(target);
    tabs.setAgentActivity(agentActivity.busy, agentActivity.text);
    return contents;
  },
  current: () => tabs?.agentContents(),
  reveal: () => {
    void openMainWindow().then(() => tabs?.revealAgentTab());
  },
  setActivity: (busy, text) => {
    agentActivity = { busy, text };
    tabs?.setAgentActivity(busy, text);
  }
};

const createTabs = async (window: BrowserWindow): Promise<void> => {
  if (tabs) return;
  tabs = createTabManager(window);
  tabs.openToolsTab();
  tabs.openAssistantTab(loadAssistant);
  tabs.addResourcesEntry(new URL("/services/red-resources", oauthConfig.origin).href);
  await tabs.openSiteTab(loadSite);
};

const openLearningPage = async (requestedPlatform: unknown = "chaoxing"): Promise<void> => {
  const platformId = typeof requestedPlatform === "string"
    && learningPlatforms.some((platform) => platform.id === requestedPlatform)
    ? requestedPlatform as LearningPlatformId
    : undefined;
  const url = platformId ? learningPlatformUrl(platformId) : undefined;
  if (!platformId || !url) throw new Error("不支持这个网课平台");
  const availability = await getLearningPlatformAvailability(true);
  if (!availability[platformId]) {
    const platform = learningPlatforms.find((item) => item.id === platformId);
    throw new Error(`${platform?.name ?? "这个网课平台"}当前已由管理员暂时停用`);
  }
  const policy = await getLearningAssistantPolicy();
  if (policy.requiresLogin) {
    // 这里只判断 token，没必要为了开标签再拉一次资料
    const auth = await getOAuthStatus({ refreshUser: false });
    if (!auth.loggedIn) throw new Error("限时免登录已结束，请先完成登录");
  }
  await openMainWindow();
  const kind: AssistantKind = platformId === "zhihuishu" ? "zhihuishu" : platformId === "chaoxing" ? "chaoxing" : platformId === "weban" ? "weban" : "multiplatform";
  const check = kind === "zhihuishu" ? assistantUpdates().check(kind) : checkCloudUserScript(kind);
  // A slow/offline update service must never prevent using the local assistant.
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([check, new Promise<void>(resolve => { timer = setTimeout(resolve, 1500); })]);
  if (timer) clearTimeout(timer);
  if (platformId === "zhihuishu") {
    const existing = (tabs?.contentsOfKind("workbench").length ?? 0) > 0;
    await prepareZhihuishu(existing);
    try { await tabs?.openZhihuishuTab(zhihuishuPage()); }
    catch (error) {
      if (existing) throw error;
      for (const tab of tabs?.getState().tabs.filter(t => t.kind === "workbench") ?? []) tabs?.close(tab.id);
      await assistantUpdates().rollback("zhihuishu"); await prepareZhihuishu(false);
      await tabs?.openZhihuishuTab(zhihuishuPage());
    }
  } else await tabs?.openLearningTab(url, { platformId });
};

// 授权页开在应用内窗口，与主站共用会话：用户在主站已登录的话这里直接过。
// silent 时窗口不显示 —— 服务端认得出 cookie 就会直接签发 code 并跳回本机回调，
// 整个过程用户看不见；认不出来会跳登录页，那时候立刻收手。
const openAuthorizeWindow: AuthorizeOpener = async (authorizeUrl, callbackOrigin, options) => {
  const window = new BrowserWindow({
    width: 520,
    height: 720,
    parent: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
    modal: false,
    show: !options.silent,
    title: "授权登录",
    backgroundColor: "#f8fafc",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false
    }
  });
  // 回环回调是 http 且不在任何白名单里，只对这一个窗口、这一次登录放行。
  // id 必须现在就取下来：closed 回调触发时窗口已经销毁，那时再读
  // window.webContents 会抛 "Object has been destroyed"。
  const authContentsId = window.webContents.id;
  navigationOverrides.set(authContentsId, createAuthNavigationRule(callbackOrigin));
  let settled = false;

  // 静默授权只有"服务端凭 cookie 当场放行"这一种成功路径。一旦跳到登录页，
  // 说明主站会话也没了 —— 必须立刻结束，否则这个看不见的窗口会挂到超时，
  // 期间用户点"登录"会被"已开始新的登录流程"顶掉。
  if (options.silent) {
    const bail = (_event: Electron.Event, url: string): void => {
      try {
        if (new URL(url).pathname.startsWith("/login")) abortOAuthLogin();
      } catch {
        // 地址解析不了就不管，交给超时兜底
      }
    };
    window.webContents.on("will-navigate", bail);
    window.webContents.on("will-redirect", bail);
    window.webContents.on("did-navigate", bail);
  }
  window.once("closed", () => {
    navigationOverrides.delete(authContentsId);
    // 用户手动关窗时要把等待中的登录 Promise 结掉，否则要挂到 5 分钟超时
    if (!settled) abortOAuthLogin();
  });
  // 不能 await：授权页会自己一路跳到本机回调地址，登录一成功这个窗口就被销毁，
  // 于是这次导航必然以 ERR_ABORTED 收尾。那是预期结果 ——
  // 之前 await 它，等于把"登录成功"报成了"登录失败"。
  window.loadURL(authorizeUrl).catch(() => undefined);
  return {
    close: () => {
      settled = true;
      if (!window.isDestroyed()) window.destroy();
    }
  };
};

const createTray = (): void => {
  const source = nativeImage.createFromPath(resolveAsset("assets", "tray-icon.png"));
  if (source.isEmpty()) return;
  // 托盘图源是 512×512 的品牌图，直接交给系统会被拉伸得很糊
  const icon = source.resize({ width: 16, height: 16, quality: "best" });
  tray = new Tray(icon);
  refreshTray();
  tray.on("double-click", () => void openMainWindow());
};

// 托盘常驻，所以它得随时反映校园网状态 —— 不然用户看不出后台在干什么
const refreshTray = (state?: CampusState): void => {
  if (!tray) return;
  const campus = state ?? campusNet?.getState();
  const summary = campus && campus.status !== "disabled" ? `校园网：${campus.message}` : "校园网自动连接未启用";
  tray.setToolTip(`${branding.productName}\n${summary}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: summary, enabled: false },
    { type: "separator" },
    { label: "打开药大拾间", click: () => void openMainWindow() },
    {
      label: "打开网课平台",
      submenu: learningPlatforms.map((platform) => ({
        label: platform.name,
        click: () => void openLearningPage(platform.id)
          .catch((error) => console.error(`打开${platform.name}失败`, error)),
      })),
    },
    {
      label: "立即连接校园网",
      enabled: Boolean(campus?.hasCredential),
      click: () => void campusNet?.loginNow().catch((error) => console.error("校园网登录失败", error))
    },
    { type: "separator" },
    { label: "退出", click: () => { quitting = true; app.quit(); } }
  ]));
};

const buildApplicationMenu = (): void => {
  // Windows 的传统菜单栏平时虽被隐藏，单按 Alt 仍会突然把它唤出来，
  // 与客户端自己绘制的导航重复。macOS 需要系统级应用菜单，只有非 Mac
  // 平台彻底移除默认菜单；剪切、复制、粘贴仍由 Chromium 与右键菜单处理。
  if (process.platform !== "darwin") {
    Menu.setApplicationMenu(null);
    return;
  }
  const windowSubmenu: Electron.MenuItemConstructorOptions[] = [{ role: "reload", label: "重新加载" }];
  // 开发者工具只在开发期开放：打包版留着它等于给任意页面一个提权入口
  if (!app.isPackaged) windowSubmenu.push({ role: "toggleDevTools", label: "开发者工具" });
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(process.platform === "darwin"
      ? [{
          label: branding.productName,
          submenu: [
            { role: "about" as const, label: `关于${branding.productName}` },
            { type: "separator" as const },
            { role: "hide" as const, label: "隐藏" },
            { role: "hideOthers" as const, label: "隐藏其他" },
            { role: "unhide" as const, label: "全部显示" },
            { type: "separator" as const },
            { role: "quit" as const, label: `退出${branding.productName}` }
          ]
        }]
      : [{ label: "应用", submenu: [{ role: "quit" as const, label: "退出" }] }]),
    {
      label: "编辑",
      submenu: [
        { role: "undo", label: "撤销" },
        { role: "redo", label: "重做" },
        { type: "separator" },
        { role: "cut", label: "剪切" },
        { role: "copy", label: "复制" },
        { role: "paste", label: "粘贴" },
        { role: "selectAll", label: "全选" }
      ]
    },
    { label: "窗口", submenu: windowSubmenu }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
};

/* ------------------------------------------------------------- 生命周期 */

const applyNavigationPolicy = (contents: Electron.WebContents): void => {
  const guard = (event: Electron.Event, url: string): void => {
    // 拾间节点的浏览器有自己的一套规则（只去公网网页），不走下面的站点白名单，
    // 被拦下的地址也绝不能改开成应用里的标签
    const nodeVerdict = personalNode?.judgeNavigation(contents.id, url);
    if (nodeVerdict) {
      if (nodeVerdict === "deny") event.preventDefault();
      return;
    }
    // 弹窗中转窗口只是用来拿最终地址的，它跳到哪都不替它另开标签
    if (popupBridges.has(contents.id)) return;
    // 外壳自己用 file:// 加载，不受站点白名单约束
    if (url.startsWith("file://")) return;
    // 拾间AI 标签只待在 /search：整页跳去站内别处的，改到主站标签
    if (contentsKind.get(contents.id) === "assistant") {
      const site = asSiteUrl(url);
      if (site && site.pathname !== "/search") {
        event.preventDefault();
        void tabs?.navigateSite(site.href);
        return;
      }
    }
    if (navigationOverrides.get(contents.id)?.(url)) return;
    // 学习通标签里页面自身的跳转全部放行：超星登录会连跳好几个白名单外的域名，
    // 把它踢去外部浏览器会直接把会话断在半路。
    // 脚本注入与特权桥不受影响 —— 那两件事始终只看 injectableHosts。
    // 明文 http 也放行：超星登录链路中间有一跳是 http，只认 https 会把登录踢去系统浏览器。
    if (contentsKind.get(contents.id) === "learning" && parseWebUrl(url)) return;
    if (asNavigableUrl(url)) return;
    event.preventDefault();
    // 页面里点出来的链接一律留在应用内开新标签，不丢给系统浏览器。
    // "不是通用浏览器"的边界靠没有地址栏来守：用户没有任何入口主动输网址。
    if (parseWebUrl(url)) {
      void tabs?.openLearningTab(url, { trusted: true });
      return;
    }
    // 剩下的是 mailto: 之类的非网页协议，直接丢弃
    console.warn(`忽略非网页协议地址：${url}（来源标签 ${contentsKind.get(contents.id) ?? "未知"}）`);
  };
  contents.on("will-navigate", guard);
  contents.on("will-redirect", guard);
  contents.setWindowOpenHandler(({ url }) => {
    if (personalNode?.handleWindowOpen(contents.id, url)) return { action: "deny" };
    // 授权窗口里的跳转按自己的规则留在原窗口，不另开
    if (navigationOverrides.get(contents.id)?.(url)) return { action: "allow" };
    routeUrl(url);
    return { action: "deny" };
  });
  contents.on("will-attach-webview", (event) => event.preventDefault());
  contents.on("destroyed", () => {
    revokeGrants(contents.id);
    learningPageActions.detach(contents.id);
    popupBridges.delete(contents.id);
    contentsKind.delete(contents.id);
    contentsLearningPlatform.delete(contents.id);
    injectedLearningScopes.delete(contents.id);
    learningSurfaceRecovery.delete(contents.id);
    wisdomTreeGuideRecovery.delete(contents.id);
    const timer = learningSpaReloadTimers.get(contents.id);
    if (timer) clearTimeout(timer);
    learningSpaReloadTimers.delete(contents.id);
    const guideTimer = wisdomTreeGuideTimers.get(contents.id);
    if (guideTimer) clearTimeout(guideTimer);
    wisdomTreeGuideTimers.delete(contents.id);
  });
  // 页面加载失败本来是完全静默的，表现为"窗口开着但一片空白"
  contents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (isMainFrame) console.error(`页面加载失败：${validatedURL} (${errorCode} ${errorDescription})`);
  });
};

// 安装、卸载、覆盖升级都交给 NSIS 安装包（build/installer.nsh），应用自己不再碰。
//
// 正式版要在建任何窗口、读写开机自启之前定下 AppUserModelId；
// NSIS 建的开始菜单与桌面快捷方式带着同一个 ID（build.appId）。
if (process.platform === "win32") {
  app.setAppUserModelId(branding.appUserModelId);
}

if (!app.requestSingleInstanceLock()) {
  // 不说一声就退的话，表现是"双击没反应、日志空白"，很难判断到底是崩了还是被锁住了
  console.log("已有一个实例在运行，本次启动退出并把窗口交给它");
  app.quit();
} else {
  app.on("second-instance", () => {
    // 窗口收在托盘里且处于最小化时，只 show 是不够的
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isMinimized()) mainWindow.restore();
    void openMainWindow();
  });

  app.on("web-contents-created", (_event, contents) => applyNavigationPolicy(contents));

  app.whenReady().then(async () => {
    // 已下载的更新只在下一次主动启动时安装。用户本次选择“退出”必须真的退出，
    // 不能在退出流程里启动安装器并把应用再次拉起来。
    if (supportsAutomaticInstallerUpdates) {
      const pending = await restorePendingUpdate();
      if (pending.stage === "ready" && runPendingUpdate()) {
        quitting = true;
        app.exit(0);
        return;
      }
    }

    buildApplicationMenu();

    // 上次覆盖安装时旧版正开着，那些文件当时只能改名不能删，现在收拾掉
    if (process.platform === "win32") void sweepReplacedFiles();

    // 让主站能识别出这是桌面端，与 CPUWebScheduleApp / CPUWebHarmonyApp 同一套约定
    // 同时摘掉 Electron/x.x.x 标记：部分平台（安全微伴等）的 WAF 检测到该字段会拦截所有 API 请求。
    session.defaultSession.setUserAgent(
      `${session.defaultSession.getUserAgent().replace(/ Electron\/[\d.]+/, '')} ${branding.userAgentTag}/${app.getVersion()}`
    );

    // 默认拒绝所有权限请求，只放行视频全屏
    const allowPermission = (permission: string): boolean => permission === "fullscreen";
    session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) => callback(allowPermission(permission)));
    session.defaultSession.setPermissionCheckHandler((_contents, permission) => allowPermission(permission));

    const preferences = await readPreferences();
    closeToTray = preferences.closeToTray;
    applyLaunchOnLogin(preferences.launchOnLogin, preferences.startMinimized);

    ipcMain.handle("app:info", () => ({
      productName: branding.productName,
      version: app.getVersion(),
      origin: oauthConfig.origin,
      learningUrl,
      siteLoaded,
      platform: process.platform
    }));
    ipcMain.handle("app:get-preferences", () => readPreferences());
    ipcMain.handle("app:set-preferences", async (_event, patch: unknown) => {
      const next = await writePreferences((patch ?? {}) as Record<string, never>);
      closeToTray = next.closeToTray;
      applyLaunchOnLogin(next.launchOnLogin, next.startMinimized);
      return next;
    });
    ipcMain.handle("site:open-external", (_event, url: unknown) => {
      if (typeof url === "string") openExternally(url);
    });
    ipcMain.handle("site:copy-text", (_event, text: unknown) => {
      if (typeof text === "string") clipboard.writeText(text);
    });
    ipcMain.handle("app:check-update", async () => {
      const info = await checkForUpdate();
      if (info.hasUpdate) broadcast("app:update-available", info);
      return info;
    });

    /* ---------------------------------------------------------- 自动更新 */
    onUpdateState((value: UpdateState) => {
      broadcast("update:state", value);
      // 只在"下好了"这一刻提示一次。下载全程静默 —— 用户没要求过这次更新，
      // 中途弹窗只会打断他，而下载失败也不值得惊动他，下次开机再试。
      if (value.stage === "ready") {
        try {
          if (Notification.isSupported()) {
            const notification = new Notification({
              title: "药大拾间已准备好更新",
              body: `v${value.latest} 已下载完成，下次启动时自动安装。`
            });
            notification.on("click", () => void openMainWindow());
            notification.show();
          }
        } catch {
          // 通知失败不影响更新本身
        }
      }
    });
    ipcMain.handle("update:state", () => getUpdateState());
    ipcMain.handle("update:check-now", () =>
      supportsAutomaticInstallerUpdates ? checkAndDownload() : getUpdateState()
    );
    // 用户点"立即重启更新"：安装器会自己关掉旧版并在装完后拉起新版
    ipcMain.handle("update:install-now", async () => {
      if (!supportsAutomaticInstallerUpdates) return false;
      await flushBrowserSession();
      if (!runPendingUpdate()) return false;
      quitting = true;
      // Cookie 和站点存储已经显式刷盘；再留一点时间让安装器完成解压启动。
      setTimeout(() => app.exit(0), 500);
      return true;
    });
    ipcMain.handle("app:open-update", (_event, url: unknown) => {
      if (typeof url === "string") openUpdateDownload(url);
    });
    ipcMain.handle("site:reload", async () => {
      const contents = tabs?.contentsOfKind("site")[0];
      if (!contents) return { siteLoaded: false, siteError: "" };
      await loadSite(contents);
      return { siteLoaded, siteError };
    });

    /* ---------------------------------------------------------------- 标签 */
    ipcMain.handle("shell:boot", () => ({
      productName: branding.productName,
      version: app.getVersion(),
      origin: oauthConfig.origin,
      siteLoaded,
      siteError,
      chromeHeight: CHROME_HEIGHT,
      platform: process.platform,
      onboarded: preferences.onboarded
    }));
    ipcMain.handle("app:complete-onboarding", async (_event, patch: unknown) => {
      const settings = (patch ?? {}) as { launchOnLogin?: boolean; campusNetEnabled?: boolean };
      const saved = await writePreferences({
        onboarded: true,
        ...(typeof settings.launchOnLogin === "boolean" ? { launchOnLogin: settings.launchOnLogin } : {}),
        ...(typeof settings.campusNetEnabled === "boolean"
          ? { campusNet: { enabled: settings.campusNetEnabled } as never }
          : {})
      });
      closeToTray = saved.closeToTray;
      applyLaunchOnLogin(saved.launchOnLogin, saved.startMinimized);
      campusNet?.updateSettings(saved.campusNet);
      if (mainWindow && !mainWindow.isDestroyed()) await createTabs(mainWindow);
      return { onboarded: true };
    });

    ipcMain.handle("zhihuishu:request", async (event, action: unknown, input: unknown) => {
      if (!isAuthorizedZhihuishuRequest(event, contentsKind.get(event.sender.id))) {
        return { ok: false, error: "此页面无权访问本机工作台" };
      }
      if (action === "home") { tabs?.openToolsTab(); return { ok: true }; }
      // Retain the existing platform availability/login gate for task mutations.
      if (["login", "start", "refresh"].includes(String(action))) {
        const availability = await getLearningPlatformAvailability(true);
        const policy = await getLearningAssistantPolicy();
        if (!availability.zhihuishu || (policy.requiresLogin && !(await getOAuthStatus({ refreshUser: false })).loggedIn)) {
          shutdownZhihuishu();
          return { ok: false, error: "智慧树助手暂不可用，请检查平台开关或客户端登录状态" };
        }
      }
      return zhihuishuRequest(action, input);
    });
    ipcMain.handle("tabs:state", () => tabs?.getState() ?? { tabs: [], activeId: "" });
    ipcMain.handle("tabs:activate", (_event, id: unknown) => { if (typeof id === "string") tabs?.activate(id); });
    ipcMain.handle("tabs:close", (_event, id: unknown) => { if (typeof id === "string") tabs?.close(id); });
    ipcMain.handle("tabs:reload", (_event, id: unknown) => { if (typeof id === "string") tabs?.reload(id); });
    ipcMain.handle("tabs:go-back", (_event, id: unknown) => { if (typeof id === "string") tabs?.goBack(id); });
    ipcMain.handle("tabs:go-forward", (_event, id: unknown) => { if (typeof id === "string") tabs?.goForward(id); });
    ipcMain.handle("tabs:stop", (_event, id: unknown) => { if (typeof id === "string") tabs?.stop(id); });
    ipcMain.handle("tabs:open-assistant", () => tabs?.showAssistant() ?? false);
    ipcMain.handle("tabs:open-home", () => tabs?.navigateSite(new URL("/", oauthConfig.origin).href) ?? false);
    ipcMain.handle("tabs:set-muted", (_event, id: unknown, muted: unknown) => {
      if (typeof id === "string" && typeof muted === "boolean") tabs?.setMuted(id, muted);
    });
    ipcMain.handle("tabs:open-learning", (_event, platformId: unknown) => openLearningPage(platformId));
    ipcMain.handle("tabs:open-sponsor", () => tabs?.navigateSite(new URL("/profile#sponsor", oauthConfig.origin).href) ?? false);

    /* -------------------------------------------------------------- 校园网 */
    // 密码只单向进主进程：campus:state 永不返回密码，只回 hasCredential 与学号。
    const service = new CampusNetService(preferences.campusNet);
    campusNet = service;
    service.onChange((state) => {
      broadcast("campus:state-changed", state);
      refreshTray(state);
    });
    onCampusLog((entry) => broadcast("campus:log", entry));

    ipcMain.handle("campus:state", () => service.getState());
    ipcMain.handle("campus:settings", () => readPreferences().then((value) => value.campusNet));
    ipcMain.handle("campus:save-credential", (_event, studentId: unknown, password: unknown) =>
      service.saveCredential(studentId, password));
    ipcMain.handle("campus:clear-credential", () => service.clearCredential());
    ipcMain.handle("campus:update-settings", async (_event, patch: unknown) => {
      const saved = await writePreferences({ campusNet: (patch ?? {}) as never });
      service.updateSettings(saved.campusNet);
      return saved.campusNet;
    });
    ipcMain.handle("campus:login-now", () => service.loginNow());
    ipcMain.handle("campus:check-now", () => service.checkNow());
    ipcMain.handle("campus:logs", (_event, limit: unknown) =>
      readCampusLogs(typeof limit === "number" ? limit : 200));

    void pruneCampusLogs();
    await service.start();

    // 合盖唤醒、锁屏解锁之后立刻探一次，不干等下一个轮询周期
    const checkNow = (): void => void service.checkNow();
    powerMonitor.on("resume", checkNow);
    powerMonitor.on("unlock-screen", checkNow);

    /* --------------------------------------------- 网课平台「记住密码」 */
    const asLearningPlatformId = (value: unknown): LearningPlatformId | undefined =>
      typeof value === "string" && learningPlatforms.some((platform) => platform.id === value)
        ? value as LearningPlatformId
        : undefined;

    const platformRemembered = (
      value: Awaited<ReturnType<typeof readPreferences>>,
      platformId: LearningPlatformId,
    ): boolean => platformId === "chaoxing"
      ? (value.rememberLearning.chaoxing ?? value.rememberChaoxing)
      : value.rememberLearning[platformId] === true;

    const learningCredentialState = async () => {
      const preferences = await readPreferences();
      const availability = await getLearningPlatformAvailability(true);
      return Promise.all(learningPlatforms.map(async (platform) => {
        const credential = await readLearningCredential(platform.id);
        return {
          ...platform,
          enabled: availability[platform.id],
          remember: platformRemembered(preferences, platform.id),
          hasCredential: Boolean(credential),
          account: credential ? maskLearningAccount(credential.account) : "",
        };
      }));
    };

    const learningPlatformForSender = (event: Electron.IpcMainInvokeEvent): LearningPlatformId | undefined => {
      if (contentsKind.get(event.sender.id) !== "learning") return undefined;
      const platformId = contentsLearningPlatform.get(event.sender.id);
      const frameUrl = senderFrameUrl(event);
      if (!platformId || !frameUrl) return undefined;
      try {
        const url = new URL(frameUrl);
        return url.protocol === "https:" && isHostAllowed(url.hostname, learningCredentialHosts[platformId])
          ? platformId
          : undefined;
      } catch {
        return undefined;
      }
    };

    ipcMain.handle("learning-credentials:state", () => learningCredentialState());
    ipcMain.handle("learning-credentials:set-remember", async (_event, value: unknown, enabled: unknown) => {
      const platformId = asLearningPlatformId(value);
      if (!platformId) throw new Error("不支持这个网课平台");
      const remember = enabled === true;
      await writePreferences({
        rememberLearning: { [platformId]: remember },
        ...(platformId === "chaoxing" ? { rememberChaoxing: remember } : {}),
      });
      if (!remember) await clearLearningCredential(platformId);
      const state = await learningCredentialState();
      broadcast("learning-credentials:state-changed", state);
      return state;
    });
    ipcMain.handle("learning-credentials:clear", async (_event, value: unknown) => {
      const platformId = asLearningPlatformId(value);
      if (!platformId) throw new Error("不支持这个网课平台");
      await clearLearningCredential(platformId);
      const state = await learningCredentialState();
      broadcast("learning-credentials:state-changed", state);
      return state;
    });
    ipcMain.handle("learning-credentials:context", async (event) => {
      const platformId = learningPlatformForSender(event);
      if (!platformId) return null;
      const preferences = await readPreferences();
      if (!platformRemembered(preferences, platformId)) return null;
      return { platformId, credential: await readLearningCredential(platformId) };
    });
    ipcMain.handle("learning-credentials:offer", async (event, account: unknown, password: unknown) => {
      const platformId = learningPlatformForSender(event);
      if (!platformId) return;
      const preferences = await readPreferences();
      if (!platformRemembered(preferences, platformId)) return;
      if (typeof account !== "string" || typeof password !== "string") return;
      const trimmed = account.trim();
      if (!trimmed || !password || trimmed.length > 128 || password.length > 256) return;
      await writeLearningCredential(platformId, { account: trimmed, password });
      const state = await learningCredentialState();
      broadcast("learning-credentials:state-changed", state);
      if (platformId === "chaoxing") broadcast("chaoxing:state-changed", await chaoxingState());
    });

    /* ----------------------------------------- 旧版学习通接口兼容 */
    // 密码只有一个去处：学习通登录页的输入框。工具页拿到的账号是打码的、
    // 永远拿不到密码；下发明文凭据的 chaoxing:credential 只回应真的停在
    // 超星登录页上的学习通标签，其余来源一律回 null。

    const chaoxingState = async (): Promise<{ remember: boolean; hasCredential: boolean; account: string }> => {
      const preferences = await readPreferences();
      const credential = await readChaoxingCredential();
      return {
        remember: platformRemembered(preferences, "chaoxing"),
        hasCredential: Boolean(credential),
        account: credential ? maskChaoxingAccount(credential.account) : ""
      };
    };

    const isChaoxingLoginSender = (event: Electron.IpcMainInvokeEvent): boolean => {
      if (contentsKind.get(event.sender.id) !== "learning") return false;
      const frameUrl = senderFrameUrl(event);
      if (!frameUrl) return false;
      try {
        const url = new URL(frameUrl);
        return url.protocol === "https:" && url.hostname === chaoxingLoginHost;
      } catch {
        return false;
      }
    };

    ipcMain.handle("chaoxing:state", () => chaoxingState());
    ipcMain.handle("chaoxing:set-remember", async (_event, value: unknown) => {
      const remember = value === true;
      await writePreferences({ rememberChaoxing: remember, rememberLearning: { chaoxing: remember } });
      // 开关的语义是"要不要存"，不只是"要不要填"：关掉就删，不留死数据
      if (!remember) await clearChaoxingCredential();
      const state = await chaoxingState();
      broadcast("learning-credentials:state-changed", await learningCredentialState());
      return state;
    });
    ipcMain.handle("chaoxing:clear-credential", async () => {
      await clearChaoxingCredential();
      const state = await chaoxingState();
      broadcast("learning-credentials:state-changed", await learningCredentialState());
      return state;
    });
    // 登录页 preload 开页时调用：开关关着直接回 null，那边连输入框都不会碰
    ipcMain.handle("chaoxing:credential", async (event) => {
      if (!isChaoxingLoginSender(event)) return null;
      const { rememberChaoxing } = await readPreferences();
      if (!rememberChaoxing) return null;
      return { credential: await readChaoxingCredential() };
    });
    ipcMain.handle("chaoxing:offer-credential", async (event, account: unknown, password: unknown) => {
      if (!isChaoxingLoginSender(event)) return;
      const { rememberChaoxing } = await readPreferences();
      if (!rememberChaoxing) return;
      if (typeof account !== "string" || typeof password !== "string") return;
      const trimmed = account.trim();
      if (!trimmed || !password || trimmed.length > 128 || password.length > 256) return;
      await writeChaoxingCredential({ account: trimmed, password });
      // 工具页可能正开着，提示得跟着从"还没保存过"变成"已保存"
      broadcast("chaoxing:state-changed", await chaoxingState());
    });

    ipcMain.handle("userscript:fetch-text", async (event, nonce: unknown, url: unknown, options?: unknown): Promise<FetchTextResult> => {
      const script = await authorize(event, nonce);
      if (typeof url !== "string") throw new Error("请求地址无效");
      const target = parseHttpsUrl(url);
      if (!target) throw new Error("只允许 https 请求");

      const dependencies = [...script.requires, ...Object.values(script.resources)];
      const isDependency = dependencies.includes(url);
      if (isDependency) {
        const vendored = await vendoredDependency(url);
        if (vendored !== undefined) return { status: 200, statusText: "OK", text: vendored, responseHeaders: "", url };
      }

      // @connect 通配不再被接受：脚本必须逐条声明它要访问的域名
      const declared = script.connects.filter((rule) => rule !== "*");
      const connectAllowed = (candidate: URL): boolean => isHostAllowed(candidate.hostname, declared);
      const isAllowed = (candidate: URL): boolean => connectAllowed(candidate) || dependencies.includes(candidate.href);
      if (!isAllowed(target)) throw new Error("请求地址未在用户脚本元数据中声明");

      const settings = (options ?? {}) as { method?: unknown; headers?: unknown; body?: unknown; responseType?: unknown; timeout?: unknown };
      const method = typeof settings.method === "string" ? settings.method.toUpperCase() : "GET";
      if (!ALLOWED_METHODS.has(method)) throw new Error("不支持的请求方法");
      const timeoutMs = typeof settings.timeout === "number" && settings.timeout > 0
        ? Math.min(settings.timeout, limits.fetchTimeoutMs)
        : limits.fetchTimeoutMs;

      // 只有脚本注入范围内的正式网课站点才带它自己的会话 Cookie；
      // 平台外接口一律匿名请求。多平台引擎没有外部题库 @connect，正常情况下走不到后者。
      const withCookies = isHostAllowed(target.hostname, injectableHosts);

      const response = await requestWithPolicy(event.sender.session, target, isAllowed, {
        method,
        headers: sanitizeHeaders(settings.headers),
        body: typeof settings.body === "string" ? settings.body : undefined,
        timeoutMs,
        withCookies
      });

      const text = settings.responseType === "arraybuffer"
        ? response.body.toString("base64")
        : response.body.toString("utf8");
      return {
        status: response.status,
        statusText: response.statusText,
        text,
        responseHeaders: formatHeaders(response.headers),
        url: response.url
      };
    });

    ipcMain.handle("userscript:set-value", async (event, nonce: unknown, key: unknown, json: unknown) => {
      const script = await authorize(event, nonce);
      if (typeof key !== "string" || !key || key.length > 192) throw new Error("配置键无效");
      if (typeof json !== "string" || json.length > 256 * 1024) throw new Error("配置内容无效");
      let value: unknown;
      try {
        value = JSON.parse(json);
      } catch {
        throw new Error("配置内容无法解析");
      }
      // 两个内置助手都会用 GM_setValue("config", 完整配置) 回写设置。旧逻辑把整份对象
      // 存进了 scriptConfig.config，下一次启动 buildScriptConfig 根本读不到，造成“界面改了但
      // 重进页面失效”。这里只提取客户端明确允许编辑的平铺字段，既能持久化，也不让脚本
      // 借机塞入未审核的实现参数。
      const patch = key === "config"
        && (script.id === "builtin-chaoxing-helper" || script.id === "builtin-multiplatform-helper")
        && value !== null && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(EDITABLE_KEYS.map((editableKey) => [
            editableKey,
            buildScriptConfig(value as Record<string, unknown>)[editableKey],
          ]))
        : { [key]: value };
      const saved = await writePreferences({ scriptConfig: patch });
      broadcast("script:config-changed", saved.scriptConfig);
    });

    ipcMain.handle("userscript:delete-value", async (event, nonce: unknown, key: unknown) => {
      await authorize(event, nonce);
      if (typeof key !== "string" || !key || key.length > 192) throw new Error("配置键无效");
      const saved = await deleteScriptPreference(key);
      broadcast("script:config-changed", saved.scriptConfig);
    });

    ipcMain.handle("userscript:notify", async (event, nonce: unknown, title: unknown, body: unknown) => {
      await authorize(event, nonce);
      if (!Notification.isSupported()) return false;
      const safeTitle = typeof title === "string" ? title.slice(0, 80) : branding.learningTitle;
      const safeBody = typeof body === "string" ? body.slice(0, 500) : "";
      new Notification({ title: safeTitle || branding.learningTitle, body: safeBody }).show();
      return true;
    });

    ipcMain.handle("userscript:report", async (event, nonce: unknown, payload: unknown) => {
      await authorize(event, nonce);
      if (typeof payload !== "string" || payload.length > 8192) return;
      let parsed: unknown;
      try {
        parsed = JSON.parse(payload);
      } catch {
        return;
      }
      // 页面里的内容不可信，只放行已知形状，再转给渲染进程显示
      const entry = (parsed ?? {}) as { kind?: unknown; text?: unknown };
      const kind = entry.kind === "status" ? "status" : "log";
      const text = typeof entry.text === "string" ? entry.text.slice(0, 500) : "";
      if (!text) return;
      recordScriptActivity({ at: Date.now(), kind, text });
    });

    // 返回生效后的完整配置，不是用户覆盖项。存的只有覆盖项，全新安装时是空对象，
    // 直接抛给界面会让所有开关显示成关、数字框显示成空 —— 而脚本那边其实按默认值在跑。
    ipcMain.handle("script:get-config", async () => buildScriptConfig((await readPreferences()).scriptConfig));
    ipcMain.handle("script:set-config", async (_event, patch: unknown) => {
      const saved = await writePreferences({ scriptConfig: (patch ?? {}) as Record<string, unknown> });
      const effective = buildScriptConfig(saved.scriptConfig);
      broadcast("script:config-changed", effective);
      return effective;
    });
    ipcMain.handle("script:get-activity", (_event, limit: unknown) => ({
      status: latestScriptStatus,
      running: (tabs?.contentsOfKind("learning").length ?? 0) > 0,
      entries: scriptActivity.slice(-(typeof limit === "number" ? Math.min(Math.max(limit, 1), 200) : 80))
    }));
    onAssistantState((kind, state) => broadcast("assistant:update-state", { kind, ...state }));
    ipcMain.handle("assistant:get-states", () => assistantUpdates().states);
    ipcMain.handle("assistant:check", async (event, kind: unknown) => {
      if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame) throw new Error("不允许的调用来源");
      if (!["chaoxing", "multiplatform", "weban", "zhihuishu"].includes(String(kind))) throw new Error("不支持此助手");
      return assistantUpdates().check(kind as AssistantKind, true);
    });
    ipcMain.handle("script:get-update-state", () => scriptUpdateState);
    ipcMain.handle("script:get-update-states", () => ({
      chaoxing: scriptUpdateState,
      multiplatform: multiplatformScriptUpdateState,
      weban: webanScriptUpdateState,
    }));
    ipcMain.handle("script:check-update", (_event, kind: unknown) =>
      checkCloudUserScript(normalizeScriptUpdateKind(kind), true));

    ipcMain.handle("userscript:get-learning-policy", async (event, nonce: unknown) => {
      await authorize(event, nonce);
      return getLearningAssistantPolicy(true);
    });

    ipcMain.handle("userscript:request-ai", async (event, nonce: unknown, body: unknown) => {
      await authorize(event, nonce);
      const platformId = contentsLearningPlatform.get(event.sender.id);
      if (platformId && !(await getLearningPlatformAvailability(true))[platformId]) {
        const platform = learningPlatforms.find((item) => item.id === platformId);
        throw new Error(`${platform?.name ?? "当前网课平台"}已由管理员暂时停用`);
      }
      if (typeof body !== "string") throw new Error("AI 请求格式无效");
      const payload = sanitizeAiBody(body);
      const policy = await getLearningAssistantPolicy(true);
      const requestedMode = payload.reasoningEffort === "high" || payload.reasoningEffort === "max"
        ? payload.reasoningEffort
        : "low";
      const mode = policy.answerModes.find((item) => item.key === requestedMode);
      if (policy.accessMode === "guest-unlimited" && mode?.available === false) {
        throw new Error(`${mode.label}当前不参与限时免费，请在助手设置中选择已开放档位`);
      }
      let response: Response;
      if (policy.accessMode === "guest-unlimited") {
        response = await fetch(`${oauthConfig.origin}/api/site/learning-assistant/responses`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-cpu-desktop-client": "cpu-web-desktop",
            "x-cpu-desktop-version": app.getVersion()
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(120000)
        });
        // 后台可能恰好在客户端缓存的 15 秒内关闭临时策略。服务端会立即拒绝，
        // 此时重新取策略并落回账号模式，旧客户端缓存不能延长临时权限。
        if (response.status === 401 || response.status === 403) {
          learningAssistantPolicyCache = undefined;
          await getLearningAssistantPolicy(true);
          const session = await readOAuthSession();
          if (!session) {
            return { status: response.status, statusText: response.statusText, text: await response.text() };
          }
          response = await fetch(`${oauthConfig.origin}/api/oauth/v1/responses`, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              Authorization: `${session.tokenType} ${session.accessToken}`
            },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(120000)
          });
        }
      } else {
        const session = await readOAuthSession();
        if (!session) throw new Error("限时免登录已结束，请先完成 OAuth2 登录");
        response = await fetch(`${oauthConfig.origin}/api/oauth/v1/responses`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            Authorization: `${session.tokenType} ${session.accessToken}`
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(120000)
        });
      }
      return { status: response.status, statusText: response.statusText, text: await response.text() };
    });

    ipcMain.handle("userscript:capture-area", async (event, nonce: unknown, rect: unknown) => {
      await authorize(event, nonce);
      if (!rect || typeof rect !== "object") throw new Error("截图范围无效");
      const candidate = rect as Record<string, unknown>;
      const x = Math.max(0, Math.round(Number(candidate.x)));
      const y = Math.max(0, Math.round(Number(candidate.y)));
      const width = Math.round(Number(candidate.width));
      const height = Math.round(Number(candidate.height));
      if (![x, y, width, height].every(Number.isFinite) || width < 24 || height < 24) throw new Error("截图范围太小");
      if (width > 4096 || height > 4096 || width * height > 12_000_000) throw new Error("截图范围过大");
      const viewportWidth = Number(candidate.viewportWidth);
      const viewportHeight = Number(candidate.viewportHeight);
      let image: Electron.NativeImage;
      if (Number.isFinite(viewportWidth) && viewportWidth > 0 && Number.isFinite(viewportHeight) && viewportHeight > 0) {
        // DOM 指针坐标是 CSS 视口像素，而 capturePage 返回的 NativeImage 会受
        // Windows DPI 和页面缩放影响。先截完整视口，再按实际像素比裁剪，避免
        // 125%/150% 缩放时框选区域向右下方漂移。
        const fullImage = await event.sender.capturePage();
        const fullSize = fullImage.getSize();
        const scaleX = fullSize.width / viewportWidth;
        const scaleY = fullSize.height / viewportHeight;
        const cropX = Math.max(0, Math.min(fullSize.width - 1, Math.round(x * scaleX)));
        const cropY = Math.max(0, Math.min(fullSize.height - 1, Math.round(y * scaleY)));
        const cropWidth = Math.max(1, Math.min(fullSize.width - cropX, Math.round(width * scaleX)));
        const cropHeight = Math.max(1, Math.min(fullSize.height - cropY, Math.round(height * scaleY)));
        image = fullImage.crop({ x: cropX, y: cropY, width: cropWidth, height: cropHeight });
      } else {
        image = await event.sender.capturePage({ x, y, width, height });
      }
      const png = image.toPNG();
      if (!png.length || png.length > 8 * 1024 * 1024) throw new Error("截图生成失败或文件过大");
      return `data:image/png;base64,${png.toString("base64")}`;
    });

    ipcMain.handle("userscript:page-action", async (event, nonce: unknown, action: unknown) => {
      const script = await authorize(event, nonce);
      if (script.id !== "builtin-multiplatform-helper") throw new Error("当前脚本无权控制网课页面");
      return learningPageActions.perform(event.sender, action);
    });

    const node = createPersonalNode({
      origin: oauthConfig.origin,
      siteHost: new URL(oauthConfig.origin).hostname.toLowerCase(),
      getToken: async () => {
        const current = await readOAuthSession();
        if (current) return current.accessToken;
        // 令牌过期了就顺手静默续一次（有冷却，不会反复开授权窗口）
        await syncAuth();
        return (await readOAuthSession())?.accessToken ?? null;
      },
      onUnauthorized: async () => { await syncAuth({ force: true }); },
      onChange: (state) => {
        broadcast("personal-node:state-changed", state);
        pushNodeStateToSite(state);
      },
      parentWindow: () => (mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined),
      browserHost: nodeBrowserHost,
      recoverJwxt: () => recoverJwxtInSite()
    });
    personalNode = node;

    /* ---- 主站页面（主站标签、拾间AI 标签）能看到、能做的那一小部分 ---- */
    // 只给状态，不给工作文件夹路径和操作记录；开启要过一道系统确认框，网页自己开不了。
    const siteNodeState = (state: PersonalNodeState) => ({
      enabled: state.enabled,
      phase: state.phase,
      message: state.message,
      interactive: state.interactive,
      fullAccess: state.fullAccess,
      deviceName: state.deviceName,
      browsing: state.browsing,
      activity: state.activity
    });
    const sitePages = (): Electron.WebContents[] => [
      ...(tabs?.contentsOfKind("site") ?? []),
      ...(tabs?.contentsOfKind("assistant") ?? [])
    ].filter((contents) => !contents.isDestroyed() && Boolean(asSiteUrl(contents.getURL())));
    /* ---- 拾小间在后台读到学校登录过期：请一个已打开的主站页面静默续上 ---- */
    // 只请一个页面（优先主站标签），同时登录两次学校会要验证码。
    const jwxtRecoverWaiters = new Map<string, (ok: boolean) => void>();
    ipcMain.on("site:jwxt-recover-done", (event, id: unknown, ok: unknown) => {
      if (typeof id !== "string") return;
      const kind = contentsKind.get(event.sender.id);
      if (kind !== "site" && kind !== "assistant") return;
      jwxtRecoverWaiters.get(id)?.(ok === true);
    });
    function recoverJwxtInSite(): Promise<boolean> {
      const contents = sitePages()[0];
      if (!contents) return Promise.resolve(false);
      const id = randomUUID();
      return new Promise<boolean>((resolve) => {
        const finish = (ok: boolean) => {
          clearTimeout(timer);
          jwxtRecoverWaiters.delete(id);
          resolve(ok);
        };
        const timer = setTimeout(() => finish(false), 40_000);
        jwxtRecoverWaiters.set(id, finish);
        contents.send("site:jwxt-recover", id);
      });
    }
    function pushNodeStateToSite(state: PersonalNodeState): void {
      const payload = siteNodeState(state);
      for (const contents of sitePages()) contents.send("site:node-state-changed", payload);
    }
    /** 这次调用是不是来自主站页面自己（顶层框架、地址在主站上）。 */
    const fromSitePage = (event: Electron.IpcMainInvokeEvent): boolean => {
      const kind = contentsKind.get(event.sender.id);
      if (kind !== "site" && kind !== "assistant") return false;
      const frame = event.senderFrame;
      return Boolean(frame) && frame === event.sender.mainFrame && Boolean(asSiteUrl(frame!.url));
    };
    ipcMain.handle("site:node-state", async (event) => (fromSitePage(event) ? siteNodeState(await node.getState()) : null));
    ipcMain.handle("site:node-enable", async (event) => {
      if (!fromSitePage(event)) return null;
      const current = await node.getState();
      if (current.enabled) return siteNodeState(current);
      const options: Electron.MessageBoxOptions = {
        type: "question",
        buttons: ["开启", "取消"],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
        title: "开启拾间节点",
        message: "让拾间AI 的任务使用这台电脑？",
        detail: "开启后，你账号下的拾间AI 任务可以在“AI 浏览器”标签里打开和操作网页，并在工作文件夹里读写文件。\n\n密码、验证码和支付信息不会代填。随时可以在“工具 → 拾间节点”里关掉。"
      };
      const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
      const choice = parent ? await dialog.showMessageBox(parent, options) : await dialog.showMessageBox(options);
      if (choice.response !== 0) return siteNodeState(await node.getState());
      return siteNodeState(await node.setEnabled(true));
    });
    /** 打开“完全权限”一律先过这道系统确认框，网页和设置页都绕不过去。默认按钮是取消。 */
    const confirmFullAccess = async (): Promise<boolean> => {
      const options: Electron.MessageBoxOptions = {
        type: "warning",
        buttons: ["开启完全权限", "取消"],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
        title: "开启完全权限",
        message: "让拾间AI 的任务完全使用这台电脑？",
        detail: "开启后，你账号下的拾间AI 任务可以在这台电脑上运行命令、安装和启动程序，读取和修改任何你自己能打开的文件，不再限于工作文件夹。\n\n任务读到的网页内容可能把它带偏，做错的操作不一定能撤回。重要文件请先备份；不需要时随时可以在“工具 → 拾间节点”里关掉。\n\n网页上的密码、验证码和支付信息仍然不会代填。"
      };
      const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
      const choice = parent ? await dialog.showMessageBox(parent, options) : await dialog.showMessageBox(options);
      return choice.response === 0;
    };
    const setFullAccess = async (enabled: boolean): Promise<PersonalNodeState> => {
      const current = await node.getState();
      if (current.fullAccess === enabled) return current;
      if (enabled && !(await confirmFullAccess())) return node.getState();
      return node.setFullAccess(enabled);
    };
    // 网页只能请求打开（要过确认框），不能替用户关：关是设置页里的事
    ipcMain.handle("site:node-full-access", async (event) => {
      if (!fromSitePage(event)) return null;
      const current = await node.getState();
      if (!current.enabled) return siteNodeState(current);
      return siteNodeState(await setFullAccess(true));
    });
    ipcMain.handle("site:node-open-settings", (event) => {
      if (!fromSitePage(event)) return;
      tabs?.openToolsTab();
      broadcast("tools:show-pane", "node");
    });
    ipcMain.handle("site:node-show-browser", (event) => { if (fromSitePage(event)) void node.openBrowser(); });
    ipcMain.handle("site:node-open-workspace", (event) => { if (fromSitePage(event)) void node.openWorkspace(); });
    ipcMain.handle("site:open-in-site", (event, pathValue: unknown) => {
      if (!fromSitePage(event)) return;
      const url = sitePathUrl(pathValue);
      if (url) openSiteUrl(url);
    });
    ipcMain.handle("site:open-assistant", (event, pathValue: unknown) => {
      if (fromSitePage(event)) tabs?.showAssistant(assistantUrl(pathValue));
    });
    ipcMain.handle("personal-node:state", () => node.getState());
    ipcMain.handle("personal-node:set-enabled", (_event, enabled: unknown) => node.setEnabled(enabled === true));
    ipcMain.handle("personal-node:set-interactive", (_event, enabled: unknown) => node.setInteractive(enabled === true));
    ipcMain.handle("personal-node:set-full-access", (_event, enabled: unknown) => setFullAccess(enabled === true));
    ipcMain.handle("personal-node:choose-workspace", () => node.chooseWorkspace());
    ipcMain.handle("personal-node:reset-workspace", () => node.resetWorkspace());
    ipcMain.handle("personal-node:open-workspace", () => node.openWorkspace());
    ipcMain.handle("personal-node:open-browser", (_event, url: unknown) => node.openBrowser(url));
    ipcMain.handle("personal-node:clear-browser-data", () => node.clearBrowserData());
    ipcMain.handle("personal-node:reconnect", () => node.reconnect());
    ipcMain.handle("personal-node:open-mcp-config", () => node.openMcpConfig());
    ipcMain.handle("personal-node:reload-mcp", () => node.reloadMcp());
    void node.start().catch((error) => console.error("拾间节点启动失败：", error));

    ipcMain.handle("oauth:login", () => startOAuthLogin(openAuthorizeWindow).then((session) => {
      node.authChanged();
      return {
        loggedIn: true,
        expiresAt: session.expiresAt,
        scope: session.scope,
        user: session.user
      };
    }));
    ipcMain.handle("oauth:status", () => getOAuthStatus());
    ipcMain.handle("oauth:sync", (_event, force: unknown) => syncAuth({ force: force === true }));
    // 额度规则由服务端下发：档位与系数都能被后台改，写死在客户端就会变成误导
    ipcMain.handle("oauth:quota-rules", async () => {
      try {
        const response = await fetch(new URL("/api/site/ai-quota-rules", oauthConfig.origin).toString(), {
          headers: { accept: "application/json" },
          signal: AbortSignal.timeout(10000)
        });
        if (!response.ok) return null;
        const payload = await response.json() as { data?: unknown };
        return payload.data ?? null;
      } catch {
        // 拿不到就不显示"怎么提升"那一段，不影响其余信息
        return null;
      }
    });
    ipcMain.handle("site:config", async () => {
      try {
        const response = await fetch(new URL("/api/site/config", oauthConfig.origin).toString(), {
          headers: { accept: "application/json" },
          signal: AbortSignal.timeout(10000)
        });
        if (!response.ok) return null;
        const payload = await response.json() as { data?: unknown };
        return payload.data ?? null;
      } catch {
        return null;
      }
    });
    ipcMain.handle("oauth:logout", async () => {
      shutdownZhihuishu();
      await logoutOAuth();
      node.authChanged();
      tabs?.closeAllLearningTabs();
      grants.clear();
    });
    ipcMain.handle("learning:open", (_event, platformId: unknown) => openLearningPage(platformId ?? "chaoxing"));

    createTray();
    // 开机自启且勾了静默启动时，只把托盘挂上，不弹窗
    const loginSettings = app.getLoginItemSettings();
    const launchedAtLogin = process.argv.includes("--startup")
      || (process.platform === "darwin" && loginSettings.wasOpenedAtLogin);
    const silentStart = preferences.startMinimized && launchedAtLogin && tray !== undefined;
    await openMainWindow({ show: !silentStart });
    const scripts = await getScripts();
    console.log(
      `${branding.productName} v${app.getVersion()} 已启动 · 主站 ${oauthConfig.origin}`
      + ` · ${tabs ? (siteLoaded ? "主站已加载" : "主站不可达，已显示离线提示") : "等待首启引导完成"}`
      + ` · 已载入 ${scripts.length} 个用户脚本`
    );
    app.on("activate", () => void openMainWindow());

    // 启动后延后查一次更新：这批用户不会主动去看有没有新版，
    // 而超星一改版脚本就失效，得让他们知道。
    // 静默下载在后台跑，下好了才提示；失败就等下一轮，不打扰。
    if (supportsAutomaticInstallerUpdates) {
      setTimeout(() => void checkAndDownload(), 8000).unref?.();
      // 长期开着的实例（这个应用常驻托盘）也要能拿到更新，每 6 小时再探一次
      setInterval(() => void checkAndDownload(), 6 * 60 * 60 * 1000).unref?.();
    }
    // Component checks now happen on use. Do not download unused assistants at startup.

  }).catch((error) => {
    // 没有这个 catch 的话，启动期任何异常都会变成被吞掉的 unhandled rejection，
    // 表现为"进程静默退出、没有任何输出"，完全无从排查。
    console.error("启动失败：", error);
  });

  app.on("before-quit", (event) => {
    quitting = true;
    campusNet?.stop();
    shutdownZhihuishu();
    personalNode?.shutdown();
    if (exitPreparationStarted) return;

    // Chromium 会延迟写 Cookie 与 localStorage。这里先拦住退出并完成落盘。
    // 已下载的更新留到下次用户主动启动客户端时再安装，本次退出绝不拉起新进程。
    event.preventDefault();
    exitPreparationStarted = true;
    void flushBrowserSession().finally(() => {
      app.exit(0);
    });
  });

  app.on("window-all-closed", () => {
    // 有托盘时关掉所有窗口只是收起来，不退出
    if (process.platform !== "darwin" && !tray) app.quit();
  });
}
