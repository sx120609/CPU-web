/** 拾间AI 每次带多少历史、带哪几条站内说明。带得多不会答得更好，只会更贵。 */

const HISTORY_MESSAGES = 10;
const HISTORY_TOTAL_CHARS = 6_000;
const LAST_ANSWER_CHARS = 2_000;
const OLDER_ANSWER_CHARS = 500;
const QUESTION_CHARS = 800;

function clip(text: string, max: number) {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/**
 * 从最近往前取：最近一条回答留得多些，供接着问；更早的只留开头，供理解指代。
 * 总量到上限就不再往前取。
 */
export function compactAssistantHistory<T extends { role: string; content: string }>(history: T[]): T[] {
  const kept: T[] = [];
  let total = 0;
  let seenAnswer = false;
  for (let index = history.length - 1; index >= 0 && kept.length < HISTORY_MESSAGES; index -= 1) {
    const item = history[index];
    const isAnswer = item.role === "assistant";
    const content = clip(String(item.content || ""), isAnswer ? (seenAnswer ? OLDER_ANSWER_CHARS : LAST_ANSWER_CHARS) : QUESTION_CHARS);
    if (isAnswer) seenAnswer = true;
    if (kept.length && total + content.length > HISTORY_TOTAL_CHARS) break;
    total += content.length;
    kept.unshift({ ...item, content });
  }
  return kept;
}

const STOP = new Set("怎么 么样 什么 如何 可以 一下 这个 那个 哪里 哪些 为什 我的 你的 请问 能不 不能 是不 还是 有没 没有 多少 几个 时候 现在 今天 明天 需要 应该 一个 的是 了吗 吗？ 药大 拾间 大拾 使用 我想 想要 帮我 给我 知道 告诉".split(" "));

function terms(text: string) {
  const source = String(text || "").toLowerCase();
  const found = new Set<string>();
  for (const word of source.match(/[a-z][a-z0-9.+-]{1,}/gu) ?? []) found.add(word);
  for (const run of source.match(/[\u4e00-\u9fff]{2,}/gu) ?? []) {
    for (let i = 0; i + 2 <= run.length; i += 1) {
      const gram = run.slice(i, i + 2);
      if (!STOP.has(gram)) found.add(gram);
    }
  }
  return found;
}

/**
 * 站内说明里，问题命中了对应入口的全带；只因为“首页、服务、我的、拾间AI”这几个常驻入口才挂上的，
 * 只带和问题沾边的几条。第一条（平台身份）始终带。
 */
export function selectRelevantKnowledge<T extends { id: string; fact: string }>(entries: T[], options: {
  message: string;
  previousQuestion?: string;
  /** 挂在问题命中的入口上。 */
  isDirect: (entry: T) => boolean;
  limit?: number;
}): T[] {
  const limit = options.limit ?? 6;
  const current = terms(options.message);
  const previous = terms(options.previousQuestion || "");
  const scored = entries
    .map((entry, index) => {
      if (options.isDirect(entry)) return { index, score: Number.POSITIVE_INFINITY };
      const fact = entry.fact.toLowerCase();
      let score = 0;
      for (const term of current) if (fact.includes(term)) score += /[a-z]/u.test(term) ? 2 : 1;
      for (const term of previous) if (!current.has(term) && fact.includes(term)) score += 0.4;
      return { index, score };
    });
  const extra = scored
    .filter((item) => Number.isFinite(item.score) && item.score >= 2)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((item) => item.index);
  const chosen = new Set([0, ...extra, ...scored.filter((item) => !Number.isFinite(item.score)).map((item) => item.index)]);
  return entries.filter((_, index) => chosen.has(index));
}
