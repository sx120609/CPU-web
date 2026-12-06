import { normalizeKeywordText } from "./contentKeywordReview";
import { requestAiJson, shouldRunAiReview } from "./topicAiReview";
import { parseRoomAiVerdict, ROOM_AI_REVIEW_SYSTEM_PROMPT, type RoomAiVerdict } from "./treeholePolicy";

// 心理支持社群消息的 AI 审核。只把这一条消息的文字发给 AI 服务：不带发送者、不带群名，
// 也不写 AI 日志（日志平台管理员看得到，而树洞内容不给他们看）。

const REVIEW_TIMEOUT_MS = 10_000;
// 审核服务出错后先停一分钟，这期间直接放行，免得每条消息都白等到超时。
const PAUSE_AFTER_FAILURE_MS = 60_000;
let pausedUntil = 0;

const PASS: RoomAiVerdict = { blocked: false };

type ReviewDeps = {
  enabled: () => boolean;
  request: (messages: Array<{ role: "system" | "user"; content: string }>, options: Parameters<typeof requestAiJson>[1]) => Promise<{ content: unknown }>;
  now: () => number;
};

const defaultDeps: ReviewDeps = { enabled: shouldRunAiReview, request: requestAiJson, now: Date.now };

/** 审核没开、服务不可用或回答读不懂时都放行：词库已经拦过一遍，群里还有管理员。 */
export async function reviewRoomMessageWithAi(content: string, deps: ReviewDeps = defaultDeps): Promise<RoomAiVerdict> {
  if (!deps.enabled() || deps.now() < pausedUntil) return PASS;
  // 表情、标点和单个字没有可审的内容。
  if ([...normalizeKeywordText(content)].length < 2) return PASS;
  try {
    const result = await deps.request([
      { role: "system", content: ROOM_AI_REVIEW_SYSTEM_PROMPT },
      { role: "user", content: `待审核的消息：\n<<<\n${content}\n>>>` },
    ], {
      // 不传 logContext：这次调用不进 AI 日志。
      promptCacheScope: "treehole-room-review",
      maxTokens: 160,
      maxTransientRetries: 0,
      primaryOllamaTimeoutMs: 8_000,
      upstreamTimeoutMs: 8_000,
      preferNativeOllama: true,
      ollamaThink: false,
      signal: AbortSignal.timeout(REVIEW_TIMEOUT_MS),
    });
    const verdict = parseRoomAiVerdict(result.content);
    if (verdict) return verdict;
    console.warn("[treehole-room-review] unreadable verdict, message let through");
    return PASS;
  } catch (error) {
    pausedUntil = deps.now() + PAUSE_AFTER_FAILURE_MS;
    console.warn("[treehole-room-review] review unavailable, messages let through for a minute:", error instanceof Error ? error.message : error);
    return PASS;
  }
}
