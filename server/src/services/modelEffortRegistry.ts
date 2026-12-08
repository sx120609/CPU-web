import { prisma } from "../prisma";
import { isReasoningEffort, setRuntimeModelEfforts, type ReasoningEffort, type RuntimeModelEffort } from "./modelEffort";

/**
 * 把数据库里的实测结果和管理员覆盖读进 modelEffort 的运行时表。读一次管一分钟：
 * 推理强度是全站共用的，几个实例之间差一分钟没关系；本实例改过之后立刻重读。
 */
const TTL_MS = 60_000;
let loadedAt = 0;
let loading: Promise<void> | null = null;

export function parseEffortList(raw: string | null | undefined): ReasoningEffort[] | null {
  if (raw === null || raw === undefined) return null;
  try {
    const value = JSON.parse(raw);
    if (!Array.isArray(value)) return null;
    return [...new Set(value.filter(isReasoningEffort))];
  } catch {
    return null;
  }
}

async function load() {
  const rows = await prisma.aiModelEffort.findMany();
  setRuntimeModelEfforts(rows.map((row): [string, RuntimeModelEffort] => [row.model, {
    probed: parseEffortList(row.probed),
    probeStatus: row.probeStatus,
    probedAt: row.probedAt,
    override: parseEffortList(row.override),
    defaultEffort: row.defaultEffort,
  }]));
  loadedAt = Date.now();
}

/** 用到推理强度之前调一下；读不了数据库就沿用上次读到的（或只用默认表）。 */
export async function ensureModelEffortRegistry(force = false) {
  if (!force && Date.now() - loadedAt < TTL_MS) return;
  if (!loading) {
    loading = load().catch(() => {
      // 数据库一时读不了：一分钟后再试，这期间用已有的
      loadedAt = Date.now();
    }).finally(() => {
      loading = null;
    });
  }
  await loading;
}
