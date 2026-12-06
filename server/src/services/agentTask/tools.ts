import { z } from "zod";
import { ALL_PERSONAL_AGENT_TOOLS } from "../personalAgent/engine";
import { JwxtReauthRequiredError, type PersonalAgentToolContext } from "../personalAgent/types";
import { getPersonalNodeState, requestPersonalNode } from "../personalNode/hub";
import {
  PERSONAL_NODE_FILE_EXTENSIONS,
  PERSONAL_NODE_MAX_FILE_CHARS,
  PersonalNodeError,
  PersonalNodeErrorCode,
  type PersonalNodeAction,
  type PersonalNodeActionMap,
} from "../personalNode/protocol";
import { checkNodeBrowserUrl } from "../personalNode/urlPolicy";
import { getSiteOrigin } from "../siteSettings";

/**
 * 任务里能用的工具：个人模式原有的站内工具（照原来的分项授权），加上经由用户电脑上的拾间节点
 * 执行的网页和文件工具。节点工具只读网页、只往工作文件夹里写文本。
 */

export interface AgentTaskArtifact { name: string; bytes: number }

export interface AgentTaskToolContext {
  userId: number;
  personal: PersonalAgentToolContext;
  signal: AbortSignal;
  addArtifact: (file: AgentTaskArtifact) => void;
  /** 可注入，测试时不连真节点。 */
  node?: <A extends PersonalNodeAction>(action: A, input: PersonalNodeActionMap[A]["input"]) => Promise<PersonalNodeActionMap[A]["output"]>;
}

export interface AgentTaskTool<TArgs extends z.ZodTypeAny = z.ZodTypeAny> {
  name: string;
  description: string;
  schema: TArgs;
  label: (args: z.infer<TArgs>) => string;
  /** 要用到用户的电脑。 */
  usesNode: boolean;
  /** 站内工具对应的授权项，用于写进工具清单。 */
  scope?: string;
  execute: (args: z.infer<TArgs>, ctx: AgentTaskToolContext) => Promise<unknown>;
}

const PAGE_CHARS = 6_000;
const SEARCH_ENGINE_HOSTS = /(?:^|\.)(?:bing\.com|bing\.net|microsoft\.com|msn\.com|live\.com|bingj\.com|microsofttranslator\.com|baidu\.com|bdstatic\.com|hao123\.com)$/iu;

interface SearchEngine {
  url: (query: string) => string;
  /** 这条链接算不算一条搜索结果。 */
  accepts: (url: URL) => boolean;
}

/**
 * 先用必应（结果是真实网址）；它第一次打开时常把结果藏着，所以同一个地址试两次。
 * 还不行就换百度，百度给的是它自己的跳转地址，web_open 打开时会跟着跳到真实网页。
 */
const SEARCH_ENGINES: SearchEngine[] = [
  {
    url: (query) => `https://cn.bing.com/search?q=${encodeURIComponent(query)}&ensearch=0`,
    accepts: (url) => !SEARCH_ENGINE_HOSTS.test(url.hostname),
  },
  {
    url: (query) => `https://cn.bing.com/search?q=${encodeURIComponent(query)}&ensearch=0`,
    accepts: (url) => !SEARCH_ENGINE_HOSTS.test(url.hostname),
  },
  {
    url: (query) => `https://www.baidu.com/s?wd=${encodeURIComponent(query)}`,
    accepts: (url) => !SEARCH_ENGINE_HOSTS.test(url.hostname) || (url.hostname === "www.baidu.com" && url.pathname === "/link"),
  },
];
const MIN_SEARCH_RESULTS = 3;

function siteHosts() {
  try { return [new URL(getSiteOrigin() || "https://cputime.cn").hostname.toLowerCase()]; } catch { return []; }
}

function callNode<A extends PersonalNodeAction>(ctx: AgentTaskToolContext, action: A, input: PersonalNodeActionMap[A]["input"]) {
  if (ctx.node) return ctx.node(action, input);
  return requestPersonalNode(ctx.userId, action, input, { signal: ctx.signal });
}

/** 学号、姓名不该出现在发往外部网站的网址和搜索词里。 */
function leaksIdentity(ctx: AgentTaskToolContext, text: string) {
  const username = String(ctx.personal.username || "").trim();
  return username.length >= 6 && text.includes(username);
}

const IDENTITY_MESSAGE = "不要把学号等个人信息写进网址或搜索词，换一种不带个人信息的写法";

function pageResult(page: PersonalNodeActionMap["browser.open"]["output"]) {
  const nextOffset = page.offset + page.text.length;
  return {
    ok: true,
    url: page.url,
    title: page.title,
    text: page.text,
    totalChars: page.totalChars,
    ...(nextOffset < page.totalChars ? { nextOffset, hint: "正文还有后文，需要时用 web_read_more 从 nextOffset 接着读" } : {}),
  };
}

const webSearchSchema = z.object({
  query: z.string().trim().min(1).max(120).describe("搜索词，像平时用搜索引擎那样写"),
}).strict();

const webSearchTool: AgentTaskTool<typeof webSearchSchema> = {
  name: "web_search",
  description: "在用户电脑上的节点浏览器里用搜索引擎搜索，返回结果的标题和网址。拿到网址后用 web_open 读正文。",
  schema: webSearchSchema,
  usesNode: true,
  label: (args) => `搜索「${args?.query || ""}」`,
  async execute(args, ctx) {
    if (leaksIdentity(ctx, args.query)) return { ok: false, errorCode: "PRIVACY", message: IDENTITY_MESSAGE };
    let best: { results: Array<{ title: string; url: string }>; pageText: string } = { results: [], pageText: "" };
    for (const engine of SEARCH_ENGINES) {
      const page = await callNode(ctx, "browser.open", { url: engine.url(args.query), maxChars: 3_000 });
      const { links } = await callNode(ctx, "browser.links", { limit: 150 });
      const seen = new Set<string>();
      const results: Array<{ title: string; url: string }> = [];
      for (const link of links) {
        let url: URL;
        try { url = new URL(link.url); } catch { continue; }
        const title = link.text.replace(/\s+/gu, " ").trim();
        if (title.length < 6 || seen.has(link.url) || !engine.accepts(url)) continue;
        seen.add(link.url);
        results.push({ title: title.slice(0, 120), url: link.url });
        if (results.length >= 10) break;
      }
      if (results.length > best.results.length) best = { results, pageText: page.text };
      if (results.length >= MIN_SEARCH_RESULTS) break;
    }
    if (!best.results.length) {
      return { ok: false, errorCode: "NO_RESULTS", message: "搜索引擎这次没给出结果，换个搜索词，或直接用 web_open 打开已知的网址" };
    }
    return { ok: true, query: args.query, results: best.results, pageText: best.pageText };
  },
};

const webOpenSchema = z.object({
  url: z.string().trim().min(8).max(2_000).describe("完整网址，https:// 开头"),
}).strict();

const webOpenTool: AgentTaskTool<typeof webOpenSchema> = {
  name: "web_open",
  description: `在用户电脑上的节点浏览器里打开一个网页并读正文开头（约 ${PAGE_CHARS} 字）。用户在节点浏览器里登录过的网站能读到登录后的内容。只读，不点按钮、不填表。`,
  schema: webOpenSchema,
  usesNode: true,
  label: (args) => {
    try { return `打开 ${new URL(args?.url || "").hostname}`; } catch { return "打开网页"; }
  },
  async execute(args, ctx) {
    if (leaksIdentity(ctx, args.url)) return { ok: false, errorCode: "PRIVACY", message: IDENTITY_MESSAGE };
    const checked = checkNodeBrowserUrl(args.url, { siteHosts: siteHosts() });
    if (!checked.ok) return { ok: false, errorCode: "URL_NOT_ALLOWED", message: checked.message };
    return pageResult(await callNode(ctx, "browser.open", { url: checked.url, maxChars: PAGE_CHARS }));
  },
};

const webReadMoreSchema = z.object({
  offset: z.number().int().min(0).max(5_000_000).describe("从正文的第几个字接着读，取上一次结果里的 nextOffset"),
}).strict();

const webReadMoreTool: AgentTaskTool<typeof webReadMoreSchema> = {
  name: "web_read_more",
  description: "接着读节点浏览器当前这个网页的后文。",
  schema: webReadMoreSchema,
  usesNode: true,
  label: () => "接着往下读",
  async execute(args, ctx) {
    return pageResult(await callNode(ctx, "browser.read", { offset: args.offset, maxChars: PAGE_CHARS }));
  },
};

const webLinksSchema = z.object({
  filter: z.string().trim().max(40).optional().describe("只要链接文字或网址里含这段字的；不填给全部"),
}).strict();

const webLinksTool: AgentTaskTool<typeof webLinksSchema> = {
  name: "web_links",
  description: "列出节点浏览器当前网页上的链接（文字和网址），用来找下一页、正文页或附件页。",
  schema: webLinksSchema,
  usesNode: true,
  label: (args) => (args?.filter ? `找页面上含「${args.filter}」的链接` : "看页面上的链接"),
  async execute(args, ctx) {
    const result = await callNode(ctx, "browser.links", { ...(args.filter ? { filter: args.filter } : {}), limit: 60 });
    return { ok: true, url: result.url, title: result.title, links: result.links.map((link) => ({ text: link.text.slice(0, 80), url: link.url })) };
  },
};

const FILE_NAME_RE = new RegExp(`^[^\\\\/:*?"<>|\\u0000-\\u001f]{1,80}\\.(?:${PERSONAL_NODE_FILE_EXTENSIONS.join("|")})$`, "iu");

const fileSaveSchema = z.object({
  name: z.string().trim().min(3).max(90).describe(`文件名，带扩展名，只能是 ${PERSONAL_NODE_FILE_EXTENSIONS.map((ext) => `.${ext}`).join(" ")}`),
  content: z.string().min(1).max(PERSONAL_NODE_MAX_FILE_CHARS).describe("文件的完整内容"),
}).strict();

const fileSaveTool: AgentTaskTool<typeof fileSaveSchema> = {
  name: "file_save",
  description: "把成果存成文件，放进用户电脑上的拾间AI 工作文件夹。表格用 .csv，报告用 .md 或 .html。重名会自动改名，不覆盖已有文件。",
  schema: fileSaveSchema,
  usesNode: true,
  label: (args) => `保存文件 ${args?.name || ""}`,
  async execute(args, ctx) {
    if (!FILE_NAME_RE.test(args.name) || args.name.startsWith(".")) {
      return { ok: false, errorCode: "INVALID_NAME", message: `文件名不能带路径和特殊符号，扩展名只能是 ${PERSONAL_NODE_FILE_EXTENSIONS.join("、")}` };
    }
    const saved = await callNode(ctx, "files.write", { name: args.name, content: args.content });
    ctx.addArtifact({ name: saved.name, bytes: saved.bytes });
    return { ok: true, name: saved.name, bytes: saved.bytes };
  },
};

const fileListSchema = z.object({}).strict();

const fileListTool: AgentTaskTool<typeof fileListSchema> = {
  name: "file_list",
  description: "看用户电脑上拾间AI 工作文件夹里有哪些文件（用户可以把要你处理的资料放进去）。",
  schema: fileListSchema,
  usesNode: true,
  label: () => "看工作文件夹",
  async execute(_args, ctx) {
    const { files } = await callNode(ctx, "files.list", {});
    return { ok: true, files: files.slice(0, 100) };
  },
};

const fileReadSchema = z.object({
  name: z.string().trim().min(1).max(90).describe("工作文件夹里的文件名"),
}).strict();

const fileReadTool: AgentTaskTool<typeof fileReadSchema> = {
  name: "file_read",
  description: "读工作文件夹里的一个文本文件（.md .txt .csv .html .json）。",
  schema: fileReadSchema,
  usesNode: true,
  label: (args) => `读文件 ${args?.name || ""}`,
  async execute(args, ctx) {
    const file = await callNode(ctx, "files.read", { name: args.name, maxChars: 12_000 });
    return { ok: true, name: file.name, content: file.content, ...(file.truncated ? { truncated: true } : {}) };
  },
};

export const NODE_TASK_TOOLS: AgentTaskTool<any>[] = [
  webSearchTool, webOpenTool, webReadMoreTool, webLinksTool, fileSaveTool, fileListTool, fileReadTool,
];

/** 个人模式原有的站内工具，照原来的授权执行。 */
const SITE_TASK_TOOLS: AgentTaskTool<any>[] = ALL_PERSONAL_AGENT_TOOLS.map((tool) => ({
  name: tool.name,
  description: tool.description,
  schema: tool.schema,
  label: (args: unknown) => tool.label(args as never).replace(/^正在/u, "").replace(/[….。]+$/u, ""),
  usesNode: false,
  scope: tool.scope,
  async execute(args: unknown, ctx: AgentTaskToolContext) {
    try {
      return await tool.execute(args as never, ctx.personal);
    } catch (error) {
      // 任务在后台跑，没法弹窗让用户重新登录教务：当成这项数据暂时取不到
      if (error instanceof JwxtReauthRequiredError) {
        return { ok: false, errorCode: "JWXT_REAUTH_NEEDED", message: "学校教务的登录已过期，这项数据现在取不到；请在成果里提醒用户到课表页重新登录教务后再试" };
      }
      throw error;
    }
  },
}));

export const ALL_AGENT_TASK_TOOLS: AgentTaskTool<any>[] = [...NODE_TASK_TOOLS, ...SITE_TASK_TOOLS];

export const AGENT_TASK_TOOL_MAP = new Map(ALL_AGENT_TASK_TOOLS.map((tool) => [tool.name, tool]));

/** 节点报的错翻成给模型看的工具结果；离线单独标出来，由引擎决定等还是停。 */
export function nodeErrorResult(error: unknown) {
  if (!(error instanceof PersonalNodeError)) return null;
  const offline = error.code === PersonalNodeErrorCode.offline || error.code === PersonalNodeErrorCode.replaced;
  return {
    offline,
    result: {
      ok: false,
      errorCode: error.code,
      message: offline
        ? "用户的电脑现在不在线（桌面端没开或没有开启拾间节点），网页和文件工具用不了"
        : error.message.slice(0, 200),
    },
  };
}

export function nodeOnline(userId: number) {
  return getPersonalNodeState(userId).online;
}
