import { contextBridge, ipcRenderer } from "electron";

// 应用外壳（标签栏 + 工具页）的桥。全局名同时出现在 src/shell/renderer.js。
//
// 这个桥只挂在窗口自身的外壳页面上。站点内容与学习通各自跑在 WebContentsView 里，
// 用的是 site-preload / learning-preload，拿不到这里的任何东西。

const on = (channel: string, callback: (payload: any) => void) => {
  ipcRenderer.on(channel, (_event, payload) => callback(payload));
};

contextBridge.exposeInMainWorld("cpuShell", {
  // 标签栏要在第一次绘制前就知道给哪一侧的系统窗口按钮让位，所以同步给出
  platform: process.platform,
  getBootInfo: () => ipcRenderer.invoke("shell:boot"),
  completeOnboarding: (patch: Record<string, unknown>) => ipcRenderer.invoke("app:complete-onboarding", patch),

  tabs: {
    getState: () => ipcRenderer.invoke("tabs:state"),
    activate: (id: string) => ipcRenderer.invoke("tabs:activate", id),
    close: (id: string) => ipcRenderer.invoke("tabs:close", id),
    reload: (id: string) => ipcRenderer.invoke("tabs:reload", id),
    goBack: (id: string) => ipcRenderer.invoke("tabs:go-back", id),
    goForward: (id: string) => ipcRenderer.invoke("tabs:go-forward", id),
    stop: (id: string) => ipcRenderer.invoke("tabs:stop", id),
    openAssistant: () => ipcRenderer.invoke("tabs:open-assistant"),
    openHome: () => ipcRenderer.invoke("tabs:open-home"),
    setMuted: (id: string, muted: boolean) => ipcRenderer.invoke("tabs:set-muted", id, muted),
    openLearning: (platformId?: string) => ipcRenderer.invoke("tabs:open-learning", platformId),
    openSponsor: () => ipcRenderer.invoke("tabs:open-sponsor"),
    onChange: (callback: (state: any) => void) => on("tabs:changed", callback)
  },

  auth: {
    getStatus: () => ipcRenderer.invoke("oauth:status"),
    sync: (force = false) => ipcRenderer.invoke("oauth:sync", force),
    login: () => ipcRenderer.invoke("oauth:login"),
    logout: () => ipcRenderer.invoke("oauth:logout"),
    getQuotaRules: () => ipcRenderer.invoke("oauth:quota-rules"),
    // 静默授权换到新 token 时主进程会推过来，界面据此自己更新
    onChange: (callback: (status: any) => void) => on("oauth:changed", callback)
  },

  getSiteConfig: () => ipcRenderer.invoke("site:config"),

  campusNet: {
    getState: () => ipcRenderer.invoke("campus:state"),
    getSettings: () => ipcRenderer.invoke("campus:settings"),
    saveCredential: (studentId: string, password: string) => ipcRenderer.invoke("campus:save-credential", studentId, password),
    clearCredential: () => ipcRenderer.invoke("campus:clear-credential"),
    updateSettings: (patch: Record<string, unknown>) => ipcRenderer.invoke("campus:update-settings", patch),
    loginNow: () => ipcRenderer.invoke("campus:login-now"),
    checkNow: () => ipcRenderer.invoke("campus:check-now"),
    getLogs: (limit?: number) => ipcRenderer.invoke("campus:logs", limit),
    onState: (callback: (state: any) => void) => on("campus:state-changed", callback),
    onLog: (callback: (entry: any) => void) => on("campus:log", callback)
  },

  // 拾间节点：让拾间AI 的任务借这台电脑打开网页、存文件
  personalNode: {
    getState: () => ipcRenderer.invoke("personal-node:state"),
    setEnabled: (enabled: boolean) => ipcRenderer.invoke("personal-node:set-enabled", enabled),
    setInteractive: (enabled: boolean) => ipcRenderer.invoke("personal-node:set-interactive", enabled),
    setFullAccess: (enabled: boolean) => ipcRenderer.invoke("personal-node:set-full-access", enabled),
    chooseWorkspace: () => ipcRenderer.invoke("personal-node:choose-workspace"),
    resetWorkspace: () => ipcRenderer.invoke("personal-node:reset-workspace"),
    openWorkspace: () => ipcRenderer.invoke("personal-node:open-workspace"),
    openBrowser: (url?: string) => ipcRenderer.invoke("personal-node:open-browser", url),
    clearBrowserData: () => ipcRenderer.invoke("personal-node:clear-browser-data"),
    reconnect: () => ipcRenderer.invoke("personal-node:reconnect"),
    openMcpConfig: () => ipcRenderer.invoke("personal-node:open-mcp-config"),
    reloadMcp: () => ipcRenderer.invoke("personal-node:reload-mcp"),
    onState: (callback: (state: any) => void) => on("personal-node:state-changed", callback)
  },

  chaoxing: {
    getState: () => ipcRenderer.invoke("chaoxing:state"),
    setRemember: (value: boolean) => ipcRenderer.invoke("chaoxing:set-remember", value),
    clearCredential: () => ipcRenderer.invoke("chaoxing:clear-credential"),
    onState: (callback: (state: any) => void) => on("chaoxing:state-changed", callback)
  },

  assistants: {
    getStates: () => ipcRenderer.invoke("assistant:get-states"),
    check: (kind: string) => ipcRenderer.invoke("assistant:check", kind),
    onState: (callback: (state: any) => void) => on("assistant:update-state", callback),
  },
  script: {
    getConfig: () => ipcRenderer.invoke("script:get-config"),
    setConfig: (patch: Record<string, unknown>) => ipcRenderer.invoke("script:set-config", patch),
    getActivity: (limit?: number) => ipcRenderer.invoke("script:get-activity", limit),
    getUpdateState: () => ipcRenderer.invoke("script:get-update-state"),
    getUpdateStates: () => ipcRenderer.invoke("script:get-update-states"),
    checkUpdate: (kind: "chaoxing" | "multiplatform" | "weban" = "chaoxing") =>
      ipcRenderer.invoke("script:check-update", kind),
    onActivity: (callback: (entry: any) => void) => on("script:activity", callback),
    onUpdateState: (callback: (state: any) => void) => on("script:update-state", callback),
    onUpdateStates: (callback: (state: any) => void) => on("script:update-states", callback)
  },

  learningCredentials: {
    getState: () => ipcRenderer.invoke("learning-credentials:state"),
    setRemember: (platformId: string, value: boolean) =>
      ipcRenderer.invoke("learning-credentials:set-remember", platformId, value),
    clear: (platformId: string) => ipcRenderer.invoke("learning-credentials:clear", platformId),
    onState: (callback: (state: any) => void) => on("learning-credentials:state-changed", callback),
  },

  preferences: {
    get: () => ipcRenderer.invoke("app:get-preferences"),
    set: (patch: Record<string, unknown>) => ipcRenderer.invoke("app:set-preferences", patch)
  },

  update: {
    check: () => ipcRenderer.invoke("app:check-update"),
    open: (url: string) => ipcRenderer.invoke("app:open-update", url),
    onAvailable: (callback: (info: any) => void) => on("app:update-available", callback),
    // 自动更新：静默下载的状态与"立即重启更新"
    getState: () => ipcRenderer.invoke("update:state"),
    checkNow: () => ipcRenderer.invoke("update:check-now"),
    installNow: () => ipcRenderer.invoke("update:install-now"),
    onState: (callback: (state: any) => void) => on("update:state", callback)
  },

  // 主站页面请求打开工具页的某一个分区（比如拾间AI 里点“去设置”）
  tools: {
    onShowPane: (callback: (pane: string) => void) => on("tools:show-pane", callback)
  },

  window: {
    onFullscreenChange: (callback: (fullscreen: boolean) => void) => on("window:fullscreen", callback)
  },

  openExternal: (url: string) => ipcRenderer.invoke("site:open-external", url),
  retrySite: () => ipcRenderer.invoke("site:reload")
});
