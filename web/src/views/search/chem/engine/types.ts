// 引擎的公共数据结构。原子一律用“原子编号”（SMILES 里的 :n）当身份，跨反应前后不变。
export type Level = "error" | "warn" | "note";
export interface Atom { id: number; el: string; charge: number; h: number; rad: number; lp: number; x: number; y: number }
/** wedge：1 朝前，-1 朝后，起点是 a */
export interface Bond { a: number; b: number; order: number; wedge: 0 | 1 | -1; arom?: boolean }
export interface Species { smi: string; atoms: Atom[]; bonds: Bond[]; kekule: number[][]; cip: Record<number, string> }
export interface Graph { atoms: Map<number, Atom>; bonds: Map<string, Bond> }
/** 电子所在的位置：孤对、单电子、化学键 */
export type Site = { kind: "lp"; atom: number } | { kind: "rad"; atom: number } | { kind: "bond"; a: number; b: number };
/** focus：电子最终去的原子 */
/** e：2 普通弯箭头，1 鱼钩箭头 */
export interface Arrow { from: Site; to: Site; focus: number; text: string; e: 1 | 2 }
export interface Finding { level: Level; code: string; title: string; detail: string; atoms: number[] }
export interface Check { key: string; title: string; ok: boolean; detail: string }
export interface StepInput {
  title: string; titleEn?: string; reactants: string[]; products: string[]; why?: string;
  conditions?: string; conditionsEn?: string; step_kind?: "net"; showProtonTransfer?: true;
  arrow_kind?: "resonance" | "equilibrium" | "reaction";
  singlet_carbenes?: number[]; // Atom-map numbers, on either side of the step.
}
export interface MechanismInput { id: string; title: string; titleEn?: string; subtitle?: string; steps: StepInput[]; answer?: string }
export interface Pt { x: number; y: number }
export interface PlacedAtom { id: number; el: string; charge: number; h: number; lp: number; rad: number; x: number; y: number; frag: number; hidden: boolean }
export interface PlacedBond { a: number; b: number; order: number; wedge: 0 | 1 | -1 }
export interface Scene { atoms: PlacedAtom[]; bonds: PlacedBond[] }
/** dots：孤对电子的两个点 */
export interface Curve { p0: Pt; p1: Pt; p2: Pt; p3: Pt; dots: Pt[]; e: 1 | 2 }
export interface StepResult {
  title: string; why: string; conditions: string;
  step_kind?: "net";
  ok: boolean; arrows: Arrow[]; curves: Curve[]; before: Scene | null; after: Scene | null;
  main: number[]; checks: Check[]; findings: Finding[]; roles: Record<number, string>; byproducts: string[];
}
export interface MechanismResult {
  id: string; title: string; subtitle: string; steps: StepResult[]; findings: Finding[];
  verdict: "pass" | "doubt" | "reject";
  timing: { parse: number; solve: number; layout: number; route: number; total: number };
}
export const bkey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
export const siteAtoms = (s: Site): number[] => (s.kind === "bond" ? [s.a, s.b] : [s.atom]);
export const siteKey = (s: Site): string => (s.kind === "bond" ? `b${bkey(s.a, s.b)}` : `${s.kind}${s.atom}`);
