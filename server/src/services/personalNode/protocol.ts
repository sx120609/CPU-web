import { z } from "zod";

/**
 * 拾间节点：用户在自己电脑上（桌面端里）开的一个小后端，只主动连出来，替本人的拾间AI 任务
 * 打开网页、读内容、点按钮填表单、下载文件、往指定文件夹里存文件。主站是大脑，节点只执行下面这几种动作。
 * 用户在那台电脑上另外打开“完全权限”后，还能运行命令、读写任意位置的文件（system.*）。
 *
 * 连接走普通 HTTPS：节点 POST /api/oauth/node/stream 拿到一条事件流收指令，
 * 做完 POST /api/oauth/node/result 交回结果。不用 WebSocket，反代不需要另外配置。
 */
export const PERSONAL_NODE_PROTOCOL_VERSION = 1;

/** 协议号不变的前提下后加的能力；节点握手时报出自己会哪些，主站只派它会的。 */
export const PERSONAL_NODE_FEATURES = ["browser.read", "files", "browser.act", "files.download", "files.binary", "system", "files.patch", "system.bg", "mcp", "jwxt"] as const;
export type PersonalNodeFeature = typeof PERSONAL_NODE_FEATURES[number];
/** 节点会 system.* 但用户没打开“完全权限”时报这一项，好跟“桌面端太旧”分开说。 */
export const PERSONAL_NODE_SYSTEM_AVAILABLE = "system.available";
/** 桌面端从这一版起会打补丁改文件、跑后台命令、接 MCP；旧版节点报不出这几项，就提示用户更新到它。 */
export const PERSONAL_NODE_EXTRAS_VERSION = "0.3.35";

export const personalNodeHelloSchema = z.object({
  protocol: z.number().int().min(1).max(99),
  /** 这台设备自己生成的编号，重装前不变。 */
  nodeId: z.string().regex(/^[\w-]{8,64}$/u),
  deviceName: z.string().trim().max(60).default(""),
  platform: z.string().trim().max(20).default(""),
  appVersion: z.string().trim().max(30).default(""),
  features: z.array(z.string().trim().min(1).max(40)).max(40).default([]),
}).strict();
export type PersonalNodeHello = z.infer<typeof personalNodeHelloSchema>;

export interface PersonalNodePage {
  url: string;
  title: string;
  /** 这一段正文（从 offset 起）。 */
  text: string;
  offset: number;
  /** 整页正文的总字数；比 offset + text.length 大说明还有后文。 */
  totalChars: number;
}

export interface PersonalNodeLink { text: string; url: string }

/** 页面上一个能点、能填的东西。ref 只在这一次页面加载里有效。 */
export interface PersonalNodeElement {
  ref: string;
  role: string;
  name: string;
  value?: string;
  type?: string;
  href?: string;
  checked?: boolean;
  disabled?: boolean;
  /** 下拉框里的各项（显示的文字）。 */
  options?: string[];
}

/** 操作之后页面的样子：到了哪、正文开头。 */
export interface PersonalNodeActResult {
  url: string;
  title: string;
  navigated?: boolean;
  text?: string;
  value?: string;
  /** 下拉框选中项显示的文字。 */
  label?: string;
  /** 这次点击其实是个下载链接：节点没有下载，把地址交回来。 */
  downloadUrl?: string;
  /** 操作期间网页弹过的提示框的文字；确认框节点一律按了取消。 */
  dialog?: string;
}

export interface PersonalNodeBinary { name?: string; url?: string; mime: string; bytes: number; base64: string }

export type PersonalNodeActionMap = {
  /** 打开网址并读正文开头。 */
  "browser.open": { input: { url: string; maxChars?: number }; output: PersonalNodePage };
  /** 接着读当前页面 offset 之后的正文。 */
  "browser.read": { input: { offset: number; maxChars?: number }; output: PersonalNodePage };
  /** 当前页面上的链接。 */
  "browser.links": { input: { filter?: string; limit?: number }; output: { url: string; title: string; links: PersonalNodeLink[] } };
  /** 往工作文件夹里存一个文本文件；重名时自动改名，不覆盖。 */
  "files.write": { input: { name: string; content: string }; output: { name: string; bytes: number } };
  "files.read": { input: { name: string; maxChars?: number }; output: { name: string; content: string; truncated: boolean } };
  "files.list": { input: Record<string, never>; output: { files: Array<{ name: string; bytes: number; modifiedAt: string }> } };
  /** 当前页面上能操作的东西。用户在节点里关掉“允许操作网页”后，下面五个动作节点不再报这项能力。 */
  "browser.snapshot": { input: { limit?: number }; output: { url: string; title: string; elements: PersonalNodeElement[]; truncated?: boolean } };
  "browser.click": { input: { ref: string }; output: PersonalNodeActResult };
  /** 往输入框里填字。密码、验证码、银行卡这类输入框节点自己会拒绝。 */
  "browser.type": { input: { ref: string; text: string; submit?: boolean; clear?: boolean }; output: PersonalNodeActResult };
  "browser.select": { input: { ref: string; value: string }; output: PersonalNodeActResult };
  "browser.back": { input: Record<string, never>; output: PersonalNodeActResult };
  /** 把一个网址上的文件下载进工作文件夹。 */
  "files.download": { input: { url: string; name?: string }; output: { name: string; bytes: number; mime: string } };
  /** 用节点浏览器的登录状态取一个文档的原始内容，交给主站读出文字。 */
  "browser.fetch": { input: { url: string; maxBytes?: number }; output: PersonalNodeBinary };
  "files.readBinary": { input: { name: string }; output: PersonalNodeBinary };
  /**
   * 下面四个要用户在节点里打开“完全权限”。运行一条命令并等它结束：Windows 是 PowerShell，macOS 是 zsh，Linux 是 bash；
   * cwd 不给就在工作文件夹里。超时会把进程连同它起的子进程一起结束，timedOut 为 true。
   */
  "system.run": {
    input: { command: string; cwd?: string; timeoutSec?: number };
    output: { exitCode: number | null; output: string; truncated: boolean; timedOut: boolean; cwd: string; durationMs: number };
  };
  /** 读这台电脑上任意位置的一个文本文件。路径可以是绝对路径、~ 开头，或相对工作文件夹。 */
  "system.read": {
    input: { path: string; offset?: number; maxChars?: number };
    output: { path: string; content: string; offset: number; totalChars: number; truncated: boolean };
  };
  /** 写任意位置的文本文件：默认整个覆盖，append 是接在后面；上级文件夹不存在会建。 */
  "system.write": {
    input: { path: string; content: string; append?: boolean };
    output: { path: string; bytes: number; existed: boolean; appended: boolean };
  };
  "system.list": {
    input: { path?: string };
    output: { path: string; entries: Array<{ name: string; dir: boolean; bytes: number; modifiedAt: string }>; truncated: boolean };
  };
  /**
   * 按补丁改文件（格式同 Codex 的 apply_patch：*** Begin Patch / *** Add File / *** Update File / *** Delete File / @@ / *** End Patch）。
   * 相对路径落在工作文件夹里；绝对路径、~ 开头或跳出工作文件夹的要“完全权限”。一份补丁里的文件要么全改成、要么一个不动。
   */
  "files.patch": {
    input: { patch: string };
    output: { files: Array<{ path: string; change: "add" | "update" | "delete" | "move"; to?: string }> };
  };
  /** 在后台启动一条命令（开发服务器、长时间的下载或计算），马上返回编号；要“完全权限”。 */
  "system.start": {
    input: { command: string; cwd?: string };
    output: { id: string; cwd: string; startedAt: string };
  };
  /** 看后台命令的新输出：从 offset 往后给；没结束 running 为 true。 */
  "system.poll": {
    input: { id: string; offset?: number };
    output: { id: string; running: boolean; exitCode: number | null; output: string; nextOffset: number; dropped: boolean; command: string };
  };
  "system.stop": {
    input: { id: string };
    output: { id: string; stopped: boolean };
  };
  /** 用户在桌面端配置的 MCP 服务器和它们的工具。 */
  "mcp.list": {
    input: Record<string, never>;
    output: { servers: Array<{ name: string; ok: boolean; error?: string; tools: Array<{ name: string; description: string; inputSchema: unknown }> }> };
  };
  /** 0.3.36 起：在主站标签里用本机保存的教务账号把学校登录续上（拾小间在后台读到过期时用）。 */
  "jwxt.recover": { input: Record<string, never>; output: { recovered: boolean } };
  "mcp.call": {
    input: { server: string; tool: string; args: Record<string, unknown> };
    output: { isError: boolean; content: string; truncated: boolean };
  };
};
export type PersonalNodeAction = keyof PersonalNodeActionMap;

/** 每个动作要节点具备哪项能力。 */
export const PERSONAL_NODE_ACTION_FEATURE: Record<PersonalNodeAction, PersonalNodeFeature> = {
  "browser.open": "browser.read",
  "browser.read": "browser.read",
  "browser.links": "browser.read",
  "files.write": "files",
  "files.read": "files",
  "files.list": "files",
  "browser.snapshot": "browser.act",
  "browser.click": "browser.act",
  "browser.type": "browser.act",
  "browser.select": "browser.act",
  "browser.back": "browser.act",
  "files.download": "files.download",
  "browser.fetch": "files.binary",
  "files.readBinary": "files.binary",
  "system.run": "system",
  "system.read": "system",
  "system.write": "system",
  "system.list": "system",
  "files.patch": "files.patch",
  "system.start": "system.bg",
  "system.poll": "system.bg",
  "system.stop": "system.bg",
  "mcp.list": "mcp",
  "mcp.call": "mcp",
  "jwxt.recover": "jwxt",
};

/** system.run 一次最多等这么久（秒），和桌面端的上限一致。 */
export const PERSONAL_NODE_RUN_MAX_TIMEOUT_SEC = 900;
export const PERSONAL_NODE_RUN_DEFAULT_TIMEOUT_SEC = 120;

export const personalNodeResultSchema = z.object({
  nodeId: z.string().regex(/^[\w-]{8,64}$/u),
  id: z.string().regex(/^[\w-]{8,64}$/u),
  ok: z.boolean(),
  output: z.unknown().optional(),
  error: z.object({
    code: z.string().trim().max(40).default("NODE_ERROR"),
    message: z.string().trim().max(300).default(""),
  }).optional(),
}).strict();
export type PersonalNodeResult = z.infer<typeof personalNodeResultSchema>;

/** 任务自己写的文件：都是文本。下载下来的原件类型由节点另外把关。 */
export const PERSONAL_NODE_FILE_EXTENSIONS = ["md", "txt", "csv", "html", "json"] as const;
export const PERSONAL_NODE_MAX_FILE_CHARS = 400_000;
/** 交给主站读文字的文档，一份最多这么大（结果要经一次 JSON 请求传回来）。 */
export const PERSONAL_NODE_MAX_BINARY_BYTES = 8 * 1024 * 1024;

export class PersonalNodeError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "PersonalNodeError";
  }
}

export const PersonalNodeErrorCode = {
  offline: "NODE_OFFLINE",
  unsupported: "NODE_UNSUPPORTED",
  timeout: "NODE_TIMEOUT",
  replaced: "NODE_REPLACED",
  cancelled: "NODE_CANCELLED",
} as const;
