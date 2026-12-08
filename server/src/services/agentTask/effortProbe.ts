import { prisma } from "../../prisma";
import { detectAiJsonApiMode, sendAiEffortProbe } from "../aiJsonApi";
import { builtinEffortLevels, PROBE_EFFORTS, resolveDefaultEffort, resolveModelEffort, runtimeModelEffort, type ReasoningEffort } from "../modelEffort";
import { ensureModelEffortRegistry } from "../modelEffortRegistry";
import type { AgentTaskRelay } from "./config";
import { relayEndpointKind, relayEndpointUrl, type RelayCatalog } from "./relayCatalog";

/**
 * 推理强度档位的实测：用户选到一个模型、还没测过（或测过超过 30 天）时，拿他自己的密钥
 * 对这个模型发几次极小的请求（每次最多 16 个输出 token），看上游收哪几档、拒哪几档，结果全站共用。
 * 新模型出来、档位变了都不用改代码。
 */
export const PROBE_FRESH_MS = 30 * 86_400_000;
const CONCURRENCY = 4;

export type ProbeOutcome =
  | { status: "ok"; levels: ReasoningEffort[] }
  /** 乱填的档位也收：这个上游不挑，测不出来 */
  | { status: "lenient" }
  /** 模型本身这会儿用不了、限流、超时：不记结果，下次再测 */
  | { status: "failed"; reason: string };

type Sender = (options: { effort?: string; thinking?: Record<string, unknown> }) => Promise<{ status: number; text: string }>;

const accepted = (status: number) => status >= 200 && status < 300;
const rejected = (status: number) => status === 400 || status === 422;

async function mapLimit<T, R>(items: readonly T[], limit: number, run: (item: T) => Promise<R>) {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await run(items[index]);
    }
  }));
  return results;
}

/** 实测的过程本身（不碰数据库），方便单测。 */
export async function runEffortProbe(send: Sender, mode: "chat_completions" | "responses" | "anthropic_messages"): Promise<ProbeOutcome> {
  const describe = (result: { status: number; text: string }) => `HTTP ${result.status}${result.text ? `：${result.text.replace(/\s+/gu, " ").slice(0, 160)}` : ""}`;
  const base = await send({});
  if (!accepted(base.status)) return { status: "failed", reason: `模型本身没调通（${describe(base)}）` };

  // 乱填一档也收：上游不看这个参数（或者什么都收），测不出来
  const bogus = await send({ effort: "bogus-level" });
  if (accepted(bogus.status)) return { status: "lenient" };
  if (!rejected(bogus.status)) return { status: "failed", reason: `测不准（${describe(bogus)}）` };

  const anthropic = mode === "anthropic_messages";
  // Claude 格式里“none”是关思考（thinking disabled）；先确认上游真的看 thinking 这个字段
  let thinkingChecked = !anthropic;
  if (anthropic) {
    const bogusThinking = await send({ thinking: { type: "bogus-type" } });
    thinkingChecked = rejected(bogusThinking.status);
  }
  const candidates = PROBE_EFFORTS.filter((level) => !(anthropic && level === "none" && !thinkingChecked));
  const results = await mapLimit(candidates, CONCURRENCY, async (level) => ({ level, result: await send({ effort: level }) }));
  const unclear = results.find(({ result }) => !accepted(result.status) && !rejected(result.status));
  if (unclear) return { status: "failed", reason: `测不准（${unclear.level}：${describe(unclear.result)}）` };
  return { status: "ok", levels: results.filter(({ result }) => accepted(result.status)).map(({ level }) => level) };
}

const inflight = new Map<string, Promise<ProbeOutcome>>();

/** 这个模型需不需要（再）测：管理员定过的不测，测过且没过期的不测。 */
export function effortProbeDue(model: string, now = Date.now()) {
  const entry = runtimeModelEffort(model);
  if (entry?.override) return false;
  if (entry?.probedAt && now - entry.probedAt.getTime() < PROBE_FRESH_MS && entry.probeStatus) return false;
  return true;
}

/** 测一个模型并把结果存下来；同一个模型同时只测一次。 */
export async function probeAndStoreModelEffort(input: { relay: AgentTaskRelay; key: string; model: string; catalog: RelayCatalog | null }) {
  const id = input.model.trim().toLowerCase();
  let pending = inflight.get(id);
  if (!pending) {
    const endpoint = relayEndpointUrl(input.relay, relayEndpointKind(input.model, input.catalog?.models.get(input.model)?.endpoints));
    const mode = detectAiJsonApiMode(endpoint);
    const send: Sender = async (options) => {
      try {
        return await sendAiEffortProbe({ endpoint, apiKey: input.key, model: input.model, effort: options.effort, thinking: options.thinking });
      } catch (error) {
        return { status: 0, text: error instanceof Error ? error.message : "请求失败" };
      }
    };
    pending = (async () => {
      const outcome = await runEffortProbe(send, mode);
      if (outcome.status !== "failed") {
        const data = {
          probed: outcome.status === "ok" ? JSON.stringify(outcome.levels) : null,
          probeStatus: outcome.status,
          probedAt: new Date(),
        };
        await prisma.aiModelEffort.upsert({ where: { model: id }, create: { model: id, ...data }, update: data });
        await ensureModelEffortRegistry(true);
      }
      return outcome;
    })().finally(() => inflight.delete(id));
    inflight.set(id, pending);
  }
  const outcome = await pending;
  return { outcome, ...resolveModelEffort(input.model) };
}

// ------------------------------------------------------------------ 后台：看实测结果、手动覆盖

export interface ModelEffortAdminRow {
  model: string;
  levels: ReasoningEffort[] | null;
  source: string;
  builtin: ReasoningEffort[] | null;
  probed: ReasoningEffort[] | null;
  probeStatus: string;
  probedAt: string | null;
  override: ReasoningEffort[] | null;
  /** 用户没选时实际用的档（null 是不发）、依据和理由；adminDefault 是后台存的原值 */
  defaultEffort: ReasoningEffort | null;
  defaultSource: string;
  defaultWhy: string;
  adminDefault: string | null;
}

/** 中转站目录里的对话模型和数据库里有记录的模型，各自现在用哪几档、依据是什么。 */
export async function listModelEffortsForAdmin(catalogModels: readonly string[]): Promise<ModelEffortAdminRow[]> {
  await ensureModelEffortRegistry(true);
  const rows = await prisma.aiModelEffort.findMany();
  const ids = [...new Set([...catalogModels.map((id) => id.trim().toLowerCase()), ...rows.map((row) => row.model)])].filter(Boolean).sort();
  return ids.map((model) => {
    const entry = runtimeModelEffort(model);
    const { levels, source } = resolveModelEffort(model);
    return {
      model,
      levels,
      source,
      builtin: builtinEffortLevels(model),
      probed: entry?.probed ?? null,
      probeStatus: entry?.probeStatus ?? "",
      probedAt: entry?.probedAt ? entry.probedAt.toISOString() : null,
      override: entry?.override ?? null,
      ...(() => {
        const fallback = resolveDefaultEffort(model);
        return { defaultEffort: fallback.effort, defaultSource: fallback.source, defaultWhy: fallback.why, adminDefault: entry?.defaultEffort ?? null };
      })(),
    };
  });
}

/** 管理员覆盖：给数组就按它（空数组是不能调），给 null 是取消覆盖；clearProbe 清掉实测结果，下次有人选到就重测。 */
export async function updateModelEffortForAdmin(input: { model: string; override?: ReasoningEffort[] | null; clearProbe?: boolean; defaultEffort?: string | null }) {
  const id = input.model.trim().toLowerCase();
  const data: { override?: string | null; probed?: null; probeStatus?: string; probedAt?: null; defaultEffort?: string | null } = {};
  if (input.override !== undefined) data.override = input.override === null ? null : JSON.stringify([...new Set(input.override)]);
  if (input.defaultEffort !== undefined) data.defaultEffort = input.defaultEffort;
  if (input.clearProbe) Object.assign(data, { probed: null, probeStatus: "", probedAt: null });
  await prisma.aiModelEffort.upsert({ where: { model: id }, create: { model: id, ...data }, update: data });
  await ensureModelEffortRegistry(true);
  return resolveModelEffort(id);
}
