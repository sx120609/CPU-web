import type { Arrow, Check, Finding, Graph, MechanismInput, MechanismResult, Pt, Site, Species, StepResult } from "./types";
import { bkey, siteAtoms, siteKey } from "./types";
import { ParseError, parseSpecies, type RD, type RDMol } from "./parse";
import { applyArrows, conservation, describe, focusOf, neighbors, orderOf, orderSum, sameGraph, solve, stereoCheck, toGraph } from "./solve";
import { mediumRules, stepRules } from "./rules";
import { layoutStep, type StepLayout } from "./layout";
import { routeArrows } from "./route";
import type { Scene } from "./types";

export * from "./types";
export type { RD } from "./parse";
export { explainFailures } from "./explain";

const SUB = "₀₁₂₃₄₅₆₇₈₉";
export function formula(s: Species): string {
  const n: Record<string, number> = {}; let q = 0;
  for (const a of s.atoms) { n[a.el] = (n[a.el] ?? 0) + 1; if (a.h) n.H = (n.H ?? 0) + a.h; q += a.charge; }
  const hOnly = !n.C;
  const keys = hOnly ? ["H", ...Object.keys(n).filter((k) => k !== "H" && k !== "O").sort(), "O"] : ["C", "H", ...Object.keys(n).filter((k) => k !== "C" && k !== "H").sort()];
  return keys.filter((k) => n[k]).map((k) => k + (n[k] > 1 ? [...String(n[k])].map((d) => SUB[+d]).join("") : "")).join("") + (q > 0 ? "⁺" : q < 0 ? "⁻" : "");
}

/** 上一步产物与这一步反应物在共有的重原子上是否一致 */
function continuity(p: Graph, r: Graph): string | null {
  const shared = [...r.atoms.values()].filter((a) => a.el !== "H" && p.atoms.has(a.id));
  if (!shared.length) return "这一步和上一步没有共同的原子";
  const total = (g: Graph, id: number) => g.atoms.get(id)!.h + neighbors(g, id).filter((n) => g.atoms.get(n.id)!.el === "H").length;
  for (const a of shared) {
    const b = p.atoms.get(a.id)!;
    if (b.el !== a.el || b.charge !== a.charge) return `${a.el}:${a.id} 的电荷变了`;
    if (total(p, a.id) !== total(r, a.id)) return `${a.el}:${a.id} 上的氢数变了`;
  }
  const ids = new Set(shared.map((a) => a.id));
  for (const a of shared) for (const n of neighbors(r, a.id)) if (ids.has(n.id) && !p.bonds.has(bkey(a.id, n.id))) return `${a.el}:${a.id} 的连接变了`;
  return null;
}

interface Prepared { rs: Species[]; ps: Species[] }

function moleculeIdentities(rd: RD, species: Species[]): string[] {
  return species.flatMap(({ smi }) => {
    const mol = rd.get_mol(smi.replace(/:\d+\]/g, "]")) as (RDMol & { get_smiles(): string }) | null;
    if (!mol) throw new ParseError(`结构写法有误或价态不允许：${smi}`);
    try { return mol.get_smiles().split("."); } finally { mol.delete(); }
  });
}

function netBalance(r: Graph, p: Graph): { atoms: boolean; charge: boolean } {
  const counts = new Map<string, number>();
  let charge = 0;
  for (const [graph, sign] of [[r, 1], [p, -1]] as const) {
    for (const a of graph.atoms.values()) {
      counts.set(a.el, (counts.get(a.el) ?? 0) + sign);
      counts.set("H", (counts.get("H") ?? 0) + sign * a.h);
      charge += sign * a.charge;
    }
  }
  return { atoms: [...counts.values()].every((n) => n === 0), charge: charge === 0 };
}

function layoutNetStep({ rs, ps }: Prepared, r: Graph, p: Graph, prevPos: Map<number, Pt> | null) {
  if (ps.every((s) => s.atoms.some((a) => r.atoms.has(a.id)))) {
    return layoutStep(rs, ps, r, p, [], prevPos);
  }
  // Products with no shared map cannot be aligned to the reactant graph.
  const reactants = layoutStep(rs, rs, r, r, [], prevPos);
  const products = layoutStep(ps, ps, p, p, [], reactants.afterPos);
  return { ...products, before: reactants.before };
}

function topologyScene(species: Species[], graph: Graph, touched: Set<number>): Scene {
  const hiddenHosts = new Map<number, number>();
  const atoms = species.flatMap((s, frag) => s.atoms.map(({ id }) => {
    const atom = graph.atoms.get(id)!;
    const host = atom.el === "H" && !touched.has(id) ? neighbors(graph, id)[0] : undefined;
    const hidden = !!host && graph.atoms.get(host.id)!.el !== "H";
    if (hidden) hiddenHosts.set(id, host.id);
    return { ...atom, x: 0, y: 0, frag, hidden };
  }));
  const byId = new Map(atoms.map(atom => [atom.id, atom]));
  for (const host of hiddenHosts.values()) byId.get(host)!.h += 1;
  const bonds = [...graph.bonds.values()].filter(({ a, b }) => !hiddenHosts.has(a) && !hiddenHosts.has(b))
    .map(({ a, b, order, wedge }) => ({ a, b, order, wedge }));
  return { atoms, bonds };
}

function stepTopology({ rs, ps }: Prepared, r: Graph, p: Graph, arrows: Arrow[]) {
  const touched = new Set(arrows.flatMap(({ from, to }) => [...siteAtoms(from), ...siteAtoms(to)]));
  const heavyCount = (s: Species) => s.atoms.filter(atom => atom.el !== "H").length;
  const main = ps.reduce((best, s) => heavyCount(s) > heavyCount(best) ? s : best);
  return { before: topologyScene(rs, r, touched), after: topologyScene(ps, p, touched), main: main.atoms.map(atom => atom.id) };
}

function roles(r: Graph, p: Graph, arrows: Arrow[]): Record<number, string> {
  const out: Record<number, string> = {};
  for (const a of arrows) {
    const isNew = a.to.kind === "bond" && !r.bonds.has(bkey(a.to.a, a.to.b));
    if (isNew) {
      if (r.atoms.get(a.focus)!.el === "H") { out[a.focus] = "被转移的质子"; for (const i of siteAtoms(a.from)) if (siteAtoms(a.to).includes(i)) out[i] ??= "碱（夺质子的一方）"; }
      else { out[a.focus] ??= "亲电位点（电子去的地方）"; for (const i of siteAtoms(a.from)) if (siteAtoms(a.to).includes(i)) out[i] ??= "亲核位点（给电子的一方）"; }
    }
    if (a.to.kind === "rad") out[a.to.atom] ??= "得到单电子";
    if (a.from.kind === "rad") out[a.from.atom] = "自由基（带单电子）";
    if (a.to.kind === "lp" && a.from.kind === "bond") out[a.to.atom] ??= p.bonds.has(bkey(a.from.a, a.from.b)) ? "收下 π 电子" : "离去基（带走成键电子）";
  }
  return out;
}

/** verifyOnly：只推箭头和核对，不排版（服务端用）；strictRules=false 时经验规则仅作 warn，不触发硬拦截重试。 */
export function runMechanism(rd: RD, input: MechanismInput, opts: { verifyOnly?: boolean; strictRules?: boolean; drawUnverified?: boolean; skipLayout?: boolean } = {}): MechanismResult {
  const now = () => performance.now();
  const t0 = now(); const timing = { parse: 0, solve: 0, layout: 0, route: 0, total: 0 };
  const steps: StepResult[] = []; const findings: Finding[] = []; const graphs: { r: Graph; p: Graph; at: number }[] = [];
  let prevPos: Map<number, Pt> | null = null, prevP: Graph | null = null;
  let prevProducts: Species[] = [], prevWasNet = false, nextUnmappedId = -1;
  const resetContinuity = () => { prevPos = null; prevP = null; prevProducts = []; prevWasNet = false; };
  const inputs = input.steps ?? [];
  if (!inputs.length) findings.push({ level: "error", code: "empty", title: "没有步骤", detail: "至少要有一步。", atoms: [] });
  for (const [at, st] of inputs.entries()) {
    const isNet = st.step_kind === "net";
    const res: StepResult = { title: st.title, why: st.why ?? "", conditions: st.conditions ?? "", ...(isNet ? { step_kind: "net" } : {}), ok: false, arrows: [], curves: [], before: null, after: null, main: [], checks: [], findings: [], roles: {}, byproducts: [] };
    steps.push(res);
    let t = now();
    let pre: Prepared;
    try {
      const parse = (smi: string) => {
        if (isNet && !smi.trim()) throw new ParseError("反应物或产物的 SMILES 是空的");
        const unmapped = isNet && !/:\d+\]/.test(smi);
        const species = parseSpecies(rd, smi, unmapped, st);
        if (isNet && !species.atoms.length) throw new ParseError(`SMILES 没有原子：${smi}`);
        if (!unmapped) return species;
        const ids = new Map(species.atoms.map((a) => [a.id, nextUnmappedId--]));
        return {
          ...species,
          atoms: species.atoms.map((a) => ({ ...a, id: ids.get(a.id)! })),
          bonds: species.bonds.map((b) => ({ ...b, a: ids.get(b.a)!, b: ids.get(b.b)! })),
          cip: Object.fromEntries(Object.entries(species.cip).map(([id, value]) => [ids.get(Number(id))!, value])),
        };
      };
      pre = { rs: st.reactants.map(parse), ps: st.products.map(parse) };
      const dup = (xs: Species[]) => { const seen = new Set<number>(); for (const s of xs) for (const a of s.atoms) { if (seen.has(a.id)) return a; seen.add(a.id); } return null; };
      const d = dup(pre.rs) ?? dup(pre.ps);
      if (d) throw new ParseError(`同一侧有两个原子都用了编号 ${d.id}`);
      if (pre.rs.length > 6 || pre.ps.length > 6) throw new ParseError("一步里分子太多");
      if (!pre.rs.length || !pre.ps.length) throw new ParseError("反应物或产物是空的");
    } catch (e) {
      res.checks.push({ key: "parse", title: "结构", ok: false, detail: e instanceof Error ? e.message : String(e) });
      resetContinuity();
      continue;
    }
    timing.parse += now() - t;
    t = now();
    const r0 = toGraph(pre.rs), p0 = toGraph(pre.ps);
    const drawStructurePreview = () => {
      if (opts.verifyOnly || !opts.drawUnverified) return;
      const layout = opts.skipLayout ? stepTopology(pre, r0, p0, []) : layoutNetStep(pre, r0, p0, null);
      res.before = layout.before; res.after = layout.after; res.main = layout.main;
    };
    if (isNet) {
      const noChange = JSON.stringify(moleculeIdentities(rd, pre.rs).sort()) === JSON.stringify(moleculeIdentities(rd, pre.ps).sort());
      const balance = netBalance(r0, p0);
      const balanced = balance.atoms && balance.charge;
      const documented = Boolean(st.conditions?.trim());
      res.checks.push({ key: "flow", title: "净转化", ok: !noChange, detail: noChange ? "净步骤的反应物和产物完全相同" : "按净反应绘制" });
      const detail = balanced ? "原子与电荷守恒" : documented ? "已注明省略物种的反应条件"
        : "净步骤若省略小分子或氧化剂，必须在 conditions 中写明条件（如 -H₂O、[O]、H⁺）";
      res.checks.push({ key: "net-balance", title: "原子与电荷守恒", ok: balanced || documented, detail });
      if (noChange || (!balanced && !documented)) { drawStructurePreview(); resetContinuity(); timing.solve += now() - t; continue; }
    } else {
      const cons = conservation(r0, p0);
      res.checks.push(...cons.checks);
      if (!cons.ok) { drawStructurePreview(); resetContinuity(); timing.solve += now() - t; continue; }
    }
    const before = prevP;
    const carried = (s: Species): number | null => {
      if (!before || s.kekule.length < 2) return null;
      const i = s.kekule.findIndex((f) => s.bonds.every((b, k) => !b.arom || orderOf(before, bkey(b.a, b.b)) === f[k]));
      return i < 0 ? null : i;
    };
    const sol = isNet ? { r: r0, p: p0, arrows: [] } : solve(pre.rs, pre.ps, carried);
    if (!sol) { res.checks.push({ key: "flow", title: "电子流", ok: false, detail: "找不到一组首尾相接的箭头，多半是跨了不相邻的原子，或者把几步合在了一起" }); drawStructurePreview(); resetContinuity(); continue; }
    if (!isNet) {
      if (!sol.arrows.length) { res.checks.push({ key: "flow", title: "电子流", ok: false, detail: "前后结构一样，没有电子移动" }); drawStructurePreview(); resetContinuity(); continue; }
      const mismatch = sameGraph(applyArrows(sol.r, sol.arrows), sol.p);
      res.checks.push({ key: "flow", title: "电子流", ok: !mismatch, detail: mismatch ?? `${sol.arrows.length} 个箭头施加到反应物上，正好得到产物` });
      const stereo = stereoCheck(rd, pre.rs, pre.ps, sol.r, sol.p);
      if (stereo) res.checks.push(stereo);
      res.findings = stepRules(sol.r, sol.p, sol.arrows, (id) => pre.rs.findIndex((s) => s.atoms.some((a) => a.id === id)));
      res.roles = roles(sol.r, sol.p, sol.arrows);
      graphs.push({ r: sol.r, p: sol.p, at });
    }
    if (before) {
      let c: string | null;
      if (prevWasNet || isNet) {
        const shared = [...sol.r.atoms.values()].some((a) => a.el !== "H" && before.atoms.get(a.id)?.el === a.el);
        let linked = shared;
        if (!linked) {
          const current = new Set(moleculeIdentities(rd, pre.rs));
          const unused = prevProducts.filter((s) => !moleculeIdentities(rd, [s]).some((smi) => current.has(smi)));
          linked = unused.length < prevProducts.length;
          const previous = steps[at - 1];
          if (linked && previous.after) previous.byproducts = unused.map(formula);
        }
        c = linked ? null : "这一步的反应物与上一步的产物没有共同的重原子编号或相同的分子";
      } else {
        c = continuity(before, sol.r);
      }
      res.checks.push({ key: "link", title: "与上一步衔接", ok: !c, detail: c ?? "接着上一步的产物" });
    }
    res.arrows = sol.arrows;
    res.ok = res.checks.every((c) => c.ok);
    prevP = sol.p; prevProducts = pre.ps; prevWasNet = isNet;
    timing.solve += now() - t;
    if (opts.verifyOnly) continue;
    if (opts.skipLayout) {
      Object.assign(res, stepTopology(pre, sol.r, sol.p, sol.arrows));
    } else {
      t = now();
      const lay: StepLayout = isNet ? layoutNetStep(pre, sol.r, sol.p, prevPos) : layoutStep(pre.rs, pre.ps, sol.r, sol.p, sol.arrows, prevPos);
      timing.layout += now() - t;
      t = now();
      if (!isNet) res.curves = routeArrows(lay.before, sol.arrows);
      timing.route += now() - t;
      res.before = lay.before; res.after = lay.after; res.main = lay.main;
      prevPos = lay.afterPos;
    }
    // 下一步还要用到的不算副产物；最后一步以最大的产物为主产物
    const nextIds = new Set((inputs[at + 1]?.reactants ?? []).flatMap((x) => [...String(x).matchAll(/:(\d+)\]/g)].map((m) => Number(m[1]))));
    const stays = (s: Species) => (nextIds.size ? s.atoms.some((a) => a.el !== "H" && nextIds.has(a.id)) : res.main.includes(s.atoms[0].id));
    res.byproducts = pre.ps.filter((s) => !stays(s)).map(formula);
  }
  findings.push(...mediumRules(graphs, inputs.map((s) => s.conditions ?? "")));
  if (opts.strictRules === false) {
    findings.length = 0;
    for (const s of steps) s.findings = [];
  }
  const bad = steps.some((s) => !s.ok) || [...findings, ...steps.flatMap((s) => s.findings)].some((f) => f.level === "error");
  const doubt = [...findings, ...steps.flatMap((s) => s.findings)].some((f) => f.level === "warn");
  timing.total = now() - t0;
  return { id: input.id, title: input.title, subtitle: input.subtitle ?? "", steps, findings, verdict: bad || !steps.length ? "reject" : doubt ? "doubt" : "pass", timing };
}

export interface GradeItem { ok: boolean; text: string }
export interface GradeResult { score: "full" | "part" | "none"; items: GradeItem[]; missing: string[]; result: Check[]; hit: number; total: number }
/** 批改学生在一步上画的箭头：逐个判断，再看整体施加后的结果。 */
export function gradeStep(rd: RD, input: MechanismInput, index: number, drawn: { from: Site; to: Site; e?: 1 | 2 }[]): GradeResult {
  const st = input.steps[index];
  const rs = st.reactants.map((s) => parseSpecies(rd, s, false, st)), ps = st.products.map((s) => parseSpecies(rd, s, false, st));
  // 与播放时同一套 Kekulé 写法：重跑前面各步
  let prev: Graph | null = null; let sol = null as ReturnType<typeof solve>;
  for (let i = 0; i <= index; i++) {
    const s = input.steps[i]; const b: Graph | null = prev;
    const a = i === index ? rs : s.reactants.map((x) => parseSpecies(rd, x, false, s)), c = i === index ? ps : s.products.map((x) => parseSpecies(rd, x, false, s));
    sol = solve(a, c, (sp) => { if (!b || sp.kekule.length < 2) return null; const k = sp.kekule.findIndex((f) => sp.bonds.every((bb, j) => !bb.arom || orderOf(b, bkey(bb.a, bb.b)) === f[j])); return k < 0 ? null : k; });
    prev = sol?.p ?? null;
  }
  if (!sol) throw new Error("这一步没有标准答案");
  const r = sol.r;
  const key = (a: { from: Site; to: Site; e?: 1 | 2 }) => `${siteKey(a.from)}>${siteKey(a.to)}${a.e === 1 ? "'" : ""}`;
  for (const d of drawn) for (const i of [...siteAtoms(d.from), ...siteAtoms(d.to)]) if (!r.atoms.has(i)) throw new Error("没有这个原子");
  const want = new Map(sol.arrows.map((a) => [key(a), a]));
  const got = new Set<string>(); const items: GradeItem[] = [];
  for (const d of drawn) {
    const k = key(d);
    const name = describe(r, d.from, d.to, focusOf(r, d.from, d.to));
    if (got.has(k)) { items.push({ ok: false, text: `${name}：重复画了` }); continue; }
    got.add(k);
    if (want.has(k)) { items.push({ ok: true, text: name }); continue; }
    const other = key({ ...d, e: d.e === 1 ? 2 : 1 });
    if (want.has(other)) { items.push({ ok: false, text: d.e === 1 ? "这里移动的是一对电子，要用普通弯箭头" : "这里只移动一个电子，要用鱼钩箭头" }); continue; }
    const rev = [...want.keys()].find((w) => w.replace("'", "") === `${siteKey(d.to)}>${siteKey(d.from)}`);
    if (rev) { items.push({ ok: false, text: "方向反了。箭头从电子多的地方出发，指向缺电子的地方" }); continue; }
    if (d.from.kind === "lp" && r.atoms.get(d.from.atom)!.lp < 1) { items.push({ ok: false, text: `${r.atoms.get(d.from.atom)!.el} 上没有孤对电子，不能从这里出发` }); continue; }
    if (d.from.kind === "lp" && r.atoms.get(d.from.atom)!.charge > 0) { items.push({ ok: false, text: "带正电的原子缺电子，不能作为箭头的起点" }); continue; }
    const g = applyArrows(r, [...sol.arrows.filter((a) => got.has(key(a))), d]);
    const over = [...g.atoms.values()].find((a) => { const n = 2 * (orderSum(g, a.id) + a.h + a.lp) + a.rad; return n > (a.el === "H" ? 2 : ["C", "N", "O", "F", "B"].includes(a.el) ? 8 : 12); });
    const sameFrom = [...want.values()].find((w) => siteKey(w.from) === siteKey(d.from));
    const sameTo = [...want.values()].find((w) => siteKey(w.to) === siteKey(d.to));
    if (sameFrom) items.push({ ok: false, text: `起点对了，终点不对。${over ? `这样会让 ${over.el} 超出八隅体` : "想想这对电子该补给谁"}` });
    else if (sameTo) items.push({ ok: false, text: "终点对了，起点不对。看看哪里有现成的电子" });
    else items.push({ ok: false, text: over ? `这个箭头会让 ${over.el} 周围超过 ${over.el === "H" ? 2 : 8} 个电子` : "这一步里不需要这个箭头" });
  }
  const hit = [...got].filter((k) => want.has(k)).length;
  const missing = [...want].filter(([k]) => !got.has(k)).map(([, a]) => a.text);
  const wrong = items.some((i) => !i.ok);
  const g = applyArrows(r, drawn.filter((d, i) => drawn.findIndex((x) => key(x) === key(d)) === i));
  const same = sameGraph(g, sol.p);
  return { score: !wrong && !missing.length ? "full" : hit ? "part" : "none", items, missing, result: [{ key: "flow", title: "施加你的箭头", ok: !same, detail: same ?? "正好得到这一步的产物" }], hit, total: want.size };
}

/** 画一个不带编号的结构式，用在讲解文字里 */
export function depict(rd: RD, smi: string): { scene: Scene; formula: string } {
  const s = parseSpecies(rd, smi, true);
  const g = toGraph([s]);
  // 按连通性分片段，单独的离子也能标出碳
  const frag = new Map<number, number>(); let n = 0;
  for (const a of s.atoms) { if (frag.has(a.id)) continue; const q = [a.id]; while (q.length) { const i = q.pop()!; if (frag.has(i)) continue; frag.set(i, n); for (const k of neighbors(g, i)) q.push(k.id); } n++; }
  return { scene: { atoms: s.atoms.map((a) => ({ id: a.id, el: a.el, charge: a.charge, h: a.h, lp: a.lp, rad: a.rad, x: a.x, y: a.y, frag: frag.get(a.id)!, hidden: false })), bonds: s.bonds.map((b) => ({ a: b.a, b: b.b, order: b.order, wedge: b.wedge })) }, formula: formula(s) };
}
