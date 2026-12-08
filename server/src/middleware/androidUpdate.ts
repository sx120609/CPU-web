import type { RequestHandler } from "express";
import { publishedAndroidRelease } from "../services/androidRelease";
import { getAndroidUpdateRequirement } from "../services/androidUpdateRequirement";

// Paths are relative to /api. Keep bootstrap metadata and the update escape
// route available, including for old cached web bundles and legacy shells.
const EXEMPT_PATHS = new Set([
  "/health", "/ready", "/site/features", "/site/config",
  "/site/downloads/android", "/site/downloads/android-app", "/site/downloads/android-patch",
  "/site/downloads/android-next", "/site/downloads/android-next-app", "/site/downloads/android-next-patch",
  "/auth/logout", "/security/csp-report",
]);

/**
 * The stable app's version from its user agent; null for other clients.
 * 药大拾间 NEXT (`CPUWebNextApp/`) is a separate app with its own updates, so
 * the stable app's update deadline never applies to it.
 */
export function androidVersionFromUserAgent(ua: string): number | null {
  if (!/\bCPUWebScheduleApp\b/i.test(ua) || /\bCPUWebNextApp\//i.test(ua)) return null;
  const match = /\bCPUWebScheduleApp\/(\d+)(?=\s|[;)]|$)/i.exec(ua);
  const version = Number(match?.[1]);
  return Number.isSafeInteger(version) && version > 0 ? version : 1;
}

/**
 * The Android major version from a WebView user agent ("Linux; Android 7.1.1;"), or null.
 * New releases need Android 8 (minSdk 26), so a phone below that cannot install them.
 */
export function androidOsMajorFromUserAgent(ua: string): number | null {
  const major = Number(/\bAndroid (\d+)/i.exec(ua)?.[1]);
  return Number.isSafeInteger(major) && major > 0 ? major : null;
}

export function createAndroidUpdateGate(dependencies = {
  readRequirement: getAndroidUpdateRequirement,
  now: Date.now,
}): RequestHandler {
  return async (req, res, next) => {
    const version = androidVersionFromUserAgent(req.get("user-agent") || "");
    const pathname = req.path.replace(/\/+$/, "") || "/";
    // Android 7 and older cannot install a release built for Android 8: never shut them out over it.
    const os = androidOsMajorFromUserAgent(req.get("user-agent") || "");
    if (version === null || (os !== null && os < 8) || req.method === "OPTIONS" || EXEMPT_PATHS.has(pathname)
      || pathname === "/privacy" || pathname.startsWith("/privacy/")) return next();
    try {
      const requirement = await dependencies.readRequirement();
      const now = dependencies.now();
      if (version >= requirement.minimumVersionCode || now < Date.parse(requirement.deadlineAt)) return next();
      res.setHeader("Cache-Control", "no-store");
      res.status(426).json({
        code: 4260,
        data: {
          reason: "ANDROID_UPDATE_REQUIRED",
          updateRequirement: requirement,
          serverTime: new Date(now).toISOString(),
          release: publishedAndroidRelease,
          downloadUrl: "/api/site/downloads/android-app",
        },
        message: "旧版 Android 客户端的更新期限已到，请更新至最新版后继续使用。",
      });
    } catch (error) { next(error); }
  };
}

export const androidUpdateGate = createAndroidUpdateGate();
