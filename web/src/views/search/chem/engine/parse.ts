import type { Atom, Bond, Species, StepInput } from "./types";

export interface RDMol { get_v3Kmolblock(): string; get_json(): string; get_stereo_tags(): string; set_new_coords(prefer?: boolean): boolean; delete(): void }
export interface RD { get_mol(s: string, opts?: string): RDMol | null; version(): string }

export class ParseError extends Error {}
export const VALENCE: Record<string, number> = { H: 1, Li: 1, Na: 1, K: 1, Mg: 2, B: 3, Al: 3, C: 4, Si: 4, N: 5, P: 5, O: 6, S: 6, Se: 6, F: 7, Cl: 7, Br: 7, I: 7 };

interface Tetrahedron { neighbors: number[]; parity: number }
export type ParsedSpecies = Species & { tetrahedra?: ReadonlyMap<number, Tetrahedron> };

export function permutationParity(ids: readonly number[]): number {
  let parity = 1;
  for (let i = 1; i < ids.length; i++) {
    for (let j = 0; j < i; j++) if (ids[j] > ids[i]) parity = -parity;
  }
  return parity;
}

export function potentialStereoCenters(rd: RD, species: Species): Set<number> | null {
  let mol: RDMol | null = null;
  try {
    // 映射号只用于追踪原子，不能把化学等价的取代基当作不同。
    mol = rd.get_mol(species.smi.replace(/:\d+\]/g, "]"), JSON.stringify({ removeHs: false }));
    if (!mol) return null;
    const { CIP_atoms }: { CIP_atoms: [number, string][] } = JSON.parse(mol.get_stereo_tags());
    return new Set(CIP_atoms.map(([index]) => species.atoms[index].id));
  } catch {
    return null;
  } finally {
    mol?.delete();
  }
}

/** 芳香键的所有 Kekulé 写法（双键位置的不同分配）。 */
function kekuleForms(bonds: Bond[]): number[][] {
  const base = bonds.map((b) => b.order);
  const arom = bonds.map((b, i) => ({ b, i })).filter((x) => x.b.arom);
  if (!arom.length) return [base];
  const need = new Set<number>();
  for (const { b } of arom) if (b.order === 2) { need.add(b.a); need.add(b.b); }
  const forms: number[][] = [];
  const pick = (left: Set<number>, cur: Set<number>) => {
    if (forms.length >= 6) return;
    if (!left.size) { forms.push(base.map((o, i) => (bonds[i].arom ? (cur.has(i) ? 2 : 1) : o))); return; }
    const v = Math.min(...left);
    for (const { b, i } of arom) {
      const other = b.a === v ? b.b : b.b === v ? b.a : 0;
      if (!other || !left.has(other)) continue;
      const nl = new Set(left); nl.delete(v); nl.delete(other);
      pick(nl, new Set(cur).add(i));
    }
  };
  pick(need, new Set());
  const same = (f: number[]) => f.every((o, i) => o === base[i]);
  return [base, ...forms.filter((f) => !same(f))];
}

/** 按键级和电荷算孤对电子数；算不出整数就是价态不合理。 */
export function lonePairs(a: { el: string; charge: number; h: number; rad: number }, orderSum: number): number {
  const v = VALENCE[a.el];
  if (v === undefined) throw new ParseError(`还不支持元素 ${a.el}`);
  const rest = v - a.charge - orderSum - a.h - a.rad;
  if (rest < 0 || rest % 2) throw new ParseError(`${a.el} 的价态不合理`);
  return rest / 2;
}

/** plain：不要求编号，只用来画结构式 */
export function parseSpecies(rd: RD, smi: string, plain = false, step?: Pick<StepInput, "singlet_carbenes">): ParsedSpecies {
  let mol: RDMol | null = null;
  try { mol = rd.get_mol(smi, JSON.stringify({ removeHs: false })); } catch { mol = null; }
  if (!mol) throw new ParseError(`结构写法有误或价态不允许：${smi}`);
  try {
    const js = JSON.parse(mol.get_json());
    const jm = js.molecules[0];
    const da = js.defaults.atom;
    const ext = jm.extensions?.[0] ?? {};
    mol.set_new_coords();
    const lines: string[] = [];
    let carry = "";
    for (const raw of mol.get_v3Kmolblock().split("\n")) {
      if (!raw.startsWith("M  V30")) continue;
      const body = raw.slice(6).trimEnd();
      if (body.endsWith("-")) { carry += body.slice(0, -1); continue; }
      lines.push((carry + body).trim()); carry = "";
    }
    const atoms: Atom[] = []; const bonds: Bond[] = []; const idx: number[] = [0];
    let mode = "";
    for (const l of lines) {
      if (l.startsWith("BEGIN ")) { mode = l.slice(6); continue; }
      if (l.startsWith("END ")) { mode = ""; continue; }
      const t = l.split(/\s+/);
      if (mode === "ATOM") {
        const map = plain ? 1000 + Number(t[0]) : Number(t[5]);
        const j = jm.atoms[Number(t[0]) - 1] ?? {};
        const chg = /CHG=(-?\d+)/.exec(l);
        if (!map) throw new ParseError(`有原子没有编号：${smi}`);
        if (atoms.some((a) => a.id === map)) throw new ParseError(`编号 ${map} 重复：${smi}`);
        atoms.push({ id: map, el: t[1], charge: chg ? Number(chg[1]) : 0, h: j.impHs ?? da.impHs ?? 0, rad: j.nRad ?? da.nRad ?? 0, lp: 0, x: Number(t[2]) / 1.5, y: -Number(t[3]) / 1.5 });
        idx.push(map);
      } else if (mode === "BOND") {
        const cfg = /CFG=(\d)/.exec(l);
        const i = bonds.length;
        bonds.push({ a: idx[Number(t[2])], b: idx[Number(t[3])], order: Number(t[1]), wedge: cfg ? (cfg[1] === "1" ? 1 : cfg[1] === "3" ? -1 : 0) : 0, arom: (ext.aromaticBonds ?? []).includes(i) });
      }
    }
    for (const a of atoms) {
      const orderSum = bonds.reduce((s, b) => s + (b.a === a.id || b.b === a.id ? b.order : 0), 0);
      if (!plain && step?.singlet_carbenes?.includes(a.id) && a.el === "C" && a.charge === 0 && a.rad === 2 && orderSum + a.h === 2) a.rad = 0;
      a.lp = lonePairs(a, orderSum);
    }
    // 显式氢的键画短一点
    for (const b of bonds) for (const [h, x] of [[b.a, b.b], [b.b, b.a]]) {
      const ha = atoms.find((a) => a.id === h)!, xa = atoms.find((a) => a.id === x)!;
      if (ha.el !== "H") continue;
      ha.x = xa.x + (ha.x - xa.x) * 0.82; ha.y = xa.y + (ha.y - xa.y) * 0.82;
    }
    if (atoms.length > 70) throw new ParseError(`分子太大（${atoms.length} 个原子），最多 70 个`);
    const cip: Record<number, string> = {};
    for (const [i, c] of ext.cipCodes ?? []) cip[idx[i + 1]] = c;
    const tetrahedra = new Map<number, Tetrahedron>();
    if (smi.includes("@")) {
      const tags = new Map<number, string>();
      if (!plain && !/\d/.test(smi.replace(/\[[^\]]*\]/g, ""))) {
        for (const [, tag, id] of smi.matchAll(/\[[^\]@]*(@@?)(?=[H+\-:])[^\]]*:(\d+)\]/g)) tags.set(Number(id), tag);
      }
      for (const [i, atom] of atoms.entries()) {
        const stereo = jm.atoms[i]?.stereo;
        if (stereo !== "cw" && stereo !== "ccw") continue;
        const indices: number[] = [];
        for (const { atoms: [a, b] } of jm.bonds as { atoms: [number, number] }[]) {
          if (a === i) indices.push(b);
          else if (b === i) indices.push(a);
        }
        if (indices.length + atom.h !== 4 || atom.h > 1) continue;
        const tag = tags.get(atom.id);
        let parity = stereo === "cw" ? 1 : -1;
        if (tag) {
          // With no ring closures, neighbor order follows the atom order in SMILES.
          indices.sort((a, b) => a - b);
          parity = tag === "@@" ? 1 : -1;
          // SMILES puts the root's virtual H first. Move it to the last position.
          if (atom.h === 1 && indices[0] > i) parity = -parity;
        }
        // For ring closures, RDKit's JSON tag is relative to its JSON bond order.
        const neighbors = indices.map((index) => idx[index + 1]);
        parity *= permutationParity(neighbors);
        tetrahedra.set(atom.id, { neighbors: neighbors.sort((a, b) => a - b), parity });
      }
    }
    return { smi, atoms, bonds, kekule: kekuleForms(bonds), cip, tetrahedra };
  } finally { mol.delete(); }
}
