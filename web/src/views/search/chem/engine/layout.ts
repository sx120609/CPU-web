// 二维摆放：分子内部坐标来自 RDKit，这里决定分子之间怎么摆、朝哪个方向。
import type { Arrow, Graph, PlacedAtom, Pt, Scene, Species } from "./types";
import { bkey, siteAtoms } from "./types";
import { neighbors } from "./solve";

interface Pose { rot: number; mir: boolean; dx: number; dy: number }
interface Frag { s: Species; pos: Map<number, Pt>; mir: boolean }
const STEP = Math.PI / 6;
const ANG = Array.from({ length: 12 }, (_, i) => i * STEP);
const odd = (rot: number) => Math.round(rot / STEP) % 2 === 1;

function apply(s: Species, q: Pose): Map<number, Pt> {
  const c = Math.cos(q.rot), n = Math.sin(q.rot);
  const m = new Map<number, Pt>();
  for (const a of s.atoms) { const x = q.mir ? -a.x : a.x; m.set(a.id, { x: x * c - a.y * n + q.dx, y: x * n + a.y * c + q.dy }); }
  return m;
}
const heavyCount = (s: Species) => s.atoms.filter((a) => a.el !== "H").length;
const has = (s: Species, id: number) => s.atoms.some((a) => a.id === id);
function center(pts: Iterable<Pt>): Pt { let x = 0, y = 0, n = 0; for (const p of pts) { x += p.x; y += p.y; n++; } return { x: x / n, y: y / n }; }
function bbox(ms: Map<number, Pt>[]) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const m of ms) for (const p of m.values()) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return { x0, y0, x1, y1 };
}
/** 最省转动地贴到已有坐标上；角度只取 30° 的倍数，图面才规整。 */
function align(s: Species, target: Map<number, Pt>): Pose | null {
  const shared = s.atoms.filter((a) => target.has(a.id));
  if (!shared.length) return null;
  const ht = shared.filter((a) => a.el !== "H");
  const use = ht.length ? ht : shared;
  let best: { pose: Pose; err: number } | null = null;
  for (const mir of [false, true]) for (const rot of ANG) {
    const pos = apply(s, { rot, mir, dx: 0, dy: 0 });
    const cp = center(use.map((a) => pos.get(a.id)!)), ct = center(use.map((a) => target.get(a.id)!));
    const dx = ct.x - cp.x, dy = ct.y - cp.y;
    let err = 0;
    for (const a of use) { const p = pos.get(a.id)!, t = target.get(a.id)!; err += (p.x + dx - t.x) ** 2 + (p.y + dy - t.y) ** 2; }
    for (const a of shared) if (a.el === "H") { const p = pos.get(a.id)!, t = target.get(a.id)!; err += 0.1 * ((p.x + dx - t.x) ** 2 + (p.y + dy - t.y) ** 2); }
    err = err / use.length + (mir ? 0.01 : 0) + (odd(rot) ? 0.01 : 0);
    if (!best || err < best.err) best = { pose: { rot, mir, dx, dy }, err };
  }
  return best!.pose;
}

/** 分子间或分子内新成的键：u 给电子，w 受电子；back 是 w 上要背对的原子。 */
interface Link { u: number; w: number; back: number | null }
function links(r: Graph, p: Graph, arrows: Arrow[]): Link[] {
  const out: Link[] = [];
  for (const a of arrows) {
    if (a.to.kind !== "bond" || r.bonds.has(bkey(a.to.a, a.to.b))) continue;
    const w = a.focus, u = a.to.a === w ? a.to.b : a.to.a;
    if (a.e === 1 && out.some((l) => l.u === w && l.w === u)) continue;
    out.push({ u, w, back: neighbors(r, w).find((n) => !p.bonds.has(bkey(w, n.id)))?.id ?? null });
  }
  return out;
}

function pairCost(pos: Map<number, Pt>, own: Species, others: Frag[], ln: Link): number {
  let cost = 0;
  const all = others.flatMap((o) => [...o.pos].map(([id, p]) => ({ id, p })));
  const find = (id: number) => pos.get(id) ?? others.find((o) => o.pos.has(id))!.pos.get(id)!;
  for (const [id, a] of pos) for (const b of all) {
    if ((id === ln.u && b.id === ln.w) || (id === ln.w && b.id === ln.u)) continue;
    const d = Math.hypot(a.x - b.p.x, a.y - b.p.y);
    if (d < 1.5) cost += (1.5 - d) ** 2 * 14 + 1.2; else if (d < 1.9) cost += (1.9 - d) * 1.2;
  }
  const U = find(ln.u), W = find(ln.w);
  const len = Math.hypot(U.x - W.x, U.y - W.y) || 1;
  const dir = (a: Pt, b: Pt) => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; };
  const wu = dir(W, U);
  const around = (id: number) => [own, ...others.map((o) => o.s)].flatMap((s) => s.bonds.filter((b) => b.a === id || b.b === id).map((b) => (b.a === id ? b.b : b.a)));
  for (const n of around(ln.w)) { const v = dir(W, find(n)); const c = v.x * wu.x + v.y * wu.y; cost += n === ln.back ? 2.6 * (1 + c) : c > 0.3 ? (c - 0.3) * 3 : 0; }
  for (const n of around(ln.u)) { const v = dir(U, find(n)); const c = -(v.x * wu.x + v.y * wu.y); cost += c > 0.1 ? (c - 0.1) * 3.4 : 0; }
  for (const [id, q] of [...pos, ...all.map((o) => [o.id, o.p] as const)]) {
    if (id === ln.u || id === ln.w) continue;
    const t = ((q.x - U.x) * (W.x - U.x) + (q.y - U.y) * (W.y - U.y)) / (len * len);
    if (t < 0.08 || t > 0.92) continue;
    const d = Math.hypot(q.x - U.x - t * (W.x - U.x), q.y - U.y - t * (W.y - U.y));
    if (d < 0.9) cost += (0.9 - d) * 5;
  }
  return cost;
}

export interface StepLayout { before: Scene; after: Scene; main: number[]; afterPos: Map<number, Pt> }
export function layoutStep(rs: Species[], ps: Species[], r: Graph, p: Graph, arrows: Arrow[], prev: Map<number, Pt> | null): StepLayout {
  const ls = links(r, p, arrows);
  const fragIx = (id: number) => rs.findIndex((s) => has(s, id));
  const inter = ls.filter((l) => fragIx(l.u) !== fragIx(l.w));
  const pool = [...rs];
  const score = (s: Species) => (prev ? s.atoms.filter((a) => a.el !== "H" && prev.has(a.id)).length * 10 : 0) + heavyCount(s);
  pool.sort((a, b) => score(b) - score(a));
  const anchor = pool.shift()!;
  const al = prev ? align(anchor, prev) : null;
  let poses: Pose[] = al ? [al] : [];
  if (!al) for (const mir of heavyCount(anchor) > 2 ? [false, true] : [false]) for (const rot of ANG) if (!odd(rot)) poses.push({ rot, mir, dx: 0, dy: 0 });

  const build = (pose: Pose): { frags: Frag[]; cost: number } => {
    const frags: Frag[] = [{ s: anchor, pos: apply(anchor, pose), mir: pose.mir }];
    let total = al ? 0 : pose.mir ? 0.1 : 0;
    const pend = [...pool];
    const linkFor = (s: Species) => inter.find((l) => (has(s, l.u) && frags.some((f) => f.pos.has(l.w))) || (has(s, l.w) && frags.some((f) => f.pos.has(l.u))));
    while (pend.length) {
      const k = pend.findIndex((s) => linkFor(s));
      const s = pend.splice(Math.max(k, 0), 1)[0];
      const bb = bbox(frags.map((f) => f.pos));
      if (k < 0) {
        const o = bbox([apply(s, { rot: 0, mir: false, dx: 0, dy: 0 })]);
        frags.push({ s, pos: apply(s, { rot: 0, mir: false, dx: bb.x1 + 1.8 - o.x0, dy: (bb.y0 + bb.y1) / 2 - (o.y0 + o.y1) / 2 }), mir: false });
        continue;
      }
      const ln = linkFor(s)!;
      const mine = has(s, ln.u) ? ln.u : ln.w, theirs = mine === ln.u ? ln.w : ln.u;
      const T = frags.find((f) => f.pos.has(theirs))!.pos.get(theirs)!;
      let best: { pose: Pose; cost: number } | null = null;
      for (const mir of s.atoms.length > 3 ? [false, true] : [false]) for (const rot of s.atoms.length === 1 ? [0] : ANG) {
        const base = apply(s, { rot, mir, dx: 0, dy: 0 });
        const m = base.get(mine)!;
        for (let t = 0; t < 24; t++) for (const d of [1.6, 2, 2.4]) {
          const th = (t * Math.PI) / 12;
          const dx = T.x + d * Math.cos(th) - m.x, dy = T.y + d * Math.sin(th) - m.y;
          const pos = new Map<number, Pt>();
          for (const [id, q] of base) pos.set(id, { x: q.x + dx, y: q.y + dy });
          const b2 = bbox([...frags.map((x) => x.pos), pos]);
          const cost = pairCost(pos, s, frags, ln) + (d - 1.6) * 0.5 + (b2.y1 - b2.y0) * 0.42 + Math.max(0, b2.x1 - b2.x0 - 7.5) * 0.5 + (odd(rot) ? 0.25 : 0) + (Math.cos(th) > 0.2 ? 0.25 : 0);
          if (!best || cost < best.cost) best = { pose: { rot, mir, dx, dy }, cost };
        }
      }
      total += best!.cost;
      frags.push({ s, pos: apply(s, best!.pose), mir: best!.pose.mir });
    }
    const bb = bbox(frags.map((f) => f.pos));
    total += (bb.y1 - bb.y0) * 0.1 + Math.max(0, bb.x1 - bb.x0 - 7.5) * 0.4;
    // 没有约束时让离去基朝右
    if (!al) for (const l of ls) if (l.back !== null && frags[0].pos.has(l.back) && frags[0].pos.has(l.w)) total -= (frags[0].pos.get(l.back)!.x - frags[0].pos.get(l.w)!.x) * 0.3;
    return { frags, cost: total };
  };
  let best: { frags: Frag[]; cost: number } | null = null;
  for (const q of poses) { const t = build(q); if (!best || t.cost < best.cost) best = t; }
  const placed = best!.frags;

  // 产物贴着反应物的位置，再把撞在一起的副产物推开
  const rpos = new Map<number, Pt>();
  for (const f of placed) for (const [id, q] of f.pos) rpos.set(id, q);
  const out: Frag[] = [];
  for (const s of [...ps].sort((a, b) => heavyCount(b) - heavyCount(a))) {
    const pose = align(s, rpos)!;
    const pos = apply(s, pose);
    if (out.length) {
      const mc = center(out[0].pos.values()), c = center(pos.values());
      let vx = c.x - mc.x, vy = c.y - mc.y;
      if (Math.abs(vx) < 0.35 * Math.hypot(vx, vy) || !vx) vx = vx < 0 ? -0.6 : 0.6;
      const l = Math.hypot(vx, vy) || 1; vx /= l; vy /= l;
      for (let t = 0; t < 50; t++) {
        let min = 9;
        for (const q of pos.values()) for (const o of out) for (const z of o.pos.values()) min = Math.min(min, Math.hypot(q.x - z.x, q.y - z.y));
        if (min >= 1.8) break;
        for (const q of pos.values()) { q.x += vx * 0.15; q.y += vy * 0.15; }
      }
    }
    out.push({ s, pos, mir: pose.mir });
  }

  const touched = new Set<number>();
  for (const a of arrows) for (const s of [a.from, a.to]) for (const i of siteAtoms(s)) touched.add(i);
  const scene = (fs: Frag[], g: Graph): Scene => {
    const atoms: PlacedAtom[] = [], bonds: Scene["bonds"] = [];
    fs.forEach((f, k) => {
      for (const a of f.s.atoms) {
        const q = f.pos.get(a.id)!, ga = g.atoms.get(a.id)!;
        // 旁观的氢并进标签：O–H、N–H 上没参与这一步的氢不单独画
        const host = a.el === "H" ? neighbors(g, a.id)[0] : undefined;
        const hidden = !!host && !touched.has(a.id) && g.atoms.get(host.id)!.el !== "H";
        atoms.push({ id: a.id, el: a.el, charge: ga.charge, h: ga.h, lp: ga.lp, rad: ga.rad, x: q.x, y: q.y, frag: k, hidden });
      }
      for (const b of f.s.bonds) bonds.push({ a: b.a, b: b.b, order: g.bonds.get(bkey(b.a, b.b))!.order, wedge: (f.mir ? -b.wedge : b.wedge) as 0 | 1 | -1 });
    });
    for (const a of atoms) if (a.hidden) atoms.find((x) => x.id === neighbors(g, a.id)[0].id)!.h += 1;
    const hid = new Set(atoms.filter((a) => a.hidden).map((a) => a.id));
    return { atoms, bonds: bonds.filter((b) => !hid.has(b.a) && !hid.has(b.b)) };
  };
  const afterPos = new Map<number, Pt>();
  for (const f of out) for (const [id, q] of f.pos) afterPos.set(id, q);
  return { before: scene(placed, r), after: scene(out, p), main: out[0].s.atoms.map((a) => a.id), afterPos };
}
