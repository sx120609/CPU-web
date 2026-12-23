import type { Router } from "vue-router";

const CHUNK_LOAD_ERROR = /dynamically imported module|Importing a module script failed|Unable to preload CSS|valid JavaScript MIME type/i;
const RELOAD_KEY = "cpu-chunk-reload-v1";
const RELOAD_INTERVAL_MS = 30_000;
const LOAD_ERROR_TEXT = "页面加载失败，请检查网络后重试";

export function isChunkLoadError(error: unknown) {
  return CHUNK_LOAD_ERROR.test(String((error as { message?: unknown } | null)?.message ?? ""));
}

/** 同一地址 30 秒内只自动重载一次；存储不可用时记不住次数，就不自动重载，免得反复刷新。 */
export function claimChunkReload(getStorage: () => Pick<Storage, "getItem" | "setItem">, path: string, now = Date.now()) {
  try {
    const storage = getStorage();
    const last = JSON.parse(storage.getItem(RELOAD_KEY) || "null") as { path?: string; at?: number } | null;
    if (last?.path === path && now - Number(last.at) < RELOAD_INTERVAL_MS) return false;
    storage.setItem(RELOAD_KEY, JSON.stringify({ path, at: now }));
    return true;
  } catch {
    return false;
  }
}

function openInNewDocument(fullPath: string) {
  const target = new URL(fullPath, window.location.origin);
  // 地址没变时 assign 遇到带 # 的链接只会跳锚点，不会重新加载。
  if (target.pathname === window.location.pathname && target.search === window.location.search) window.location.reload();
  else window.location.assign(target.href);
}

function showLoadFailure(router: Router) {
  const panel = document.createElement("div");
  panel.setAttribute("role", "alert");
  panel.style.cssText = "position:fixed;inset:0;z-index:3000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:24px;background:var(--cpu-bg);color:var(--cpu-text);font-size:var(--cpu-fs-m);text-align:center";
  const text = document.createElement("p");
  text.style.margin = "0";
  text.textContent = LOAD_ERROR_TEXT;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "el-button el-button--primary";
  button.textContent = "重新加载";
  button.addEventListener("click", () => window.location.reload());
  panel.append(text, button);
  document.body.appendChild(panel);
  const stop = router.afterEach((_to, _from, failure) => {
    if (failure) return;
    panel.remove();
    stop();
  });
}

/** 页面分包下载失败时重载一次；还不行就给出提示，不让点击没有反应或首屏空白。需在 app.use(router) 之前调用。 */
export function installChunkLoadRecovery(router: Router, notify: (message: string) => void) {
  let reloading = false;
  router.onError((error, to, from) => {
    if (!isChunkLoadError(error)) return;
    if (navigator.onLine !== false && claimChunkReload(() => window.sessionStorage, to.fullPath)) {
      reloading = true;
      openInNewDocument(to.fullPath);
      return;
    }
    // 首次打开就失败时由下面的整页提示说明，不再叠一条消息。
    if (from.matched.length) notify(LOAD_ERROR_TEXT);
  });
  // 首次导航也可能被守卫主动取消（交给原生页面等），那不是加载失败。
  router.isReady().catch((error) => {
    if (!reloading && isChunkLoadError(error)) showLoadFailure(router);
  });
}
