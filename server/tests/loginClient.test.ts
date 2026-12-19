import assert from "node:assert/strict";
import test from "node:test";
import type { Request } from "express";
import { detectLoginClient, IOS_ANALYTICS_CLIENTS, loginClientUsage, WECHAT_MINI_PROGRAM_CLIENT } from "../src/utils/loginClient";
import { isIosCommerceRequest } from "../src/middleware/iosCommerce";

function detect(ua: string, client?: string, referer?: string) {
  return detectLoginClient({ get: (key: string) => key === "user-agent" ? ua : key === "referer" ? referer : client } as Request);
}

test("native iOS is identified even with an outdated browser header", () => {
  for (const ua of ["Mozilla/5.0 CPUWebIOSApp/1 CPUTimeNative/1", "Mozilla/5.0 CPUTimeNative/1"]) {
    const info = detect(ua, "web");
    assert.equal(info.client, "ios");
    assert.equal(info.analyticsClient, "ios-native");
    assert.equal(loginClientUsage(info).usedIosNativeClient, true);
    assert.equal(loginClientUsage(info).usedIosPwaClient, undefined);
  }
});

test("Harmony's shared native shell is not counted as iOS", () => {
  assert.equal(detect("CPUWebHarmonyApp/3 CPUTimeNative/1").analyticsClient, "harmony");
  assert.equal(detect("CPUWebHarmonyApp/3 CPUTimeNative/1", "ios").client, "harmony");
});

test("the Android native shell shares CPUTimeNative but stays an Android client", () => {
  const ua = "Mozilla/5.0 (Linux; Android 15) CPUWebScheduleApp/39 CPUWebScheduleAppVersion/4.0.0 CPUTimeNative/1";
  assert.equal(detect(ua).client, "android");
  assert.equal(detect(ua, "ios").client, "android");
  assert.equal(loginClientUsage(detect(ua)).usedAndroidClient, true);
  assert.equal(loginClientUsage(detect(ua)).usedIosNativeClient, undefined);
});

test("Safari standalone telemetry keeps iOS announcement targeting", () => {
  const info = detect("Mozilla/5.0 (iPhone) AppleWebKit/605.1.15", "ios-pwa");
  assert.equal(info.client, "ios");
  assert.equal(info.analyticsClient, "ios-pwa");
  assert.equal(loginClientUsage(info).usedIosClient, true);
  assert.equal(loginClientUsage(info).usedIosPwaClient, true);
  assert.equal(loginClientUsage(info).usedIosNativeClient, undefined);
});

test("old iOS telemetry remains unclassified; a browser is not a native install", () => {
  assert.equal(detect("Mozilla/5.0 (iPhone)", "ios").analyticsClient, "ios");
  assert.equal(detect("Mozilla/5.0 (iPhone)", "web").analyticsClient, "web");
  assert.equal(detect("Mozilla/5.0 (iPhone)").client, "web");
  assert.equal(detect("").client, "unknown");
});

test("every stored iOS analytics value still targets the iOS platform", () => {
  // Admin "ios" filters and iOS commerce rules rely on this list covering all stored variants.
  assert.deepEqual([...IOS_ANALYTICS_CLIENTS], ["ios", "ios-native", "ios-pwa"]);
  for (const value of IOS_ANALYTICS_CLIENTS) {
    const info = detect("Mozilla/5.0 (iPhone) AppleWebKit/605.1.15", value);
    assert.equal(info.client, "ios");
    assert.equal(info.analyticsClient, value);
  }
});

test("usage flags only accumulate; switching clients never clears existing footprints", () => {
  const native = loginClientUsage(detect("CPUWebIOSApp/1"));
  const pwa = loginClientUsage(detect("iPhone", "ios-pwa"));
  const saved: Record<string, boolean> = {};
  for (const flags of [native, pwa, loginClientUsage(detect("Chrome/130", "web"))]) {
    for (const [key, value] of Object.entries(flags)) if (value !== undefined) saved[key] = value;
  }
  assert.equal(saved.usedIosClient, true);
  assert.equal(saved.usedIosNativeClient, true);
  assert.equal(saved.usedIosPwaClient, true);
  assert.equal(saved.usedAndroidClient, undefined);
});

test("detailed telemetry preserves existing iOS commerce restrictions", () => {
  for (const client of ["ios", "ios-native", "ios-pwa"]) {
    assert.equal(isIosCommerceRequest({ headers: { "x-cpu-client": client } }), true);
  }
  assert.equal(isIosCommerceRequest({ headers: { "user-agent": "CPUTimeNative/1" } }), true);
  assert.equal(isIosCommerceRequest({ headers: { "user-agent": "CPUWebHarmonyApp/3 CPUTimeNative/1" } }), false);
  assert.equal(isIosCommerceRequest({ headers: { "user-agent": "CPUWebScheduleApp/39 CPUTimeNative/1" } }), false);
  assert.equal(isIosCommerceRequest({ headers: { "x-cpu-client": "web" } }), false);
});

test("the WeChat mini program is counted on its own but keeps web behaviour", () => {
  const androidWechat = "Mozilla/5.0 (Linux; Android 14) Chrome/116 XWEB/1160065 MicroMessenger/8.0.50 MiniProgramEnv/android";
  const iosWechat = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 MicroMessenger/8.0.54";
  for (const info of [
    detect(androidWechat, WECHAT_MINI_PROGRAM_CLIENT),
    detect(iosWechat, " WeChat-MiniProgram "),
    // A build that forgot the header is still recognised by WeChat's own referer.
    detect(iosWechat, undefined, "https://servicewechat.com/wx5e05f0b78a401bc9/3/page-frame.html"),
  ]) {
    assert.equal(info.client, "web");
    assert.equal(info.analyticsClient, "wechat-miniprogram");
    assert.equal(info.label, "微信小程序");
    const usage = loginClientUsage(info);
    assert.equal(usage.usedWechatMiniProgramClient, true);
    assert.equal(usage.usedIosClient, undefined);
    assert.equal(usage.usedAndroidClient, undefined);
  }
  // WeChat's in-app browser and other sites' referers stay plain web.
  assert.equal(detect(iosWechat, "web").analyticsClient, "web");
  assert.equal(detect(iosWechat, undefined, "https://servicewechat.com.example.org/").analyticsClient, "web");
  assert.equal(loginClientUsage(detect("Chrome/130", "web")).usedWechatMiniProgramClient, undefined);
  // The native apps keep their own bucket even if a header says otherwise.
  assert.equal(detect("CPUWebIOSApp/1", WECHAT_MINI_PROGRAM_CLIENT).analyticsClient, "ios-native");
  assert.equal(isIosCommerceRequest({ headers: { "x-cpu-client": WECHAT_MINI_PROGRAM_CLIENT } }), false);
});
