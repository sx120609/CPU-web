import type { Arrow, Check, Finding, Graph, MechanismInput, MechanismResult, Pt, Site, Species, StepResult } from "./types";
import { bkey, siteAtoms, siteKey } from "./types";
import { ParseError, parseSpecies, type RD } from "./parse";
import { applyArrows, conservation, describe, focusOf, neighbors, orderOf, orderSum, sameGraph, solve, stereoCheck, toGraph } from "./solve";
import { mediumRules, stepRules } from "./rules";
import { layoutStep } from "./layout";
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

/** verifyOnly：只推箭头和核对，不排版（服务端用） */
export function runMechanism(rd: RD, input: MechanismInput, opts: { verifyOnly?: boolean } = {}): MechanismResult {
  const now = () => performance.now();
  const t0 = now(); const timing = { parse: 0, solve: 0, layout: 0, route: 0, total: 0 };
  const steps: StepResult[] = []; const findings: Finding[] = []; const graphs: { r: Graph; p: Graph }[] = [];
  let prevPos: Map<number, Pt> | null = null, prevP: Graph | null = null;
  const inputs = input.steps ?? [];
  if (!inputs.length) findings.push({ level: "error", code: "empty", title: "没有步骤", detail: "至少要有一步。", atoms: [] });
  for (const [at, st] of inputs.entries()) {
    const res: StepResult = { title: st.title, why: st.why ?? "", conditions: st.conditions ?? "", ok: false, arrows: [], curves: [], before: null, after: null, main: [], checks: [], findings: [], roles: {}, byproducts: [] };
    steps.push(res);
    const fail = (title: string, detail: string) => { res.checks.push({ key: "parse", title, ok: false, detail }); prevPos = null; prevP = null; };
    let t = now();
    let pre: Prepared;
    try {
      pre = { rs: st.reactants.map((s) => parseSpecies(rd, s)), ps: st.products.map((s) => parseSpecies(rd, s)) };
      const dup = (xs: Species[]) => { const seen = new Set<number>(); for (const s of xs) for (const a of s.atoms) { if (seen.has(a.id)) return a; seen.add(a.id); } return null; };
      const d = dup(pre.rs) ?? dup(pre.ps);
      if (d) throw new ParseError(`同一侧有两个原子都用了编号 ${d.id}`);
      if (pre.rs.length > 6 || pre.ps.length > 6) throw new ParseError("一步里分子太多");
      if (!pre.rs.length || !pre.ps.length) throw new ParseError("反应物或产物是空的");
    } catch (e) { fail("结构", e instanceof Error ? e.message : String(e)); continue; }
    timing.parse += now() - t;
    t = now();
    let r0 = toGraph(pre.rs), p0 = toGraph(pre.ps);
    const cons = conservation(r0, p0);
    res.checks.push(...cons.checks);
    if (!cons.ok) { prevPos = null; prevP = null; timing.solve += now() - t; continue; }
    const before = prevP;
    const carried = (s: Species): number | null => {
      if (!before || s.kekule.length < 2) return null;
      const i = s.kekule.findIndex((f) => s.bonds.every((b, k) => !b.arom || orderOf(before, bkey(b.a, b.b)) === f[k]));
      return i < 0 ? null : i;
    };
    const sol = solve(pre.rs, pre.ps, carried);
    if (!sol) { res.checks.push({ key: "flow", title: "电子流", ok: false, detail: "找不到一组首尾相接的箭头，多半是跨了不相邻的原子，或者把几步合在了一起" }); prevPos = null; prevP = null; continue; }
    if (!sol.arrows.length) { res.checks.push({ key: "flow", title: "电子流", ok: false, detail: "前后结构一样，没有电子移动" }); continue; }
    r0 = sol.r; p0 = sol.p;
    const mismatch = sameGraph(applyArrows(sol.r, sol.arrows), sol.p);
    res.checks.push({ key: "flow", title: "电子流", ok: !mismatch, detail: mismatch ?? `${sol.arrows.length} 个箭头施加到反应物上，正好得到产物` });
    const stereo = stereoCheck(pre.rs, pre.ps, sol.r, sol.p);
    if (stereo) res.checks.push(stereo);
    if (before) { const c = continuity(before, sol.r); res.checks.push({ key: "link", title: "与上一步衔接", ok: !c, detail: c ?? "接着上一步的产物" }); }
    res.arrows = sol.arrows;
    res.findings = stepRules(sol.r, sol.p, sol.arrows, (id) => pre.rs.findIndex((s) => s.atoms.some((a) => a.id === id)));
    res.roles = roles(sol.r, sol.p, sol.arrows);
    timing.solve += now() - t;
    if (opts.verifyOnly) { res.ok = res.checks.every((c) => c.ok); graphs.push({ r: sol.r, p: sol.p }); prevP = sol.p; continue; }
    t = now();
    const lay = layoutStep(pre.rs, pre.ps, sol.r, sol.p, sol.arrows, prevPos);
    timing.layout += now() - t;
    t = now();
    res.curves = routeArrows(lay.before, sol.arrows);
    timing.route += now() - t;
    res.before = lay.before; res.after = lay.after; res.main = lay.main;
    // 下一步还要用到的不算副产物；最后一步以最大的产物为主产物
    const nextIds = new Set((inputs[at + 1]?.reactants ?? []).flatMap((x) => [...String(x).matchAll(/:(\d+)\]/g)].map((m) => Number(m[1]))));
    const stays = (s: Species) => (nextIds.size ? s.atoms.some((a) => a.el !== "H" && nextIds.has(a.id)) : lay.main.includes(s.atoms[0].id));
    res.byproducts = pre.ps.filter((s) => !stays(s)).map(formula);
    res.ok = res.checks.every((c) => c.ok);
    graphs.push({ r: sol.r, p: sol.p });
    prevPos = lay.afterPos; prevP = sol.p;
  }
  findings.push(...mediumRules(graphs));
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
  const rs = st.reactants.map((s) => parseSpecies(rd, s)), ps = st.products.map((s) => parseSpecies(rd, s));
  // 与播放时同一套 Kekulé 写法：重跑前面各步
  let prev: Graph | null = null; let sol = null as ReturnType<typeof solve>;
  for (let i = 0; i <= index; i++) {
    const s = input.steps[i]; const b: Graph | null = prev;
    const a = i === index ? rs : s.reactants.map((x) => parseSpecies(rd, x)), c = i === index ? ps : s.products.map((x) => parseSpecies(rd, x));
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
