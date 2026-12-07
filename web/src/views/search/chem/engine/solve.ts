// 从“带编号的反应前后结构”反推电子转移箭头，再把箭头施加回去核对。
import type { Arrow, Atom, Bond, Check, Graph, Site, Species } from "./types";
import { bkey, siteAtoms, siteKey } from "./types";
import { VALENCE, lonePairs, permutationParity, potentialStereoCenters, type ParsedSpecies, type RD } from "./parse";

export function toGraph(species: Species[], forms?: number[]): Graph {
  const atoms = new Map<number, Atom>(); const bonds = new Map<string, Bond>();
  species.forEach((s, k) => {
    const form = s.kekule[forms?.[k] ?? 0];
    for (const a of s.atoms) {
      atoms.set(a.id, { ...a });
    }
    s.bonds.forEach((b, i) => bonds.set(bkey(b.a, b.b), { ...b, order: form[i] }));
  });
  const g = { atoms, bonds };
  for (const a of atoms.values()) a.lp = lonePairs(a, orderSum(g, a.id));
  return g;
}
export function orderSum(g: Graph, id: number) {
  let s = 0;
  for (const b of g.bonds.values()) if (b.a === id || b.b === id) s += b.order;
  return s;
}
export function neighbors(g: Graph, id: number) {
  const r: { id: number; order: number; bond: Bond }[] = [];
  for (const b of g.bonds.values()) {
    if (b.a === id) r.push({ id: b.b, order: b.order, bond: b });
    else if (b.b === id) r.push({ id: b.a, order: b.order, bond: b });
  }
  return r;
}
export const orderOf = (g: Graph, k: string) => g.bonds.get(k)?.order ?? 0;

const SUB = "₀₁₂₃₄₅₆₇₈₉";
export function atomName(g: Graph, id: number): string {
  const a = g.atoms.get(id);
  if (!a) return `#${id}`;
  const hs = a.h + neighbors(g, id).filter((n) => g.atoms.get(n.id)!.el === "H" && a.el !== "H").length;
  const h = hs && a.el !== "C" && a.el !== "H" ? "H" + (hs > 1 ? SUB[hs] : "") : "";
  const q = a.charge > 0 ? "⁺" : a.charge < 0 ? "⁻" : "";
  const alone = !neighbors(g, id).some((n) => g.atoms.get(n.id)!.el !== "H");
  return (alone && ["O", "S", "F", "Cl", "Br", "I"].includes(a.el) ? h + a.el : a.el + h) + q;
}

export function conservation(r: Graph, p: Graph): { checks: Check[]; ok: boolean } {
  const checks: Check[] = [];
  const add = (key: string, title: string, ok: boolean, detail: string) => checks.push({ key, title, ok, detail });
  const lost = [...r.atoms.keys()].filter((i) => !p.atoms.has(i));
  const extra = [...p.atoms.keys()].filter((i) => !r.atoms.has(i));
  const swapped = [...r.atoms.values()].filter((a) => p.atoms.has(a.id) && p.atoms.get(a.id)!.el !== a.el);
  add("atoms", "原子守恒", !lost.length && !extra.length && !swapped.length,
    lost.length ? `右边少了 ${lost.map((i) => `${r.atoms.get(i)!.el}:${i}`).join("、")}`
      : extra.length ? `右边多了 ${extra.map((i) => `${p.atoms.get(i)!.el}:${i}`).join("、")}`
        : swapped.length ? `编号 ${swapped[0].id} 前后元素不同` : `${r.atoms.size} 个编号原子一一对应`);
  const hTot = (g: Graph) => [...g.atoms.values()].reduce((s, a) => s + a.h + (a.el === "H" ? 1 : 0), 0);
  const moved = [...r.atoms.values()].filter((a) => p.atoms.has(a.id) && p.atoms.get(a.id)!.h !== a.h);
  const hr = hTot(r), hp = hTot(p);
  add("h", "氢守恒", hr === hp && !moved.length,
    hr !== hp ? `左边 ${hr} 个氢，右边 ${hp} 个`
      : moved.length ? `${moved.map((a) => `${a.el}:${a.id}`).join("、")} 上的氢转移了，要把转移的氢单独编号` : `两边都是 ${hr} 个氢`);
  const q = (g: Graph) => [...g.atoms.values()].reduce((s, a) => s + a.charge, 0);
  const fmt = (n: number) => (n > 0 ? `+${n}` : `${n}`);
  add("charge", "电荷守恒", q(r) === q(p), q(r) === q(p) ? `两边净电荷都是 ${fmt(q(r))}` : `左边 ${fmt(q(r))}，右边 ${fmt(q(p))}`);
  const e = (g: Graph) => [...g.atoms.values()].reduce((s, a) => s + VALENCE[a.el] + a.h - a.charge, 0);
  add("electrons", "价电子守恒", e(r) === e(p), e(r) === e(p) ? `两边都是 ${e(r)} 个价电子` : `左边 ${e(r)}，右边 ${e(p)}`);
  const over: string[] = [];
  for (const g of [r, p]) for (const a of g.atoms.values()) {
    const n = 2 * (orderSum(g, a.id) + a.h + a.lp) + a.rad;
    const cap = a.el === "H" ? 2 : ["B", "C", "N", "O", "F"].includes(a.el) ? 8 : 12;
    if (n > cap) over.push(`${a.el}:${a.id} 周围有 ${n} 个电子`);
  }
  add("octet", "八隅体", !over.length, over.length ? over.join("；") : "没有原子超出");
  return { checks, ok: checks.every((c) => c.ok) };
}

function deltas(r: Graph, p: Graph) {
  const src: Site[] = [], snk: Site[] = [];
  for (const k of new Set([...r.bonds.keys(), ...p.bonds.keys()])) {
    const d = orderOf(p, k) - orderOf(r, k);
    const [a, b] = k.split("-").map(Number);
    for (let i = 0; i < Math.abs(d); i++) (d < 0 ? src : snk).push({ kind: "bond", a, b });
  }
  for (const a of r.atoms.values()) {
    const d = p.atoms.get(a.id)!.lp - a.lp;
    for (let i = 0; i < Math.abs(d); i++) (d < 0 ? src : snk).push({ kind: "lp", atom: a.id });
  }
  return { src, snk };
}
function local(s: Site, t: Site): boolean {
  if (s.kind !== "bond" && t.kind !== "bond") return false;
  const ta = siteAtoms(t);
  return siteAtoms(s).some((i) => ta.includes(i));
}
function matchings(src: Site[], snk: Site[]): number[][] {
  const out: number[][] = []; const used = new Array(snk.length).fill(false); const cur: number[] = [];
  const rec = (i: number) => {
    if (out.length > 60) return;
    if (i === src.length) { out.push([...cur]); return; }
    for (let j = 0; j < snk.length; j++) if (!used[j] && local(src[i], snk[j])) { used[j] = true; cur.push(j); rec(i + 1); cur.pop(); used[j] = false; }
  };
  if (src.length === snk.length) rec(0);
  return out;
}

export function focusOf(r: Graph, from: Site, to: Site): number {
  if (to.kind !== "bond") return to.atom;
  const own = siteAtoms(from);
  if (own.includes(to.a) && !own.includes(to.b)) return to.b;
  if (own.includes(to.b) && !own.includes(to.a)) return to.a;
  return to.b;
}

export function describe(r: Graph, from: Site, to: Site, focus: number): string {
  const n = (i: number) => atomName(r, i);
  const label = (a: number, b: number) => {
    const o = orderOf(r, bkey(a, b));
    const ea = r.atoms.get(a)!.el, eb = r.atoms.get(b)!.el;
    const [x, y] = ea === "H" || (ea !== "C" && eb === "C") ? [eb, ea] : [ea, eb];
    return `${x}${o === 2 ? "=" : o === 3 ? "≡" : "–"}${y}`;
  };
  const isNew = to.kind === "bond" && !orderOf(r, bkey(to.a, to.b));
  if (from.kind === "rad") return isNew ? `${r.atoms.get(from.atom)!.el} 的单电子与 ${r.atoms.get(focus)!.el} 那边的一个电子配对` : `${r.atoms.get(from.atom)!.el} 的单电子参与形成${to.kind === "bond" ? " " + label(to.a, to.b) : ""} 之间的 π 键`;
  if (to.kind === "rad") return `${label((from as { a: number }).a, (from as { b: number }).b)} 的一个电子留在 ${r.atoms.get(to.atom)!.el} 上`;
  if (from.kind === "lp") {
    if (isNew) return r.atoms.get(focus)!.el === "H" ? `${n(from.atom)} 用孤对电子夺取质子` : `${n(from.atom)} 用孤对电子进攻 ${n(focus)}`;
    return `${n(from.atom)} 的孤对电子压下来，${to.kind === "bond" ? label(to.a, to.b) : ""} 之间多出一根键`;
  }
  const o = orderOf(r, bkey(from.a, from.b));
  const bond = `${label(from.a, from.b)} ${o > 1 ? "的 π 电子" : "键的电子"}`;
  if (to.kind === "lp") return `${bond}移到 ${r.atoms.get(to.atom)!.el} 上${o === 1 ? "，这根键断开" : ""}`;
  if (isNew) {
    if (o === 1) return `${bond}带着基团迁移，与 ${n(focus)} 成键`;
    return r.atoms.get(focus)!.el === "H" ? `${bond}夺取质子` : `${bond}进攻 ${n(focus)}`;
  }
  return `${bond}移过来，${label(to.a, to.b)} 之间多出一根键`;
}

/** 箭头的先后：从孤对电子出发的在前，之后顺着电子流。 */
function orderArrows(a: Arrow[]): Arrow[] {
  const rest = [...a]; const out: Arrow[] = [];
  while (rest.length) {
    const prev = out[out.length - 1];
    let i = -1;
    if (prev) i = rest.findIndex((x) => { const f = siteAtoms(x.from); return f.includes(prev.focus) || siteAtoms(prev.to).some((k) => f.includes(k)); });
    if (i < 0) i = rest.findIndex((x) => x.from.kind !== "bond");
    if (i < 0) i = rest.findIndex((x) => !rest.some((y) => y !== x && siteAtoms(x.from).includes(y.focus)));
    out.push(rest.splice(Math.max(i, 0), 1)[0]);
  }
  return out;
}

/** 自由基步骤：按单个电子配对。每根断开的键两个电子分给两端，每根新键从两边各得一个。 */
function solveRadical(r: Graph, p: Graph): Arrow[] | null {
  interface E { site: Site; end: number; unit: number }
  const src: E[] = [], snk: E[] = []; let unit = 0;
  for (const k of new Set([...r.bonds.keys(), ...p.bonds.keys()])) {
    const d = orderOf(p, k) - orderOf(r, k); const [a, b] = k.split("-").map(Number);
    for (let i = 0; i < Math.abs(d); i++) { unit++; const list = d < 0 ? src : snk; list.push({ site: { kind: "bond", a, b }, end: a, unit }, { site: { kind: "bond", a, b }, end: b, unit }); }
  }
  for (const a of r.atoms.values()) {
    const q = p.atoms.get(a.id)!;
    if (q.lp !== a.lp) return null; // 单电子转移涉及孤对的，这版不做
    const d = q.rad - a.rad;
    for (let i = 0; i < Math.abs(d); i++) (d < 0 ? src : snk).push({ site: { kind: "rad", atom: a.id }, end: a.id, unit: ++unit });
  }
  if (src.length !== snk.length || !src.length || src.length > 8) return null;
  const used = new Array(snk.length).fill(false); const pick: number[] = [];
  const rec = (i: number): boolean => {
    if (i === src.length) return true;
    for (let j = 0; j < snk.length; j++) {
      // 电子留在自己那一端：来源的 end 必须就是去向的 end
      if (used[j] || src[i].end !== snk[j].end || (src[i].site.kind !== "bond" && snk[j].site.kind !== "bond")) continue;
      if (src.some((s, k) => k < i && s.unit === src[i].unit && snk[pick[k]].unit === snk[j].unit)) continue;
      used[j] = true; pick[i] = j;
      if (rec(i + 1)) return true;
      used[j] = false;
    }
    return false;
  };
  if (!rec(0)) return null;
  return src.map((s, i): Arrow => {
    const to = snk[pick[i]].site;
    const focus = to.kind === "bond" ? (to.a === s.end ? to.b : to.a) : to.atom;
    return { from: s.site, to, focus, text: describe(r, s.site, to, focus), e: 1 };
  });
}

// Hofmann-type migration: an N lone pair forms C=N while the adjacent
// C–C bond migrates to N and the N–leaving-group bond cleaves.
function migrationLeavingGroup(r: Graph, p: Graph, migrating: number, carbon: number, nitrogen: number): number | undefined {
  if (r.atoms.get(migrating)?.el !== "C" || r.atoms.get(carbon)?.el !== "C" || r.atoms.get(nitrogen)?.el !== "N") return;
  const shift = bkey(migrating, carbon), newBond = bkey(migrating, nitrogen), imine = bkey(carbon, nitrogen);
  if (orderOf(r, shift) !== 1 || orderOf(p, shift) !== 0 || orderOf(r, newBond) !== 0 || orderOf(p, newBond) !== 1) return;
  if (orderOf(r, imine) !== 1 || orderOf(p, imine) !== 2 || r.atoms.get(nitrogen)!.lp <= p.atoms.get(nitrogen)!.lp) return;
  return neighbors(r, nitrogen).find(({ id, order }) => order === 1 && orderOf(p, bkey(nitrogen, id)) === 0
    && p.atoms.get(id)!.lp > r.atoms.get(id)!.lp)?.id;
}

function migrationScore(r: Graph, p: Graph, src: Site[], snk: Site[], matching: number[]): number {
  const follows = (from: string, to: string) => matching.some((j, i) => siteKey(src[i]) === from && siteKey(snk[j]) === to);
  let score = 0;
  for (const [i, j] of matching.entries()) {
    const from = src[i], to = snk[j];
    if (from.kind !== "bond" || to.kind !== "bond") continue;
    const migrating = siteAtoms(from).find((id) => id === to.a || id === to.b);
    if (migrating === undefined) continue;
    const carbon = from.a === migrating ? from.b : from.a;
    const nitrogen = to.a === migrating ? to.b : to.a;
    const leaving = migrationLeavingGroup(r, p, migrating, carbon, nitrogen);
    if (leaving !== undefined && follows(`lp${nitrogen}`, `b${bkey(carbon, nitrogen)}`)
      && follows(`b${bkey(nitrogen, leaving)}`, `lp${leaving}`)) score++;
  }
  return score;
}

// The unannotated alpha-elimination has a closed-shell electron flow: the
// carbon keeps its lone pair and the leaving atom receives the bond pair.
function inferAlphaEliminationCarbenes(r: Graph, p: Graph) {
  for (const a of p.atoms.values()) {
    const before = r.atoms.get(a.id);
    if (a.el !== "C" || a.charge !== 0 || a.rad !== 2 || before?.charge !== -1 || before.lp !== 1 || before.rad !== 0 || before.h !== a.h) continue;
    if (orderSum(p, a.id) + a.h !== 2) continue;
    const changed = neighbors(r, a.id).filter(({ id, order }) => orderOf(p, bkey(a.id, id)) !== order);
    if (changed.length !== 1 || changed[0].order !== 1) continue;
    const leaving = changed[0].id;
    if (orderOf(p, bkey(a.id, leaving)) !== 0 || orderSum(r, a.id) - orderSum(p, a.id) !== 1) continue;
    if ((p.atoms.get(leaving)?.lp ?? 0) !== r.atoms.get(leaving)!.lp + 1) continue;
    a.rad = 0;
    a.lp = 1;
  }
}

export interface Solution { arrows: Arrow[]; r: Graph; p: Graph; forms: { r: number[]; p: number[] } }
/** carried：上一步产物选定的 Kekulé 写法，这一步的反应物尽量沿用。 */
export function solve(rs: Species[], ps: Species[], carried?: (s: Species) => number | null): Solution | null {
  const product = (sizes: number[]) => sizes.reduce<number[][]>((acc, n) => acc.flatMap((c) => Array.from({ length: n }, (_, i) => [...c, i])), [[]]);
  let best: { cost: number; sol: Solution } | null = null;
  // 芳环多的时候组合会爆炸：超过上限就只让前几个分子换写法
  const cap = (xs: Species[]) => { let n = 1; return xs.map((s) => { const k = n * s.kekule.length <= 36 ? s.kekule.length : 1; n *= k; return k; }); };
  for (const fr of product(cap(rs))) for (const fp of product(cap(ps))) {
    const r = toGraph(rs, fr), p = toGraph(ps, fp);
    inferAlphaEliminationCarbenes(r, p);
    if ([...r.atoms.values()].some((a) => a.rad !== p.atoms.get(a.id)!.rad)) {
      const arrows = solveRadical(r, p); const cost = (arrows?.length ?? 0) * 10;
      if (arrows && (!best || cost < best.cost)) best = { cost, sol: { arrows: orderArrows(arrows), r, p, forms: { r: fr, p: fp } } };
      continue;
    }
    const { src, snk } = deltas(r, p);
    let cost = src.length * 10 + fr.reduce((s, f) => s + (f ? 0.1 : 0), 0) + fp.reduce((s, f) => s + (f ? 0.01 : 0), 0);
    if (carried) rs.forEach((s, i) => { const c = carried(s); if (c !== null && c !== fr[i]) cost += 1; });
    if (best && cost >= best.cost) continue;
    if (src.length > 8) continue;
    const ms = matchings(src, snk);
    if (!ms.length) continue;
    let chosen = ms[0], score = 0;
    if (ms.length > 1) for (const matching of ms) {
      const candidate = migrationScore(r, p, src, snk, matching);
      if (candidate > score) { chosen = matching; score = candidate; }
    }
    const arrows = chosen.map((j, i): Arrow => {
      const from = src[i], to = snk[j], focus = focusOf(r, from, to);
      return { from, to, focus, text: describe(r, from, to, focus), e: 2 };
    });
    best = { cost, sol: { arrows: orderArrows(arrows), r, p, forms: { r: fr, p: fp } } };
  }
  return best?.sol ?? null;
}

/** 把箭头施加到反应物上。 */
export function applyArrows(r: Graph, arrows: { from: Site; to: Site; e?: 1 | 2 }[]): Graph {
  const g: Graph = { atoms: new Map([...r.atoms].map(([k, a]) => [k, { ...a }])), bonds: new Map([...r.bonds].map(([k, b]) => [k, { ...b }])) };
  const shift = (s: Site, d: number) => {
    if (s.kind === "lp") { g.atoms.get(s.atom)!.lp += d; return; }
    if (s.kind === "rad") { g.atoms.get(s.atom)!.rad += d * 2; return; }
    const k = bkey(s.a, s.b);
    const b = g.bonds.get(k) ?? { a: s.a, b: s.b, order: 0, wedge: 0 as const };
    b.order += d;
    if (b.order) g.bonds.set(k, b); else g.bonds.delete(k);
  };
  for (const a of arrows) { const d = (a.e ?? 2) / 2; shift(a.from, -d); shift(a.to, d); }
  for (const a of g.atoms.values()) a.charge = VALENCE[a.el] - 2 * a.lp - a.rad - a.h - orderSum(g, a.id);
  return g;
}
/** 逐个原子、逐根键比对；一致返回 null。 */
export function sameGraph(x: Graph, y: Graph): string | null {
  for (const a of x.atoms.values()) {
    const b = y.atoms.get(a.id);
    if (!b) return `缺少 ${a.el}:${a.id}`;
    if (b.charge !== a.charge || b.lp !== a.lp || b.rad !== a.rad) return `${a.el}:${a.id} 的电荷、孤对或单电子对不上`;
  }
  for (const k of new Set([...x.bonds.keys(), ...y.bonds.keys()])) if (orderOf(x, k) !== orderOf(y, k)) return `键 ${k} 的键级对不上`;
  return null;
}

/** 手性中心的旋向：按映射编号排列取代基，隐式氢排最后。 */
export function chirality(s: ParsedSpecies, center: number, rank: (id: number) => number = (i) => i): number {
  const tetrahedron = s.tetrahedra?.get(center);
  return tetrahedron ? tetrahedron.parity * permutationParity(tetrahedron.neighbors.map(rank)) : 0;
}
export function stereoCheck(rd: RD, rs: Species[], ps: Species[], r: Graph, p: Graph): Check | null {
  let seen = false; const bad: string[] = []; const good: string[] = [];
  const productCenters = new Map<Species, Set<number> | null>();
  for (const s of rs) for (const a of s.atoms) {
    const c0 = chirality(s, a.id);
    if (!c0) continue;
    const q = ps.find((x) => x.atoms.some((k) => k.id === a.id));
    if (!q) continue;
    const n0 = neighbors(r, a.id).map((n) => n.id), n1 = neighbors(p, a.id).map((n) => n.id);
    const gone = n0.filter((i) => !n1.includes(i)), came = n1.filter((i) => !n0.includes(i));
    if (n1.length !== n0.length || gone.length > 1) continue;
    seen = true;
    if (!productCenters.has(q)) productCenters.set(q, potentialStereoCenters(rd, q));
    const centers = productCenters.get(q);
    if (centers && !centers.has(a.id)) {
      good.push(`${a.el}:${a.id} 在产物中不再是立体中心`);
      continue;
    }
    const c1 = chirality(q, a.id, (id) => (id === came[0] ? gone[0] : id));
    const [leaving] = gone, [incoming] = came;
    const migration = gone.length === 1 && migrationLeavingGroup(r, p, a.id, leaving, incoming) !== undefined;
    const invert = gone.length === 1 && !migration && a.el === "C"
      && orderOf(r, bkey(a.id, leaving)) === 1 && orderOf(p, bkey(a.id, incoming)) === 1
      && p.atoms.get(leaving)!.lp > r.atoms.get(leaving)!.lp && p.atoms.get(incoming)!.lp < r.atoms.get(incoming)!.lp;
    const want = invert ? -c0 : migration || !gone.length ? c0 : 0;
    const tag = q.cip[a.id] && s.cip[a.id] ? `（${s.cip[a.id]} → ${q.cip[a.id]}）` : "";
    if (!c1) bad.push(`${a.el}:${a.id} 的构型在产物里没有写`);
    else if (want && c1 !== want) {
      if (invert) bad.push(`${a.el}:${a.id} 背面进攻应当翻转，这里写成了保持${tag}`);
      else if (migration) bad.push(`${a.el}:${a.id} 迁移时应保持构型，这里写成了翻转${tag}`);
      else bad.push(`${a.el}:${a.id} 没有参与反应，构型却变了${tag}`);
    } else if (!want) good.push(`${a.el}:${a.id} 已标注构型`);
    else good.push(invert ? `${a.el}:${a.id} 构型翻转${tag}` : `${a.el}:${a.id} 构型保持`);
  }
  return seen ? { key: "stereo", title: "立体化学", ok: !bad.length, detail: (bad.length ? bad : good).join("；") } : null;
}
