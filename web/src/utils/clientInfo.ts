import {
  isAndroidUpdateAvailable,
  canUseStagedAndroidUpdate,
} from "@/utils/androidUpdatePolicy";
import androidRelease from "../../../server/src/releases/android.json";
import { hidesHarmonyForum, NATIVE_RESTRICTED_USERNAME } from "./nativeForumVisibility";
import { isIpadUserAgent } from "./formFactorCore";

export type ClientPlatform = "ios" | "android" | "harmony" | "desktop" | "web" | "unknown";

export const ANDROID_APP_LATEST_VERSION_CODE = androidRelease.versionCode;
export const ANDROID_APP_LATEST_VERSION_NAME = androidRelease.versionName;
export const ANDROID_APP_DOWNLOAD_FILE_NAME = androidRelease.fileName;
export const ANDROID_NEW_ARCH_MIN_VERSION_CODE = 21;
export const HARMONY_APP_LATEST_VERSION_CODE = 18;
export const HARMONY_APP_LATEST_VERSION_NAME = "2.0.9";
export const ANDROID_APP_DOWNLOAD_URL = "/api/site/downloads/android-app";
export const IOS_APP_STORE_URL = "https://apps.apple.com/cn/app/id6811073406";
export const HARMONY_APP_STORE_URL = "https://appgallery.huawei.com/app/detail?id=cn.lizmt.cpuweb";
/** App Store minimum: iOS / iPadOS 15.0; iOS 15–16 use the web compatibility interface. */
export const IOS_APP_MIN_MAJOR_VERSION = 15;
export const ANDROID_WIDGET_MIN_VERSION_CODE = 5;
export const ANDROID_IN_APP_UPDATE_MIN_VERSION_CODE = 14;
const CLIENT_OVERRIDE_KEY = "cpu-client-override";
const FLUTTER_SHELL_KEY = "cpu-flutter-shell";
const NATIVE_FORUM_INTRANET_ONLY_USERNAME = NATIVE_RESTRICTED_USERNAME;

export function detectClientPlatform(ua = navigator.userAgent): ClientPlatform {
  const source = (ua || "").toLowerCase();
  const override = resolveClientOverride();
  if (override) return override;

  if (isIosNativeApp(ua)) return "ios";
  if (isHarmonyNativeApp(ua)) return "harmony";
  if (isAndroidNativeApp(ua)) return "android";
  if (isDesktopNativeApp(ua)) return "desktop";
  if (isFlutterNativeShell(ua)) {
    if (source.includes("android")) return "android";
    if (looksLikeIosUserAgent(source)) return "ios";
  }
  if (isStandaloneMode() && source.includes("android")) return "android";
  if (isIosStandalone(ua)) return "ios";
  if (source) return "web";
  return "unknown";
}

export function isStandaloneMode() {
  return window.matchMedia?.("(display-mode: standalone)").matches
    || (navigator as any).standalone === true;
}

/** Keep announcement/platform targeting stable while reporting the installation type. */
export function detectAnalyticsClient(ua = navigator.userAgent) {
  if (isIosNativeApp(ua)) return "ios-native";
  if (isIosStandalone(ua)) return "ios-pwa";
  return detectClientPlatform(ua);
}

export function shouldRecommendIosApp(ua = navigator.userAgent) {
  if (!isLikelyIosDevice(ua) || isIosNativeApp(ua) || isFlutterNativeShell(ua)) return false;
  if (!canInstallIosNativeApp(ua)) return false;
  return isIosStandalone(ua)
    || (/Version\/.*Safari\//i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|MicroMessenger|MQQBrowser|QQ\//i.test(ua));
}

/** iPhone UAs carry the OS version; desktop-class iPad Safari only exposes Version/. */
export function iosMajorVersion(ua = navigator.userAgent) {
  const match = (ua || "").match(/\bOS (\d+)(?:[_.]\d+)* like Mac OS X/i)
    || (ua || "").match(/\bVersion\/(\d+)(?:\.\d+)*/i);
  return match ? Number(match[1]) : null;
}

/** Unknown versions (for example desktop-class iPad home-screen apps) are left to the App Store page. */
export function canInstallIosNativeApp(ua = navigator.userAgent) {
  const major = iosMajorVersion(ua);
  return major === null || major >= IOS_APP_MIN_MAJOR_VERSION;
}

export function isIosStandalone(ua = navigator.userAgent) {
  const source = (ua || "").toLowerCase();
  return isStandaloneMode() && looksLikeIosUserAgent(source);
}

export function isLikelyIosDevice(ua = navigator.userAgent) {
  return looksLikeIosUserAgent((ua || "").toLowerCase());
}

/** iPads, including desktop-class Safari, which only differs from an iPhone in desktop-site mode by screen size. */
export function isLikelyIpadDevice(ua = navigator.userAgent) {
  const screenSize = typeof screen === "undefined" ? null : screen;
  const shortSide = Math.min(Number(screenSize?.width) || 0, Number(screenSize?.height) || 0);
  return isIpadUserAgent(ua, currentMaxTouchPoints(), shortSide);
}

export function isLikelyHarmonyDevice(ua = navigator.userAgent) {
  const uaDataPlatform = String((navigator as any).userAgentData?.platform ?? "");
  return isHarmonyNativeApp(ua) || /HarmonyOS|OpenHarmony/i.test(`${ua} ${uaDataPlatform}`);
}

export function isLikelyAndroidDevice(ua = navigator.userAgent) {
  const source = (ua || "").toLowerCase();
  const uaDataPlatform = String((navigator as any).userAgentData?.platform ?? "").toLowerCase();
  const platform = String((navigator as any).platform ?? "").toLowerCase();
  const hasTouch = navigator.maxTouchPoints > 0
    || window.matchMedia?.("(pointer: coarse)").matches
    || window.matchMedia?.("(hover: none)").matches;

  if (source.includes("android") || uaDataPlatform.includes("android")) return true;
  if (hasTouch && platform.includes("linux arm")) return true;
  if (hasTouch && source.includes("linux x86_64") && !isLikelyIosDevice(ua)) return true;
  return false;
}

export function isAndroidNativeApp(ua = navigator.userAgent) {
  const source = (ua || "").toLowerCase();
  return source.includes("cpuwebscheduleapp") || resolveClientOverride() === "android";
}

/**
 * 药大拾间 NEXT: the separate Android test app. It carries the Android app's
 * tokens plus `CPUWebNextApp/`, updates itself, and is not bound by the stable
 * app's update deadline.
 */
export function isAndroidNextApp(ua = navigator.userAgent) {
  return /\bCPUWebNextApp\//i.test(ua || "");
}

export function isIosNativeApp(ua = navigator.userAgent) {
  const source = (ua || "").toLowerCase();
  const bridge = typeof window === "undefined" ? null : (window as any).CPUIOS;
  // Harmony and the Android native shell share the CPUTimeNative bridge token.
  return source.includes("cpuwebiosapp")
    || (source.includes("cputimenative/") && !source.includes("cpuwebharmonyapp") && !source.includes("cpuwebscheduleapp"))
    || (typeof bridge?.supportsScheduleWidget === "function" && bridge.supportsScheduleWidget() === true);
}

export function hidesNativeCommerce(ua = navigator.userAgent) {
  return isIosNativeApp(ua) || isHarmonyNativeApp(ua);
}

/**
 * 新版 iOS App 自带原生赞助页（Apple 内购，见 ios_next/CpuTime/CpuTime/NativeSponsor.swift）。
 * 网页的易支付赞助在 iOS 里仍然不出现；能打开原生页时，个人中心和 /sponsor 链接交给它。
 */
export function hasNativeIosSponsor(ua = navigator.userAgent) {
  if (!isIosNativeApp(ua) || typeof window === "undefined") return false;
  return typeof (window as any).CPUTimeNative?.openSponsor === "function";
}

export function openNativeIosSponsor() {
  if (!hasNativeIosSponsor()) return false;
  (window as any).CPUTimeNative.openSponsor();
  return true;
}

/**
 * 鸿蒙 App 里不出现“客户端下载”：AppGallery 审核（2026-10-23，3.0.9）不允许应用内引导下载安卓版、iOS 版
 * 或跳到其他应用市场。入口都隐藏，下载页本身在路由里改回校园服务。
 */
export function hidesClientDownloads(ua = navigator.userAgent) {
  return isHarmonyNativeApp(ua);
}

export function isIosOrHarmonyNativeApp(ua = navigator.userAgent) {
  return isIosNativeApp(ua) || isHarmonyNativeApp(ua);
}

export function isNativeForumIntranetOnlyAccount(username?: string | null, ua = navigator.userAgent) {
  return isIosOrHarmonyNativeApp(ua)
    && String(username || "").trim() === NATIVE_FORUM_INTRANET_ONLY_USERNAME;
}

/** iOS 和鸿蒙原生端里的游客与内网限制账号：小游戏、站外推荐入口这类内容不给他们看，其他账号照常。 */
export function isStoreAppRestrictedViewer(
  isLoggedIn: boolean,
  username?: string | null,
  ua = navigator.userAgent,
) {
  return isIosOrHarmonyNativeApp(ua)
    && (!isLoggedIn || String(username || "").trim() === NATIVE_FORUM_INTRANET_ONLY_USERNAME);
}

/** iOS 和鸿蒙原生端里，游客与内网限制账号看不到任何小游戏：合集入口、合集页和每个游戏页都按这条判断。 */
export function shouldHideNativeMiniGames(
  isLoggedIn: boolean,
  username?: string | null,
  ua = navigator.userAgent,
) {
  return isStoreAppRestrictedViewer(isLoggedIn, username, ua);
}

/** 后台配置的快捷入口是否指向小游戏（合集页或某个游戏页）。 */
export function isMiniGameDestination(destination?: string | null) {
  try {
    const path = decodeURIComponent(new URL(String(destination || ""), "https://cpu.local").pathname)
      .replace(/\\/g, "/")
      .replace(/\/+$/, "");
    return ["/services/tools/games", "/services/tools/yaoda-can-fly"]
      .some((prefix) => path === prefix || path.startsWith(prefix + "/"));
  } catch {
    return false;
  }
}

export function shouldHideHarmonyAssistant(
  isLoggedIn: boolean,
  username?: string | null,
  ua = navigator.userAgent,
) {
  return isHarmonyNativeApp(ua)
    && (!isLoggedIn || String(username || "").trim() === NATIVE_FORUM_INTRANET_ONLY_USERNAME);
}

export function isCampusAssistantDestination(destination?: string | null) {
  try {
    const path = decodeURIComponent(new URL(String(destination || ""), "https://cpu.local").pathname)
      .replace(/\\/g, "/")
      .replace(/\/+$/, "");
    return path === "/search" || path === "/search/ai" || path === "/xiaojian" || path === "/search/ai/xiaojian";
  } catch {
    return false;
  }
}

export function shouldHideHarmonyForum(username?: string | null, ua = navigator.userAgent) {
  return hidesHarmonyForum(username, isHarmonyNativeApp(ua));
}

/** Native schedule shells own top-level navigation; legacy platform wrappers do not. */
export function isNativeScheduleShell(ua = navigator.userAgent) {
  return /CPUTimeNative\//i.test(ua);
}

export function isIosNextNativeShell(ua = navigator.userAgent) {
  return isNativeScheduleShell(ua);
}

/** Native shells that draw their own header and tab bar; the Web page then always uses the phone design. */
export function nativeShellOwnsChrome(ua = navigator.userAgent) {
  return isNativeScheduleShell(ua) || isFlutterNativeShell(ua);
}

/** The Windows / macOS client only helps on a real desktop, never inside an app or on a phone or tablet. */
export function canOfferDesktopClient(ua = navigator.userAgent) {
  if (
    isDesktopNativeApp(ua)
    || nativeShellOwnsChrome(ua)
    || isIosNativeApp(ua)
    || isAndroidNativeApp(ua)
    || isHarmonyNativeApp(ua)
  ) {
    return false;
  }
  if (isLikelyIosDevice(ua) || isLikelyAndroidDevice(ua) || isLikelyHarmonyDevice(ua)) return false;
  const source = (ua || "").toLowerCase();
  return source.includes("windows nt") || (source.includes("macintosh") && currentMaxTouchPoints() <= 1);
}

/** iOS / iPadOS cannot sideload an APK, and HarmonyOS NEXT no longer runs Android apps. */
export function canInstallAndroidApk(ua = navigator.userAgent) {
  if (isLikelyIosDevice(ua) || isIosNativeApp(ua)) return false;
  if (isLikelyHarmonyDevice(ua) && !/android/i.test(ua || "")) return false;
  return true;
}

export function isHarmonyNativeApp(ua = navigator.userAgent) {
  const source = (ua || "").toLowerCase();
  return source.includes("cpuwebharmonyapp") || resolveClientOverride() === "harmony";
}

// Windows / macOS 的 Electron 桌面端。以原生桥是否注入为准，UA 只是兜底：
// 桥在就意味着 PC 小工具那些能力真的可用。
export function isDesktopNativeApp(ua = navigator.userAgent) {
  const source = (ua || "").toLowerCase();
  return Boolean((window as any).CPUDesktop)
    || source.includes("cpuwebdesktopapp")
    || resolveClientOverride() === "desktop";
}

/** 桌面端“拾间节点”的状态，由桌面端经桥推给网页。 */
export type DesktopNodeState = {
  enabled: boolean;
  /** "off" | "connecting" | "online"，其余是没登录、被别的电脑接管、出错等 */
  phase: string;
  /** phase 不是 online 时给人看的一句话，可能为空 */
  message: string;
  /** “允许操作网页”开关 */
  interactive: boolean;
  /** “完全权限”开关：任务能不能运行命令、读写工作文件夹以外的文件。旧版桌面端没有这一项 */
  fullAccess: boolean;
  deviceName: string;
  /** 任务此刻正在用浏览器 */
  browsing: boolean;
  /** 正在做的那一步，例如“点击网页”，可能为空 */
  activity: string;
};

export type DesktopNodeBridge = {
  getState: () => Promise<DesktopNodeState>;
  /** 桌面端会弹系统确认框；用户取消时返回的 enabled 仍是 false */
  enable: () => Promise<DesktopNodeState>;
  /** 请求打开完全权限，同样要过系统确认框；旧版桌面端没有 */
  enableFullAccess?: () => Promise<DesktopNodeState>;
  openSettings: () => void;
  showBrowser: () => void;
  openWorkspace: () => void;
  onState: (callback: (state: DesktopNodeState) => void) => () => void;
  /** 0.3.36 起：登记“静默续上教务登录”的做法，拾小间在后台读到学校登录过期时桌面端会调用 */
  handleJwxtRecover?: (handler: () => Promise<boolean>) => void;
};

// surface 往下的字段是新版桌面端才有的，旧版没有，用之前都要逐个判断。
export type DesktopBridge = {
  platform?: string;
  getVersionName?: () => string;
  openLearning?: (platformId?: string) => Promise<void>;
  /** 用系统默认浏览器打开一个网址 */
  openExternalUrl?: (url: string) => void;
  /** 这个页面在桌面端的哪个标签里。"assistant" 是常驻的“拾间AI”标签，页面按应用界面显示 */
  surface?: "site" | "assistant";
  /** 在“药大拾间”主站标签里打开站内路径（含 query、hash） */
  openInSite?: (path: string) => void;
  /** 切到“拾间AI”标签，可带 "/search?task=…" 这样的路径 */
  openAssistant?: (path?: string) => void;
  node?: DesktopNodeBridge;
};

export function getDesktopBridge(): DesktopBridge | null {
  if (typeof window === "undefined") return null;
  return ((window as any).CPUDesktop ?? null) as DesktopBridge | null;
}

/** 页面开在桌面端常驻的“拾间AI”标签里：不显示站点顶栏、页脚和全站弹窗，别的页面交给主站标签。 */
export function isDesktopAssistantSurface() {
  return getDesktopBridge()?.surface === "assistant";
}

/** 页面开在桌面端的主站标签里，而且这一版桌面端有单独的“拾间AI”标签。 */
export function hasDesktopAssistantTab() {
  const bridge = getDesktopBridge();
  return bridge?.surface === "site" && typeof bridge.openAssistant === "function";
}

/** 应用模式下把站内路径交给主站标签；不在应用模式或桥不全时返回 false，调用方照常处理。 */
export function openInDesktopSite(path: string) {
  const bridge = getDesktopBridge();
  if (bridge?.surface !== "assistant" || typeof bridge.openInSite !== "function") return false;
  try {
    bridge.openInSite(path);
    return true;
  } catch {
    return false;
  }
}

export function isFlutterNativeShell(ua = navigator.userAgent) {
  const source = (ua || "").toLowerCase();
  const params = new URLSearchParams(window.location.search);
  const shell = params.get("shell")?.toLowerCase();
  const client = params.get("client")?.toLowerCase();
  const enabled = source.includes("cpuwebflutterapp")
    || shell === "flutter"
    || client === "flutter-app";
  if (enabled) {
    safeSessionSet(FLUTTER_SHELL_KEY, "1");
    return true;
  }
  return safeSessionGet(FLUTTER_SHELL_KEY) === "1";
}

export function getHarmonyNativeVersionCode(ua = navigator.userAgent) {
  const bridge = (window as any).CPUHarmony;
  const bridgeVersion = Number(typeof bridge?.getVersionCode === "function" ? bridge.getVersionCode() : 0);
  if (Number.isFinite(bridgeVersion) && bridgeVersion > 0) return Math.floor(bridgeVersion);

  const params = new URLSearchParams(window.location.search);
  const queryVersion = Number(params.get("harmonyVersionCode") || params.get("appVersionCode") || 0);
  if (Number.isFinite(queryVersion) && queryVersion > 0) return Math.floor(queryVersion);

  const source = ua || "";
  const vcMatch = source.match(/CPUWebHarmonyApp[^;\s)]*(?:vc|versionCode)[=/](\d+)/i);
  if (vcMatch) return Number(vcMatch[1]) || 0;

  const versionMatch = source.match(/CPUWebHarmonyApp\/(\d+(?:\.\d+)?)/i);
  if (versionMatch) return Number(versionMatch[1].split(".")[0]) || 0;

  return isHarmonyNativeApp(ua) ? 1 : 0;
}

export function getHarmonyNativeVersionName(ua = navigator.userAgent) {
  const bridge = (window as any).CPUHarmony;
  const bridgeVersion = typeof bridge?.getVersionName === "function" ? String(bridge.getVersionName() || "") : "";
  if (bridgeVersion) return bridgeVersion;

  const params = new URLSearchParams(window.location.search);
  const queryVersion = params.get("harmonyVersionName") || params.get("appVersionName");
  if (queryVersion) return queryVersion;

  const source = ua || "";
  const versionNameMatch = source.match(/CPUWebHarmonyAppVersion\/([^;\s)]+)/i);
  if (versionNameMatch) return versionNameMatch[1];

  const versionMatch = source.match(/CPUWebHarmonyApp\/([^;\s)]+)/i);
  return versionMatch?.[1] ?? "";
}

export function getAndroidNativeVersionCode(ua = navigator.userAgent) {
  const bridge = (window as any).CPUAndroid;
  const bridgeVersion = Number(typeof bridge?.getVersionCode === "function" ? bridge.getVersionCode() : 0);
  if (Number.isFinite(bridgeVersion) && bridgeVersion > 0) return Math.floor(bridgeVersion);

  const params = new URLSearchParams(window.location.search);
  const queryVersion = Number(params.get("androidVersionCode") || params.get("appVersionCode") || 0);
  if (Number.isFinite(queryVersion) && queryVersion > 0) return Math.floor(queryVersion);

  const source = ua || "";
  const vcMatch = source.match(/CPUWebScheduleApp[^;\s)]*(?:vc|versionCode)[=/](\d+)/i);
  if (vcMatch) return Number(vcMatch[1]) || 0;

  const versionMatch = source.match(/CPUWebScheduleApp\/(\d+(?:\.\d+)?)/i);
  if (versionMatch) return Number(versionMatch[1].split(".")[0]) || 0;

  return isAndroidNativeApp(ua) ? 1 : 0;
}

export function getAndroidNativeVersionName(ua = navigator.userAgent) {
  const bridge = (window as any).CPUAndroid;
  const bridgeVersion = typeof bridge?.getVersionName === "function" ? String(bridge.getVersionName() || "") : "";
  if (bridgeVersion) return bridgeVersion;

  const params = new URLSearchParams(window.location.search);
  const queryVersion = params.get("androidVersionName") || params.get("appVersionName");
  if (queryVersion) return queryVersion;

  const source = ua || "";
  const versionNameMatch = source.match(/CPUWebScheduleAppVersion\/([^;\s)]+)/i);
  if (versionNameMatch) return versionNameMatch[1];

  const versionMatch = source.match(/CPUWebScheduleApp\/([^;\s)]+)/i);
  return versionMatch?.[1] ?? "";
}

export function isAndroidAppUpdateAvailable(ua = navigator.userAgent) {
  return isAndroidUpdateAvailable(
    isAndroidNativeApp(ua),
    getAndroidNativeVersionCode(ua),
    ANDROID_APP_LATEST_VERSION_CODE,
  );
}

export function isAndroidLegacyMajorUpgrade(ua = navigator.userAgent) {
  if (!isAndroidNativeApp(ua)) return false;
  const versionName = getAndroidNativeVersionName(ua).trim();
  const major = Number(versionName.split(".")[0]);
  if (Number.isFinite(major) && major > 0) return major < 3;

  const versionCode = getAndroidNativeVersionCode(ua);
  return Number.isFinite(versionCode) && versionCode > 0 && versionCode < ANDROID_NEW_ARCH_MIN_VERSION_CODE;
}

export function supportsAndroidScheduleWidget(ua = navigator.userAgent) {
  if (!isAndroidNativeApp(ua)) return false;
  const bridge = (window as any).CPUAndroid;
  return getAndroidNativeVersionCode(ua) >= ANDROID_WIDGET_MIN_VERSION_CODE
    && typeof bridge?.installScheduleWidget === "function";
}

export function supportsAndroidInAppApkDownload(ua = navigator.userAgent) {
  if (!isAndroidNativeApp(ua)) return false;
  const bridge = (window as any).CPUAndroid;
  try {
    return canUseStagedAndroidUpdate(
      getAndroidNativeVersionCode(ua),
      typeof bridge?.supportsStagedApkInstall === "function" && bridge.supportsStagedApkInstall() === true,
    ) && typeof bridge?.downloadAndInstallApk === "function";
  } catch {
    return false;
  }
}

export function clientPlatformLabel(platform: ClientPlatform) {
  if (platform === "ios") return "iOS";
  if (platform === "android") return "安卓";
  if (platform === "harmony") return "鸿蒙";
  if (platform === "desktop") return "桌面端";
  if (platform === "web") return "网页";
  return "未知";
}

function resolveClientOverride(): ClientPlatform | null {
  const params = new URLSearchParams(window.location.search);
  const fromQuery = normalizeClientParam(params.get("client") || params.get("platform"));
  if (fromQuery) {
    safeSessionSet(CLIENT_OVERRIDE_KEY, fromQuery);
    return fromQuery;
  }
  return normalizeClientParam(safeSessionGet(CLIENT_OVERRIDE_KEY));
}

function normalizeClientParam(value?: string | null): ClientPlatform | null {
  const client = (value || "").trim().toLowerCase();
  if (!client) return null;
  if (["ios", "ios-app", "iphone", "ipad"].includes(client)) return "ios";
  if (["android", "android-app", "flutter-android"].includes(client)) return "android";
  if (["harmony", "harmony-app", "harmonyos", "ohos"].includes(client)) return "harmony";
  if (["desktop", "electron", "pc"].includes(client)) return "desktop";
  if (["web", "browser"].includes(client)) return "web";
  if (client === "unknown") return "unknown";
  return null;
}

function looksLikeIosUserAgent(source: string) {
  return source.includes("iphone")
    || source.includes("ipad")
    || source.includes("ipod")
    || (source.includes("macintosh") && currentMaxTouchPoints() > 1);
}

function currentMaxTouchPoints() {
  return typeof navigator === "undefined" ? 0 : Number(navigator.maxTouchPoints) || 0;
}

function safeSessionGet(key: string) {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSessionSet(key: string, value: string) {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}
