// 整条机理排成一张图，每步一行：反应物 → 产物。用于导出。
import type { MechanismResult } from "./types";
import { bounds, sceneSvg } from "./draw";
const esc = (s: string) => s.replace(/[<&>"]/g, (c) => ({ "<": "&lt;", "&": "&amp;", ">": "&gt;", '"': "&quot;" })[c]!);
const FONT = "font-family=\"Arial,'PingFang SC','Microsoft YaHei',sans-serif\"";
export function mechanismSvg(res: MechanismResult): { svg: string; w: number; h: number } {
  let y = 1.1, w = 6, body = "";
  const steps = res.steps.filter((s) => s.before && s.after);
  for (const [k, s] of steps.entries()) {
    const b = bounds([s.before!], s.curves, 0.35), a = bounds([s.after!], [], 0.35), h = Math.max(b.h, a.h), mid = y + 0.6 + h / 2;
    const gap = Math.max(1.9, s.conditions.length * 0.32 + 0.6);
    body += `<text x=".4" y="${y + 0.35}" font-size=".38" fill="#4e5661" ${FONT}>${steps.length > 1 ? `${k + 1}. ` : ""}${esc(s.title)}</text>`;
    body += `<g transform="translate(${0.4 - b.x},${mid - b.h / 2 - b.y})">${sceneSvg(s.before!, s.curves, "#111", "#c4212f")}</g>`;
    const x = b.w + 0.5;
    body += `<path d="M${x},${mid} h${gap - 0.3} m-.24,-.13 l.24,.13 l-.24,.13" fill="none" stroke="#111" stroke-width=".05" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (s.conditions) body += `<text x="${x + gap / 2 - 0.15}" y="${mid - 0.2}" font-size=".32" text-anchor="middle" fill="#111" ${FONT}>${esc(s.conditions)}</text>`;
    body += `<g transform="translate(${x + gap - a.x},${mid - a.h / 2 - a.y})">${sceneSvg(s.after!, [], "#111", "#c4212f")}</g>`;
    w = Math.max(w, x + gap + a.w + 0.3); y += h + 1;
  }
  const W = Math.round(w * 44), H = Math.round(y * 44);
  const title = `<text x=".4" y=".7" font-size=".5" font-weight="700" fill="#111" ${FONT}>${esc(res.title)}</text>`;
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(2)} ${y.toFixed(2)}" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#fff"/>${title}${body}</svg>`, w: W, h: H };
}
