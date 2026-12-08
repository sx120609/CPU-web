import { z } from "zod";
import { sanitizePersonalAgentProposals } from "../personalAgent/engine";
import type { PersonalAgentProposal } from "../personalAgent/types";
import type { AgentTaskTool, AgentTaskToolContext } from "./tools";

/**
 * 以用户的名义对外发言：发帖、回帖、发失物招领、发私信。
 * 拾小间只起草，草稿变成一张卡片等用户确认——用户在自己的浏览器里看、可以改、点“发出”才发，
 * 走的是站内原来的发帖接口（审核、频率限制都照旧）。服务器从不替用户直接发。
 */

type DraftType = "forum.post" | "forum.reply" | "lostfound.post" | "dm.send";

function draft(type: DraftType, raw: Record<string, unknown>, ctx: AgentTaskToolContext): { proposal: PersonalAgentProposal } | { error: string } {
  if ((type === "forum.post" || type === "forum.reply" || type === "dm.send") && !ctx.personal.forumAccessEnabled) {
    return { error: "用户的账号现在用不了论坛和私信，告诉他先到论坛完成认证" };
  }
  const [proposal] = sanitizePersonalAgentProposals([{ type, ...raw }], { ...ctx.personal, blockedScopes: new Set() })
    .filter((item) => item.type === type);
  if (!proposal) return { error: "草稿没通过检查：格式不对，或者内容不适合发在站内。改一改再试" };
  return { proposal };
}

/** 卡片类的工具：不直接执行，只给出要用户确认的那张卡片。 */
export interface AgentDraftTool<TArgs extends z.ZodTypeAny = z.ZodTypeAny> extends AgentTaskTool<TArgs> {
  prepareApproval: (args: z.infer<TArgs>, ctx: AgentTaskToolContext) => Promise<{ proposal: PersonalAgentProposal } | { error: string }>;
}

function draftTool<TArgs extends z.ZodTypeAny>(def: Omit<AgentDraftTool<TArgs>, "usesNode" | "execute">): AgentDraftTool<TArgs> {
  return {
    ...def,
    usesNode: false,
    async execute() {
      return { ok: false, errorCode: "ASK_USER", message: "这类事要用户确认后才发出" };
    },
  };
}

const forumPostSchema = z.object({
  board: z.string().trim().regex(/^[a-z0-9-]{1,40}$/u).describe("板块 slug，必须取自 community_forum_and_lostfound 结果里的 postableBoards"),
  boardName: z.string().trim().max(40).optional().describe("板块名"),
  title: z.string().trim().min(2).max(80).describe("标题，自然真实"),
  content: z.string().trim().min(1).max(5_000).describe("正文，用用户自己的口吻写"),
  anonymous: z.boolean().optional().describe("用户要求匿名才填 true"),
}).strict();

const forumReplySchema = z.object({
  topicId: z.number().int().positive().describe("帖子 id，取自论坛工具的结果"),
  topicTitle: z.string().trim().max(80).optional().describe("原帖标题"),
  content: z.string().trim().min(1).max(2_000).describe("回复正文"),
  parentReplyId: z.number().int().positive().optional().describe("回复某一楼时填那一楼的 id"),
  anonymous: z.boolean().optional(),
}).strict();

const lostFoundSchema = z.object({
  kind: z.enum(["lost", "found"]).describe("lost 寻物，found 招领"),
  itemName: z.string().trim().min(1).max(80),
  description: z.string().trim().max(1_000).optional().describe("特征"),
  campus: z.string().trim().max(40).optional().describe("校区"),
  location: z.string().trim().max(100).optional().describe("丢失或捡到的地点"),
  happenedAt: z.string().trim().max(16).optional().describe("YYYY-MM-DDTHH:mm"),
  storageLocation: z.string().trim().max(160).optional().describe("招领必填：东西现在放在哪"),
  contact: z.string().trim().max(120).optional().describe("联系方式；用户没给就留空，让他在卡片里补，不要编"),
}).strict();

const dmSchema = z.object({
  userId: z.number().int().positive().describe("对方的用户 id，取自论坛工具结果里的 authorId"),
  name: z.string().trim().max(40).optional().describe("对方昵称"),
  content: z.string().trim().min(1).max(1_000).describe("私信内容"),
}).strict();

const DRAFT_NOTE = "不会直接发出：会变成一张卡片请用户确认，用户可以先改再发。成果里说“草稿准备好了，等你确认”，不要说已经发出去了。";

export const DRAFT_TOOLS: AgentDraftTool<any>[] = [
  draftTool({
    name: "forum_post",
    description: `替用户在站内论坛发一个帖子（起草）。${DRAFT_NOTE}`,
    schema: forumPostSchema,
    label: (args) => `发帖「${args?.title || ""}」${args?.boardName ? `到${args.boardName}` : ""}`,
    prepareApproval: async (args, ctx) => draft("forum.post", { ...args, boardName: args.boardName ?? "", anonymous: args.anonymous ?? false }, ctx),
  }),
  draftTool({
    name: "forum_reply",
    description: `替用户回复一个帖子（起草）。${DRAFT_NOTE}`,
    schema: forumReplySchema,
    label: (args) => `回复帖子${args?.topicTitle ? `「${args.topicTitle}」` : ""}`,
    prepareApproval: async (args, ctx) => draft("forum.reply", { ...args, topicTitle: args.topicTitle ?? "", anonymous: args.anonymous ?? false }, ctx),
  }),
  draftTool({
    name: "lostfound_post",
    description: `替用户发一条寻物或招领（起草）。${DRAFT_NOTE}`,
    schema: lostFoundSchema,
    label: (args) => `${args?.kind === "found" ? "发招领" : "发寻物"}「${args?.itemName || ""}」`,
    prepareApproval: async (args, ctx) => draft("lostfound.post", args, ctx),
  }),
  draftTool({
    name: "dm_send",
    description: `替用户给站内的一位同学发私信（起草），比如问失主、约换课、问帖子里的事。${DRAFT_NOTE}`,
    schema: dmSchema,
    label: (args) => `给${args?.name || "同学"}发私信`,
    prepareApproval: async (args, ctx) => draft("dm.send", { ...args, name: args.name ?? "" }, ctx),
  }),
];

export function isDraftTool(tool: AgentTaskTool<any>): tool is AgentDraftTool<any> {
  return typeof (tool as Partial<AgentDraftTool>).prepareApproval === "function";
}
