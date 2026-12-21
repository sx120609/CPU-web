import { isDeepSeekOnlyEnabled } from "../deepSeek";
import type { AiProviderCandidate } from "../aiJsonApi";
import type { AiMeter } from "../aiCost";
import { OWN_ROUTE_SERVICE_ID, type AiRouteOverride } from "../aiRouteOverride";
import { effectiveEffort } from "../modelEffort";
import { classifyUpstreamError, type TaskUpstreamProblem } from "./billing";
import { agentTaskAllowedFor, getAgentTaskConfig, type AgentTaskRelay } from "./config";
import { getUserRelayKey, listUserRelayModels, settleUserRelayModel } from "./keys";
import {
  estimateListCostUsd,
  getRelayCatalog,
  relayEndpointKind,
  relayEndpointUrl,
  relayFallbackDecision,
  type RelayEndpointKind,
  type RelayModelPrice,
} from "./relayCatalog";

/** 对话用自己的密钥时，成本按这个场景记（不算站内开销）。 */
export const SCENE_OWN_CHAT = "assistant-own";

/** 用不了自己的密钥的原因：没开放、没密钥、选的模型这把密钥用不了，或者上游说的问题。 */
export type OwnChatProblem = "unavailable" | "nokey" | TaskUpstreamProblem;

export class OwnChatRouteError extends Error {
  constructor(public readonly problem: OwnChatProblem, message: string) {
    super(message);
    this.name = "OwnChatRouteError";
  }
}

export interface OwnChatRoute {
  override: AiRouteOverride;
  model: string;
  relayName: string;
  price: RelayModelPrice | null;
}

function relayProvider(relay: AgentTaskRelay, key: string, model: string, kind: RelayEndpointKind): AiProviderCandidate {
  return { serviceId: OWN_ROUTE_SERVICE_ID, name: relay.name, provider: "openai", apiUrl: relayEndpointUrl(relay, kind), apiKey: key, model, scene: SCENE_OWN_CHAT };
}

/**
 * 这个人这次对话用自己的密钥走哪条线路。模型跟任务、拾小间是同一个（同一个选模型面板），
 * 推理强度也用他给这个模型选的那一档。用不了时抛 OwnChatRouteError，不会悄悄改走站内额度。
 */
export async function resolveOwnChatRoute(actor: { userId: number; isAdmin: boolean }): Promise<OwnChatRoute> {
  if (isDeepSeekOnlyEnabled()) throw new OwnChatRouteError("unavailable", "全站 DeepSeek 模式下暂停个人密钥，请切换到站内模型。");
  const config = await getAgentTaskConfig();
  const relayName = config.relay.name;
  if (!agentTaskAllowedFor(config, actor.isAdmin)) throw new OwnChatRouteError("unavailable", "用自己的密钥对话暂未对你开放，先改用站内模型。");
  const saved = await getUserRelayKey(actor.userId);
  if (!saved) throw new OwnChatRouteError("nokey", `还没有保存${relayName}的密钥，或者保存的密钥读不出来了：在设置里重新贴一次，或者先改用站内模型。`);
  let model = saved.model;
  try {
    const models = await listUserRelayModels(actor.userId);
    model = await settleUserRelayModel(actor.userId, saved, models, config.relay, await getRelayCatalog(config.relay));
    if (model && models.length && !models.includes(model)) {
      throw new OwnChatRouteError("model", `这把密钥在${relayName}用不了模型 ${model}，在模型面板里换一个，或者先改用站内模型。`);
    }
  } catch (error) {
    if (error instanceof OwnChatRouteError) throw error;
    // 模型列表一时读不到：照用存着的模型，真用不了时上游会说
    const problem = error && typeof error === "object" && "problem" in error ? String((error as { problem: unknown }).problem) : "";
    if (problem === "auth" || problem === "balance") {
      throw new OwnChatRouteError(problem, ownChatProblemMessage(problem, relayName, model));
    }
  }
  if (!model) throw new OwnChatRouteError("model", "还没有选模型：点输入框下面的模型名选一个。");
  const catalog = await getRelayCatalog(config.relay);
  const info = catalog?.models.get(model);
  const kind = relayEndpointKind(model, info?.endpoints);
  const chat = kind === "chat" ? null : relayProvider(config.relay, saved.key, model, "chat");
  return {
    model,
    relayName,
    price: info?.price ?? null,
    override: {
      providers: [relayProvider(config.relay, saved.key, model, kind)],
      model,
      effort: effectiveEffort(model, saved.efforts[model]),
      retryWith: chat ? (status, text) => (relayFallbackDecision(status, text).retry ? chat : null) : undefined,
      failures: [],
    },
  };
}

/** 上游说的问题，说成用户看得懂、知道怎么处理的话。 */
export function ownChatProblemMessage(problem: OwnChatProblem, relayName: string, model: string) {
  if (problem === "auth") return `${relayName}不认保存的密钥了（可能被删除、禁用或过期）：到${relayName}重新建一个贴进来，或者先改用站内模型。`;
  if (problem === "balance") return `${relayName}那边的余额不够了：充值之后再问，或者先改用站内模型。`;
  if (problem === "model") return `这把密钥在${relayName}用不了模型 ${model}（没有这个模型，或者密钥所在的分组不包含它）：换一个模型，或者先改用站内模型。`;
  return `${relayName}这次没有正常回答（模型 ${model}）：稍后再试，换个模型，或者先改用站内模型。`;
}

/** 回答没成时，看上游最后一次报错是什么问题；没有报错记录（不是上游的问题）返回 null。 */
export function ownChatFailure(override: AiRouteOverride): OwnChatProblem | null {
  const last = override.failures[override.failures.length - 1];
  if (!last) return null;
  return classifyUpstreamError(last.status, last.text);
}

/** 这一次回答用了多少 token、按标价约多少钱（中转站实际按密钥所在分组扣）。 */
export function ownChatUsage(meter: AiMeter, route: Pick<OwnChatRoute, "model" | "price">) {
  const { input, cached, output } = meter.tokens ?? { input: 0, cached: 0, output: 0 };
  const usage = { input, cached, output };
  return { model: route.model, ...usage, listCostUsd: estimateListCostUsd(route.price, usage) };
}
