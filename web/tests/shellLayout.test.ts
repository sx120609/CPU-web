import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const layout = readFileSync(new URL("../src/layouts/MainLayout.vue", import.meta.url), "utf8");
const footer = readFileSync(new URL("../src/components/common/SiteFooter.vue", import.meta.url), "utf8");
const compactMixins = readFileSync(new URL("../src/styles/_compact.scss", import.meta.url), "utf8");
const script = layout.slice(layout.indexOf("<script setup"), layout.indexOf("</script>"));
const styles = layout.slice(layout.indexOf("<style"));

/** Top-level blocks of a stylesheet with their opening line, e.g. "@media (max-width: 768px)". */
function topLevelBlocks(css: string) {
  const blocks: Array<{ head: string; body: string }> = [];
  let depth = 0;
  let start = 0;
  let head = "";
  for (let index = 0; index < css.length; index += 1) {
    const char = css[index];
    if (char === "{") {
      if (depth === 0) {
        head = css.slice(start, index).trim().split("\n").pop()!.trim();
        start = index + 1;
      }
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        blocks.push({ head, body: css.slice(start, index) });
        start = index + 1;
      }
    }
  }
  return blocks;
}

test("the shell uses the shared classifier instead of its own orientation and touch rules", () => {
  for (const removed of [
    "(orientation: portrait)",
    "isTabletTouchViewport",
    "useTabbarFallback",
    "touchLikeViewport",
    "isPortraitViewport",
    "getScreenOrientation",
    "screen.height >= window.screen.width",
    "effectiveViewportWidth",
  ]) {
    assert.equal(layout.includes(removed), false, removed);
  }
  assert.match(script, /const ff = useFormFactor\(\);/u);
  assert.match(script, /const useMobileForumLayout = computed\(\(\) => ff\.value\.compact\);/u);
  assert.match(script, /const showWebTabbar = computed\(\(\) => ff\.value\.compact && !useNativeShell\.value && !mobileTopicChrome\.value && !mobileChatChrome\.value\);/u);
  assert.match(script, /const mobileChatChrome = computed\(\(\) => \(workspacePage\.value \? workspaceCompact\.value : ff\.value\.compact\) && chatPage\.value\);/u);
  assert.match(layout, /'layout-root--tabbar-fallback': showWebTabbar/u);
  assert.match(layout, /<MobileTabbar\s+v-if="showWebTabbar"/u);
});

test("the PC tools button is only offered where the desktop client can be installed and serves the school", () => {
  assert.match(script, /const desktopToolsOffered = canOfferDesktopClient\(\);/u);
  assert.match(script, /const showToolsFab = computed\(\(\) => showFloatingActions\.value && desktopToolsOffered && site\.clientAppsAvailable\);/u);
  assert.match(layout, /'layout-root--no-tools-fab': !showToolsFab/u);
});

test("hover-only interactions have a tap equivalent on touch devices", () => {
  assert.match(layout, /<el-dropdown :trigger="ff\.canHover \? 'hover' : 'click'" @command="onUserCmd">/u);
  assert.equal((layout.match(/<el-tooltip [^>]*:disabled="!ff\.canHover"/gu) || []).length, 3);
  for (const selector of [".top-nav a", ".user-info", ".tools-fab", ".assistant-fab", ".forum-post-fab", ".direct-message-shortcut"]) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    assert.match(styles, new RegExp(`@media \\(hover: hover\\) \\{\\s*${escaped}:hover`, "u"), selector);
    assert.match(styles, new RegExp(`${escaped}:active`, "u"), selector);
  }
});

test("viewport listeners and the first measurement do not wait for the session check", () => {
  const setupSync = script.indexOf("\nsyncViewportMetrics();");
  const mounted = script.slice(script.indexOf("onMounted(async () => {"));
  assert.ok(setupSync > 0, "syncViewportMetrics() runs in setup");
  assert.ok(setupSync < script.indexOf("onMounted(async () => {"));
  assert.ok(mounted.indexOf("syncViewportMetrics();") < mounted.indexOf("await auth.fetchMe()"));
  assert.ok(mounted.indexOf('document.addEventListener("focusin", handleFocusIn);') < mounted.indexOf("await auth.fetchMe()"));
  assert.ok(mounted.indexOf("await auth.fetchMe()") < mounted.indexOf("msg.refresh()"));
});

test("keyboard detection is keyed by width and only phones assume a keyboard on focus", () => {
  assert.match(script, /from "@\/utils\/keyboardViewport"/u);
  assert.equal(script.includes("viewportBaseHeights"), false);
  assert.match(script, /fullHeightContent\.value && editableFocused\.value && ff\.value\.device === "phone"/u);
  assert.match(script, /editorFocused\.value && ff\.value\.device === "phone"/u);
  assert.match(script, /KEYBOARD_BLUR_CLOSE_MS/u);
  assert.match(layout, /'is-keyboard-pinned': assistantKeyboardPinned/u);
  assert.equal((script.match(/innerHeightIgnoresKeyboard: ff\.value\.appleTouch/gu) || []).length, 2);
});

test("focus that survives a route change, and focus moving to a button, keep keyboard detection honest", () => {
  const routeWatcher = script.slice(script.indexOf("watch(() => route.fullPath"), script.indexOf("watch(assistantEntryVisible"));
  assert.match(routeWatcher, /editableFocused\.value = isEditableElement\(active\);/u);
  assert.equal(routeWatcher.includes("editableFocused.value = false;"), false);
  assert.match(routeWatcher, /scheduleKeyboardBlurClose\(\);/u);
  assert.match(routeWatcher, /updateKeyboardState\(\);/u);
  // Only an editable target cancels the blur safety net; a button or dialog never brings a software keyboard.
  const focusIn = script.slice(script.indexOf("function handleFocusIn"), script.indexOf("function handleFocusOut"));
  assert.match(focusIn, /if \(editableFocused\.value\) \{\s*window\.clearTimeout\(keyboardBlurCloseTimer\);/u);
  assert.equal((focusIn.match(/clearTimeout\(keyboardBlurCloseTimer\)/gu) || []).length, 1);
});

test("chrome state is published on <html> for teleported elements and removed on unmount", () => {
  for (const name of ["data-cpu-web-tabbar", "data-cpu-post-fab", "--cpu-web-tabbar-reserve"]) {
    assert.ok((script.match(new RegExp(name, "gu")) || []).length >= 2, name);
  }
  assert.match(script, /watchEffect\(/u);
  assert.match(script, /removeAttribute\("data-cpu-web-tabbar"\)[\s\S]*onBeforeUnmount|onBeforeUnmount[\s\S]*removeAttribute\("data-cpu-web-tabbar"\)/u);
  // The expanded and mini desktop rails both host the actions. Only floating actions need footer space.
  assert.match(layout, /:fab-gutter="!siteRail && \(showToolsFab \|\| showForumPostFab \|\| \(showFloatingActions && assistantEntryVisible\)\)"/u);
  assert.match(layout, /'layout-root--rail-mini': siteRail && railMini/u);
  for (const button of ["showForumPostFab", "showToolsFab", "showFloatingActions && assistantEntryVisible"]) {
    assert.ok(layout.includes('v-if="' + button + ' && !siteRail"'), button);
  }
});

test("the phone shell follows the compact layout and the tablet portrait tab-bar block is gone", () => {
  assert.match(styles, /@use "\.\.\/styles\/compact" as \*;/u);
  assert.match(styles, /@include compact-header \{\s*\.top-nav \{ display: none; \}/u);
  assert.match(styles, /@include compact-layout \{/u);
  assert.equal(/@media \(max-width: 768px\)/u.test(styles), false);
  assert.equal(/@media \(max-width: 960px\)/u.test(styles), false);
  assert.equal(/max-width: 1366px/u.test(styles), false);
  assert.equal(/\(hover: none\)/u.test(styles), false);
});

test("the drawer sheet is styled wherever the header collapses", () => {
  const blocks = topLevelBlocks(styles.slice(styles.indexOf(">") + 1, styles.lastIndexOf("</style>")));
  const drawer = blocks.find((block) => block.head === ":deep(.mobile-drawer)");
  assert.ok(drawer, "unconditional :deep(.mobile-drawer) rule");
  for (const head of [":deep(.mobile-drawer .el-drawer__header)", ":deep(.mobile-drawer .el-drawer__body)"]) {
    assert.ok(blocks.some((block) => block.head === head), head);
  }
  for (const block of blocks.filter((candidate) => candidate.head.startsWith("@"))) {
    if (block.head === "@media (min-width: 700px)") continue;
    assert.equal(block.body.includes(":deep(.mobile-drawer"), false, block.head);
  }
  assert.ok(blocks.some((block) => block.head === ".layout-root.keyboard-open .forum-post-fab"));
});

test("the shared mixins keep the phone media query and add the compact attribute without specificity", () => {
  assert.match(compactMixins, /@mixin compact-layout \{\s*@media \(max-width: 768px\)/u);
  assert.match(compactMixins, /@mixin compact-header \{\s*@media \(max-width: 960px\)/u);
  assert.match(compactMixins, /:where\(html\[data-cpu-layout="compact"\]\)/u);
  assert.match(compactMixins, /@mixin expanded-only \{[\s\S]*:where\(html:not\(\[data-cpu-layout="compact"\]\)\)/u);
  assert.match(compactMixins, /@mixin expanded-touch \{\s*@media \(pointer: coarse\)[\s\S]*:where\(html\[data-cpu-layout="expanded"\]\)/u);
});

test("the footer reserves the floating buttons only when they are shown", () => {
  assert.match(footer, /'footer--fab-gutter': fabGutter/u);
  // Compact tablets at 961–1023 px hide the floating buttons, so the gutter is for the desktop tree only.
  assert.match(footer, /@media \(min-width: 961px\) and \(max-width: 1439px\) \{\s*@include expanded-only \{\s*\.footer--fab-gutter \.footer-inner \{ padding-right: 76px; \}/u);
  assert.match(footer, /@include compact-header \{\s*\.layout-root--post-fab \.footer/u);
  assert.match(footer, /@include compact-layout \{/u);
  assert.equal(/@media \(max-width: 768px\)/u.test(footer), false);
});

test("拾间AI owns the whole screen inside the native shells", () => {
  const router = readFileSync(new URL("../src/router/index.ts", import.meta.url), "utf8");
  const theme = readFileSync(new URL("../src/views/search/sjTheme.css", import.meta.url), "utf8");
  const iosChrome = readFileSync(new URL("../../ios_next/CpuTime/CpuTime/ShellTab.swift", import.meta.url), "utf8");
  // Android (and NEXT) hide their bars on this meta flag; HarmonyOS hides them when the site top bar is not rendered.
  assert.match(router, /name: "search",[\s\S]*?meta: \{[^}]*chatPage: true, nativeChrome: "page" \}/u);
  assert.match(layout, /'layout-root--chat-chrome': mobileChatChrome && \(!useNativeShell \|\| shellHidesChatBars\)/u);
  assert.match(script, /&& route\.meta\?\.nativeChrome === "page" && !chatPage\.value\)\);/u);
  assert.match(layout, /!mobileChatChrome && !immersivePage/u);
  // iOS decides by path prefix; the page shows its own back button when the shell marks page navigation.
  assert.match(iosChrome, /"\/search\/ai",\s*\]/u);
  assert.match(theme, /html\[data-cpu-ios-next\]\[data-cpu-page-navigation\] \.layout-root--assistant \.sj \.sj-exit \{ display: grid; \}/u);
  // The HarmonyOS clearance still counts the hidden tab bar: only the gesture bar is kept clear.
  assert.match(theme, /calc\(var\(--cpu-harmony-bottom-clearance, 72px\) - 72px\)/u);
});

test("the iOS app's keyboard is measured from the WebView it shrinks, not from visualViewport", () => {
  // SwiftUI lifts the WebView above the keyboard and WebKit takes the keyboard off visualViewport again:
  // sized to visualViewport, 拾间AI collapsed to a strip with its composer gone.
  assert.match(script, /visualHeight: shellResizesForKeyboard\(\) \? window\.innerHeight : viewport\?\.height \?\? window\.innerHeight,/u);
  assert.match(script, /function shellResizesForKeyboard\(\) \{\s*return useIosNextShell\.value;\s*\}/u);
  assert.equal((script.match(/innerHeightIgnoresKeyboard: ff\.value\.appleTouch && !shellResizesForKeyboard\(\),/gu) ?? []).length, 2);
  assert.match(layout, /\.layout-root--ios-next\.layout-root--full-height\.keyboard-geometry-open \{\s*height: var\(--layout-viewport-height, 100dvh\);/u);
  assert.match(layout, /\.layout-root--ios-next\.keyboard-open \.main\.main--assistant \{\s*padding-bottom: 0 !important;/u);
});

test("the iOS app's page is brought back when WebKit scrolls it out of the lifted WebView", () => {
  // WebKit reserves the keyboard's height a second time inside the WebView the app already shortened:
  // innerHeight reads 0 (or a few pixels) and the whole of 拾间AI leaves the screen. scrollTo(0, 0) alone changes nothing.
  assert.match(script, /function recoverShellKeyboardScroll\(\) \{\s*if \(!shellKeyboardDisplacesPage\(\)\) return false;/u);
  // The Android app sends the same shell token and has no such scroll: none of this runs there.
  assert.match(script, /function shellKeyboardDisplacesPage\(\) \{\s*return useIosNextShell\.value && !isAndroidNativeApp\(\);\s*\}/u);
  assert.match(script, /function watchShellKeyboardScroll\(\) \{\s*if \(!shellKeyboardDisplacesPage\(\)\) return;/u);
  assert.match(script, /window\.scrollTo\(0, 1\);\s*window\.scrollTo\(0, 0\);/u);
  // A WebView that stays without height is not on screen; it is not scrolled for ever.
  assert.match(script, /if \(shellScrollRecoveries >= SHELL_SCROLL_RECOVERY_LIMIT\) return false;/u);
  // Every viewport event and every focus on a field keeps watching while the keyboard animates.
  assert.match(script, /function handleViewportMetricsChange\(\) \{\s*watchShellKeyboardScroll\(\);/u);
  assert.match(script, /if \(editableFocused\.value\) watchShellKeyboardScroll\(\);/u);
  // A page that is out of the view measures nothing and must not resize the layout to zero.
  assert.match(script, /if \(shellKeyboardDisplacesPage\(\) && shellViewportScrolledAway\(\)\) return;/u);
  // Measured against the WebView's own height, so the six pixels left of a full-screen page count too.
  assert.match(script, /frameHeight: root\.clientHeight,\s*scrollHeight: root\.scrollHeight,/u);
});
