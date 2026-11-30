/**
 * 提示词里“从这里往前都不变”的位置。发往 Claude 时在这里断开并给前面的段打上缓存标记，
 * 其他协议直接去掉。放在系统提示里，最多用两处。
 */
export const PROMPT_CACHE_BREAK = "\n<<<cpu-prompt-cache-break>>>\n";
const MAX_CACHED_BLOCKS = 3;

export function stripPromptCacheBreaks(text: string) {
  return text.includes(PROMPT_CACHE_BREAK) ? text.replaceAll(PROMPT_CACHE_BREAK, "\n") : text;
}

/** 断开后的各段；没有标记时整段就是一段。 */
export function splitPromptCacheBlocks(text: string): string[] {
  const parts = text.split(PROMPT_CACHE_BREAK).map((part) => part.trim()).filter(Boolean);
  if (parts.length <= MAX_CACHED_BLOCKS) return parts;
  return [...parts.slice(0, MAX_CACHED_BLOCKS - 1), parts.slice(MAX_CACHED_BLOCKS - 1).join("\n")];
}

function stripMessage(message: any) {
  if (!message || typeof message !== "object" || (message.role !== "system" && message.role !== "developer")) return message;
  if (typeof message.content === "string") return { ...message, content: stripPromptCacheBreaks(message.content) };
  if (!Array.isArray(message.content)) return message;
  return { ...message, content: message.content.map((part: any) => typeof part?.text === "string" ? { ...part, text: stripPromptCacheBreaks(part.text) } : part) };
}

/** 只有 Claude 的协议认分段缓存，其余上游收到的是没有标记的原文。 */
export function stripPromptCacheBreaksFromBody<T extends Record<string, unknown>>(body: T): T {
  const next: Record<string, unknown> = { ...body };
  for (const key of ["messages", "input"]) if (Array.isArray(body[key])) next[key] = (body[key] as any[]).map(stripMessage);
  if (typeof body.instructions === "string") next.instructions = stripPromptCacheBreaks(body.instructions);
  return next as T;
}
