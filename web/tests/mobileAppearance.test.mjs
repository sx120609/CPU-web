import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const sources = ["../public/appearance-bootstrap.js", "../../voicehub/public/appearance.js"]
  .map(file => readFileSync(new URL(file, import.meta.url), "utf8"));

function boot(source, userAgent, dark, compact) {
  const props = {};
  const meta = { setAttribute(key, value) { this[key] = value; } };
  const root = { dataset: {}, classList: { toggle() {} }, style: { setProperty(k, v) { props[k] = v; } } };
  const viewport = { matches: compact, addEventListener(key, handler) { this[key] = handler; } };
  const navigator = { userAgent, maxTouchPoints: compact ? 5 : 0 };
  const matchMedia = query => query.includes("max-width") ? viewport
    : { matches: query === "(prefers-color-scheme: dark)" && dark };
  runInNewContext(source, {
    window: { navigator, matchMedia, addEventListener() {} }, navigator,
    document: { documentElement: root, querySelector: selector => selector.includes("theme-color") ? meta : null },
    localStorage: { getItem() { return null; } },
  });
  return { props, meta, root, viewport };
}

test("main site and VoiceHub match the native frame before loading application code", () => {
  for (const [ua, light, dark] of [
    ["iPhone CPUWebIOSApp/1 CPUTimeNative/1", "#ffffff", "#000000"],
    ["Android CPUWebScheduleApp/66 CPUTimeNative/1", "#f7f8f6", "#111416"],
    ["Android CPUWebScheduleApp/66 CPUTimeNative/1 CPUWebNextApp/1", "#f3f4f3", "#0e0f10"],
  ]) {
    for (const source of sources) {
      for (const isDark of [false, true]) {
        const { props, root, meta } = boot(source, ua, isDark, false);
        assert.equal(meta.content, isDark ? dark : light, ua);
        assert.equal(props["--cpu-frame-dark"], dark);
        assert.equal(props["--cpu-frame-light"], light);
        const expected = ua.includes("NextApp") ? "next" : ua.includes("Android") ? "android" : "ios";
        assert.equal(root.dataset.cpuMobilePalette, expected);
      }
    }
  }
});

test("rotating a phone keeps its palette and a resized desktop returns to its own surface", () => {
  for (const source of sources) {
    for (const dark of [false, true]) {
      for (const ua of ["iPhone", "Android 15 Mobile", "CPUWebHarmonyApp/11 CPUTimeNative/1", "Desktop"]) {
        const { props, root, meta, viewport } = boot(source, ua, dark, true);
        const mobile = dark ? "#0e1012" : "#f2f3f5";
        const desktop = dark ? "#262624" : "#faf9f5";
        assert.equal(meta.content, mobile);
        assert.equal(props["--cpu-frame-dark"], undefined);
        viewport.matches = false;
        viewport.change();
        assert.equal(meta.content, ua === "Desktop" ? desktop : mobile);
        assert.equal(Boolean(root.dataset.cpuMobilePalette), ua !== "Desktop");
        viewport.matches = true;
        viewport.change();
        assert.equal(meta.content, mobile);
      }
    }
  }
});

test("the installed app and offline schedule keep the same mobile canvas", async () => {
  const manifest = JSON.parse(readFileSync(new URL("../public/manifest-v3.webmanifest", import.meta.url), "utf8"));
  assert.equal(manifest.background_color, "#f2f3f5");
  assert.equal(manifest.theme_color, manifest.background_color);
  const worker = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
  const response = runInNewContext(worker + "\nofflineShellResponse()", {
    self: { addEventListener() {} }, Response,
  });
  const init = (await response.text()).match(/<script>([\s\S]*?)<\/script>/u)?.[1];
  assert.ok(init);
  for (const [stored, systemDark, expected] of [
    ["light", true, "#f2f3f5"], ["dark", false, "#0e1012"], ["system", true, "#0e1012"],
  ]) {
    const meta = {};
    runInNewContext(init, {
      localStorage: { getItem: () => stored },
      window: { matchMedia: () => ({ matches: systemDark }) },
      document: { documentElement: { style: {}, dataset: {} }, querySelector: () => meta },
    });
    assert.equal(meta.content, expected);
  }
});
