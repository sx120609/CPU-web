import assert from "node:assert/strict";
import test from "node:test";
import { appLaunchUrl, appLinkPlatform, appLinkTargetPath, inAppBrowserName } from "../src/utils/openInApp";

const ANDROID_CHROME = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const ANDROID_WECHAT = `${ANDROID_CHROME} XWEB/1300 MMWEBSDK/20241103 MicroMessenger/8.0.54.2760(0x28003637) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64`;
const IOS_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const IOS_WECHAT = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.54(0x18003630) NetType/WIFI Language/zh_CN";
const IOS_QQ = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 QQ/9.0.75.611 V1_IPH_SQ_9.0.75_1_APP_A Pixel/1179 MiniAppEnable SimpleUISwitch/0 StudyMode/0 CurrentMode/0 CurrentFontScale/1.000000 QQTheme/1000 AppId/537230561 Core/WKWebView Device/Apple(iPhone 14 Pro) NetType/WIFI QBWebViewType/1 WKType/1";
const HARMONY_BROWSER = "Mozilla/5.0 (Phone; OpenHarmony 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36 ArkWeb/4.1.6.1 Mobile HuaweiBrowser/5.0.6.300";
const WECOM = `${ANDROID_CHROME} wxwork/4.1.30 MicroMessenger/7.0.1 Language/zh ColorScheme/Light`;
const DESKTOP_CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const IPAD_DESKTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";

test("手机浏览器按系统选唤起的 App，电脑和 App 里面不提供", () => {
  assert.equal(appLinkPlatform(ANDROID_CHROME), "android");
  assert.equal(appLinkPlatform(ANDROID_WECHAT), "android");
  assert.equal(appLinkPlatform(IOS_SAFARI), "ios");
  assert.equal(appLinkPlatform(IOS_WECHAT), "ios");
  assert.equal(appLinkPlatform(HARMONY_BROWSER), "harmony");
  assert.equal(appLinkPlatform(IPAD_DESKTOP, 5), "ios");
  assert.equal(appLinkPlatform(IPAD_DESKTOP, 0), null);
  assert.equal(appLinkPlatform(DESKTOP_CHROME), null);
  assert.equal(appLinkPlatform(`${ANDROID_CHROME} CPUWebScheduleApp/69`), null);
  assert.equal(appLinkPlatform(`${ANDROID_CHROME} CPUWebNextApp/1101`), null);
  assert.equal(appLinkPlatform(`${HARMONY_BROWSER} CPUWebHarmonyApp/37`), null);
  assert.equal(appLinkPlatform(`${IOS_SAFARI} CPUWebIOSApp/1`), null);
});

test("认出拦截唤起的内置浏览器", () => {
  assert.equal(inAppBrowserName(ANDROID_WECHAT), "微信");
  assert.equal(inAppBrowserName(IOS_WECHAT), "微信");
  assert.equal(inAppBrowserName(IOS_QQ), "QQ");
  assert.equal(inAppBrowserName(WECOM), "企业微信");
  assert.equal(inAppBrowserName(ANDROID_CHROME), null);
  assert.equal(inAppBrowserName(IOS_SAFARI), null);
  // QQ 浏览器是正常浏览器，能唤起 App
  assert.equal(inAppBrowserName(`${ANDROID_CHROME} MQQBrowser/14.9`), null);
});

test("只把站内页面交给 App", () => {
  assert.equal(appLinkTargetPath("/forum/topic/12?from=share#reply-3"), "/forum/topic/12?from=share#reply-3");
  assert.equal(appLinkTargetPath(" /schedule/share/AB12CD "), "/schedule/share/AB12CD");
  assert.equal(appLinkTargetPath("https://example.com/x"), null);
  assert.equal(appLinkTargetPath("//example.com/x"), null);
  assert.equal(appLinkTargetPath("/\\example.com"), null);
  assert.equal(appLinkTargetPath("/login?redirect=/home"), null);
  assert.equal(appLinkTargetPath("/register"), null);
  assert.equal(appLinkTargetPath("/api/oauth/authorize?client_id=x"), null);
  assert.equal(appLinkTargetPath("/forum\n/x"), null);
  assert.equal(appLinkTargetPath(["/forum"]), null);
  assert.equal(appLinkTargetPath(undefined), null);
});

test("三端的唤起链接带上编码后的路径", () => {
  const path = "/forum/topic/12?from=share&x=中#reply";
  assert.equal(appLaunchUrl("android", path), `cpuweb://open?path=${encodeURIComponent(path)}`);
  assert.equal(appLaunchUrl("harmony", path), `cpuweb://open?path=${encodeURIComponent(path)}`);
  assert.equal(appLaunchUrl("ios", path), `cputime-next://open?path=${encodeURIComponent(path)}`);
  assert.equal(decodeURIComponent(new URL(appLaunchUrl("android", path)).searchParams.get("path") ?? ""), decodeURIComponent(encodeURIComponent(path)));
});
