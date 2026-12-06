import { z } from "zod";
import { prisma } from "../../prisma";

/**
 * 拾间AI 任务的开关、线路和计费口径。存在 SiteSetting 里，后台“AI 管理 → 成本与预算”可改。
 */

const CONFIG_KEY = "ai.agentTask.config";
const CONFIG_TTL_MS = 30_000;

export const agentTaskConfigSchema = z.object({
  /** off：谁都不能用；admin：只有管理员（上线前自己先试）；all：所有登录用户。 */
  audience: z.enum(["off", "admin", "all"]).default("admin"),
  /** 用哪个 AI 服务（后台“AI 服务”里的编号）；空着跟拾间AI 走同一条线路。中转站在这里单独指定。 */
  serviceId: z.string().trim().max(48).default(""),
  /** 用哪个模型；空着跟拾间AI 用同一个。 */
  model: z.string().trim().max(200).default(""),
  /** 新建任务时给用户选的三档上限（次）。 */
  budgetChoices: z.array(z.number().int().min(2).max(2_000)).min(1).max(5).default([10, 30, 80]),
  /** 一个任务累计最多能加到多少次。 */
  maxBudgetUnits: z.number().int().min(2).max(10_000).default(300),
  /** 多少折算 token 算一次；0 表示和拾间AI 提问用同一个数。 */
  tokensPerUnit: z.number().int().min(0).max(1_000_000).default(0),
  /** 在成本上乘的系数：1 是按成本价折算，1.2 是加收两成。 */
  markup: z.number().min(0.1).max(20).default(1),
  /** 每次模型调用至少算多少次：上游不报用量、或单价填成 0 时的底线。 */
  minUnitsPerCall: z.number().min(0).max(5).default(0.05),
  /** 离上限还剩这么多次时不再干新活，让模型用现有资料收尾，保证上限内有结果。 */
  reserveUnits: z.number().min(0).max(50).default(3),
  maxSteps: z.number().int().min(4).max(400).default(80),
  maxMinutes: z.number().int().min(2).max(24 * 60).default(90),
  /** 全站同时在跑的任务数。 */
  maxConcurrent: z.number().int().min(1).max(50).default(3),
  /** 每人每天最多新建几个任务，0 不限。 */
  dailyTasksPerUser: z.number().int().min(0).max(1_000).default(20),
});

export type AgentTaskConfig = z.infer<typeof agentTaskConfigSchema>;

export const DEFAULT_AGENT_TASK_CONFIG: AgentTaskConfig = agentTaskConfigSchema.parse({});

let cache: { value: AgentTaskConfig; at: number } | null = null;

export async function getAgentTaskConfig(): Promise<AgentTaskConfig> {
  if (!process.env.DATABASE_URL) return cache?.value ?? DEFAULT_AGENT_TASK_CONFIG;
  if (cache && Date.now() - cache.at < CONFIG_TTL_MS) return cache.value;
  let value = DEFAULT_AGENT_TASK_CONFIG;
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: CONFIG_KEY } });
    const parsed = row ? agentTaskConfigSchema.safeParse(JSON.parse(row.value)) : null;
    if (parsed?.success) value = normalize(parsed.data);
  } catch {
    value = cache?.value ?? DEFAULT_AGENT_TASK_CONFIG;
  }
  cache = { value, at: Date.now() };
  return value;
}

function normalize(config: AgentTaskConfig): AgentTaskConfig {
  const choices = [...new Set(config.budgetChoices)].sort((a, b) => a - b).filter((item) => item <= config.maxBudgetUnits);
  return { ...config, budgetChoices: choices.length ? choices : [Math.min(10, config.maxBudgetUnits)] };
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
