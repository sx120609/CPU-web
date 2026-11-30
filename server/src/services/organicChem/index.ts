import { randomUUID } from "node:crypto";
import {
  containsRestrictedPublicTopic,
  isCampusAssistantPublicTopicRestricted,
  isQwenAssistantModel,
  restrictedPublicTopicReply,
  type CampusAssistantMessage,
} from "../campusAssistant";
import { compactAssistantHistory } from "../assistantPromptBudget";
import { finishAiReviewLogError, finishAiReviewLogSuccess, startAiReviewLog } from "../aiReviewLog";
import {
  buildAiPromptCacheKey,
  normalizeAiJsonApiUrl,
  readAiJsonTextStream,
  sendAiJsonRequestWithProviderFallback,
  type AiJsonMessage,
  type ClaudeRequestOptions,
} from "../aiJsonApi";
import { resolveModelCandidates } from "../modelFallback";
import { getSiteConfig, isAiProviderReady, resolveAiServiceCandidatesForScene } from "../siteSettings";
import type { PersonalAgentResponse } from "../personalAgent/engine";
import type { PersonalAgentStepEvent } from "../personalAgent/types";
import {
  ORGANIC_SYSTEM_PROMPT,
  buildOrganicQuestion,
  buildOrganicRetry,
  parseOrganicReply,
  partialOrganicAnswer,
  partialOrganicSteps,
  type OrganicContext,
  type OrganicMechanism,
} from "./contract";
import { findOrganicLibraryItem } from "./library";

/**
 * 拾间AI 的有机机理：模型只写带编号的中间体，推箭头、守恒和规则核对、画图都在用户浏览器里做。
 * 核对没过时浏览器带着原因来要一次修改（repair），每个问题最多两次，不另外扣额度。
 */

const DEFAULT_API_URL = "https://api.openai.com/v1/chat/completions";
// 多步机理（费歇尔吲哚有十三步）加上思考要留够
const MAX_OUTPUT_TOKENS = 32_000;
const MAX_REPAIRS = 2;
const TICKET_TTL_MS = 60 * 60_000;
const TICKET_LIMIT = 500;

export interface OrganicChemPayload {
  source: "library" | "ai";
  mechanism: OrganicMechanism | null;
  /** 核对没过时凭它要求修改；没有就不能再改。 */
  ticket?: string;
}

export interface OrganicChemResponse extends PersonalAgentResponse {
  chem: OrganicChemPayload;
}

export interface OrganicChemUsage {
  createdById?: number | null;
  pointCost?: number;
  onLog?: (logId: number | null) => void;
}

interface OrganicHooks {
  signal?: AbortSignal;
  usage?: OrganicChemUsage;
  onStep?: (step: PersonalAgentStepEvent) => void | Promise<void>;
  onAnswerDelta?: (delta: string) => void | Promise<void>;
  /** 可注入，便于测试。 */
  modelRunner?: (messages: AiJsonMessage[], onDelta: (delta: string) => Promise<void>) => Promise<string>;
}

interface Ticket { userId: number; messages: AiJsonMessage[]; repairs: number; expires: number }
const tickets = new Map<string, Ticket>();

const REACTIONS = "硝化|磺化|酯化|卤代|溴代|氯代|硼氢化|烷基化|酰基化|开环|成环|脱水|脱羧|质子化|羟醛|水解|醇解|氨解|皂化|消除|加成|取代|重排|缩合|环加成|环氧化|臭氧化|还原|氧化|偶联|aldol|diels|friedel|grignard|格氏|wittig|michael|hofmann|beckmann|claisen|cannizzaro";
const SUBSTANCES = "[\\u4e00-\\u9fff]{0,6}?(?:烷|烯|炔|醇钠?|醛|酮|酸酐|酸酯|酯|胺|苯|酚|醚|腈|酰氯|酰胺|吡啶|呋喃|萘)|[a-z]{0,3}(?:oh|br|cl|cn|nh|mg|na|bh|al|pcc|lda|hno|so)[a-z0-9]*|[\\u4e00-\\u9fff]{1,4}(?:酸|钠|镁|铝|钾)";
/** 药理、病理、生活和校园里的“反应”“机制”不算有机机理。 */
const NOT_ORGANIC = /作用机[理制]|药理|药效|毒性|病理|发病|耐药|抑菌|抗菌机|免疫|受体|代谢|信号通路|过敏|副作用|不良反应|服用|吃|喝|喷|皮肤|身体|剂量|实验报告|实验课|考试|成绩|课表|老师|选课|帖子|公告|奖学金|宿舍|评定机制|激励机制/u;

/** 问有机反应怎么进行的，直接按有机机理回答，不需要用户先选模式。 */
export function looksLikeOrganicMechanism(message: string): boolean {
  const text = String(message || "").toLowerCase();
  if (!text.trim() || text.length > 800) return false;
  if (/弯箭头|电子转移箭头|推箭头|画箭头|鱼钩箭头/u.test(text)) return true;
  if (NOT_ORGANIC.test(text)) return false;
  const named = /\b(?:sn1|sn2|snar|e1cb|e1|e2)\b/u.test(text);
  const reaction = new RegExp(REACTIONS, "u").test(text);
  const substances = new Set(text.match(new RegExp(SUBSTANCES, "gu")) ?? []).size;
  const asksHow = /机理|反应机制|反应历程|反应过程|怎么反应|如何反应|怎么进行|怎么走|怎么来的|怎么生成|写出.{0,8}(?:反应|过程|步骤)|生成什么|得到什么|产物是/u.test(text);
  if (asksHow && (named || reaction || substances > 0)) return /机理|机制|历程|过程|反应|怎么|如何|写出|生成|得到|产物/u.test(text) && (named || reaction || substances > 1 || /机理|反应机制|历程/u.test(text));
  // 没说“机理”，但底物、试剂和反应都写了：“环氧乙烷在甲醇钠里开环”
  return text.length <= 60 && reaction && substances >= 2 && !/区别|比较|哪个|为什么|是否|能不能|命名|多少|用途|性质/u.test(text);
}

/** 上一条回答是机理，这一句像是接着问它（“哪一步最慢”“换成酸性呢”）。 */
export function looksLikeOrganicFollowUp(message: string): boolean {
  const text = String(message || "").trim();
  if (!text || text.length > 120 || NOT_ORGANIC.test(text)) return false;
  if (/电费|日程|提醒|通知|私信|论坛|发帖|图书馆|绩点|学分|空教室|天气|新闻/u.test(text)) return false;
  return looksLikeOrganicMechanism(text)
    || /这里|这步|这一步|这条|这个反应|那一步|哪一步|第[一二三四五六七八\d]+步|上一步|下一步|箭头|电子|中间体|过渡态|离去基|亲核|亲电|质子|碳正离子|碳负离子|自由基|共振|构型|立体|手性|溶剂|催化|速率|决速|最慢|最快|产物|副产物|条件|酸性|碱性|加热|光照|低温|位阻|换成|改成|如果|为什么|怎么|会怎样|还能|呢[？?]?$/u.test(text);
}

function emptyResponse(answer: string, extra: Partial<OrganicChemResponse> = {}): OrganicChemResponse {
  return {
    answer,
    actions: [],
    suggestions: [],
    fallback: false,
    proposals: [],
    steps: [],
    memoryChanges: [],
    chem: { source: "ai", mechanism: null },
    ...extra,
  };
}

function issueTicket(userId: number, messages: AiJsonMessage[], repairs: number) {
  const now = Date.now();
  for (const [key, value] of tickets) if (value.expires <= now) tickets.delete(key);
  while (tickets.size >= TICKET_LIMIT) tickets.delete(tickets.keys().next().value as string);
  const id = randomUUID();
  tickets.set(id, { userId, messages, repairs, expires: now + TICKET_TTL_MS });
  return id;
}

/** 一次性：取走就作废，修改后的回答另发一张。 */
function takeTicket(id: string, userId: number): Ticket | null {
  const ticket = tickets.get(id);
  if (!ticket || ticket.userId !== userId) return null;
  tickets.delete(id);
  return ticket.expires > Date.now() ? ticket : null;
}

async function generate(
  messages: AiJsonMessage[],
  label: string,
  summary: string,
  hooks: OrganicHooks,
  onText: (all: string) => Promise<void>,
  options: { effort?: "low"; onThinking?: (all: string) => Promise<void> } = {},
): Promise<{ content: string; unavailable?: boolean }> {
  if (hooks.modelRunner) {
    let all = "";
    const content = await hooks.modelRunner(messages, async (delta) => { all += delta; await onText(all); });
    return { content };
  }
  const config = getSiteConfig();
  const providers = resolveAiServiceCandidatesForScene(config, "assistant");
  const primary = providers[0];
  if (!config.aiReviewEnabled || !providers.some((candidate) => isAiProviderReady({
    provider: candidate.provider,
    apiUrl: candidate.apiUrl,
    apiKey: candidate.apiKey,
    model: config.assistantModel,
  }))) return { content: "", unavailable: true };
  const candidates = resolveModelCandidates(config.assistantModel, "");
  const started = await startAiReviewLog({
    kind: "campus-assistant",
    targetLabel: label,
    provider: primary.provider || "ai-json-api",
    model: candidates[0] || config.assistantModel,
    endpoint: normalizeAiJsonApiUrl(primary.apiUrl, DEFAULT_API_URL),
    requestSummary: summary,
    createdById: hooks.usage?.createdById ?? null,
    pointCost: hooks.usage?.pointCost ?? 0,
  });
  const logId = started?.id ?? null;
  hooks.usage?.onLog?.(logId);
  let lastError: unknown = null;
  for (const model of candidates) {
    let all = "";
    let thought = "";
    try {
      const send = (claude?: ClaudeRequestOptions) => sendAiJsonRequestWithProviderFallback({
        ...(claude ? { claude } : {}),
        providers,
        fallbackEndpoint: DEFAULT_API_URL,
        model,
        temperature: 0.2,
        maxTokens: MAX_OUTPUT_TOKENS,
        messages,
        promptCacheKey: buildAiPromptCacheKey("organic-chem-v1", [model]),
        enablePromptCacheRetention: true,
        stream: !isQwenAssistantModel(model),
        signal: hooks.signal,
      });
      let upstream = await send({ effort: options.effort, showThinking: true });
      // 上游不认这两个参数时照旧发一次
      if (upstream.response.status === 400) upstream = await send();
      if (!upstream.response.ok) {
        const errorText = upstream.errorText || await upstream.response.text().catch(() => "");
        throw new Error(`AI 请求失败：${upstream.response.status}${errorText ? ` ${errorText.slice(0, 120)}` : ""}`);
      }
      const content = await readAiJsonTextStream(upstream.response, upstream.mode, async (delta) => {
        all += delta;
        await onText(all);
      }, undefined, async (delta) => {
        thought += delta;
        await options.onThinking?.(thought);
      });
      await finishAiReviewLogSuccess(logId, content.slice(0, 4_000));
      return { content };
    } catch (error) {
      if (hooks.signal?.aborted) {
        await finishAiReviewLogError(logId, "请求已取消");
        throw error;
      }
      lastError = error;
      // 已经有文字推给用户了，换模型重来会接出两段不同的回答。
      if (partialOrganicAnswer(all)) break;
    }
  }
  const message = lastError instanceof Error ? lastError.message : "AI 请求失败";
  await finishAiReviewLogError(logId, message);
  throw lastError instanceof Error ? lastError : new Error(message);
}

/** 思考摘要里最近一句完整的话。 */
export function lastThought(text: string) {
  const sentences = text.replace(/[*#`]/gu, "").split(/[。！？\n]|[.!?](?=\s|$)/u).slice(0, -1).map((item) => item.trim()).filter((item) => item.length >= 4);
  return (sentences.at(-1) ?? "").slice(0, 80);
}

/** 生成一次并整理成回答；第一次回答边写边推文字，修改时只报步骤。 */
async function produce(
  userId: number,
  messages: AiJsonMessage[],
  repairs: number,
  label: string,
  summary: string,
  hooks: OrganicHooks,
): Promise<OrganicChemResponse> {
  const steps: PersonalAgentStepEvent[] = [];
  const emit = async (step: PersonalAgentStepEvent) => {
    const index = steps.findIndex((item) => item.id === step.id);
    if (index >= 0) steps[index] = step;
    else steps.push(step);
    await hooks.onStep?.({ ...step });
  };
  const round = repairs + 1;
  const thinkLabel = repairs ? "按核对结果修改" : "思考";
  await emit({ id: `chem-${round}-think`, tool: "chem", label: thinkLabel, status: "running" });
  let emitted = "";
  let seen = 0;
  let shown = "";
  let shownAt = 0;
  let restricted = false;
  let thinking = true;
  const { content, unavailable } = await generate(messages, label, summary, hooks, async (all) => {
    if (thinking) {
      thinking = false;
      await emit({ id: `chem-${round}-think`, tool: "chem", label: thinkLabel, status: "done" });
    }
    if (!repairs) {
      const visible = partialOrganicAnswer(all);
      if (containsRestrictedPublicTopic(visible)) restricted = true;
      if (!restricted && visible.length > emitted.length && visible.startsWith(emitted)) {
        await hooks.onAnswerDelta?.(visible.slice(emitted.length));
        emitted = visible;
      }
    }
    const titles = partialOrganicSteps(all);
    while (seen < titles.length) {
      await emit({ id: `chem-${round}-${seen + 1}`, tool: "chem", label: `第 ${seen + 1} 步 · ${titles[seen].slice(0, 40)}`, status: "done" });
      seen += 1;
    }
  }, {
    // 有引擎核对兜底，第一遍少想一点；核对没过再按默认强度改
    ...(repairs ? {} : { effort: "low" as const }),
    onThinking: async (thought) => {
      const line = lastThought(thought);
      // 摘要有时是英文的，不给学生看
      if (!thinking || !/[\u4e00-\u9fff]{2}/u.test(line) || line === shown || Date.now() - shownAt < 900 || containsRestrictedPublicTopic(line)) return;
      shown = line;
      shownAt = Date.now();
      await hooks.onStep?.({ id: `chem-${round}-think`, tool: "chem", label: thinkLabel, status: "running", detail: line });
    },
  });
  if (unavailable) return emptyResponse("拾间AI问答暂未启用。", { fallback: true });
  if (thinking) await emit({ id: `chem-${round}-think`, tool: "chem", label: thinkLabel, status: "done" });

  const reply = parseOrganicReply(content);
  if (!reply || (!reply.answer && !reply.mechanism)) {
    return emptyResponse("这次的回答没有写完整，换个说法再问一次。", { fallback: true, steps });
  }
  if (restricted || containsRestrictedPublicTopic(reply.answer)) {
    return emptyResponse("", { ...restrictedPublicTopicReply(), proposals: [], steps, memoryChanges: [] });
  }
  const ticket = reply.mechanism && repairs < MAX_REPAIRS
    ? issueTicket(userId, [...messages, { role: "assistant", content: content.slice(0, 24_000) }], repairs)
    : undefined;
  return emptyResponse(reply.answer || "机理如下。", {
    suggestions: reply.suggestions,
    steps,
    chem: { source: "ai", mechanism: reply.mechanism, ...(ticket ? { ticket } : {}) },
  });
}

export async function streamOrganicChem(input: {
  userId: number;
  message: string;
  history: CampusAssistantMessage[];
  context?: OrganicContext;
  skipLibrary?: boolean;
} & OrganicHooks): Promise<OrganicChemResponse> {
  const message = input.message.trim();
  if (isCampusAssistantPublicTopicRestricted(message, input.history)) {
    return emptyResponse("", { ...restrictedPublicTopicReply(), proposals: [], steps: [], memoryChanges: [] });
  }
  if (!input.context && !input.skipLibrary) {
    const hit = findOrganicLibraryItem(message);
    if (hit) {
      const step: PersonalAgentStepEvent = { id: "chem-library", tool: "chem", label: "查机理库", status: "done" };
      await input.onStep?.(step);
      const { id, title, subtitle, steps } = hit;
      return emptyResponse(hit.intro ?? `机理库里有这一条：**${title}**（${subtitle ?? ""}）。逐步看，每支箭头都可以点开。`, {
        steps: [step],
        suggestions: ["这里面哪一步最慢，为什么？", "条件变了会怎样？"],
        chem: { source: "library", mechanism: { id, title, subtitle, steps } },
      });
    }
  }
  const messages: AiJsonMessage[] = [
    { role: "system", content: ORGANIC_SYSTEM_PROMPT },
    ...compactAssistantHistory(input.history).slice(-6),
    { role: "user", content: buildOrganicQuestion(message, input.context) },
  ];
  return produce(input.userId, messages, 0, "拾间AI 有机机理", message, input);
}

/** 浏览器核对没过：带着原因请模型改一次。票据无效或次数用完返回 null。 */
export async function repairOrganicChem(input: {
  userId: number;
  ticket: string;
  problems: string[];
} & OrganicHooks): Promise<OrganicChemResponse | null> {
  const ticket = takeTicket(input.ticket, input.userId);
  if (!ticket || ticket.repairs >= MAX_REPAIRS) return null;
  const problems = input.problems.map((item) => item.slice(0, 200)).slice(0, 8);
  const messages: AiJsonMessage[] = [...ticket.messages, { role: "user", content: buildOrganicRetry(problems) }];
  return produce(
    input.userId,
    messages,
    ticket.repairs + 1,
    "拾间AI 有机机理 · 修改",
    problems.join("；").slice(0, 1_000),
    input,
  );
}
