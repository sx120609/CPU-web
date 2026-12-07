// 完整机理图：整条机理排成一张路线图。每一步画主反应物和这一步的弯箭头，加进来的试剂画在反应箭头上方，
// 最后接上产物；放不下就换行，换行处的箭头留在行尾。
import { bounds } from "./draw";
import { mechanismDisplay } from "./mechanism-display";
import { mechanismFigureStep, type ReactionArrow } from "./mechanism-figure-layout";
import type { Curve, MechanismInput, MechanismResult, Pt, Scene } from "./types";

export interface SchemeCell { scene: Scene; curves: Curve[]; arrow: ReactionArrow | null; conditions: string; reagents: Set<number> }
export interface Scheme { cells: SchemeCell[]; x: number; y: number; w: number; h: number }

const move = (p: Pt, dx: number, dy: number) => ({ x: p.x + dx, y: p.y + dy });
function shift(cell: SchemeCell, dx: number, dy: number): SchemeCell {
  return {
    ...cell,
    scene: { atoms: cell.scene.atoms.map((a) => ({ ...a, x: a.x + dx, y: a.y + dy })), bonds: cell.scene.bonds },
    curves: cell.curves.map((c) => ({ ...c, p0: move(c.p0, dx, dy), p1: move(c.p1, dx, dy), p2: move(c.p2, dx, dy), p3: move(c.p3, dx, dy), dots: c.dots.map((d) => move(d, dx, dy)) })),
    arrow: cell.arrow ? { x1: cell.arrow.x1 + dx, x2: cell.arrow.x2 + dx, y: cell.arrow.y + dy } : null,
  };
}

/** 画不出的步骤（解析失败、没有排版）返回 null，界面退回逐步动画。 */
export function mechanismScheme(result: MechanismResult, input: MechanismInput, maxWidth = 24): Scheme | null {
  const display = mechanismDisplay(input, result);
  const steps = result.steps.map((step, k) => mechanismFigureStep(step, display[k]));
  if (!steps.length || steps.some((s) => !s)) return null;
  const cells: SchemeCell[] = steps.map((s, k) => ({
    // 主反应物在左（frag 0），试剂在箭头上方
    scene: s!.before,
    curves: s!.curves,
    arrow: s!.arrow,
    conditions: result.steps[k].conditions,
    reagents: new Set(s!.before.atoms.filter((a) => a.frag > 0).map((a) => a.id)),
  }));
  const last = steps.at(-1)!;
  const shiftX = last.arrow.x2 + 0.45;
  cells.push({ scene: { atoms: last.after.atoms.map((a) => ({ ...a, x: a.x - shiftX })), bonds: last.after.bonds }, curves: [], arrow: null, conditions: "", reagents: new Set() });
  // 每格的范围：结构、弯箭头和反应箭头
  const box = (c: SchemeCell) => {
    const b = bounds([c.scene], c.curves, 0.25);
    const x0 = b.x, x1 = Math.max(b.x + b.w, c.arrow ? c.arrow.x2 + 0.35 : -1e9);
    const y0 = Math.min(b.y, c.arrow ? c.arrow.y - 0.4 : 1e9), y1 = Math.max(b.y + b.h, c.arrow ? c.arrow.y + (c.conditions ? 0.75 : 0.4) : -1e9);
    return { x0, x1, y0, y1, w: x1 - x0 };
  };
  const boxes = cells.map(box);
  // 换行：按宽度装箱，反应箭头的 y 都在 0，同一行对齐在箭头上
  const rows: number[][] = [];
  let used = 0;
  for (const [i, b] of boxes.entries()) {
    if (rows.length && used + b.w <= maxWidth) { rows.at(-1)!.push(i); used += b.w + 0.3; } else { rows.push([i]); used = b.w + 0.3; }
  }
  const placed: SchemeCell[] = [];
  let y = 0, width = 0;
  for (const row of rows) {
    const top = Math.min(...row.map((i) => boxes[i].y0)), bottom = Math.max(...row.map((i) => boxes[i].y1));
    let x = 0;
    for (const i of row) { placed.push(shift(cells[i], x - boxes[i].x0, y - top)); x += boxes[i].w + 0.3; }
    width = Math.max(width, x - 0.3); y += bottom - top + 0.7;
  }
  return { cells: placed, x: -0.2, y: -0.2, w: width + 0.4, h: y - 0.7 + 0.4 };
}
