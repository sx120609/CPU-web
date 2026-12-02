// 由场景算图元。坐标单位：1 = 一根标准键长。画面（Vue）和导出（SVG 字符串）共用。
import type { Curve, PlacedAtom, Pt, Scene } from "./types";
import { bkey } from "./types";

export const FONT = 0.46;
const CW: Record<string, number> = { C: 0.72, H: 0.72, O: 0.78, N: 0.72, S: 0.67, B: 0.67, r: 0.33, F: 0.61, l: 0.22, I: 0.28, P: 0.67, i: 0.22, K: 0.67, L: 0.56, a: 0.56, M: 0.83, g: 0.56 };
const width = (s: string, f: number) => [...s].reduce((t, c) => t + (CW[c] ?? 0.56), 0) * f;

export interface TextRun { s: string; x: number; y: number; size: number; kind: "el" | "h" | "sub" | "charge" }
export interface Label { id: number; show: boolean; runs: TextRun[]; box: { x0: number; y0: number; x1: number; y1: number }; /** 单电子的点 */ rad: Pt[]; discs: { x: number; y: number; r: number }[] }
export type Prim =
  | { k: "line"; x1: number; y1: number; x2: number; y2: number; ref: string }
  | { k: "poly"; pts: string; ref: string }
  | { k: "dot"; x: number; y: number; ref: string }
  | { k: "text"; x: number; y: number; s: string; size: number; ref: string; cls: string };

interface Ctx { scene: Scene; at: Map<number, PlacedAtom>; nb: Map<number, number[]>; labels: Map<number, Label> }
export function context(scene: Scene): Ctx {
  const at = new Map(scene.atoms.map((a) => [a.id, a]));
  const nb = new Map<number, number[]>(scene.atoms.map((a) => [a.id, []]));
  for (const b of scene.bonds) { nb.get(b.a)!.push(b.b); nb.get(b.b)!.push(b.a); }
  const heavy = new Map<number, number>();
  for (const a of scene.atoms) if (a.el !== "H") heavy.set(a.frag, (heavy.get(a.frag) ?? 0) + 1);
  const labels = new Map<number, Label>();
  for (const a of scene.atoms) if (!a.hidden) labels.set(a.id, makeLabel(a, nb.get(a.id)!.map((i) => at.get(i)!), heavy.get(a.frag) ?? 1));
  return { scene, at, nb, labels };
}
export function openAngle(angs: number[], prefer = -Math.PI / 4): number {
  let best = prefer, bv = -1;
  for (let i = 0; i < 24; i++) {
    const t = prefer + (i * Math.PI) / 12;
    const gap = Math.min(Math.PI, ...angs.map((x) => Math.abs(Math.atan2(Math.sin(t - x), Math.cos(t - x)))));
    const v = Math.min(gap, 1.9) - Math.abs(Math.atan2(Math.sin(t - prefer), Math.cos(t - prefer))) * 0.12;
    if (v > bv) { bv = v; best = t; }
  }
  return best;
}
function makeLabel(a: PlacedAtom, ns: PlacedAtom[], heavyInFrag: number): Label {
  const angs = ns.map((n) => Math.atan2(n.y - a.y, n.x - a.x));
  const show = a.el !== "C" || heavyInFrag <= 2;
  const runs: TextRun[] = []; const discs: Label["discs"] = [];
  const f = FONT, hw = width(a.el, f) / 2, cap = f * 0.36;
  const box = { x0: -0.02, y0: -0.02, x1: 0.02, y1: 0.02 };
  const q = a.charge ? (Math.abs(a.charge) > 1 ? Math.abs(a.charge) : "") + (a.charge > 0 ? "+" : "−") : "";
  if (show) {
    runs.push({ s: a.el, x: -hw, y: cap, size: f, kind: "el" });
    Object.assign(box, { x0: -hw, y0: -cap, x1: hw, y1: cap });
    discs.push({ x: 0, y: 0, r: Math.max(hw, cap) });
    let left = false, stacked = false;
    if (a.h) {
      const right = angs.some((t) => Math.cos(t) > 0.35), lft = angs.some((t) => Math.cos(t) < -0.35);
      left = ns.length ? right && !lft : ["O", "S", "Br", "Cl", "I", "F"].includes(a.el);
      const n = a.h > 1 ? String(a.h) : "";
      const w = width("H", f) + (n ? width(n, f * 0.68) : 0);
      if (right && lft) {
        // 两侧都有键：氢放到上方或下方
        const t = openAngle(angs, Math.PI / 2); const up = Math.sin(t) < 0; stacked = true;
        const dy = (up ? -1 : 1) * f * 0.86;
        runs.push({ s: "H", x: -hw, y: cap + dy, size: f, kind: "h" });
        if (n) runs.push({ s: n, x: -hw + width("H", f), y: cap + dy + f * 0.17, size: f * 0.68, kind: "sub" });
        discs.push({ x: 0, y: dy, r: w / 2 + 0.02 });
        if (up) box.y0 = -cap + dy; else box.y1 = cap + dy;
      } else {
        const x = left ? -hw - w - 0.01 : hw + 0.01;
        runs.push({ s: "H", x, y: cap, size: f, kind: "h" });
        if (n) runs.push({ s: n, x: x + width("H", f), y: cap + f * 0.17, size: f * 0.68, kind: "sub" });
        discs.push({ x: x + w / 2, y: 0, r: w / 2 + 0.02 });
        if (left) box.x0 = x; else box.x1 = x + w;
      }
    }
    if (q) {
      const size = f * 0.74, w = q.length * size * 0.58;
      const gap = (t: number) => Math.min(Math.PI, ...angs.map((k) => Math.abs(Math.atan2(Math.sin(t - k), Math.cos(t - k)))));
      let toLeft = false, low = false;
      if (!left && (!a.h || stacked)) {
        const corners = [[-1, 1, 0], [-1, -1, 0.15], [1, 1, 0.3], [1, -1, 0.35]].map(([y, x, pen]) => ({ y, x, v: Math.min(gap(Math.atan2(y, x)), 1) - pen }));
        const top = corners.sort((m, n) => n.v - m.v)[0];
        toLeft = top.x < 0; low = top.y > 0;
      }
      // 氢写在左边时电荷在右边：键从右上出去就挪到右下
      if (left && gap(-Math.PI / 4) < 0.75 && gap(Math.PI / 4) > gap(-Math.PI / 4)) low = true;
      const x = toLeft ? -hw - w - 0.005 : (stacked ? hw : box.x1) + 0.015;
      const cy = low ? cap : -cap;
      runs.push({ s: q, x, y: cy + size * 0.28, size, kind: "charge" });
      discs.push({ x: x + w / 2, y: cy + 0.02, r: 0.13 });
    }
  } else if (q) {
    const t = openAngle(angs), d = 0.3, size = f * 0.74;
    runs.push({ s: q, x: Math.cos(t) * d - size * 0.29, y: Math.sin(t) * d + size * 0.3, size, kind: "charge" });
    discs.push({ x: Math.cos(t) * d, y: Math.sin(t) * d, r: 0.13 });
  }
  const rad: Pt[] = [];
  for (let i = 0; i < a.rad; i++) {
    const t = openAngle([...angs, ...rad.map((z) => Math.atan2(z.y, z.x))], show && a.h ? -Math.PI / 2 : 0);
    const d = show ? Math.min(Math.abs(Math.cos(t)) > 1e-6 ? (Math.cos(t) > 0 ? box.x1 : -box.x0) / Math.abs(Math.cos(t)) : 9, Math.abs(Math.sin(t)) > 1e-6 ? (Math.sin(t) > 0 ? box.y1 : -box.y0) / Math.abs(Math.sin(t)) : 9) + 0.11 : 0.17;
    rad.push({ x: Math.cos(t) * d, y: Math.sin(t) * d });
  }
  return { id: a.id, show, runs, box, rad, discs };
}
/** 从原子中心沿方向走到标签外要多远 */
export function exit(l: Label | undefined, dx: number, dy: number, pad = 0.07): number {
  if (!l || !l.show) return 0;
  const ex = dx > 0 ? l.box.x1 + pad : -l.box.x0 + pad, ey = dy > 0 ? l.box.y1 + pad : -l.box.y0 + pad;
  return Math.min(Math.abs(dx) > 1e-6 ? ex / Math.abs(dx) : 1e9, Math.abs(dy) > 1e-6 ? ey / Math.abs(dy) : 1e9);
}
function smallRing(c: Ctx, a: number, b: number): Pt | null {
  const q: number[][] = [[a]]; const seen = new Set([a]);
  while (q.length) {
    const path = q.shift()!; const end = path[path.length - 1];
    if (path.length > 7) return null;
    for (const n of c.nb.get(end)!) {
      if (end === a && n === b) continue;
      if (n === b) { const ids = [...path, b]; return { x: ids.reduce((s, i) => s + c.at.get(i)!.x, 0) / ids.length, y: ids.reduce((s, i) => s + c.at.get(i)!.y, 0) / ids.length }; }
      if (!seen.has(n)) { seen.add(n); q.push([...path, n]); }
    }
  }
  return null;
}
export function bondPrims(c: Ctx): Prim[] {
  const out: Prim[] = [];
  for (const b of c.scene.bonds) {
    const A = c.at.get(b.a)!, B = c.at.get(b.b)!;
    const len = Math.hypot(B.x - A.x, B.y - A.y) || 1, ux = (B.x - A.x) / len, uy = (B.y - A.y) / len, nx = -uy, ny = ux;
    const la = c.labels.get(b.a), lb = c.labels.get(b.b);
    const s = exit(la, ux, uy), e = exit(lb, -ux, -uy);
    if (s + e >= len - 0.05) continue;
    const ref = bkey(b.a, b.b);
    const seg = (off: number, ta = 0, tb = 0) => out.push({ k: "line", x1: A.x + ux * (s + ta) + nx * off, y1: A.y + uy * (s + ta) + ny * off, x2: B.x - ux * (e + tb) + nx * off, y2: B.y - uy * (e + tb) + ny * off, ref });
    if (b.order === 1 && b.wedge === 1) {
      const w = 0.085, x2 = B.x - ux * e, y2 = B.y - uy * e;
      out.push({ k: "poly", pts: `${A.x + ux * s},${A.y + uy * s} ${x2 + nx * w},${y2 + ny * w} ${x2 - nx * w},${y2 - ny * w}`, ref }); continue;
    }
    if (b.order === 1 && b.wedge === -1) {
      const n = 6, L = len - s - e;
      for (let i = 1; i <= n; i++) { const t = s + (L * i) / n, w = (0.09 * i) / n; out.push({ k: "line", x1: A.x + ux * t + nx * w, y1: A.y + uy * t + ny * w, x2: A.x + ux * t - nx * w, y2: A.y + uy * t - ny * w, ref }); }
      continue;
    }
    if (b.order === 1) { seg(0); continue; }
    if (b.order === 3) { seg(0); seg(0.12, la?.show ? 0 : 0.12, lb?.show ? 0 : 0.12); seg(-0.12, la?.show ? 0 : 0.12, lb?.show ? 0 : 0.12); continue; }
    const ring = smallRing(c, b.a, b.b);
    const na = c.nb.get(b.a)!.length, nb = c.nb.get(b.b)!.length;
    if (!ring && (na === 1 || nb === 1)) { seg(0.068); seg(-0.068); continue; }
    let side = 1;
    if (ring) side = (ring.x - A.x) * nx + (ring.y - A.y) * ny > 0 ? 1 : -1;
    else {
      let v = 0;
      for (const [id, o] of [[b.a, b.b], [b.b, b.a]]) for (const n of c.nb.get(id)!) if (n !== o) { const q = c.at.get(n)!, z = c.at.get(id)!; v += Math.sign((q.x - z.x) * nx + (q.y - z.y) * ny); }
      side = v >= 0 ? 1 : -1;
    }
    seg(0); seg(0.14 * side, la?.show ? 0 : 0.12, lb?.show ? 0 : 0.12);
  }
  return out;
}
export function labelPrims(c: Ctx): Prim[] {
  const out: Prim[] = [];
  for (const a of c.scene.atoms) for (const d of c.labels.get(a.id)?.rad ?? []) out.push({ k: "dot", x: a.x + d.x, y: a.y + d.y, ref: String(a.id) });
  for (const a of c.scene.atoms) for (const r of c.labels.get(a.id)?.runs ?? []) out.push({ k: "text", x: a.x + r.x, y: a.y + r.y, s: r.s, size: r.size, ref: String(a.id), cls: r.kind });
  return out;
}
export const curvePath = (c: Curve) => `M${f3(c.p0.x)},${f3(c.p0.y)} C${f3(c.p1.x)},${f3(c.p1.y)} ${f3(c.p2.x)},${f3(c.p2.y)} ${f3(c.p3.x)},${f3(c.p3.y)}`;
const f3 = (n: number) => n.toFixed(3);
export function curveAt(c: Curve, t: number): Pt { const u = 1 - t; return { x: u * u * u * c.p0.x + 3 * u * u * t * c.p1.x + 3 * u * t * t * c.p2.x + t * t * t * c.p3.x, y: u * u * u * c.p0.y + 3 * u * u * t * c.p1.y + 3 * u * t * t * c.p2.y + t * t * t * c.p3.y }; }
/** 双钩箭头的三个点：一翼、尖、另一翼 */
export function headPoints(c: Curve, size = 0.136): string {
  let t = 0.97; let q = curveAt(c, t);
  while (Math.hypot(q.x - c.p3.x, q.y - c.p3.y) < size * 0.75 && t > 0.5) { t -= 0.02; q = curveAt(c, t); }
  const a = Math.atan2(c.p3.y - q.y, c.p3.x - q.x), w = 0.46;
  const p = (d: number) => `${f3(c.p3.x - size * Math.cos(a + d))},${f3(c.p3.y - size * Math.sin(a + d))}`;
  if (c.e === 1) {
    // 鱼钩箭头只有一翼，留在弧线外侧
    const side = (c.p1.x - c.p0.x) * (c.p3.y - c.p0.y) - (c.p1.y - c.p0.y) * (c.p3.x - c.p0.x) > 0 ? -1 : 1;
    return `${p(w * side)} ${f3(c.p3.x)},${f3(c.p3.y)}`;
  }
  return `${p(w)} ${f3(c.p3.x)},${f3(c.p3.y)} ${p(-w)}`;
}
export function bounds(scenes: Scene[], curves: Curve[] = [], pad = 0.6) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const add = (x: number, y: number, r = 0) => { x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); };
  for (const s of scenes) { const c = context(s); for (const a of s.atoms) if (!a.hidden) { const l = c.labels.get(a.id)!; add(a.x + l.box.x0, a.y + l.box.y0); add(a.x + l.box.x1, a.y + l.box.y1); for (const d of l.discs) add(a.x + d.x, a.y + d.y, d.r); } }
  for (const c of curves) { for (let t = 0; t <= 1; t += 0.1) { const p = curveAt(c, t); add(p.x, p.y, 0.1); } for (const d of c.dots) add(d.x, d.y, 0.05); }
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
/** 一幅静态场景的 SVG 片段 */
export function sceneSvg(scene: Scene, curves: Curve[], ink: string, flow: string): string {
  const c = context(scene); let s = "";
  for (const p of bondPrims(c)) s += p.k === "line" ? `<line x1="${f3(p.x1)}" y1="${f3(p.y1)}" x2="${f3(p.x2)}" y2="${f3(p.y2)}" stroke="${ink}" stroke-width=".052" stroke-linecap="round"/>` : p.k === "poly" ? `<polygon points="${p.pts}" fill="${ink}"/>` : "";
  for (const p of labelPrims(c)) if (p.k === "dot") s += `<circle cx="${f3(p.x)}" cy="${f3(p.y)}" r=".045" fill="${ink}"/>`; else if (p.k === "text") s += `<text x="${f3(p.x)}" y="${f3(p.y)}" font-size="${f3(p.size)}" fill="${ink}" font-family="'Microsoft YaHei','微软雅黑',sans-serif">${esc(p.s)}</text>`;
  for (const k of curves) {
    for (const d of k.dots) s += `<circle cx="${f3(d.x)}" cy="${f3(d.y)}" r=".035" fill="${ink}"/>`;
    s += `<path d="${curvePath(k)}" fill="none" stroke="${flow}" stroke-width=".045" stroke-linecap="round"/><polyline points="${headPoints(k)}" fill="none" stroke="${flow}" stroke-width=".05" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  return s;
}
