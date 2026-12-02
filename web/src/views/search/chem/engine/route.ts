// 弯箭头布线：枚举起点、终点和弧度，按碰撞、朝向、长度打分取最好的一条。
import type { Arrow, Curve, Pt, Scene } from "./types";
import { bkey } from "./types";
import { context, curveAt, exit } from "./draw";

interface End { p: Pt; dir: Pt; cost: number; dots: Pt[] }
interface Disc { x: number; y: number; r: number; id: number }
interface Segment { x1: number; y1: number; x2: number; y2: number }
const TAU = Math.PI * 2;
const diff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

export function routeArrows(scene: Scene, arrows: (Pick<Arrow, "from" | "to" | "focus"> & { e?: 1 | 2 })[], avoid?: Segment): Curve[] {
  const c = context(scene);
  const discs: Disc[] = [];
  for (const a of scene.atoms) { if (a.hidden) continue; const l = c.labels.get(a.id)!; if (!l.show) discs.push({ x: a.x, y: a.y, r: 0.09, id: a.id }); for (const d of l.discs) discs.push({ x: a.x + d.x, y: a.y + d.y, r: d.r + 0.03, id: a.id }); }
  const segs = scene.bonds.map((b) => { const A = c.at.get(b.a)!, B = c.at.get(b.b)!; return { x1: A.x, y1: A.y, x2: B.x, y2: B.y, k: bkey(b.a, b.b) }; });
  const done: Pt[][] = []; const out: Curve[] = [];
  const spots: Pt[] = []; // 已用的起止点，别叠在一起

  /** 绕原子一圈的候选点 */
  const ring = (id: number, toward: Pt, gap: number, tail: boolean): End[] => {
    const a = c.at.get(id)!, l = c.labels.get(id)!;
    const angs = c.nb.get(id)!.map((n) => Math.atan2(c.at.get(n)!.y - a.y, c.at.get(n)!.x - a.x));
    const want = Math.atan2(toward.y - a.y, toward.x - a.x);
    const list: End[] = [];
    for (let i = 0; i < 24; i++) {
      const t = (i * TAU) / 24, dx = Math.cos(t), dy = Math.sin(t);
      const base = l.show ? exit(l, dx, dy, 0.03) : 0.1;
      let cost = diff(t, want) * (tail ? 0.35 : 0.55);
      for (const k of angs) { const g = diff(t, k); if (g < 0.75) cost += (0.75 - g) * (l.show ? 2.6 : 2); }
      const far = base + gap; const p = { x: a.x + dx * (far + (tail ? 0.11 : 0)), y: a.y + dy * (far + (tail ? 0.11 : 0)) };
      const mid = { x: a.x + dx * far, y: a.y + dy * far };
      const own = l.discs.slice(1);
      for (const d of own) { const z = Math.hypot(mid.x - a.x - d.x, mid.y - a.y - d.y) - d.r; const need = tail ? 0.17 : 0.08; if (z < need) cost += (need - z) * 14; }
      for (const s of spots) { const z = Math.hypot(p.x - s.x, p.y - s.y); if (z < 0.3) cost += (0.3 - z) * 6; }
      const dots = tail && a.charge >= 0 ? [{ x: mid.x - dy * 0.075, y: mid.y + dx * 0.075 }, { x: mid.x + dy * 0.075, y: mid.y - dx * 0.075 }] : [];
      list.push({ p, dir: tail ? { x: dx, y: dy } : { x: -dx, y: -dy }, cost, dots });
    }
    return list.sort((x, y) => x.cost - y.cost).slice(0, 9);
  };
  const mids = (a: number, b: number, off: number, tail: boolean, toward: Pt): End[] => {
    const A = c.at.get(a)!, B = c.at.get(b)!;
    const len = Math.hypot(B.x - A.x, B.y - A.y) || 1, nx = -(B.y - A.y) / len, ny = (B.x - A.x) / len;
    const la = c.labels.get(a)!, lb = c.labels.get(b)!;
    const s = exit(la, (B.x - A.x) / len, (B.y - A.y) / len), e = exit(lb, (A.x - B.x) / len, (A.y - B.y) / len);
    const m = (s + (len - e)) / 2 / len;
    const mx = A.x + (B.x - A.x) * m, my = A.y + (B.y - A.y) * m;
    return [1, -1].flatMap((k) => [0.5, 0.36, 0.64].map((f): End => {
      const g = (f - 0.5) * Math.max(len - s - e, 0);
      const p = { x: mx + (B.x - A.x) / len * g + nx * off * k, y: my + (B.y - A.y) / len * g + ny * off * k };
      let cost = ((toward.x - mx) * nx * k + (toward.y - my) * ny * k < -0.05 ? 0.35 : 0) + (f === 0.5 ? 0 : 0.12);
      for (const z of spots) { const d = Math.hypot(p.x - z.x, p.y - z.y); if (d < 0.22) cost += (0.22 - d) * 8; }
      return { p, dir: tail ? { x: nx * k, y: ny * k } : { x: -nx * k, y: -ny * k }, cost, dots: [] };
    }));
  };

  for (const ar of arrows) {
    const e = ar.e ?? 2;
    const ctr = (s: Arrow["from"]): Pt => (s.kind !== "bond" ? c.at.get(s.atom)! : { x: (c.at.get(s.a)!.x + c.at.get(s.b)!.x) / 2, y: (c.at.get(s.a)!.y + c.at.get(s.b)!.y) / 2 });
    const exists = ar.to.kind === "bond" && segs.some((s) => s.k === bkey((ar.to as { a: number }).a, (ar.to as { b: number }).b));
    const target: Pt = ar.to.kind !== "bond" ? c.at.get(ar.to.atom)! : exists ? ctr(ar.to) : c.at.get(ar.focus)!;
    const source = ctr(ar.from);
    const orderAt = (a: number, b: number) => scene.bonds.find((x) => bkey(x.a, x.b) === bkey(a, b))?.order ?? 1;
    // 单电子：从那个点旁边出发
    const radStart = (id: number): End[] => { const a = c.at.get(id)!, d = c.labels.get(id)!.rad[0]; if (!d) return ring(id, target, 0.06, true); const l = Math.hypot(d.x, d.y) || 1; return [{ p: { x: a.x + d.x * (1 + 0.1 / l), y: a.y + d.y * (1 + 0.1 / l) }, dir: { x: d.x / l, y: d.y / l }, cost: 0, dots: [] }]; };
    // 两支鱼钩在新键的中间会合
    const meet = (u: number, w: number): End[] => { const A = c.at.get(u)!, B = c.at.get(w)!; const len = Math.hypot(B.x - A.x, B.y - A.y) || 1, nx = -(B.y - A.y) / len, ny = (B.x - A.x) / len; return [1, -1].map((k): End => ({ p: { x: A.x + (B.x - A.x) * 0.46 + nx * 0.1 * k, y: A.y + (B.y - A.y) * 0.46 + ny * 0.1 * k }, dir: { x: -nx * k, y: -ny * k }, cost: 0, dots: [] })); };
    const starts = ar.from.kind === "rad" ? radStart(ar.from.atom) : ar.from.kind === "lp" ? ring(ar.from.atom, target, 0.06, true) : mids(ar.from.a, ar.from.b, orderAt(ar.from.a, ar.from.b) > 1 ? 0.2 : 0.11, true, target);
    const own = ar.to.kind === "bond" ? (ar.to.a === ar.focus ? ar.to.b : ar.to.a) : 0;
    const ends = e === 1 && ar.to.kind === "bond" && !exists ? meet(own, ar.focus) : ar.to.kind !== "bond" ? ring(ar.to.atom, source, 0.05, false) : exists ? mids(ar.to.a, ar.to.b, orderAt(ar.to.a, ar.to.b) > 1 ? 0.22 : 0.14, false, source) : ring(ar.focus, source, 0.06, false);
    const skipSeg = new Set<string>();
    if (ar.from.kind === "bond") skipSeg.add(bkey(ar.from.a, ar.from.b));
    if (exists && ar.to.kind === "bond") skipSeg.add(bkey(ar.to.a, ar.to.b));
    let best: { cost: number; cv: Curve; pts: Pt[] } | null = null;
    for (const S of starts) for (const E of ends) {
      const base = S.cost + E.cost;
      if (best && base >= best.cost) continue;
      const L = Math.hypot(E.p.x - S.p.x, E.p.y - S.p.y);
      if (L < 0.16) continue;
      const ux = (E.p.x - S.p.x) / L, uy = (E.p.y - S.p.y) / L;
      for (const side of [1, -1]) for (const ratio of [0.3, 0.48, 0.7, 1]) {
        const h = Math.max(0.24 + 0.1 * ratio, Math.min(ratio * L, 1.5)) * side;
        const lead = Math.min(0.32 * L, 0.6);
        const p1 = { x: S.p.x + ux * lead - uy * h, y: S.p.y + uy * lead + ux * h }, p2 = { x: E.p.x - ux * lead - uy * h, y: E.p.y - uy * lead + ux * h };
        const cv: Curve = { p0: S.p, p1, p2, p3: E.p, dots: S.dots, e };
        const d1 = Math.hypot(p1.x - S.p.x, p1.y - S.p.y) || 1, d2 = Math.hypot(E.p.x - p2.x, E.p.y - p2.y) || 1;
        const out1 = ((p1.x - S.p.x) * S.dir.x + (p1.y - S.p.y) * S.dir.y) / d1, in2 = ((E.p.x - p2.x) * E.dir.x + (E.p.y - p2.y) * E.dir.y) / d2;
        let cost = base + (1 - out1) * 0.9 + (1 - in2) * 1.1 + Math.abs(ratio - 0.48) * 0.5 + (L + Math.abs(h)) * 0.16;
        if (best && cost >= best.cost) continue;
        const pts: Pt[] = [];
        for (let i = 0; i <= 18; i++) pts.push(curveAt(cv, i / 18));
        for (let i = 0; i < pts.length && (!best || cost < best.cost); i++) {
          const q = pts[i];
          for (const d of discs) { const z = Math.hypot(q.x - d.x, q.y - d.y) - d.r; if (z < 0) cost += 0.9 + -z * 4; else if (z < 0.06) cost += 0.12; }
          if (i && avoid && cross(pts[i - 1], q, avoid)) cost += 32;
          if (i) for (const s of segs) if (!(skipSeg.has(s.k) && (i < 3 || i > 16)) && cross(pts[i - 1], q, s)) cost += 1.7;
          for (const o of done) for (const z of o) { const d = Math.hypot(q.x - z.x, q.y - z.y); if (d < 0.16) cost += (0.16 - d) * 4; }
        }
        if (!best || cost < best.cost) best = { cost, cv, pts };
      }
    }
    if (!best) { const cv: Curve = { p0: source, p1: source, p2: target, p3: target, dots: [], e }; out.push(cv); done.push([]); continue; }
    out.push(best.cv); done.push(best.pts); spots.push(best.cv.p0, best.cv.p3);
    for (const d of best.cv.dots) discs.push({ x: d.x, y: d.y, r: 0.06, id: -1 });
  }
  return out;
}
function cross(a: Pt, b: Pt, s: Segment): boolean {
  const o = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => (x2 - x1) * (y3 - y1) - (y2 - y1) * (x3 - x1);
  return o(a.x, a.y, b.x, b.y, s.x1, s.y1) * o(a.x, a.y, b.x, b.y, s.x2, s.y2) < 0 && o(s.x1, s.y1, s.x2, s.y2, a.x, a.y) * o(s.x1, s.y1, s.x2, s.y2, b.x, b.y) < 0;
}
