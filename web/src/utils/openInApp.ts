/**
 * 在 App 中打开：站内链接分享到微信等地方后，别人在 App 外打开、又没登录时，
 * 可以直接唤起已装的拾间 App，在 App 里打开同一页面，不用在浏览器里重新登录。
 *
 * 三端 App 认的链接（各自的原生壳里解析 `path`，只打开站内路径）：
 * - 安卓、鸿蒙：`cpuweb://open?path=/forum/topic/1`
 * - iOS：`cputime-next://open?path=/forum/topic/1`
 *
 * 微信、QQ 等 App 内置浏览器拦截这类链接，只能引导用户先“在浏览器打开”。
 */

export type AppLinkPlatform = "android" | "harmony" | "ios";

const ANDROID_HARMONY_SCHEME = "cpuweb";
const IOS_SCHEME = "cputime-next";

// 已经在原生壳或桌面端里，不用再唤起。
const NATIVE_SHELL_UA = /CPUWebScheduleApp|CPUWebHarmonyApp|CPUWebIOSApp|CPUTimeNative\/|CPUWebNextApp\/|CPUWebDesktopApp|Electron\//i;

/** 内置浏览器：名字用在引导文字里。顺序有关：企业微信的 UA 里也有 MicroMessenger。 */
const IN_APP_BROWSERS: Array<[RegExp, string]> = [
  [/wxwork/i, "企业微信"],
  [/MicroMessenger/i, "微信"],
  [/\bQQ\/[\d.]+/i, "QQ"],
  [/DingTalk/i, "这个内置浏览器"],
  [/Lark|Feishu/i, "飞书"],
  [/Weibo/i, "微博"],
  [/AlipayClient/i, "支付宝"],
  [/aweme|BytedanceWebview|ByteLocale/i, "抖音"],
  [/xhsdiscover/i, "小红书"],
];

/** 唤起 App 后要打开的站内路径；登录、注册页和 OAuth 授权不交给 App。 */
export function appLinkTargetPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const path = value.trim();
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return null;
  if (/[\u0000-\u001f\u007f]/.test(path)) return null;
  if (path.length > 1024) return null;
  const pathname = path.split(/[?#]/, 1)[0];
  if (/^\/(?:login|register)(?:\/|$)/.test(pathname)) return null;
  if (/^\/api(?:\/|$)/.test(pathname)) return null;
  return path;
}

/** 手机浏览器里能唤起哪一端的 App；电脑、App 里面和认不出的系统返回 null。 */
export function appLinkPlatform(ua: string, maxTouchPoints = 0): AppLinkPlatform | null {
  const source = ua || "";
  if (NATIVE_SHELL_UA.test(source)) return null;
  if (/HarmonyOS|OpenHarmony/i.test(source) && !/Android/i.test(source)) return "harmony";
  if (/Android/i.test(source)) return "android";
  if (/iPhone|iPod|iPad/i.test(source)) return "ios";
  // 桌面版 Safari 外观的 iPad
  if (/Macintosh/i.test(source) && maxTouchPoints > 1) return "ios";
  return null;
}

/** 微信、QQ 这类拦截唤起链接的 App 内置浏览器；不是的话返回 null。 */
export function inAppBrowserName(ua: string): string | null {
  const source = ua || "";
  for (const [pattern, name] of IN_APP_BROWSERS) {
    if (pattern.test(source)) return name;
  }
  return null;
}

/** 唤起 App 并打开 `path` 的链接。 */
export function appLaunchUrl(platform: AppLinkPlatform, path: string) {
  const scheme = platform === "ios" ? IOS_SCHEME : ANDROID_HARMONY_SCHEME;
  return `${scheme}://open?path=${encodeURIComponent(path)}`;
}
