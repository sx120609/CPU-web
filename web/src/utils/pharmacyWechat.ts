import { isAndroidNativeApp, isIosOrHarmonyNativeApp, nativeShellOwnsChrome } from "./clientInfo";
import { isWechatBrowser } from "./wechatBridge";
import { PHARMACY_WECHAT } from "../../../server/src/shared/pharmacyWechat";

/** 服务卡和搜索结果共用同一条链接，微信和移动端壳通过当前 WebView 接收导航。 */
export function pharmacyArticleLink() {
  const inApp = isWechatBrowser() || isAndroidNativeApp() || isIosOrHarmonyNativeApp() || nativeShellOwnsChrome();
  return {
    href: PHARMACY_WECHAT.url,
    target: inApp ? "_self" : "_blank",
    rel: "noopener noreferrer",
    referrerpolicy: "no-referrer",
  } as const;
}
