import { bkey, siteAtoms, type MechanismInput, type MechanismResult, type Scene, type StepResult } from "./types";

export interface MechanismDisplaySpecies {
  smi: string;
  maps: number[];
  index: number;
  role: "main" | "above" | "visible" | "hidden";
}

export interface MechanismDisplayStep {
  reactants: MechanismDisplaySpecies[];
  products: MechanismDisplaySpecies[];
}

interface Species {
  smi: string;
  maps: number[];
  index: number;
  mapped: boolean;
  heavy: number[];
  carbons: number[];
  carbonOxide: boolean;
  radical: boolean;
}

type SceneBond = Scene["bonds"][number];

interface Frame {
  reactants: Species[];
  products: Species[];
  spectatorReactants: Set<Species>;
  spectatorProducts: Set<Species>;
  heavyChanges: SceneBond[];
  targets: Set<number>;
}

const mappedAtoms = (smi: string) => [...smi.matchAll(/\[\d*([A-Z][a-z]?|[a-z]+|\*)[^\]]*?:(\d+)\]/g)];
const atomCount = (smi: string) => [...smi.matchAll(/\[[^\]]+\]|Cl|Br|[BCNOPSFIbcnops*]/g)].length;
const nitrogenGas = (smi: string) => /^(?:N|\[N:\d+\])#(?:N|\[N:\d+\])$/.test(smi);

function speciesOnSide(smiles: string[], scene: Scene | null): Species[] {
  const atoms = new Map(scene?.atoms.map(atom => [atom.id, atom]));
  const isCarbonOxide = ([carbon, ...otherCarbons]: number[], heavy: number[]) => {
    if (carbon === undefined || otherCarbons.length || heavy.length < 3 || heavy.length > 4 || atoms.get(carbon)?.h !== 0) return false;
    const bonds = scene?.bonds.filter(({ a, b }) => a === carbon || b === carbon) ?? [];
    return bonds.length === heavy.length - 1 && bonds.some(bond => bond.order > 1)
      && bonds.every(({ a, b }) => atoms.get(a === carbon ? b : a)?.el === "O");
  };
  const unmapped = new Map<number, number[]>();
  for (const atom of atoms.values()) {
    if (atom.id >= 0) continue;
    const fragment = unmapped.get(atom.frag) ?? [];
    fragment.push(atom.id);
    unmapped.set(atom.frag, fragment);
  }
  // Net steps assign descending negative IDs as they parse the original input.
  const unmappedInInputOrder = [...unmapped.values()].map(maps => maps.sort((a, b) => b - a))
    .sort((a, b) => b[0] - a[0]);
  return smiles.flatMap((smi, index) => {
    const mapped = mappedAtoms(smi).length > 0;
    const ids = mapped ? undefined : unmappedInInputOrder.shift();
    const fragments = smi.split(".");
    const counted = mapped || !ids || ids.length === fragments.reduce((sum, part) => sum + atomCount(part), 0);
    const groups = (counted ? fragments : [smi]).map((part, key) => ({ part, key, size: atomCount(part) }));
    let offset = 0;
    const parsed = groups.map(({ part, key, size }) => {
      const labels = mappedAtoms(part);
      const maps = mapped ? labels.map(label => Number(label[2])) : ids?.slice(offset, offset + size) ?? [];
      offset += size;
      const element = (id: number, i: number) => (atoms.get(id)?.el ?? labels[i]?.[1] ?? "").toUpperCase();
      const heavy = maps.filter((id, i) => element(id, i) !== "H");
      const carbons = maps.filter((id, i) => element(id, i) === "C");
      const radical = maps.some(id => (atoms.get(id)?.rad ?? 0) > 0);
      return { key, smi: part, index, maps, mapped, heavy, carbons, carbonOxide: isCarbonOxide(carbons, heavy), radical };
    });
    // Ring numbers can connect SMILES across a dot. Preserve the connected structure in that case.
    const owners = new Map(parsed.flatMap(piece => piece.maps.map(id => [id, piece.key] as const)));
    const connected = parsed.length > 1 && scene?.bonds.some(({ a, b }) => owners.has(a) && owners.has(b) && owners.get(a) !== owners.get(b));
    if (!connected) return parsed;
    const heavy = parsed.flatMap(piece => piece.heavy), carbons = parsed.flatMap(piece => piece.carbons);
    return [{ smi, index, mapped, maps: parsed.flatMap(piece => piece.maps), heavy, carbons,
      carbonOxide: isCarbonOxide(carbons, heavy), radical: parsed.some(piece => piece.radical) }];
  });
}

function changes(step: StepResult | undefined) {
  const arrows = step?.arrows ?? [];
  const moved = new Set(arrows.flatMap(arrow => [...siteAtoms(arrow.from), ...siteAtoms(arrow.to), arrow.focus]));
  const active = new Set(moved);
  const targets = new Set<number>();
  const heavyChanges: SceneBond[] = [];
  if (!step?.before || !step.after) return { active, moved, heavyChanges, targets };

  const before = new Map(step.before.atoms.map(atom => [atom.id, atom]));
  const after = new Map(step.after.atoms.map(atom => [atom.id, atom]));
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const left = before.get(id), right = after.get(id);
    if (!left || !right || left.el !== right.el || left.charge !== right.charge || left.h !== right.h || left.rad !== right.rad) active.add(id);
  }

  const heavy = (id: number) => (before.get(id) ?? after.get(id))?.el !== "H";
  const bondMap = (bonds: SceneBond[]) => new Map(bonds.map(bond => [bkey(bond.a, bond.b), bond]));
  const left = bondMap(step.before.bonds), right = bondMap(step.after.bonds);
  for (const key of new Set([...left.keys(), ...right.keys()])) {
    const a = left.get(key), b = right.get(key);
    if (a?.order === b?.order) continue;
    const bond = (a ?? b)!;
    active.add(bond.a);
    active.add(bond.b);
    // Negative IDs are generated for legacy unmapped net steps, with no correspondence across sides.
    if (bond.a > 0 && bond.b > 0 && heavy(bond.a) && heavy(bond.b)) heavyChanges.push(bond);
  }
  for (const arrow of arrows) {
    if (arrow.to.kind === "bond" && heavy(arrow.to.a) && heavy(arrow.to.b) && !left.has(bkey(arrow.to.a, arrow.to.b))) targets.add(arrow.focus);
  }
  return { active, moved, heavyChanges, targets };
}

function spectators(side: Species[], other: Species[], active: Set<number>, moved: Set<number>) {
  const matched = new Set<Species>();
  return new Set(side.filter(species => {
    if (species.maps.some(id => moved.has(id))) return false;
    const same = other.find(candidate => {
      if (matched.has(candidate) || species.mapped !== candidate.mapped) return false;
      if (candidate.smi === species.smi) return true;
      return species.mapped && !/[@/\\]/.test(candidate.smi + species.smi)
        && species.maps.length === candidate.maps.length && species.maps.every(id => candidate.maps.includes(id) && !active.has(id));
    });
    if (same) matched.add(same);
    return Boolean(same);
  }));
}

function participants(side: Species[], spectatorsOnSide: Set<Species>) {
  const active = side.filter(species => !spectatorsOnSide.has(species));
  return active.length ? active : [...side];
}

function lineage(species: Species, target: Species | undefined) {
  if (!target) return 0;
  if (!species.mapped && !target.mapped && species.smi === target.smi) return 1;
  return species.heavy.filter(id => target.heavy.includes(id)).length;
}

function productChange(species: Species, frame: Frame) {
  const internal = frame.heavyChanges.filter(({ a, b }) => species.heavy.includes(a) && species.heavy.includes(b));
  return { internal: internal.length, skeleton: internal.some(({ a, b }) => species.carbons.includes(a) || species.carbons.includes(b)) };
}

function mainProduct(frame: Frame, nextMain: Species | undefined) {
  const candidates = participants(frame.products, frame.spectatorProducts)
    .map(species => ({ species, onward: lineage(species, nextMain), ...productChange(species, frame) }));
  // Carbon dioxide, carbonate and nitrogen can gain a heavy bond while the organic product just takes a proton.
  const organicCarbons = Math.max(0, ...candidates.map(({ species }) => species.carbonOxide ? 0 : species.carbons.length));
  const followsMainLine = ({ species, onward }: typeof candidates[number]) => {
    // Reuse of a small chain carrier should not displace the organic product.
    if (species.radical && species.carbons.length < organicCarbons) return false;
    return onward > 0 || organicCarbons === 0 || (!species.carbonOxide && !nitrogenGas(species.smi));
  };
  return candidates.filter(followsMainLine)
    .sort((a, b) => b.onward - a.onward || Number(b.skeleton) - Number(a.skeleton) || b.internal - a.internal)[0]?.species;
}

function mainReactant(frame: Frame, product: Species | undefined, previous: Frame | undefined) {
  const origin = previous ? participants(previous.products, previous.spectatorProducts) : [];
  const carried = (species: Species) => Math.max(0, ...origin.map(prior => lineage(species, prior)));
  const target = (species: Species) => Number(species.heavy.some(id => frame.targets.has(id)));
  const leadsToProduct = (species: Species) => Number(lineage(species, product) > 0);
  return participants(frame.reactants, frame.spectatorReactants).sort((a, b) =>
    leadsToProduct(b) - leadsToProduct(a) || carried(b) - carried(a) ||
    target(b) - target(a) || lineage(b, product) - lineage(a, product))[0];
}

/** Presentation roles for the same audited structures on the website and in fallback drawings. */
export function mechanismDisplay(input: MechanismInput, result: Pick<MechanismResult, "steps">): MechanismDisplayStep[] {
  const frames: Frame[] = input.steps.map((step, i) => {
    const plotted = result.steps[i];
    const reactants = speciesOnSide(step.reactants, plotted?.before ?? null);
    const products = speciesOnSide(step.products, plotted?.after ?? null);
    const { active, moved, heavyChanges, targets } = changes(plotted);
    return { reactants, products, heavyChanges, targets,
      spectatorReactants: spectators(reactants, products, active, moved), spectatorProducts: spectators(products, reactants, active, moved) };
  });
  const trajectory: Array<{ reactant?: Species; product?: Species }> = [];
  for (let i = frames.length - 1; i >= 0; i--) {
    const product = mainProduct(frames[i], trajectory[i + 1]?.reactant);
    trajectory[i] = { reactant: mainReactant(frames[i], product, frames[i - 1]), product };
  }

  const sortMain = (species: Species[], main: Species | undefined) => [
    ...(main ? [main] : []), ...species.filter(entry => entry !== main),
  ];
  const withRole = ({ smi, maps, index }: Species, role: MechanismDisplaySpecies["role"]): MechanismDisplaySpecies =>
    ({ smi, maps, index, role });
  return frames.map((frame, i) => {
    const { reactant, product } = trajectory[i];
    const next = frames[i + 1];
    const accompanyingProduct = (species: Species) => {
      if (frame.spectatorProducts.has(species)) return false;
      if (next && species.carbons.length > 0 && participants(next.reactants, next.spectatorReactants).some(nextReactant => lineage(species, nextReactant) > 0)) return true;
      if (!next && nitrogenGas(species.smi)) return true;
      if (next || !product) return false;
      if (species.carbons.length >= 3 && species.carbons.length === product.carbons.length) return true;
      if (species.carbons.length < 2 || product.carbons.length < 2) return false;
      const split = frame.heavyChanges.some(({ a, b }) =>
        (species.heavy.includes(a) && product.heavy.includes(b)) || (species.heavy.includes(b) && product.heavy.includes(a)));
      return split || (productChange(species, frame).skeleton && productChange(product, frame).skeleton);
    };
    return {
      reactants: sortMain(frame.reactants, reactant).map(species => withRole(species,
        species === reactant ? "main" : frame.spectatorReactants.has(species) ? "hidden" : "above")),
      products: sortMain(frame.products, product).map(species => withRole(species,
        species === product ? "main" : accompanyingProduct(species) ? "visible" : "hidden")),
    };
  });
}
