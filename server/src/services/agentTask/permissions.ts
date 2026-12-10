import { prisma } from "../../prisma";

/**
 * 拾小间（任务、跟进、定时、主动找我）能做的事按类别分档：
 * allow 直接做、ask 先问我（等用户点同意再做）、deny 不许做（工具清单里都不给）。
 * 读数据、查资料只有“直接做／不许做”；以用户名义对外发言只有“先问我／不许做”。
 * 对外、不可逆的默认先问我；动用户日程的也先问我（用户没开口就往日程里加事会吓人一跳）；
 * 其余替用户本人办的事默认直接做。
 */

export type AgentPermissionLevel = "allow" | "ask" | "deny";

export interface AgentPermissionCategory {
  key: string;
  title: string;
  detail: string;
  choices: AgentPermissionLevel[];
  default: AgentPermissionLevel;
  /** 读数据的类别：做了不进操作记录。 */
  read?: boolean;
}

export const AGENT_PERMISSION_CATEGORIES: AgentPermissionCategory[] = [
  { key: "read", title: "读你的站内数据", detail: "课表、日程、成绩、考试、电费、借阅、站内消息、论坛和失物招领", choices: ["allow", "deny"], default: "allow", read: true },
  { key: "web", title: "上网查资料", detail: "搜索、读网页和 PDF 等文档、查学校资料库", choices: ["allow", "deny"], default: "allow", read: true },
  { key: "notify", title: "给你发消息", detail: "站内通知，绑了微信服务号的同时推到微信", choices: ["allow", "ask", "deny"], default: "allow" },
  { key: "agenda", title: "加、改日程", detail: "往日程里加事、改时间和提醒、标记完成", choices: ["allow", "ask", "deny"], default: "ask" },
  { key: "schedule", title: "安排定时任务和跟进", detail: "自己设、改定时任务和跨天跟进，打开或调整“主动找我”", choices: ["allow", "ask", "deny"], default: "allow" },
  { key: "memory", title: "记住你交代的事", detail: "记下你的习惯、目标和偏好，以后都照着办", choices: ["allow", "ask", "deny"], default: "allow" },
  { key: "delete", title: "删除", detail: "删日程、删定时任务、忘掉记住的事", choices: ["allow", "ask", "deny"], default: "ask" },
  { key: "post", title: "以你的名义发言", detail: "发帖、回帖、发失物招领、发私信；每一条都要你看过点“发出”", choices: ["ask", "deny"], default: "ask" },
  { key: "browser", title: "在你电脑的浏览器里点击、填写", detail: "翻页、展开、填搜索框和表单；付款、提交订单、对外发布这类最后一步仍然留给你", choices: ["allow", "ask", "deny"], default: "allow" },
  { key: "files", title: "存取工作文件夹", detail: "在拾间节点的工作文件夹里存表格和报告、下载文件", choices: ["allow", "ask", "deny"], default: "allow" },
  { key: "computerRead", title: "看你电脑上的文件", detail: "读任意位置的文件和文件夹（桌面端打开“完全权限”后才有）", choices: ["allow", "ask", "deny"], default: "allow" },
  { key: "computer", title: "在你电脑上运行命令、改文件", detail: "运行命令（含后台命令）、写入或改任意位置的文件（桌面端打开“完全权限”后才有）", choices: ["allow", "ask", "deny"], default: "ask" },
  { key: "mcp", title: "用你电脑上的 MCP 工具", detail: "调用你在桌面端配置的 MCP 服务器，能做什么取决于你装的服务器", choices: ["allow", "ask", "deny"], default: "ask" },
];

const CATEGORY_MAP = new Map(AGENT_PERMISSION_CATEGORIES.map((item) => [item.key, item]));

/** 每个工具属于哪一类；没登记的工具（新加了忘了写）按“删除”那样先问。 */
const TOOL_CATEGORY: Record<string, string> = {
  notify_me: "notify",
  task_schedule_create: "schedule", task_schedule_update: "schedule", proactive_set: "schedule",
  follow_up_create: "schedule", follow_up_update: "schedule",
  task_schedule_list: "read", follow_up_list: "read",
  agenda_add: "agenda", agenda_update: "agenda",
  memory_save: "memory", profile_update: "memory", route_correct: "memory", meal_log: "memory",
  proactive_kinds_set: "schedule",
  campus_route: "read", canteen_suggest: "read",
  agenda_delete: "delete", task_schedule_delete: "delete", memory_forget: "delete",
  forum_post: "post", forum_reply: "post", lostfound_post: "post", dm_send: "post",
  campus_knowledge_search: "web",
  web_search: "web", web_open: "web", web_read_more: "web", web_links: "web", doc_read: "web", page_elements: "web", page_back: "web",
  page_click: "browser", page_type: "browser", page_select: "browser",
  file_save: "files", file_download: "files", file_list: "files", file_read: "files",
  computer_read: "computerRead", computer_list: "computerRead",
  computer_run: "computer", computer_write: "computer",
  file_patch: "files",
  computer_start: "computer", computer_stop: "computer", computer_output: "computerRead",
  mcp_tools: "mcp", mcp_call: "mcp",
  skill_read: "read",
};

/** 工具清单里只是读、不改东西的：不进操作记录。 */
const READ_TOOLS = new Set(["campus_route", "canteen_suggest", "task_schedule_list", "follow_up_list", "file_list", "file_read", "computer_read", "computer_list", "page_elements", "page_back", "computer_output", "mcp_tools", "skill_read"]);

/** 站内只读工具（个人模式那一套）一律算“读你的站内数据”。 */
export function agentToolCategory(tool: string, site = false) {
  if (site) return "read";
  return TOOL_CATEGORY[tool] ?? "delete";
}

export function agentToolIsAction(tool: string, site = false) {
  if (site || READ_TOOLS.has(tool)) return false;
  return !CATEGORY_MAP.get(agentToolCategory(tool))?.read;
}

export function agentPermissionCategory(key: string) {
  return CATEGORY_MAP.get(key) ?? null;
}

export type AgentPermissionLevels = Record<string, AgentPermissionLevel>;

/** 存着的设置和默认合起来；存了不在可选范围里的档位当没存。 */
export function resolveAgentPermissionLevels(stored: unknown): AgentPermissionLevels {
  const raw = stored && typeof stored === "object" && !Array.isArray(stored) ? stored as Record<string, unknown> : {};
  const levels: AgentPermissionLevels = {};
  for (const category of AGENT_PERMISSION_CATEGORIES) {
    const value = raw[category.key];
    levels[category.key] = typeof value === "string" && category.choices.includes(value as AgentPermissionLevel)
      ? value as AgentPermissionLevel
      : category.default;
  }
  return levels;
}

function parseLevels(text: string | null | undefined) {
  try { return JSON.parse(text || "{}"); } catch { return {}; }
}

export async function getAgentPermissionLevels(userId: number): Promise<AgentPermissionLevels> {
  const row = await prisma.agentPermission.findUnique({ where: { userId }, select: { levels: true } }).catch(() => null);
  return resolveAgentPermissionLevels(parseLevels(row?.levels));
}

export async function setAgentPermissionLevels(userId: number, changes: Record<string, string>) {
  const current = await getAgentPermissionLevels(userId);
  for (const [key, value] of Object.entries(changes)) {
    const category = CATEGORY_MAP.get(key);
    if (category && category.choices.includes(value as AgentPermissionLevel)) current[key] = value as AgentPermissionLevel;
  }
  // 只存和默认不同的，以后改了默认档没特意设过的人跟着变
  const stored: Record<string, AgentPermissionLevel> = {};
  for (const category of AGENT_PERMISSION_CATEGORIES) {
    if (current[category.key] !== category.default) stored[category.key] = current[category.key];
  }
  const levels = JSON.stringify(stored);
  await prisma.agentPermission.upsert({ where: { userId }, create: { userId, levels }, update: { levels } });
  return current;
}

export function agentToolPermission(levels: AgentPermissionLevels, tool: string, site = false): AgentPermissionLevel {
  return levels[agentToolCategory(tool, site)] ?? "ask";
}

/** 按这一次调用归到的类别取档位（补丁改工作文件夹以外的文件算“运行命令、改文件”）。 */
export function agentCategoryPermission(levels: AgentPermissionLevels, category: string): AgentPermissionLevel {
  return levels[category] ?? "ask";
}

export function describeAgentPermissions(levels: AgentPermissionLevels) {
  return AGENT_PERMISSION_CATEGORIES.map((category) => ({
    key: category.key,
    title: category.title,
    detail: category.detail,
    choices: category.choices,
    default: category.default,
    level: levels[category.key] ?? category.default,
  }));
}

/** 写进任务开头的一行：哪些要先问、哪些不许做。 */
export function describeAgentPermissionsForPrompt(levels: AgentPermissionLevels) {
  const ask = AGENT_PERMISSION_CATEGORIES.filter((item) => levels[item.key] === "ask").map((item) => item.title);
  const deny = AGENT_PERMISSION_CATEGORIES.filter((item) => levels[item.key] === "deny").map((item) => item.title);
  return [
    "【权限】用户在设置里定了你能做什么。",
    ask.length ? `先问用户：${ask.join("、")}。这类工具照常调用，系统会请用户确认，结果回 ASKED_USER，同意后由系统去做并把结果告诉你；不要重复请求同一件事，成果里说一句等他确认。` : "",
    deny.length ? `不许做：${deny.join("、")}。这些工具已经拿掉；用户要做这类事，告诉他要自己动手，或者到拾小间设置里放开。` : "",
  ].filter(Boolean).join("");
}
