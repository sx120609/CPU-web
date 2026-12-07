/** 选模型的列表怎么排：按厂商分组，同一系列里新版本在前。 */

export interface ModelGroup {
  /** 分组名：中转站标的厂商名；它没标厂商时用模型名开头那段字母；只有一组时是空的。 */
  name: string;
  models: string[];
}

export interface ModelGroupInfo {
  vendor?: string;
  image?: boolean;
}

export const OTHER_MODEL_GROUP = "其他";

/** 模型名里最后一段（去掉 "vendor/" 这样的前缀）。 */
function bareName(id: string) {
  return id.trim().toLowerCase().split("/").pop() ?? "";
}

/** 没有厂商名时的归类：模型名开头那段字母（claude、gpt、gemini……）。 */
function familyOf(id: string) {
  return /^[a-z]+/u.exec(bareName(id))?.[0] ?? "";
}

function sortKey(id: string) {
  const name = bareName(id);
  return {
    series: name.replace(/\d+(?:[.-]\d+)*/gu, "#"),
    version: (name.match(/\d+/gu) ?? []).map(Number),
  };
}

/** 同一系列（claude-opus、gpt-…-sol）排在一起，系列里版本号大的在前。 */
export function compareModels(a: string, b: string) {
  const left = sortKey(a);
  const right = sortKey(b);
  if (left.series !== right.series) return left.series < right.series ? -1 : 1;
  const length = Math.max(left.version.length, right.version.length);
  for (let index = 0; index < length; index += 1) {
    const diff = (right.version[index] ?? -1) - (left.version[index] ?? -1);
    if (diff) return diff;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

/** 用户点名放最前面的两家：DeepSeek，然后 OpenAI；其余按模型多少排。 */
const LEADING_GROUPS = [/deepseek/u, /^(?:openai|gpt|o)$|openai/u];

function groupRank(name: string) {
  const lower = name.toLowerCase();
  const index = LEADING_GROUPS.findIndex((pattern) => pattern.test(lower));
  return index < 0 ? LEADING_GROUPS.length : index;
}

/**
 * 把模型排成一组一组的。
 * - 出图模型做不了任务，不列（正选着的那个除外，免得列表里找不到当前选项）。
 * - 中转站标了厂商就按厂商分；一个都没标时按模型名开头归类，落单的并进“其他”。
 * - DeepSeek、OpenAI 两组在最前，其余按模型多少排，“其他”垫底；顺序不跟着当前选的模型变。
 * - query 匹配模型名或分组名。
 */
export function groupModels(
  ids: readonly string[],
  details: Readonly<Record<string, ModelGroupInfo | undefined>>,
  options: { selected?: string; query?: string } = {},
): ModelGroup[] {
  const usable = ids.filter((id) => !details[id]?.image || id === options.selected);
  const hasVendors = usable.some((id) => Boolean(details[id]?.vendor));
  const families = new Map<string, number>();
  if (!hasVendors) {
    for (const id of usable) families.set(familyOf(id), (families.get(familyOf(id)) ?? 0) + 1);
  }
  const nameOf = (id: string) => {
    if (hasVendors) return details[id]?.vendor || OTHER_MODEL_GROUP;
    const family = familyOf(id);
    return family && (families.get(family) ?? 0) > 1 ? family : OTHER_MODEL_GROUP;
  };

  const buckets = new Map<string, string[]>();
  for (const id of usable) {
    const name = nameOf(id);
    const bucket = buckets.get(name);
    if (bucket) bucket.push(id);
    else buckets.set(name, [id]);
  }
  const groups = [...buckets.entries()]
    .map(([name, models]) => ({ name, models: [...models].sort(compareModels) }))
    .sort((a, b) => {
      if ((a.name === OTHER_MODEL_GROUP) !== (b.name === OTHER_MODEL_GROUP)) return a.name === OTHER_MODEL_GROUP ? 1 : -1;
      const rank = groupRank(a.name) - groupRank(b.name);
      if (rank) return rank;
      return b.models.length - a.models.length || (a.name < b.name ? -1 : 1);
    });
  // 只有一组时不需要组名
  const named = groups.length === 1 ? [{ name: "", models: groups[0].models }] : groups;

  const query = (options.query ?? "").trim().toLowerCase();
  if (!query) return named;
  return named
    .map((group) => (group.name.toLowerCase().includes(query) ? group : { name: group.name, models: group.models.filter((id) => id.toLowerCase().includes(query)) }))
    .filter((group) => group.models.length > 0);
}
