import { z } from "zod";
import { prisma } from "../../prisma";

/**
 * 拾间AI 任务的开关、中转站和限度。存在 SiteSetting 里，后台“AI 管理 → 任务”可改。
 *
 * 任务用的模型由用户自己的中转站密钥付费：用户在中转站注册、充值、建密钥，贴到本站。
 * 本站不为任务垫付模型费用；“站内线路”只留给管理员试用和演示。
 */

const CONFIG_KEY = "ai.agentTask.config";
const CONFIG_TTL_MS = 30_000;

/** 密钥和任务内容都要经过这个地址，只收 https；本机地址只在开发环境放行，方便接本地的假上游。 */
function isRelayUrl(value: string) {
  if (/^https:\/\/[^\s/]+/iu.test(value)) return true;
  return process.env.NODE_ENV !== "production" && /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(?:\/|$)/iu.test(value);
}

const DEFAULT_SIGNUP_URL = "https://api.mugua.link/sign-up?aff=z13C";
const LEGACY_SIGNUP_URL = "https://api.mugua.link/register";

const httpsUrl = z.string().trim().max(300).refine((value) => !value || isRelayUrl(value), "要填 https:// 开头的网址");

export const agentTaskRelaySchema = z.object({
  /** 给用户看的名字。 */
  name: z.string().trim().min(1).max(24).default("木瓜API"),
  /** 接口根地址，不带 /v1。要兼容 OpenAI 的 /v1/chat/completions 和 /v1/models。 */
  baseUrl: httpsUrl.default("https://api.mugua.link"),
  /** 用户去注册的链接：填站长自己的邀请链接。 */
  signupUrl: httpsUrl.default(DEFAULT_SIGNUP_URL),
  /** 用户去建密钥的页面。 */
  keyUrl: httpsUrl.default("https://api.mugua.link/console/token"),
  /** 用户去充值的页面。 */
  topupUrl: httpsUrl.default("https://api.mugua.link/console/topup"),
  /** 没选过模型的用户默认用哪个；空着就用最新一代的 GPT，密钥用不了 GPT 再用列表里的第一个。 */
  defaultModel: z.string().trim().max(120).default(""),
  /** 推荐给用户的模型，排在前面；空着就把密钥能用的对话模型都列出来。 */
  models: z.array(z.string().trim().min(1).max(120)).max(40).default([]),
  /** 只许用推荐列表里的模型。 */
  restrictModels: z.boolean().default(false),
});

export const agentTaskConfigSchema = z.object({
  /** off：谁都不能用；admin：只有管理员（上线前自己先试）；all：所有登录用户。 */
  audience: z.enum(["off", "admin", "all"]).default("admin"),
  relay: agentTaskRelaySchema.default({}),
  /** 管理员可以不填密钥、直接走站内的 AI 线路（花费记在站点账上）。 */
  platformForAdmins: z.boolean().default(true),
  /** 站内线路用哪个 AI 服务（后台“服务线路”里的编号）；空着跟拾间AI 走同一条线路。 */
  serviceId: z.string().trim().max(48).default(""),
  /** 站内线路用哪个模型；空着跟拾间AI 用同一个。 */
  model: z.string().trim().max(200).default(""),
  /** 新建任务时给用户选的 token 上限；0 表示“不设上限”这个选项。 */
  tokenLimitChoices: z.array(z.number().int().min(0).max(1_000_000_000)).min(1).max(6).default([1_000_000, 3_000_000, 10_000_000, 0]),
  maxSteps: z.number().int().min(4).max(2_000).default(300),
  maxMinutes: z.number().int().min(2).max(24 * 60).default(240),
  /** 全站同时在跑的任务数。 */
  maxConcurrent: z.number().int().min(1).max(100).default(8),
  /** 每人每天最多新建几个任务（含定时触发的），0 不限。 */
  dailyTasksPerUser: z.number().int().min(0).max(1_000).default(0),
  /** 每人最多几个定时任务。 */
  maxSchedulesPerUser: z.number().int().min(0).max(100).default(20),
});

export type AgentTaskConfig = z.infer<typeof agentTaskConfigSchema>;
export type AgentTaskRelay = z.infer<typeof agentTaskRelaySchema>;

export const DEFAULT_AGENT_TASK_CONFIG: AgentTaskConfig = agentTaskConfigSchema.parse({});

let cache: { value: AgentTaskConfig; at: number } | null = null;

export async function getAgentTaskConfig(): Promise<AgentTaskConfig> {
  if (!process.env.DATABASE_URL) return cache?.value ?? DEFAULT_AGENT_TASK_CONFIG;
  if (cache && Date.now() - cache.at < CONFIG_TTL_MS) return cache.value;
  let value = DEFAULT_AGENT_TASK_CONFIG;
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: CONFIG_KEY } });
    // 旧版本存的字段（按“次”计费的那些）直接忽略
    const parsed = row ? agentTaskConfigSchema.safeParse(JSON.parse(row.value)) : null;
    if (parsed?.success) value = normalize(parsed.data);
  } catch {
    value = cache?.value ?? DEFAULT_AGENT_TASK_CONFIG;
  }
  cache = { value, at: Date.now() };
  return value;
}

const LEGACY_MAX_SCHEDULES = 5;

function normalize(config: AgentTaskConfig): AgentTaskConfig {
  const limited = [...new Set(config.tokenLimitChoices.filter((item) => item > 0))].sort((a, b) => a - b);
  const choices = config.tokenLimitChoices.includes(0) ? [...limited, 0] : limited;
  // 早先的默认注册链接不带邀请码；后台保存过一次就会把它存下来，这里换成现在的默认链接
  const signupUrl = config.relay.signupUrl.replace(/\/+$/u, "") === LEGACY_SIGNUP_URL ? DEFAULT_SIGNUP_URL : config.relay.signupUrl;
  return {
    ...config,
    relay: { ...config.relay, signupUrl, baseUrl: config.relay.baseUrl.replace(/\/+$/u, "").replace(/\/v1$/iu, ""), models: [...new Set(config.relay.models)] },
    tokenLimitChoices: choices.length ? choices : DEFAULT_AGENT_TASK_CONFIG.tokenLimitChoices,
    // 早先默认每人 5 个定时任务，后台保存过就存成了 5；“私人助理”要替人设好几个提醒，按现在的默认放宽
    maxSchedulesPerUser: config.maxSchedulesPerUser === LEGACY_MAX_SCHEDULES ? DEFAULT_AGENT_TASK_CONFIG.maxSchedulesPerUser : config.maxSchedulesPerUser,
  };
}

export async function saveAgentTaskConfig(input: unknown) {
  const value = normalize(agentTaskConfigSchema.parse(input));
  const json = JSON.stringify(value);
  await prisma.siteSetting.upsert({ where: { key: CONFIG_KEY }, create: { key: CONFIG_KEY, value: json }, update: { value: json } });
  cache = { value, at: Date.now() };
  return value;
}

export function agentTaskAllowedFor(config: Pick<AgentTaskConfig, "audience">, isAdmin: boolean) {
  if (config.audience === "all") return true;
  return config.audience === "admin" && isAdmin;
}

export function setAgentTaskConfigForTests(config?: Partial<AgentTaskConfig>) {
  cache = config ? { value: normalize(agentTaskConfigSchema.parse(config)), at: Date.now() + 86_400_000 } : null;
}
