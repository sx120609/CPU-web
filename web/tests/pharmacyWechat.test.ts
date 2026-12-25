import assert from "node:assert/strict";
import test from "node:test";
import { pharmacyArticleLink } from "../src/utils/pharmacyWechat";

test("the services card and search use the same exact public URL and a shell-safe target", (t) => {
  const browser = { userAgent: "" };
  for (const [key, value] of Object.entries({ navigator: browser, window: { location: { search: "" } } })) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (old) Object.defineProperty(globalThis, key, old);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  for (const [ua, target] of [
    ["MicroMessenger/8.0", "_self"],
    ["CPUWebScheduleApp/1", "_self"],
    ["CPUWebScheduleApp/1 CPUWebNextApp/1 CPUTimeNative/1", "_self"],
    ["CPUWebIOSApp/1", "_self"],
    ["CPUTimeNative/1", "_self"],
    ["CPUWebHarmonyApp/1", "_self"],
    ["CPUWebFlutterApp/1", "_self"],
    ["CPUWebDesktopApp/1", "_blank"],
    ["Mozilla/5.0 Safari/605", "_blank"],
  ]) {
    browser.userAgent = ua;
    assert.deepEqual(pharmacyArticleLink(), {
      href: "https://mp.weixin.qq.com/s/7gzDV-QRvUuQZtyLluEoCg",
      target,
      rel: "noopener noreferrer",
      referrerpolicy: "no-referrer",
    }, ua);
  }
});
