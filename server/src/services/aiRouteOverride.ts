import { isDeepSeekOnlyEnabled } from "./deepSeek";
import { AsyncLocalStorage } from "node:async_hooks";
import type { AiProviderCandidate } from "./aiJsonApi";

/** 用户自己密钥那条线路的服务标识：发请求时认它，按用户的设定带推理强度、记下上游报错。 */
export const OWN_ROUTE_SERVICE_ID = "user-relay";

/**
 * 对话用用户自己的中转站密钥时，这一次回答里所有走“拾间 AI”场景的请求（问答、读图、机理、判断问题）
 * 都换成这条线路。后台的 AI 路由不动，没打开的人照旧走后台线路。
 */
export interface AiRouteOverride {
  providers: AiProviderCandidate[];
  model: string;
  /** 用户给这个模型选的推理强度；没选是 undefined，用模型默认。 */
  effort?: string;
  /** 主接口不通时换成 Chat Completions 再试一次（中转站有的模型只认这个）；返回 null 表示不换。 */
  retryWith?: (status: number, text: string) => AiProviderCandidate | null;
  /** 上游返回的错误，回答失败时据此告诉用户是密钥、余额还是模型的问题。 */
  failures: Array<{ status: number; text: string }>;
}

const store = new AsyncLocalStorage<AiRouteOverride>();

export function runWithAiRouteOverride<T>(override: AiRouteOverride, run: () => Promise<T>): Promise<T> {
  return store.run(override, run);
}

export function currentAiRouteOverride(): AiRouteOverride | null {
  return isDeepSeekOnlyEnabled() ? null : store.getStore() ?? null;
}

/** “拾间 AI”场景这次实际用的模型：用自己密钥时是用户选的，否则是后台配置的。 */
export function assistantModelOf(config: { assistantModel: string }) {
  return currentAiRouteOverride()?.model ?? config.assistantModel;
}
