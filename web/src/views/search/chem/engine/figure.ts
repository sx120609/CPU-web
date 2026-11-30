// 整条机理排成一张图，用于导出：像论文里的路线图那样一个中间体接一个中间体，
// 弯箭头画在中间体上，条件写在反应箭头上面，离开的分子写在下面。
import type { MechanismResult, Scene } from "./types";
import { bounds, sceneSvg } from "./draw";
import { chem } from "../formula";

const esc = (s: string) => s.replace(/[<&>"]/g, (c) => ({ "<": "&lt;", "&": "&amp;", ">": "&gt;", '"': "&quot;" })[c]!);
export const FIGURE_FONT = "'HarmonyOS Sans SC','PingFang SC','Noto Sans SC','Microsoft YaHei',sans-serif";
const INK = "#1f1e1d", MUTED = "#75716a", FLOW = "#c2412d", ACCENT = "#0f766e", PAGE = "#f4f2ec", PANEL = "#fffefb", LINE = "#e4e0d6";
/** 一个键长在 1 倍图里的像素数。 */
const UNIT = 40;

export interface FigureText { s: string; x: number; y: number; size: number; color: string; weight: 400 | 500 | 700; anchor: "start" | "middle" | "end" }
export interface Figure { svg: string; texts: FigureText[]; w: number; h: number; unit: number }

const textWidth = (s: string, size: number) => [...s].reduce((sum, c) => sum + (/[⺀-￯　-〿]/u.test(c) ? 1 : /[₀-₉⁺⁻]/u.test(c) ? 0.42 : /[A-Z]/.test(c) ? 0.68 : 0.55), 0) * size;
function wrap(s: string, size: number, width: number, lines: number) {
  const out: string[] = [""];
  for (const c of s) {
    const last = out[out.length - 1];
    if (last && textWidth(last + c, size) > width && !/[，。、；：）)]/u.test(c)) out.push(c);
    else out[out.length - 1] = last + c;
  }
  if (out.length > lines) return [...out.slice(0, lines - 1), out.slice(lines - 1).join("")];
  return out;
}

interface Cell { body: string; x0: number; y0: number; w: number; h: number; width: number; no: string; caption: string[]; arrow: { w: number; top: string; bottom: string } | null }

/** 最后只画主产物；离开的分子写在箭头下面。 */
function mainProduct(scene: Scene, main: number[]): Scene {
  const frags = new Set(scene.atoms.filter((a) => main.includes(a.id)).map((a) => a.frag));
  if (!frags.size) return scene;
  const atoms = scene.atoms.filter((a) => frags.has(a.frag)), ids = new Set(atoms.map((a) => a.id));
  return { atoms, bonds: scene.bonds.filter((b) => ids.has(b.a) && ids.has(b.b)) };
}

export function mechanismFigure(res: MechanismResult): Figure {
  const steps = res.steps.filter((s) => s.before && s.after);
  const CAP = 0.36, COND = 0.3;
  const cells: Cell[] = steps.map((s, k) => {
    const b = bounds([s.before!], s.curves, 0.15);
    const width = Math.max(b.w, 4.2, Math.min(7, textWidth(chem(s.title), CAP) + 0.75));
    const top = chem(s.conditions), bottom = s.byproducts.length ? `− ${s.byproducts.map((f) => chem(f.replace(/^H([₂₃₄2-4]?)N(?=[⁺+]|$)/u, "NH$1")) + (/^(?:H|Cl|Br|I)$/u.test(f) && s.arrows.some((x) => x.e === 1) ? "·" : "")).join("，")}` : "";
    return { body: sceneSvg(s.before!, s.curves, INK, FLOW), x0: b.x, y0: b.y, w: b.w, h: b.h, width, no: String(k + 1), caption: wrap(chem(s.title), CAP, width - 0.55, 2), arrow: { w: Math.max(1.7, textWidth(top, COND) + 0.5, textWidth(bottom, COND) + 0.5), top, bottom } };
  });
  const end = steps.at(-1);
  if (end) {
    const scene = mainProduct(end.after!, end.main), b = bounds([scene], [], 0.15);
    cells.push({ body: sceneSvg(scene, [], INK, FLOW), x0: b.x, y0: b.y, w: b.w, h: b.h, width: Math.max(b.w, 2.6), no: "", caption: ["产物"], arrow: null });
  }
  // 换行：试几种行宽，挑长宽比顺眼、末行不太空的
  const GAP = 0.45;
  const pack = (limit: number) => {
    const rows: Cell[][] = []; let used = 0;
    for (const c of cells) {
      const need = c.width + (c.arrow ? c.arrow.w + GAP * 2 : 0);
      if (rows.length && used + need <= limit) { rows[rows.length - 1].push(c); used += need; } else { rows.push([c]); used = need; }
    }
    return rows;
  };
  const rowW = (row: Cell[]) => row.reduce((s, c) => s + c.width + (c.arrow ? c.arrow.w + GAP * 2 : 0), 0);
  const capH = (row: Cell[]) => Math.max(...row.map((c) => c.caption.length)) * 0.52 + 0.25;
  const rowH = (row: Cell[]) => Math.max(...row.map((c) => c.h), 1.5) + 0.35 + capH(row);
  const ROWGAP = 0.75;
  let best = { rows: [] as Cell[][], w: 0, h: 0, score: Infinity };
  const total = rowW(cells);
  for (let limit = cells.length <= 3 && total <= 24 ? 24 : 12; limit <= 40; limit += 1) {
    const rows = pack(limit); if (!rows.length) break;
    const w = Math.max(...rows.map(rowW)), h = rows.reduce((s, r) => s + rowH(r), 0) + ROWGAP * (rows.length - 1);
    const ratio = w / (h + 3.4), empty = rows.length > 1 ? rows.reduce((s, r) => s + 1 - rowW(r) / w, 0) / rows.length : 0;
    const score = Math.abs(Math.log(ratio / 1.3)) + empty * 1.1;
    if (score < best.score) best = { rows, w, h, score };
  }
  const M = 1.1, P = 0.95, inner = Math.max(best.w, 11);
  const W = inner + (M + P) * 2;
  const texts: FigureText[] = []; let svg = "";
  const text = (s: string, x: number, y: number, size: number, o: Partial<FigureText> = {}) => { if (s) texts.push({ s, x, y, size, color: INK, weight: 400, anchor: "start", ...o }); };
  // 题头
  text(chem(res.title), M, M + 0.62, 0.78, { weight: 700 });
  let y = M + 0.95;
  if (res.subtitle) { text(chem(res.subtitle), M, y + 0.42, 0.4, { color: MUTED }); y += 0.62; }
  y += 0.4;
  const panelTop = y, panelH = best.h + P * 2 - 0.25;
  svg += `<rect x="${M}" y="${panelTop}" width="${W - M * 2}" height="${panelH.toFixed(3)}" rx=".42" fill="${PANEL}" stroke="${LINE}" stroke-width=".03"/>`;
  y += P;
  for (const row of best.rows) {
    const sceneH = Math.max(...row.map((c) => c.h), 1.5), mid = y + sceneH / 2, capY = y + sceneH + 0.35;
    // 排满的行摊开间距，末行靠左
    const slack = inner - rowW(row), arrows = row.filter((c) => c.arrow).length;
    const last = row === best.rows.at(-1);
    const spread = arrows && (best.rows.length > 1 ? !last || slack / inner < 0.18 : false) ? Math.min(1.8, slack / arrows) : 0;
    let x = M + P + (best.rows.length === 1 ? slack / 2 : 0);
    for (const c of row) {
      svg += `<g transform="translate(${(x + (c.width - c.w) / 2 - c.x0).toFixed(3)},${(mid - c.h / 2 - c.y0).toFixed(3)})">${c.body}</g>`;
      // 步骤名居中在结构下面，编号跟在前面
      const lines = c.caption, lead = c.no ? 0.5 : 0, wide = Math.max(...lines.map((l) => textWidth(l, CAP)));
      const left = x + (c.width - wide - lead) / 2 + lead;
      if (c.no) text(c.no, left - 0.22, capY + 0.36, CAP, { color: FLOW, weight: 700, anchor: "end" });
      lines.forEach((l, i) => text(l, left, capY + 0.36 + i * 0.52, CAP, c.no ? { weight: 500 } : { color: ACCENT, weight: 700 }));
      x += c.width;
      if (c.arrow) {
        const len = c.arrow.w + spread, x1 = x + GAP, x2 = x1 + len;
        svg += `<path d="M${x1.toFixed(3)},${mid.toFixed(3)} H${(x2 - 0.06).toFixed(3)}" stroke="${INK}" stroke-width=".05" stroke-linecap="round" fill="none"/><path d="M${x2.toFixed(3)},${mid.toFixed(3)} l-.3,-.12 l.07,.12 l-.07,.12 Z" fill="${INK}"/>`;
        text(c.arrow.top, (x1 + x2) / 2 - 0.1, mid - 0.2, COND, { anchor: "middle" });
        text(c.arrow.bottom, (x1 + x2) / 2 - 0.1, mid + 0.46, COND, { anchor: "middle", color: MUTED });
        x = x2 + GAP;
      }
    }
    y += rowH(row) + ROWGAP;
  }
  y = panelTop + panelH;
  // 落款
  const H = y + 1.5, fy = y + 0.86;
  svg += `<g transform="translate(${M},${(fy - 0.36).toFixed(3)}) scale(.02)" fill="${ACCENT}"><path d="M12 2.5c.6 4.6 2.9 6.9 7.5 7.5-4.6.6-6.9 2.9-7.5 7.5-.6-4.6-2.9-6.9-7.5-7.5 4.6-.6 6.9-2.9 7.5-7.5Z"/><path d="M18.5 15.5c.25 1.9 1.1 2.75 3 3-1.9.25-2.75 1.1-3 3-.25-1.9-1.1-2.75-3-3 1.9-.25 2.75-1.1 3-3Z"/></g>`;
  text("拾间AI", M + 0.6, fy, 0.34, { weight: 700 });
  text(res.id === "ai" ? "AI 生成，未经审核" : "cputime.cn", W - M, fy, 0.3, { color: MUTED, anchor: "end" });
  const w = Math.round(W * UNIT), h = Math.round(H * UNIT);
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W.toFixed(3)} ${H.toFixed(3)}" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${PAGE}"/>${svg}</svg>`,
    texts, w, h, unit: UNIT,
  };
}

/** 文字也写进 SVG 的完整版；画到画布时文字单独写，好用上网页里加载的字体。 */
export function mechanismSvg(res: MechanismResult): { svg: string; w: number; h: number } {
  const f = mechanismFigure(res);
  const body = f.texts.map((t) => `<text x="${t.x.toFixed(3)}" y="${t.y.toFixed(3)}" font-size="${t.size}" font-weight="${t.weight}" fill="${t.color}" text-anchor="${t.anchor}" font-family="${FIGURE_FONT}">${esc(t.s)}</text>`).join("");
  return { svg: f.svg.replace(/<\/svg>$/, `${body}</svg>`), w: f.w, h: f.h };
}
