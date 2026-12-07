// 守恒只能证明“账目平”，这里查的是“化学上说不说得通”。
import type { Arrow, Finding, Graph } from "./types";
import { bkey, siteAtoms } from "./types";
import { atomName, neighbors, orderOf } from "./solve";

const el = (g: Graph, i: number) => g.atoms.get(i)!.el;
const heavy = (g: Graph, i: number) => neighbors(g, i).filter((n) => el(g, n.id) !== "H");
const unsat = (g: Graph, i: number) => neighbors(g, i).some((n) => n.order > 1);
const hCount = (g: Graph, i: number) => g.atoms.get(i)!.h + neighbors(g, i).filter((n) => el(g, n.id) === "H").length;
const carbonyl = (g: Graph, i: number) => el(g, i) === "C" && neighbors(g, i).some((n) => n.order === 2 && el(g, n.id) === "O");
const inThreeRing = (g: Graph, a: number, b: number) => neighbors(g, a).some((n) => n.id !== b && neighbors(g, n.id).some((m) => m.id === b));
/** 邻位有没有能稳定负电荷的基团 */
function stabilisesAnion(g: Graph, c: number) {
  return neighbors(g, c).some(({ id: x }) => carbonyl(g, x)
    || (el(g, x) === "C" && neighbors(g, x).some((m) => m.order === 3 && el(g, m.id) === "N"))
    || (el(g, x) === "N" && g.atoms.get(x)!.charge > 0)
    || (el(g, x) === "S" && neighbors(g, x).some((m) => m.order === 2)));
}
const conjugated = (g: Graph, c: number) => neighbors(g, c).some((n) => n.order === 1 && el(g, n.id) === "C" && unsat(g, n.id));
function cationRank(g: Graph, c: number) {
  const ns = heavy(g, c);
  if (ns.some((n) => ["O", "N", "S"].includes(el(g, n.id)) && g.atoms.get(n.id)!.lp > 0)) return 4;
  return ns.filter((n) => el(g, n.id) === "C").length + (conjugated(g, c) ? 1.5 : 0);
}

/** X–H 的 pKa 粗估；只用来判断质子转移方向，求数量级。 */
export function pKa(g: Graph, x: number): { v: number; name: string } | null {
  const a = g.atoms.get(x);
  if (!a || !hCount(g, x)) return null;
  const ns = heavy(g, x);
  const near = (f: (i: number) => boolean) => ns.some((n) => f(n.id));
  if (a.el === "I") return { v: -10, name: "HI" };
  if (a.el === "Br") return { v: -9, name: "HBr" };
  if (a.el === "Cl") return { v: -7, name: "HCl" };
  if (a.el === "F") return { v: 3.2, name: "HF" };
  if (a.el === "O") {
    const no2 = near((i) => el(g, i) === "N" && g.atoms.get(i)!.charge > 0);
    if (a.charge > 0) return no2 ? { v: -10, name: "质子化硝酸" } : ns.some((n) => n.order === 2) ? { v: -7, name: "质子化羰基" } : { v: -2, name: "H₃O⁺ / ROH₂⁺" };
    if (near((i) => el(g, i) === "S" && neighbors(g, i).filter((m) => m.order === 2).length >= 2)) return { v: -3, name: "硫酸 / 磺酸" };
    if (no2) return { v: -1.4, name: "HNO₃" };
    if (near((i) => carbonyl(g, i))) return { v: 4.8, name: "羧酸" };
    if (near((i) => el(g, i) === "C" && neighbors(g, i).some((m) => m.order === 2))) return { v: 10, name: "酚 / 烯醇" };
    return ns.length ? { v: 16, name: "醇" } : { v: 15.7, name: "水" };
  }
  if (a.el === "S") return a.charge > 0 ? { v: -6, name: "质子化硫" } : ns.length ? { v: 10.5, name: "硫醇" } : { v: 7, name: "H₂S" };
  // 氮上连着芳环、双键、另一个氮，或旁边的碳上还有氧、氮：比普通铵酸得多
  const weakN = a.el === "N" && a.charge > 0 && ns.some((n) => n.order > 1 || el(g, n.id) === "N" || unsat(g, n.id) || neighbors(g, n.id).some((m) => m.id !== x && ["O", "N"].includes(el(g, m.id))));
  if (a.el === "N") return a.charge > 0 ? weakN ? { v: 5, name: "芳铵 / 亚胺离子一类" } : { v: 9.5, name: "铵" } : near((i) => carbonyl(g, i)) ? { v: 17, name: "酰胺" } : { v: 36, name: "胺" };
  if (a.el === "C") {
    if (ns.some((n) => el(g, n.id) === "C" && g.atoms.get(n.id)!.charge > 0)) return { v: -8, name: "碳正离子的 β-H" };
    // 亚胺离子、质子化羰基的 α-H：失去它得到烯胺、烯醇，水就能拿走
    const onium = ns.map((n) => neighbors(g, n.id).find((m) => m.order === 2 && m.id !== x && ["N", "O"].includes(el(g, m.id)) && g.atoms.get(m.id)!.charge > 0)).find(Boolean);
    if (onium) return el(g, onium.id) === "N" ? { v: 6, name: "亚胺离子的 α-H" } : { v: 4, name: "质子化羰基的 α-H" };
    const tri = ns.find((n) => n.order === 3);
    if (tri) return el(g, tri.id) === "N" ? { v: 9.2, name: "HCN" } : { v: 25, name: "端炔" };
    if (stabilisesAnion(g, x)) return { v: ns.filter((n) => carbonyl(g, n.id)).length > 1 ? 11 : 20, name: "α-H" };
    if (unsat(g, x)) return { v: 44, name: "烯 / 芳 C–H" };
    return { v: 50, name: "烷基 C–H" };
  }
  return null;
}

export function stepRules(r: Graph, p: Graph, arrows: Arrow[], fragOf: (id: number) => number): Finding[] {
  const out: Finding[] = [];
  const add = (level: Finding["level"], code: string, title: string, detail: string, atoms: number[]) => out.push({ level, code, title, detail, atoms });
  const formed: [number, number][] = [], broken: [number, number][] = [];
  for (const k of new Set([...r.bonds.keys(), ...p.bonds.keys()])) {
    const [a, b] = k.split("-").map(Number);
    const o0 = orderOf(r, k), o1 = orderOf(p, k);
    if (!o0 && o1) formed.push([a, b]);
    if (o0 && !o1) broken.push([a, b]);
  }
  const radical = arrows.some((a) => a.e === 1);
  const at = (list: [number, number][], c: number) => list.filter((x) => x.includes(c)).map(([a, b]) => (a === c ? b : a));

  for (const a of r.atoms.values()) {
    if (a.el !== "C") continue;
    const c = a.id;
    const nuc = at(formed, c).filter((i) => el(r, i) !== "H"), lg = at(broken, c).filter((i) => el(r, i) !== "H");
    // 同一个碳上一步完成取代
    if (radical && nuc.length && lg.length && !unsat(r, c)) add("error", "rad-sub", "自由基不在饱和碳上直接取代", "自由基夺的是碳上的氢，或者加到双键上，不会把碳上的基团顶下来。", [c, nuc[0], lg[0]]);
    else if (nuc.length && lg.length && !(el(r, lg[0]) === "C" && el(r, nuc[0]) === "C")) {
      const stays = neighbors(r, c).filter((n) => n.order > 1 && orderOf(p, bkey(c, n.id)) > 1);
      if (stays.length) {
        if (carbonyl(r, c)) add("error", "acyl-sn2", "酰基碳不做一步取代", "羰基碳上的取代要先加成、得到四面体中间体，再消除离去基。", [c, nuc[0], lg[0]]);
        else add("error", "sp2-sn2", "sp² 碳不能直接 SN2", "苯环和双键碳的背面被环或 π 体系挡住。芳环取代要走加成–消除或苯炔，乙烯型卤代烃通常不反应。", [c, nuc[0], lg[0]]);
      } else {
        const carbons = heavy(r, c).filter((n) => n.id !== lg[0] && el(r, n.id) === "C");
        if (carbons.length >= 3) add("error", "tert-sn2", "叔碳不能 SN2", "三个取代基挡住背面。叔碳走 SN1，强碱下走 E2。", [c, nuc[0], lg[0]]);
        else if (carbons.some((n) => heavy(r, n.id).filter((m) => el(r, m.id) === "C").length >= 4)) add("warn", "neopentyl", "新戊基型位阻很大", "SN2 极慢，常伴随重排。", [c]);
        else if (carbons.length === 2 && el(r, nuc[0]) === "O" && r.atoms.get(nuc[0])!.charge < 0 && !carbonyl(r, nuc[0])) add("note", "sec-e2", "仲碳遇强碱有 E2 竞争", "氢氧根或烷氧根与仲卤代烃反应时，消除往往占优。", [c]);
      }
    }
    // 离去基
    for (const l of lg) {
      const el1 = el(r, l), q1 = p.atoms.get(l)!.charge;
      if (p.atoms.get(l)!.lp <= r.atoms.get(l)!.lp || q1 >= 0) continue;
      const collapse = neighbors(p, c).some((n) => n.order > orderOf(r, bkey(c, n.id)) && el(p, n.id) === "O" && r.atoms.get(n.id)!.charge < 0);
      const epoxide = inThreeRing(r, c, l);
      const good = el1 === "O" && heavy(r, l).some((n) => n.id !== c && (carbonyl(r, n.id) || ["S", "P"].includes(el(r, n.id)) || (el(r, n.id) === "N" && r.atoms.get(n.id)!.charge > 0)));
      if (el1 === "O" && !collapse && !epoxide && !good) add("error", "bad-lg", "OH⁻ / RO⁻ 离不去", "强碱是差的离去基。先质子化成水或醇，或者先做成磺酸酯再离去。", [c, l]);
      if (el1 === "N") add(collapse ? "warn" : "error", "bad-lg-n", "氨基负离子离不去", "NH₂⁻ / NR₂⁻ 的碱性太强，要先质子化。", [c, l]);
      if (el1 === "F" && !collapse && !unsat(r, c)) add("warn", "bad-lg-f", "C–F 键很难异裂", "氟是卤素里最差的离去基。", [c, l]);
      if (el1 === "C" && !stabilisesAnion(r, l) && !conjugated(p, l) && !neighbors(p, l).some((n) => n.order === 3)) add("error", "bad-lg-c", "碳负离子离不去", "没有吸电子基稳定的碳负离子不能做离去基。", [c, l]);
    }
    // 新生成的碳正离子
    const a1 = p.atoms.get(c)!;
    if (a1.rad > a.rad && neighbors(p, c).some((n) => n.order > 1) && unsat(r, c) && at(broken, c).length) add("warn", "vinyl-radical", "乙烯型 / 芳基自由基不易生成", "sp² 碳上的 C–H 键很强，一般不会被夺氢。", [c]);
    if (radical && nuc.length && !lg.length && unsat(r, c)) {
      const other = neighbors(r, c).find((n) => n.order === 2 && el(r, n.id) === "C" && p.atoms.get(n.id)!.rad > r.atoms.get(n.id)!.rad);
      if (other && cationRank(r, c) > cationRank(r, other.id)) add("error", "rad-orient", "自由基加错了位置", "自由基加到取代基少的碳上，让单电子留在更稳定的碳上，这也是反马氏的原因。", [c, other.id]);
    }
    if (a1.charge > 0 && a.charge <= 0) {
      const rank = cationRank(p, c);
      if (lg.length && unsat(r, c) && unsat(p, c)) add("error", "vinyl-cation", "乙烯型 / 芳基正离子很不稳定", "sp² 碳上的离去基不会这样直接离去。", [c]);
      else if (rank <= 1) add("error", "primary-cation", "伯碳正离子不会这样生成", "没有共轭或杂原子稳定的伯碳正离子能量太高，要么协同离去，要么换一条路。", [c]);
      else if (rank === 2) add("note", "sec-cation", "仲碳正离子，留意重排", "如果邻位能迁移成更稳定的正离子，通常会重排。", [c]);
    }
  }
  for (const [x, y] of formed) {
    const h = el(r, x) === "H" ? x : el(r, y) === "H" ? y : 0;
    if (!h) continue;
    const c = h === x ? y : x;
    const donor = at(broken, h)[0];
    // 加质子的位置
    if (el(r, c) === "C") {
      const other = neighbors(r, c).find((n) => n.order === 2 && el(r, n.id) === "C" && p.atoms.get(n.id)!.charge > r.atoms.get(n.id)!.charge);
      if (other && cationRank(r, c) > cationRank(r, other.id)) add("error", "markovnikov", "违反马氏规则", "质子应当加到含氢较多的碳上，让正电荷落在更稳定的位置。", [c, other.id]);
    }
    // 质子转移方向（E2 一类协同离去的步骤不按 pKa 判）
    if (!donor || radical) continue;
    const concerted = broken.some(([m, n]) => m !== h && n !== h && neighbors(r, donor).some((k) => k.id === m || k.id === n));
    const pi = el(r, c) === "C" && unsat(r, c) && r.atoms.get(c)!.charge === 0;
    const quenchesCation = el(r, donor) === "C" && [...r.atoms.values()].some((a) => a.el === "C" && a.charge > 0 && fragOf(a.id) === fragOf(donor) && (p.atoms.get(a.id)?.charge ?? 0) <= 0);
    if (concerted || pi || quenchesCation) continue;
    const d = pKa(r, donor), b = pKa(p, c);
    if (!d || !b) continue;
    const up = d.v - b.v;
    if (up > 12) add("error", "pka", "质子转移方向不对", `给质子的是${d.name}（pKa 约 ${d.v}），生成的是${b.name}（约 ${b.v}），平衡几乎全在左边。`, [donor, h, c]);
    else if (up > 8) add("warn", "pka-uphill", "质子转移明显不利", `${d.name}（pKa 约 ${d.v}）→ ${b.name}（约 ${b.v}）。`, [donor, h, c]);
  }
  const parts = new Set<number>();
  for (const a of arrows) for (const s of [a.from, a.to]) for (const i of siteAtoms(s)) parts.add(fragOf(i));
  if (parts.size > 2) add("warn", "termolecular", "三个分子同时参与一步", "三分子同时碰撞很少见，通常应拆成两步。", []);
  if (arrows.length > (radical ? 6 : 4)) add("warn", "too-many", `一步里有 ${arrows.length} 个箭头`, "可能把几步合并了，建议拆开。", []);
  return out;
}

/** 条件里写明的酸化后处理：H₃O⁺、稀酸、酸化、后处理、workup 等。 */
const WORKUP = /H3O\+|稀(?:盐|硫|硝)?酸|酸化|后处理|work-?up|aq\.?\s*(?:HCl|H2SO4)|(?:HCl|H2SO4)\s*\(?aq|NH4Cl/iu;
function isAcidWorkup(conditions: string | undefined) {
  const text = (conditions ?? "").replace(/[₀-₉]/gu, (d) => String(d.charCodeAt(0) - 0x2080)).replace(/⁺/gu, "+").replace(/\s+/gu, " ").trim();
  return WORKUP.test(text);
}

/**
 * 末尾的酸化后处理从哪一步开始：某步条件写明后处理，且它之后的步骤条件要么空着、要么也是后处理。
 * 第一步就“后处理”不算（前面没有碱性阶段可言）。
 */
function workupStart(conditions: string[]) {
  for (let k = 1; k < conditions.length; k += 1) {
    if (!isAcidWorkup(conditions[k])) continue;
    if (conditions.slice(k + 1).every((c) => !c.trim() || isAcidWorkup(c))) return k;
  }
  return conditions.length;
}

/**
 * 整条机理的介质是否自相矛盾。
 * 碱性条件下的各步之后单独加一步酸化后处理（条件写 H₃O⁺ / 稀酸 / 后处理）是常规写法，不算矛盾；
 * 但后处理那一步里不能留着游离的强碱氧负离子（被质子化掉的那个除外），碱性阶段里也不能出现质子化的氧。
 */
export function mediumRules(steps: { r: Graph; p: Graph; at?: number }[], conditions: string[] = []): Finding[] {
  const scan = (g: Graph) => {
    const acid: number[] = [], base: number[] = [];
    for (const a of g.atoms.values()) {
      if (a.el !== "O") continue;
      if (a.charge > 0 && hCount(g, a.id) && !neighbors(g, a.id).some((n) => el(g, n.id) === "N")) acid.push(a.id);
      const ns = heavy(g, a.id);
      const soft = ns.some((n) => carbonyl(g, n.id) || ["S", "P", "N"].includes(el(g, n.id)) || neighbors(g, n.id).some((m) => m.order === 2));
      const tetra = ns.some((n) => heavy(g, n.id).filter((m) => ["O", "N"].includes(el(g, m.id))).length >= 2);
      if (a.charge < 0 && !soft && !tetra) base.push(a.id);
    }
    return { acid, base };
  };
  const start = workupStart(conditions);
  const acid: string[] = [], base: string[] = [], atoms: number[] = [];
  const workupAcid: string[] = [], leftover: { name: string; id: number }[] = [];
  for (const { r, p, at } of steps) {
    const [sr, sp] = [scan(r), scan(p)];
    if ((at ?? 0) < start) {
      for (const [g, s] of [[r, sr], [p, sp]] as const) {
        acid.push(...s.acid.map((i) => atomName(g, i)));
        base.push(...s.base.map((i) => atomName(g, i))); atoms.push(...s.base);
      }
      continue;
    }
    // 后处理阶段：反应物里的氧负离子被质子化是“淬灭”；加酸之后又生成的、或到最后还留着的，就是酸碱并存
    workupAcid.push(...sr.acid.map((i) => atomName(r, i)), ...sp.acid.map((i) => atomName(p, i)));
    const last = at === conditions.length - 1;
    for (const i of sp.base) if (last || !sr.base.includes(i)) leftover.push({ name: atomName(p, i), id: i });
  }
  if (acid.length && base.length) return [{ level: "error", code: "medium", title: "酸性物种和强碱同时出现", detail: `同一条机理里既有 ${acid[0]} 又有游离的 ${base[0]}。酸性条件下应写成水或醇，碱性条件下不会有质子化的氧。若最后是酸化后处理，请单独成一步，并在条件里写明 H₃O⁺ 或后处理。`, atoms }];
  if (workupAcid.length && leftover.length) return [{ level: "error", code: "medium", title: "酸性物种和强碱同时出现", detail: `酸化后处理（第 ${start + 1} 步起）里既有 ${workupAcid[0]} 又有游离的 ${leftover[0].name}。加酸之后氧负离子应当被质子化，不会再生成或留下。`, atoms: leftover.map((x) => x.id) }];
  return [];
}
