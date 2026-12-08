import { computed, ref, watch, type Ref } from "vue";
import {
  AGENT_TASK_EFFORT_LABELS,
  agentTaskApi,
  type AgentTaskEffort,
  type AgentTaskModelDetail,
  type AgentTaskModels,
  type AgentTaskOptions,
} from "@/api/agentTask";
import { groupModels } from "@/utils/agentTaskModels";

const quiet = { suppressErrorMessage: true } as const;
/** 档位实测过超过这么久就重测一次。 */
const EFFORT_FRESH_MS = 30 * 86_400_000;

export function formatUsd(value: number) {
  if (value >= 100) return `$${Math.round(value)}`;
  if (value >= 0.01) return `$${value.toFixed(2)}`;
  return value > 0 ? `$${value.toFixed(4)}` : "$0";
}

function formatPrice(value: number) {
  return `$${Number(value.toFixed(value < 1 ? 3 : 2))}`;
}

function appliedGroupText(detail: AgentTaskModelDetail) {
  const applied = detail.applied;
  if (!applied) return "";
  const times = applied.ratio === 1 ? "按标价" : `标价的 ${applied.ratio} 倍`;
  if (applied.source === "key") return `密钥在“${applied.group}”分组，${times}`;
  if (applied.source === "recent") return `这把密钥上次用它走的是“${applied.group}”分组，${times}`;
  const highest = Math.max(...detail.groups.map((group) => group.ratio));
  const other = highest > applied.ratio ? `；不通时换到别的分组，最高 ${highest} 倍` : "";
  return `自动分组，先走“${applied.group}”，${times}${other}`;
}

/**
 * 用自己密钥时的模型列表、价钱和推理强度。任务、拾小间和对话共用这一套，选模型面板也是同一个。
 * shownModel：面板里打勾的那个；usingOwnKey：这次用不用自己的密钥（站内线路不调强度）。
 */
export function useRelayModels(input: {
  options: Ref<AgentTaskOptions | null>;
  shownModel: Ref<string>;
  usingOwnKey: Ref<boolean>;
  open: Ref<boolean>;
  /** 模型列表读回来了：服务端给的当前模型可能变过（默认模型换了）。 */
  onLoaded?: (result: AgentTaskModels) => void;
}) {
  const { options, shownModel, usingOwnKey, open } = input;
  const models = ref<string[]>([]);
  const details = ref<Record<string, AgentTaskModelDetail>>({});
  const query = ref("");
  const message = ref("");
  const loading = ref(false);

  const groups = computed(() => groupModels(models.value, details.value, { selected: shownModel.value, query: query.value }));

  /** 列表里每个模型后面的价钱（输入 / 输出）：认得出密钥所在分组时按那个分组的倍率折好。 */
  function priceOf(id: string) {
    const detail = details.value[id];
    const price = detail?.price;
    if (!price) return "";
    const ratio = detail.applied?.ratio ?? 1;
    if (price.input !== null && price.output !== null) return `${formatPrice(price.input * ratio)} / ${formatPrice(price.output * ratio)}`;
    if (price.perRequest !== null) return price.perRequest > 0 ? `${formatPrice(price.perRequest * ratio)} / 次` : "免费";
    return "";
  }

  /** 价钱那一列是什么：列表上方说一次，每行就不用重复“输入、输出”。 */
  const priceLegend = computed(() => {
    const shown = groups.value.flatMap((group) => group.models).map((id) => details.value[id]).filter((detail) => detail?.price);
    if (!shown.length) return "";
    return shown.some((detail) => detail?.applied) ? "输入 / 输出，美元每百万 token，按你的密钥折算" : "输入 / 输出，美元每百万 token，标价";
  });

  /** 当前模型的价钱细节：第一句是价钱，后面是怎么算的。 */
  const priceNote = computed(() => {
    const detail = details.value[shownModel.value];
    const price = detail?.price;
    if (!price || !options.value) return null;
    const ratio = detail.applied?.ratio ?? 1;
    const parts: string[] = [];
    if (price.input !== null) parts.push(`输入 ${formatPrice(price.input * ratio)}`);
    if (price.output !== null) parts.push(`输出 ${formatPrice(price.output * ratio)}`);
    if (price.cacheRead !== null) parts.push(`命中缓存 ${formatPrice(price.cacheRead * ratio)}`);
    if (!parts.length && price.perRequest === null) return null;
    const base = parts.length ? parts.join(" · ") : price.perRequest ? `每次请求 ${formatPrice(price.perRequest * ratio)}` : "免费";
    const extra = parts.length && price.perRequest !== null ? ` · 另加每次请求 ${formatPrice(price.perRequest * ratio)}` : "";
    const head = `${shownModel.value}：${base}${extra}`;
    const varies = price.varies ? "长上下文或分时段价格不同" : "";
    const sentence = (list: string[]) => {
      const text = list.filter(Boolean).join("，");
      return text ? `${text}。` : "";
    };
    if (detail.applied) return { head, rest: sentence([varies]) + sentence([appliedGroupText(detail)]) };
    const ratios = [...new Set(detail.groups.map((group) => group.ratio))];
    const ratioText = ratios.length && ratios.some((value) => value !== 1)
      ? `再乘密钥所在分组的倍率（${ratios.length > 1 ? `${ratios[0]}–${ratios[ratios.length - 1]}` : ratios[0]}）`
      : "";
    return { head, rest: sentence([`${options.value.relay.name}标价`, varies, ratioText]) };
  });

  // ---------------------------------------------------------------- 推理强度：档位从服务端来，没测过的模型现测
  const effortSaving = ref(false);
  const effortDetecting = ref<string[]>([]);
  const effortProblems = ref<Record<string, string>>({});
  const effortAsked = new Set<string>();
  const effortLevels = computed<AgentTaskEffort[]>(() => details.value[shownModel.value]?.effortLevels ?? []);
  const effort = computed<AgentTaskEffort | "">(() => {
    const value = options.value?.key?.efforts?.[shownModel.value];
    return value && effortLevels.value.includes(value) ? value : "";
  });
  /** 没选时实际用的档：推荐表或管理员定的；null 是什么都不发 */
  const effortDefault = computed<AgentTaskEffort | null>(() => {
    const value = details.value[shownModel.value]?.effortDefault ?? null;
    return value && effortLevels.value.includes(value) ? value : null;
  });
  const autoLabel = computed(() => (effortDefault.value ? `默认（${AGENT_TASK_EFFORT_LABELS[effortDefault.value]}）` : "自动"));
  const effortLabel = computed(() => {
    if (!usingOwnKey.value) return "";
    const value = effort.value || effortDefault.value;
    return value ? AGENT_TASK_EFFORT_LABELS[value] : "";
  });

  async function pickEffort(level: AgentTaskEffort | "") {
    const id = shownModel.value;
    const key = options.value?.key;
    if (!id || !key || effortSaving.value || effort.value === level) return;
    effortSaving.value = true;
    const before = { ...(key.efforts ?? {}) };
    // 先改页面上的，失败再改回来
    const next = { ...before };
    if (level) next[id] = level;
    else delete next[id];
    key.efforts = next;
    try {
      const result = await agentTaskApi.setEffort(id, level, quiet);
      key.efforts = result.efforts;
    } catch {
      key.efforts = before;
    } finally {
      effortSaving.value = false;
    }
  }

  function effortDue(id: string) {
    const detail = details.value[id];
    if (!detail || detail.effortSource === "admin") return false;
    if (!detail.effortCheckedAt) return true;
    return Date.now() - Date.parse(detail.effortCheckedAt) > EFFORT_FRESH_MS;
  }

  async function detectEffort(id: string, force = false) {
    if (!id || !options.value?.key || !usingOwnKey.value || effortDetecting.value.includes(id)) return;
    if (!force && (effortAsked.has(id) || !effortDue(id))) return;
    effortAsked.add(id);
    effortDetecting.value = [...effortDetecting.value, id];
    try {
      const result = await agentTaskApi.detectEffort(id, force, quiet);
      const detail = details.value[id];
      if (detail) {
        details.value = {
          ...details.value,
          [id]: { ...detail, effortLevels: result.effortLevels, effortSource: result.effortSource, effortCheckedAt: result.effortCheckedAt },
        };
      }
      effortProblems.value = { ...effortProblems.value, [id]: result.problem ? `这次没测成：${result.problem}` : "" };
    } catch (error) {
      effortProblems.value = { ...effortProblems.value, [id]: error instanceof Error && error.message ? error.message : "这次没测成，稍后再试" };
    } finally {
      effortDetecting.value = effortDetecting.value.filter((item) => item !== id);
    }
  }

  const effortNote = computed(() => {
    const id = shownModel.value;
    const detail = details.value[id];
    const head = `${id} 想得越久越准，也越慢、越费 token。每个模型分开记，对话、任务、拾小间通用。`;
    const fallback = effortDefault.value ? `没选时用“${AGENT_TASK_EFFORT_LABELS[effortDefault.value]}”，按这个模型的官方建议和实测定的。` : "";
    if (effortDetecting.value.includes(id) && detail?.effortLevels?.length) return `${head}正在重新检测档位…`;
    if (detail?.effortSource === "admin") return `${head}档位由管理员设定。${fallback}`;
    if (detail?.effortSource === "probe" && detail.effortCheckedAt) {
      const at = new Date(detail.effortCheckedAt);
      return `${head}档位是 ${at.getMonth() + 1} 月 ${at.getDate()} 日实测的。${fallback}`;
    }
    if (detail?.effortSource === "builtin") return `${head}档位按官方文档。${fallback}`;
    return head + fallback;
  });

  // 面板开着、换到一个没测过的模型时自动测一次（测过且没过期的不测）
  watch([open, shownModel, () => models.value.length], ([isOpen, id]) => {
    if (isOpen && id && models.value.includes(id)) void detectEffort(id);
  });

  async function load(fresh = false) {
    if (!options.value?.key || loading.value) return;
    loading.value = true;
    try {
      const result = await agentTaskApi.models(fresh, quiet);
      models.value = result.models;
      details.value = result.details ?? {};
      message.value = result.message;
      input.onLoaded?.(result);
    } catch {
      message.value = "模型列表暂时读不到，稍后再试";
    } finally {
      loading.value = false;
    }
  }

  /** “重新读取模型列表”：列表和当前模型的档位一起重新拿。 */
  async function refresh() {
    await load(true);
    if (shownModel.value && models.value.includes(shownModel.value)) void detectEffort(shownModel.value, true);
  }

  function reset() {
    models.value = [];
    details.value = {};
    message.value = "";
  }

  return {
    models,
    details,
    query,
    message,
    loading,
    groups,
    priceOf,
    priceLegend,
    priceNote,
    effortLevels,
    effort,
    effortLabel,
    effortDefault,
    autoLabel,
    effortSaving,
    pickEffort,
    effortDetecting,
    effortProblems,
    detectEffort,
    effortNote,
    load,
    refresh,
    reset,
  };
}

export type RelayModels = ReturnType<typeof useRelayModels>;
