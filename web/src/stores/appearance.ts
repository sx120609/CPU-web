import { defineStore } from "pinia";

export type AppearanceMode = "system" | "light" | "dark";
export type ResolvedAppearance = "light" | "dark";

const STORAGE_KEY = "cpu-appearance-mode-v1";
const DARK_QUERY = "(prefers-color-scheme: dark)";

/** 浏览器工具栏与安全区使用当前页面的实际底色，包含延迟加载的自选主题。 */
export function syncBrowserThemeColor() {
  if (typeof document === "undefined" || typeof getComputedStyle === "undefined") return;
  const meta = document.querySelector<HTMLMetaElement>("meta[name='theme-color']");
  if (!meta) return;
  const background = getComputedStyle(document.documentElement).getPropertyValue("--cpu-bg").trim();
  if (background && meta.content !== background) meta.content = background;
}

let mediaQuery: MediaQueryList | null = null;
let mediaListenerInstalled = false;

function normalizeMode(value: unknown): AppearanceMode {
  return value === "light" || value === "dark" || value === "system" ? value : "system";
}

function readStoredMode(): AppearanceMode {
  try {
    return normalizeMode(localStorage.getItem(STORAGE_KEY));
  } catch {
    return "system";
  }
}

function writeStoredMode(mode: AppearanceMode) {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    /* localStorage can be blocked in private or embedded contexts */
  }
}

function systemPrefersDark() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  mediaQuery ??= window.matchMedia(DARK_QUERY);
  return mediaQuery.matches;
}

function resolveMode(mode: AppearanceMode): ResolvedAppearance {
  if (mode === "dark" || mode === "light") return mode;
  return systemPrefersDark() ? "dark" : "light";
}

function applyAppearance(mode: AppearanceMode) {
  if (typeof document === "undefined") return;
  const resolved = resolveMode(mode);
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.dataset.appearanceMode = mode;
  root.classList.toggle("dark", resolved === "dark");
  root.style.colorScheme = resolved;
  syncBrowserThemeColor();
}

export const useAppearanceStore = defineStore("appearance", {
  state: () => ({
    mode: "system" as AppearanceMode,
    resolved: "light" as ResolvedAppearance,
  }),
  getters: {
    isDark: (state) => state.resolved === "dark",
    modeLabel: (state) => {
      if (state.mode === "dark") return "深色";
      if (state.mode === "light") return "浅色";
      return "跟随系统";
    },
  },
  actions: {
    hydrate() {
      this.mode = readStoredMode();
      this.syncResolved();
      this.installSystemListener();
    },
    setMode(mode: AppearanceMode) {
      this.mode = normalizeMode(mode);
      writeStoredMode(this.mode);
      this.syncResolved();
    },
    cycleMode() {
      const next: AppearanceMode = this.mode === "system" ? "dark" : this.mode === "dark" ? "light" : "system";
      this.setMode(next);
    },
    syncResolved() {
      this.resolved = resolveMode(this.mode);
      applyAppearance(this.mode);
    },
    installSystemListener() {
      if (typeof window === "undefined" || !window.matchMedia || mediaListenerInstalled) return;
      mediaQuery ??= window.matchMedia(DARK_QUERY);
      mediaQuery.addEventListener("change", () => {
        if (this.mode === "system") this.syncResolved();
      });
      mediaListenerInstalled = true;
    },
  },
});

export function applyInitialAppearance() {
  applyAppearance(readStoredMode());
}

/**
 * Exposes the same reactive setter to the native iOS shell. The shell can
 * arrive before a route component is mounted, so keeping this bridge on the
 * store instance avoids a DOM-only theme update that leaves Vue components
 * rendered with the previous palette.
 */
export function installNativeAppearanceBridge(store: ReturnType<typeof useAppearanceStore>) {
  if (typeof window === "undefined") return;
  const host = window as Window & {
    __cpuSetAppearanceMode?: (mode: unknown) => void;
  };
  host.__cpuSetAppearanceMode = (mode) => {
    store.setMode(normalizeMode(mode));
  };
}
