import { contextBridge, ipcRenderer } from "electron";
import { installDesktopSchedule } from "../src/site/schedule";

// 主站内容视图的原生桥，全局名 CPUDesktop。
// 沿用 web/src/utils/nativeBridge.ts 对 CPUAndroid / CPUHarmony 的约定：
// 同步方法用 additionalArguments 传进来的值，不走 IPC。
//
// 这里刻意只暴露"站点自己需要知道的事"。校园网、刷题设置、运行日志这些
// 都归应用外壳（shell-preload.ts）管，站点页面拿不到 —— 那些是客户端的能力，
// 不该从一个网页里操作。

const argumentValue = (name: string): string => {
  const prefix = `--${name}=`;
  const found = process.argv.find((argument) => argument.startsWith(prefix));
  return found ? found.slice(prefix.length) : "";
};

const versionName = argumentValue("cpu-desktop-version");
// 这个页面在哪个标签里："site" 是主站标签，"assistant" 是拾间AI 标签（页面不画站点顶栏）
const surface = argumentValue("cpu-desktop-surface") === "assistant" ? "assistant" : "site";
// clientInfo.ts 的 getVersionCode 语义是整数，用主版本号
const versionCode = Number.parseInt(versionName.split(".")[0] || "0", 10) || 0;

// 拾小间在后台读到学校登录过期时，主进程请主站页面用本机保存的账号静默续一次。
let jwxtRecoverHandler: (() => Promise<boolean>) | null = null;
ipcRenderer.on("site:jwxt-recover", (_event, id: unknown) => {
  const handler = jwxtRecoverHandler;
  void (async () => {
    let ok = false;
    try {
      ok = handler ? (await handler()) === true : false;
    } catch {
      ok = false;
    }
    ipcRenderer.send("site:jwxt-recover-done", id, ok);
  })();
});

contextBridge.exposeInMainWorld("CPUDesktop", {
  platform: "desktop",
  getVersionName: () => versionName,
  getVersionCode: () => versionCode,

  openExternalUrl: (url: string) => {
    void ipcRenderer.invoke("site:open-external", url);
  },
  copyText: (text: string) => {
    void ipcRenderer.invoke("site:copy-text", text);
    return true;
  },

  // 站点可以请求打开受支持的网课平台标签，但不能读写客户端设置或凭据。
  // 平台 ID 仍由主进程白名单校验，网页不能借此导航到任意地址。
  openLearning: (platformId?: string) => ipcRenderer.invoke("learning:open", platformId),
  getAuthStatus: () => ipcRenderer.invoke("oauth:status"),

  surface,
  /** 在主站标签里打开一个站内路径（拾间AI 标签里点到站内别的页面时用）。 */
  openInSite: (path: string) => {
    void ipcRenderer.invoke("site:open-in-site", path);
  },
  /** 切到拾间AI 标签，可以带上 /search?task=… 这样的路径。 */
  openAssistant: (path?: string) => {
    void ipcRenderer.invoke("site:open-assistant", path);
  },

  // 拾间节点：页面只能看状态、请求开启（主进程会弹系统确认框）、叫出 AI 浏览器和工作文件夹。
  // 关闭节点、换文件夹、清登录这些仍然只在工具页里。
  node: {
    getState: () => ipcRenderer.invoke("site:node-state"),
    enable: () => ipcRenderer.invoke("site:node-enable"),
    /** 请求打开完全权限：主进程会弹系统确认框，用户点了开启才算数。 */
    enableFullAccess: () => ipcRenderer.invoke("site:node-full-access"),
    openSettings: () => {
      void ipcRenderer.invoke("site:node-open-settings");
    },
    showBrowser: () => {
      void ipcRenderer.invoke("site:node-show-browser");
    },
    openWorkspace: () => {
      void ipcRenderer.invoke("site:node-open-workspace");
    },
    /** 页面登记“静默续上教务登录”的做法，主进程需要时调用。 */
    handleJwxtRecover: (handler: () => Promise<boolean>) => {
      jwxtRecoverHandler = typeof handler === "function" ? handler : null;
    },
    onState: (callback: (state: unknown) => void) => {
      const listener = (_event: unknown, state: unknown): void => callback(state);
      ipcRenderer.on("site:node-state-changed", listener);
      return () => {
        ipcRenderer.removeListener("site:node-state-changed", listener);
      };
    }
  }
});

if (process.isMainFrame && window.top === window && location.origin === "https://cputime.cn") {
  installDesktopSchedule();
}
