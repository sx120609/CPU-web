import { bounds } from "./draw";
import type { MechanismDisplayStep } from "./mechanism-display";
import { routeArrows } from "./route";
import type { Curve, Scene, StepResult } from "./types";
import { siteAtoms } from "./types";

export interface ReactionArrow { x1: number; x2: number; y: number }
export interface MechanismFigureStep { before: Scene; after: Scene; curves: Curve[]; curveIndices: number[]; arrow: ReactionArrow; conditionY: number }

export function reactionArrowPath({ x1, x2, y }: ReactionArrow): string {
  return `M${x1},${y} h${x2 - x1} m-.24,-.13 l.24,.13 l-.24,.13`;
}

function select(scene: Scene, maps: number[]): Scene {
  const ids = new Set(maps);
  return { atoms: scene.atoms.filter(a => ids.has(a.id)).map(a => ({ ...a, frag: 0 })), bonds: scene.bonds.filter(b => ids.has(b.a) && ids.has(b.b)) };
}

function place(scene: Scene, box: ReturnType<typeof bounds>, left: number, centerY: number, frag: number): Scene {
  const dx = left - box.x, dy = centerY - box.y - box.h / 2;
  return { atoms: scene.atoms.map(a => ({ ...a, x: a.x + dx, y: a.y + dy, frag })), bonds: scene.bonds };
}

function structures(scene: Scene, items: MechanismDisplayStep["reactants"]) {
  return items.filter(item => item.role !== "hidden").flatMap(item => {
    const part = select(scene, item.maps);
    return part.atoms.some(a => !a.hidden) ? [{ scene: part, box: bounds([part], [], 0.08) }] : [];
  });
}

export function mechanismFigureStep(step: StepResult, display?: MechanismDisplayStep): MechanismFigureStep | null {
  if (!step.before || !step.after || !display) return null;
  const [main, ...reagents] = structures(step.before, display.reactants);
  const products = structures(step.after, display.products);
  if (!main || !products.length) return null;

  const gap = 0.45;
  const reagentWidth = reagents.reduce((w, reagent) => w + reagent.box.w, 0) + gap * Math.max(0, reagents.length - 1);
  const arrowWidth = Math.max(1.6, reagentWidth + 0.65, step.conditions.length * 0.32 + 0.6);
  const x1 = main.box.w + 0.55;
  const arrow = { x1, x2: x1 + arrowWidth, y: 0 };
  const before = place(main.scene, main.box, 0, 0, 0);
  let x = x1 + (arrowWidth - reagentWidth) / 2;
  for (const [i, { scene, box }] of reagents.entries()) {
    const reagent = place(scene, box, x, -0.53 - box.h / 2, i + 1);
    before.atoms.push(...reagent.atoms);
    before.bonds.push(...reagent.bonds);
    x += box.w + gap;
  }
  const after: Scene = { atoms: [], bonds: [] };
  x = arrow.x2 + 0.45;
  for (const [i, { scene, box }] of products.entries()) {
    const product = place(scene, box, x, 0, i);
    after.atoms.push(...product.atoms);
    after.bonds.push(...product.bonds);
    x += box.w + gap;
  }
  const visible = new Set(before.atoms.filter(a => !a.hidden).map(a => a.id));
  const routed = step.arrows.flatMap((arrow, index) => [arrow.focus, ...siteAtoms(arrow.from), ...siteAtoms(arrow.to)].every(id => visible.has(id)) ? [{ arrow, index }] : []);
  const curves = routeArrows(before, routed.map(a => a.arrow), { x1: arrow.x1, x2: arrow.x2, y1: arrow.y, y2: arrow.y });
  return { before, after, arrow, curves, curveIndices: routed.map(a => a.index), conditionY: reagents.length ? 0.46 : -0.2 };
}
