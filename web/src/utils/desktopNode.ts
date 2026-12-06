import { onBeforeUnmount, onMounted, ref, type Ref } from "vue";
import { getDesktopBridge, isDesktopNativeApp, type DesktopNodeBridge, type DesktopNodeState } from "./clientInfo";

/** 桌面端给的节点桥；旧版桌面端和普通浏览器里是 null。方法不全的也当没有。 */
export function getDesktopNodeBridge(): DesktopNodeBridge | null {
  const node = getDesktopBridge()?.node;
  if (!node || typeof node.getState !== "function" || typeof node.enable !== "function") return null;
  return node;
}

function tidyState(raw: unknown): DesktopNodeState | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  return {
    enabled: value.enabled === true,
    phase: typeof value.phase === "string" ? value.phase : "off",
    message: typeof value.message === "string" ? value.message : "",
    interactive: value.interactive !== false,
    fullAccess: value.fullAccess === true,
    deviceName: typeof value.deviceName === "string" ? value.deviceName : "",
    browsing: value.browsing === true,
    activity: typeof value.activity === "string" ? value.activity : "",
  };
}

export type DesktopNodeHandle = {
  /** 页面是不是开在桌面端里（不管新旧版） */
  inDesktop: boolean;
  /** 这一版桌面端能不能从网页读节点状态、开启节点 */
  available: boolean;
  /** 节点状态；没有桥或还没读到时是 null */
  state: Ref<DesktopNodeState | null>;
  /** 正在等用户在系统确认框里点选 */
  enabling: Ref<boolean>;
  /** 开启节点。用户取消或失败时返回 false。 */
  enable: () => Promise<boolean>;
  /** 这一版桌面端能不能从网页请求打开完全权限 */
  canEnableFullAccess: boolean;
  /** 打开完全权限（桌面端会弹系统确认框）。用户取消或失败时返回 false。 */
  enableFullAccess: () => Promise<boolean>;
  openSettings: () => void;
  showBrowser: () => void;
  openWorkspace: () => void;
};

/**
 * 组件里用：挂载时读一次节点状态并订阅变化，卸载时取消。
 * 没有桥时 available 为 false，其余方法都是空操作。
 */
export function useDesktopNode(onChange?: (state: DesktopNodeState, previous: DesktopNodeState | null) => void): DesktopNodeHandle {
  const bridge = getDesktopNodeBridge();
  const state = ref<DesktopNodeState | null>(null);
  const enabling = ref(false);
  let stop: (() => void) | undefined;
  let disposed = false;

  const apply = (raw: unknown) => {
    const next = tidyState(raw);
    if (!next || disposed) return;
    const previous = state.value;
    state.value = next;
    onChange?.(next, previous);
  };

  onMounted(() => {
    if (!bridge) return;
    disposed = false;
    void Promise.resolve().then(() => bridge.getState()).then(apply).catch(() => undefined);
    if (typeof bridge.onState === "function") {
      try {
        const off = bridge.onState(apply);
        if (typeof off === "function") stop = off;
      } catch {
        // 订阅不上就只有挂载时读的那一次
      }
    }
  });

  onBeforeUnmount(() => {
    disposed = true;
    try {
      stop?.();
    } catch {
      // 桌面端那头已经没了
    }
    stop = undefined;
  });

  const call = (name: "openSettings" | "showBrowser" | "openWorkspace") => () => {
    try {
      const method = bridge?.[name];
      if (typeof method === "function") method();
    } catch {
      // 忽略：只是切个标签、开个文件夹
    }
  };

  return {
    inDesktop: isDesktopNativeApp(),
    available: Boolean(bridge),
    state,
    enabling,
    enable: async () => {
      if (!bridge || enabling.value) return false;
      enabling.value = true;
      try {
        const next = tidyState(await bridge.enable());
        if (next) apply(next);
        return Boolean(next?.enabled);
      } catch {
        return false;
      } finally {
        enabling.value = false;
      }
    },
    canEnableFullAccess: typeof bridge?.enableFullAccess === "function",
    enableFullAccess: async () => {
      const request = bridge?.enableFullAccess;
      if (typeof request !== "function" || enabling.value) return false;
      enabling.value = true;
      try {
        const next = tidyState(await request());
        if (next) apply(next);
        return Boolean(next?.fullAccess);
      } catch {
        return false;
      } finally {
        enabling.value = false;
      }
    },
    openSettings: call("openSettings"),
    showBrowser: call("showBrowser"),
    openWorkspace: call("openWorkspace"),
  };
}
