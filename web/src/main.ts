import { createApp, watch } from "vue";
import { createPinia } from "pinia";
import { ElMessage } from "element-plus";
import App from "./App.vue";
import { preloadEducationViews, preloadPrimaryViews, router } from "./router";
import { useAuthStore } from "./stores/auth";
import { useJwxtStore } from "./stores/jwxt";
import { useSiteStore } from "./stores/site";
import { applyInitialAppearance, installNativeAppearanceBridge, useAppearanceStore } from "./stores/appearance";
import { useSiteThemeStore } from "./stores/siteTheme";
import { installIosNativeImageBridge } from "./utils/nativeBridge";
import { installIosNextScheduleBridge } from "./utils/iosNextScheduleBridge";
import { installNativeLoginSchools } from "./utils/nativeLoginSchools";
import { installNativeAgendaBridge } from "./utils/nativeAgendaBridge";
import { installNativeDormBridge } from "./utils/nativeDormBridge";
import { installNativeExamsBridge } from "@/utils/nativeExamsBridge";
import {
  getDesktopBridge,
  isAndroidNativeApp,
  isDesktopAssistantSurface,
  isDesktopNativeApp,
  isFlutterNativeShell,
  isIosNativeApp,
  isIosOrHarmonyNativeApp,
  isIosStandalone,
  isLikelyAndroidDevice,
  isLikelyIosDevice,
  isNativeScheduleShell,
} from "./utils/clientInfo";
import { scheduleJwxtDataPrewarm } from "./utils/jwxtPrewarm";
import { installChunkLoadRecovery } from "./utils/chunkLoadRecovery";
import { installUnifiedImageLoading } from "./utils/imageLoading";
import { installOverlayViewport } from "./utils/overlayViewport";
import { authApi } from "./api/auth";
import { hideWechatToolbarBestEffort, isWechatBrowser } from "./utils/wechatBridge";
import { buildEntryModuleSignature } from "./utils/entryModuleSignature";
import { pruneForumViewCache } from "./utils/forumCache";
import { sweepPageViewCaches } from "./utils/viewCache";
import { isForumDestination } from "./utils/nativeForumVisibility";
import { useMessageStore } from "./stores/message";
import { installFormFactor, isCompactLayoutNow } from "./utils/formFactor";

import "element-plus/dist/index.css";
import "element-plus/theme-chalk/dark/css-vars.css";
import "@fontsource-variable/inter/standard.css";
import "@fontsource/jetbrains-mono";
import "./styles/harmonyos-sans.css";
import "./styles/index.scss";
import "./styles/buttons.scss";

const SCHEDULE_OFFLINE_WARMUP_MESSAGE = "cpu-schedule-offline-warmup";
const SCHEDULE_OFFLINE_STATIC_URLS = [
  "/manifest-v3.webmanifest?v=20261226",
  "/apple-touch-icon-v3.png?v=20260830",
  "/icon-192-v3.png?v=20260830",
  "/icon-512-v3.png?v=20260830",
  "/favicon.svg?v=20260830",
];

let serviceWorkerReady: Promise<ServiceWorkerRegistration | null> | null = null;
const JWXT_SESSION_BOOTSTRAP_MIN_INTERVAL_MS = 5 * 60 * 1000;
const DESKTOP_RELEASE_CHECK_MIN_INTERVAL_MS = 5 * 60 * 1000;
const DESKTOP_RELEASE_IDLE_RELOAD_MS = 30 * 60 * 1000;
let jwxtSessionBootstrapScheduled = false;
let jwxtSessionBootstrapInFlight = false;
let jwxtSessionBootstrapLastAt = 0;
let desktopReleaseCheckInFlight = false;
let desktopReleaseCheckLastAt = 0;
let desktopReleasePending = false;

function getEntryModuleSignature(root: ParentNode) {
  return buildEntryModuleSignature(
    Array.from(root.querySelectorAll<HTMLScriptElement>('script[type="module"][src]'))
      .map((script) => script.getAttribute("src") || ""),
    window.location.origin,
  );
}

function isEditingText() {
  const active = document.activeElement as HTMLElement | null;
  if (!active) return false;
  return active.matches("input, textarea, [contenteditable='true']")
    || Boolean(active.closest("[contenteditable='true']"));
}

async function checkDesktopWebRelease(options?: { force?: boolean }) {
  if (desktopReleasePending) return;
  if (!isDesktopNativeApp() || document.visibilityState !== "visible" || desktopReleaseCheckInFlight) return;
  const now = Date.now();
  if (
    !options?.force
    && desktopReleaseCheckLastAt > 0
    && now - desktopReleaseCheckLastAt < DESKTOP_RELEASE_CHECK_MIN_INTERVAL_MS
  ) {
    return;
  }

  desktopReleaseCheckInFlight = true;
  desktopReleaseCheckLastAt = now;
  try {
    const response = await fetch(`/?__cpu_release_check=${now}`, {
      cache: "no-store",
      credentials: "same-origin",
      headers: { Accept: "text/html" },
    });
    if (!response.ok) return;

    const latestDocument = new DOMParser().parseFromString(await response.text(), "text/html");
    const currentSignature = getEntryModuleSignature(document);
    const latestSignature = getEntryModuleSignature(latestDocument);
    if (currentSignature && latestSignature && currentSignature !== latestSignature) {
      // 只有刚启动那次直接重载；使用中发现新版本时等下次换页再更新，免得丢掉没保存的内容。
      if (options?.force && !isEditingText()) window.location.reload();
      else desktopReleasePending = true;
    }
  } catch {
    // Release checks are best-effort and must never interrupt normal client use.
  } finally {
    desktopReleaseCheckInFlight = false;
  }
}

function installDesktopWebReleaseRefresh() {
  if (!isDesktopNativeApp()) return;
  // 桌面端会把“拾间AI”标签里去往别处的整页跳转改开到主站标签，那个标签只走下面的闲置更新。
  const assistantSurface = isDesktopAssistantSurface();
  router.beforeEach((to, from) => {
    if (!desktopReleasePending || assistantSurface || !from.matched.length || to.path === from.path) return true;
    const target = new URL(to.fullPath, window.location.origin).href;
    // 前进、后退时地址已经变了，路由会自己回退历史，和重新打开页面冲突；留到下次点击再更新。
    if (target === window.location.href) return true;
    window.location.assign(target);
    return false;
  });
  let hiddenAt = 0;
  globalThis.setTimeout(() => {
    void checkDesktopWebRelease({ force: true });
  }, 5000);
  globalThis.setInterval(() => {
    void checkDesktopWebRelease();
  }, DESKTOP_RELEASE_CHECK_MIN_INTERVAL_MS);
  window.addEventListener("focus", () => {
    void checkDesktopWebRelease();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") {
      hiddenAt = Date.now();
      return;
    }
    // 常驻的“拾间AI”标签长时间放在后台后，再切回来时更新。
    const idle = hiddenAt > 0 && Date.now() - hiddenAt >= DESKTOP_RELEASE_IDLE_RELOAD_MS;
    if (desktopReleasePending && idle && window.location.pathname.startsWith("/search") && !isEditingText()) {
      window.location.reload();
      return;
    }
    void checkDesktopWebRelease();
  });
}

function installTouchGuards() {
  // iOS 主屏幕应用也要拦截 WebKit 手势，普通浏览器保留双指缩放。
  if (!isIosOrHarmonyNativeApp() && !isIosStandalone() && !isFlutterNativeShell() && !isAndroidNativeApp()) return;
  document.documentElement.style.touchAction = "pan-x pan-y";
  document.addEventListener("gesturestart", (event) => event.preventDefault());
  document.addEventListener("gesturechange", (event) => event.preventDefault());
  document.addEventListener("gestureend", (event) => event.preventDefault());
}

function installFeedbackLayerGuard() {
  let frame = 0;
  const scheduleReflow = () => {
    if (frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      reflowMessages();
      reflowNotifications();
    });
  };

  const reflowMessages = () => {
    const messages = Array.from(document.querySelectorAll<HTMLElement>(".el-message"));
    if (!messages.length) return;

    const topBase = isCompactLayoutNow() ? 132 : 86;
    const gap = 10;
    let nextTop = topBase;

    for (const message of messages) {
      const top = `${nextTop}px`;
      if (message.style.top !== top) message.style.top = top;
      message.style.left = "auto";
      message.style.right = isCompactLayoutNow() ? "12px" : "18px";
      message.style.transform = "none";
      nextTop += message.offsetHeight + gap;
    }
  };

  const reflowNotifications = () => {
    const notifications = Array.from(document.querySelectorAll<HTMLElement>(".el-notification.right"));
    if (!notifications.length) return;

    const topBase = isCompactLayoutNow() ? 132 : 86;
    const gap = 12;
    let nextTop = topBase;

    for (const item of notifications) {
      const top = `${nextTop}px`;
      if (item.style.top !== top) item.style.top = top;
      nextTop += item.offsetHeight + gap;
    }
  };

  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === "childList") {
        scheduleReflow();
      } else if (mutation.type === "attributes") {
        const target = mutation.target;
        if (
          target instanceof HTMLElement &&
          (target.classList.contains("el-message") || target.classList.contains("el-notification"))
        ) {
          scheduleReflow();
        }
      }
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["style"],
  });

  window.addEventListener("resize", scheduleReflow);
}

function installNativeAppMarker() {
  const ua = navigator.userAgent;
  if (isLikelyIosDevice(ua)) {
    document.documentElement.dataset.cpuPlatform = "ios";
  } else if (isAndroidNativeApp(ua) || isLikelyAndroidDevice(ua)) {
    document.documentElement.dataset.cpuPlatform = "android";
  }
  const nativeOrStandalone = /cpuwebscheduleapp|cpuwebharmonyapp/i.test(ua)
    || isFlutterNativeShell(ua)
    || window.matchMedia?.("(display-mode: standalone)").matches
    || (navigator as any).standalone === true;
  if (nativeOrStandalone) {
    document.body.dataset.cpuNativeApp = "1";
  }

  // 普通 Android 浏览器已经把网页视口放在状态栏/浏览器工具栏下方，
  // 部分厂商浏览器却仍返回非零 safe-area-inset-top。无条件使用会重复留白。
  // 仅 iOS、PWA 和真正的原生壳需要在网页内部再次预留顶部安全区。
  if (nativeOrStandalone || isLikelyIosDevice(ua)) {
    document.body.dataset.cpuTopSafeArea = "1";
  }
}

function shouldWarmScheduleOfflinePath(pathname: string) {
  return pathname.startsWith("/assets/")
    || pathname.startsWith("/brand/")
    || pathname.startsWith("/splash/")
    || pathname === "/manifest-v3.webmanifest"
    || pathname === "/favicon.svg"
    || pathname.startsWith("/icon-")
    || pathname.startsWith("/apple-touch-icon");
}

function toSameOriginPath(rawUrl?: string | null) {
  if (!rawUrl) return "";
  try {
    const url = new URL(rawUrl, window.location.origin);
    if (url.origin !== window.location.origin) return "";
    return `${url.pathname}${url.search}`;
  } catch {
    return "";
  }
}

function collectScheduleOfflineUrls() {
  const urls = new Set<string>(SCHEDULE_OFFLINE_STATIC_URLS);

  document.querySelectorAll<HTMLLinkElement>(
    'link[rel="manifest"], link[rel="icon"], link[rel="apple-touch-icon"], link[rel="apple-touch-startup-image"], link[rel="modulepreload"], link[rel="stylesheet"]',
  ).forEach((element) => {
    const normalized = toSameOriginPath(element.href);
    if (!normalized) return;
    const pathname = new URL(normalized, window.location.origin).pathname;
    if (shouldWarmScheduleOfflinePath(pathname)) urls.add(normalized);
  });

  document.querySelectorAll<HTMLScriptElement>('script[src]').forEach((element) => {
    const normalized = toSameOriginPath(element.src);
    if (!normalized) return;
    const pathname = new URL(normalized, window.location.origin).pathname;
    if (shouldWarmScheduleOfflinePath(pathname)) urls.add(normalized);
  });

  performance.getEntriesByType("resource").forEach((entry) => {
    const normalized = toSameOriginPath(entry.name);
    if (!normalized) return;
    const pathname = new URL(normalized, window.location.origin).pathname;
    if (shouldWarmScheduleOfflinePath(pathname)) urls.add(normalized);
  });

  return [...urls];
}

function warmScheduleOfflineCache(registration: ServiceWorkerRegistration | null) {
  if (!registration) return;
  const currentPath = router.currentRoute.value.path || window.location.pathname;
  if (!currentPath.startsWith("/schedule")) return;
  const target = registration.active ?? navigator.serviceWorker.controller;
  if (!target) return;
  target.postMessage({
    type: SCHEDULE_OFFLINE_WARMUP_MESSAGE,
    urls: collectScheduleOfflineUrls(),
  });
}

function shouldSkipJwxtSessionBootstrap() {
  if (window.location.pathname.replace(/\/+$/, "") === "/login") return true;
  try {
    return sessionStorage.getItem("cpu-just-logged-out") === "1";
  } catch {
    return false;
  }
}

function isEducationRoute(path = router.currentRoute.value.path || window.location.pathname) {
  return path.startsWith("/schedule") || path.startsWith("/jwxt");
}

function scheduleJwxtSessionBootstrap(options?: { force?: boolean; immediate?: boolean }) {
  if (!isEducationRoute() || shouldSkipJwxtSessionBootstrap() || jwxtSessionBootstrapScheduled || jwxtSessionBootstrapInFlight) return;
  const now = Date.now();
  if (
    !options?.force &&
    jwxtSessionBootstrapLastAt > 0 &&
    now - jwxtSessionBootstrapLastAt < JWXT_SESSION_BOOTSTRAP_MIN_INTERVAL_MS
  ) {
    return;
  }
  jwxtSessionBootstrapScheduled = true;
  const run = () => {
    jwxtSessionBootstrapScheduled = false;
    void bootstrapJwxtSession();
  };
  if (options?.immediate) {
    globalThis.setTimeout(run, 0);
    return;
  }
  const requestIdleCallback = (window as Window & {
    requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number;
  }).requestIdleCallback;
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(run, { timeout: 2000 });
  } else {
    globalThis.setTimeout(run, 300);
  }
}

async function bootstrapJwxtSession() {
  if (!isEducationRoute() || shouldSkipJwxtSessionBootstrap()) return;
  if (jwxtSessionBootstrapInFlight) return;
  const auth = useAuthStore();
  const jwxt = useJwxtStore();
  jwxtSessionBootstrapInFlight = true;
  jwxtSessionBootstrapLastAt = Date.now();
  try {
    if (!auth.ready) {
      await auth.fetchMe({ probe: true }).catch(() => undefined);
    }
    if (shouldSkipJwxtSessionBootstrap()) return;
    jwxt.hydrate();
    const ready = await jwxt.ensureSession({
      refresh: true,
      silent: true,
      allowAutoLogin: true,
      repairUnavailableSession: true,
    }).catch(() => false);
    if (ready) {
      scheduleJwxtDataPrewarm();
      if (isWechatBrowser()) void authApi.wechatProfile({ suppressErrorMessage: true }).catch(() => undefined);
    }
  } catch {
    // Keep background restore quiet; education pages still expose manual captcha/login flow.
  } finally {
    jwxtSessionBootstrapInFlight = false;
  }
}

function installJwxtSessionBootstrapTriggers() {
  router.afterEach((to) => {
    if (isEducationRoute(to.path)) scheduleJwxtSessionBootstrap({ immediate: true });
  });
  window.addEventListener("focus", () => {
    if (isEducationRoute()) scheduleJwxtSessionBootstrap();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && isEducationRoute()) {
      scheduleJwxtSessionBootstrap();
    }
  });
}

function scheduleEducationViewPreload() {
  // 省流量、网速很慢，或游客只是打开一个公开链接时不预取；点到时照常加载。
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (connection?.saveData || /^(slow-)?2g$/.test(connection?.effectiveType || "")) return;
  const routeName = String(router.currentRoute.value.name || "");
  if (!useAuthStore().token
    && !["home", "native-restricted-home", "services", "jwxt", "schedule", "login"].includes(routeName)) return;

  // 教务页组件较大；首屏路由就绪后的下一帧立即预取，避免用户点击底栏后才开始下载解析。
  // 各页面按路由单独分包，需等当前页面的 chunk 加载完成再预取，避免与首屏抢带宽。
  // App 壳里课表是原生画的，首屏出来那一刻最怕主线程被解析大块脚本占住（首次启动没有编译缓存），
  // 教务页也放到空闲时再取。
  const nativeShell = isNativeScheduleShell();
  if (!nativeShell) {
    window.requestAnimationFrame(() => {
      void preloadEducationViews();
    });
  }
  const run = () => {
    if (nativeShell) void preloadEducationViews();
    void preloadPrimaryViews();
  };
  const requestIdleCallback = (window as Window & {
    requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number;
  }).requestIdleCallback;
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(run, { timeout: nativeShell ? 3000 : 1000 });
  } else {
    globalThis.setTimeout(run, nativeShell ? 1500 : 200);
  }
}

function scheduleViewCacheSweep() {
  // 论坛 / 页面视图缓存只在再次读取时才淘汰；启动后空闲时统一清掉过期条目，避免挤占课表离线缓存的配额。
  const run = () => {
    pruneForumViewCache();
    sweepPageViewCaches();
  };
  const requestIdleCallback = (window as Window & {
    requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number;
  }).requestIdleCallback;
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(run, { timeout: 10_000 });
  } else {
    globalThis.setTimeout(run, 3000);
  }
}

function installJwxtDataPrewarmTriggers() {
  const auth = useAuthStore();
  let lastSessionVersion = auth.sessionVersion;
  let lastUserId: number | null = null;
  auth.$subscribe(() => {
    if (auth.sessionVersion === lastSessionVersion) return;
    lastSessionVersion = auth.sessionVersion;
    if (!auth.isLoggedIn) return;
    // 打开页面时恢复登录也会让 sessionVersion 加一；只有真的换了账号才跳过冷却强制预取。
    const userId = auth.user?.id ?? null;
    const switched = lastUserId !== null && userId !== lastUserId;
    lastUserId = userId;
    scheduleJwxtDataPrewarm({ force: switched });
  });
}

installTouchGuards();
installFeedbackLayerGuard();
installUnifiedImageLoading();
const disposeOverlayViewport = installOverlayViewport();
if (import.meta.hot) import.meta.hot.dispose(disposeOverlayViewport);
installIosNativeImageBridge();
installNativeAppMarker();
// Before the first render, so CSS and the component tree agree on phone vs desktop layout from the start.
installFormFactor();
// An empty touch listener makes WebKit apply :active to tapped elements, the touch counterpart of :hover.
document.addEventListener("touchstart", () => {}, { passive: true });
installDesktopWebReleaseRefresh();
applyInitialAppearance();

// 注册 Service Worker —— Chrome PWA "installable" 条件之一（manifest + SW + HTTPS）
// 不满足时 beforeinstallprompt 不会触发，"添加到主屏幕"按钮就不会出现
if ("serviceWorker" in navigator) {
  serviceWorkerReady = new Promise((resolve) => {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js")
        .then(() => navigator.serviceWorker.ready)
        .then((registration) => {
          warmScheduleOfflineCache(registration);
          resolve(registration);
        })
        .catch((err) => {
          console.warn("[sw] 注册失败：", err?.message);
          resolve(null);
        });
    }, { once: true });
  });
}

const app = createApp(App);
app.use(createPinia());
const appearanceStore = useAppearanceStore();
appearanceStore.hydrate();
installNativeAppearanceBridge(appearanceStore);
useSiteThemeStore().install();
useAuthStore().hydrate();
watch(() => useAuthStore().user?.id, () => {
  useMessageStore().setNotices([]);
  if (useAuthStore().forumHidden && (isForumDestination(router.currentRoute.value.path)
    || ["/messages", "/home"].includes(router.currentRoute.value.path))) {
    void router.replace("/home/services");
  }
}, { flush: "sync" });
installIosNextScheduleBridge(router, { reportRefreshFailures: isIosNativeApp() });
installNativeLoginSchools();
installNativeAgendaBridge(router);
installNativeDormBridge(router);
installNativeExamsBridge();
installJwxtDataPrewarmTriggers();
// 桌面端：拾小间在后台读到学校登录过期时，桌面端请这个页面用本机保存的教务账号静默续一次
getDesktopBridge()?.node?.handleJwxtRecover?.(async () => {
  const auth = useAuthStore();
  if (!auth.isLoggedIn || auth.user?.studentSso === false) return false;
  const jwxt = useJwxtStore();
  jwxt.hydrate();
  return jwxt.recoverSession().catch(() => false);
});
// 安卓小组件读 App 写的本地课表：退出登录、换账号时要删掉。只在支持的安卓壳里按需加载。
if (typeof (window as any).CPUAndroid?.saveScheduleWidgetLocalDays === "function") {
  void import("./views/schedule/widgetLocalDays")
    .then(({ installAndroidScheduleWidgetOwnerWatch }) => installAndroidScheduleWidgetOwnerWatch(useAuthStore()))
    .catch(() => undefined);
}
// 站点功能开关：尽早拉一次，不阻塞挂载（导航默认乐观显示，拿到结果后自动收敛）
useSiteStore().fetch();
installChunkLoadRecovery(router, (message) => ElMessage.error(message));
app.use(router);
app.mount("#app");
hideWechatToolbarBestEffort();
scheduleViewCacheSweep();

router.afterEach((to) => {
  hideWechatToolbarBestEffort();
  if (!serviceWorkerReady || !to.path.startsWith("/schedule")) return;
  void serviceWorkerReady.then((registration) => warmScheduleOfflineCache(registration));
});

installJwxtSessionBootstrapTriggers();

router.isReady().finally(() => {
  if (serviceWorkerReady) {
    void serviceWorkerReady.then((registration) => warmScheduleOfflineCache(registration));
  }
  if (isEducationRoute()) scheduleJwxtSessionBootstrap({ force: true, immediate: true });
  scheduleEducationViewPreload();
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      document.body.dataset.cpuAppReady = "1";
    });
  });
});
