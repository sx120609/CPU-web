import type { Request } from "express";

export type LoginClient = "ios" | "android" | "harmony" | "web" | "desktop" | "unknown";

/** Stored analytics values for iOS; plain "ios" is the historical, unclassified bucket. */
export const IOS_ANALYTICS_CLIENTS = ["ios", "ios-native", "ios-pwa"] as const;

/**
 * The WeChat mini program. It is counted on its own in the admin statistics, but it
 * behaves as a web client everywhere else (announcement targeting, timetable edits).
 */
export const WECHAT_MINI_PROGRAM_CLIENT = "wechat-miniprogram";

export interface LoginClientInfo {
  client: LoginClient;
  label: string;
  analyticsClient: LoginClient | "ios-native" | "ios-pwa" | typeof WECHAT_MINI_PROGRAM_CLIENT;
}

function normalizeClient(value: string | undefined | null): LoginClient | null {
  if (!value) return null;
  const v = value.trim().toLowerCase();
  if (["ios-app", "iphone", "ipad", ...IOS_ANALYTICS_CLIENTS].includes(v)) return "ios";
  if (["android", "android-app"].includes(v)) return "android";
  if (["harmony", "harmony-app", "harmonyos", "ohos"].includes(v)) return "harmony";
  if (["desktop", "electron"].includes(v)) return "desktop";
  if (v === "web" || v === "browser") return "web";
  if (v === "unknown") return "unknown";
  return null;
}

export function detectLoginClient(req: Request): LoginClientInfo {
  const ua = (req.get("user-agent") ?? "").toLowerCase();
  // Native UA tokens take priority over stale platform headers from older web bundles.
  // Harmony and the Android native shell also carry CPUTimeNative, so they are checked first.
  if (ua.includes("cpuwebharmonyapp")) return toInfo("harmony");
  if (ua.includes("cpuwebscheduleapp")) return toInfo("android");
  if (ua.includes("cpuwebiosapp") || ua.includes("cputimenative/")) return toInfo("ios", "ios-native");
  const variant = req.get("x-cpu-client")?.trim().toLowerCase();
  if (variant === "ios-native" || variant === "ios-pwa") return toInfo("ios", variant);
  // wx.request always carries WeChat's own servicewechat.com referer, which the page cannot change.
  if (variant === WECHAT_MINI_PROGRAM_CLIENT || /^https:\/\/servicewechat\.com\//i.test(req.get("referer") ?? "")) {
    return toInfo("web", WECHAT_MINI_PROGRAM_CLIENT);
  }
  const explicit = normalizeClient(req.get("x-cpu-client"));
  if (explicit) return toInfo(explicit);

  if (ua.includes("electron")) return toInfo("desktop");
  if (ua) return toInfo("web");
  return toInfo("unknown");
}

/**
 * Whether this client still needs every lesson on the school-wide bell times.
 *
 * The iOS native shell skips Live Activities for lessons that carry their own times, so
 * a building's staggered bells would silently remove them. Builds that can schedule from
 * `bells` announce `CPUWebBuildingBells/1`; the iOS 15-16 shell has no Live Activities.
 */
export function needsSchoolWideBells(userAgent: string): boolean {
  return /CPUTimeNative\//i.test(userAgent)
    && /CPUWebIOSApp/i.test(userAgent)
    && !/CPUWebHarmonyApp|CPUWebScheduleApp|CPUWebBuildingBells\//i.test(userAgent);
}

export function loginClientUsage(info: LoginClientInfo) {
  return {
    usedIosClient: info.client === "ios" ? true : undefined,
    usedIosNativeClient: info.analyticsClient === "ios-native" ? true : undefined,
    usedIosPwaClient: info.analyticsClient === "ios-pwa" ? true : undefined,
    usedAndroidClient: info.client === "android" ? true : undefined,
    usedHarmonyClient: info.client === "harmony" ? true : undefined,
    usedDesktopClient: info.client === "desktop" ? true : undefined,
    usedWechatMiniProgramClient: info.analyticsClient === WECHAT_MINI_PROGRAM_CLIENT ? true : undefined,
  };
}

function toInfo(client: LoginClient, analyticsClient: LoginClientInfo["analyticsClient"] = client): LoginClientInfo {
  const labels = { ios: "iOS", android: "安卓", harmony: "鸿蒙", desktop: "桌面端", web: "网页", unknown: "未知" };
  return { client, analyticsClient, label: analyticsClient === WECHAT_MINI_PROGRAM_CLIENT ? "微信小程序" : labels[client] };
}
