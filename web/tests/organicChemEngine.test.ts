import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { explainFailures, runMechanism, type RD } from "../src/views/search/chem/engine/index";
import { mechanismSvg } from "../src/views/search/chem/engine/figure";
import { chem } from "../src/views/search/chem/formula";
import { ORGANIC_LIBRARY } from "../../server/src/services/organicChem/library";

const rd = await (createRequire(import.meta.url)("@rdkit/rdkit") as () => Promise<RD>)();
const one = (reactants: string[], products: string[]) => ({ id: "t", title: "t", steps: [{ title: "t", reactants, products }] });

for (const item of ORGANIC_LIBRARY) {
  test(`内置机理推得出箭头并通过核对：${item.title}`, () => {
    const result = runMechanism(rd, item);
    assert.deepEqual(explainFailures(result), []);
    assert.equal(result.verdict, "pass");
    for (const step of result.steps) {
      assert.ok(step.arrows.length > 0);
      assert.equal(step.curves.length, step.arrows.length);
      for (const curve of step.curves) for (const point of [curve.p0, curve.p1, curve.p2, curve.p3]) assert.ok(Number.isFinite(point.x + point.y));
    }
    assert.match(mechanismSvg(result).svg, /^<svg /u);
  });
}

test("亚胺离子、质子化羰基失去 α-H 是正常的一步，普通烷基 C–H 给水仍要拦", () => {
  const water = ["[OH2:9]", "[H:8][OH2+:9]"];
  const cases: Array<[string, string, string]> = [
    ["烯胺", "[CH3:1][N+:2]([CH3:3])=[C:4]([CH3:5])[CH2:6][H:8]", "[CH3:1][N:2]([CH3:3])[C:4]([CH3:5])=[CH2:6]"],
    ["烯醇", "[CH3:1][C:2](=[OH+:3])[CH2:4][H:8]", "[CH3:1][C:2]([OH:3])=[CH2:4]"],
  ];
  for (const [name, from, to] of cases) assert.notEqual(runMechanism(rd, one([from, water[0]], [to, water[1]])).verdict, "reject", name);
  assert.equal(runMechanism(rd, one(["[CH3:1][CH2:2][H:8]", water[0]], ["[CH3:1][CH2-:2]", water[1]])).verdict, "reject");
});

test("合成路线的净反应步骤不要编号也画得出来，经验规则只提示不拦", () => {
  const route = runMechanism(rd, { id: "s", title: "由苯合成苯乙酮", steps: [{ title: "傅克酰基化", step_kind: "net", conditions: "AlCl₃", reactants: ["c1ccccc1", "CC(=O)Cl"], products: ["CC(=O)c1ccccc1", "Cl"] }] } as any);
  assert.notEqual(route.verdict, "reject", JSON.stringify(explainFailures(route)));
  assert.ok(route.steps[0].before && route.steps[0].after);
  assert.match(mechanismSvg(route).svg, /^<svg /u);
  const uphill = one(["[CH3:1][CH2:2][H:8]", "[OH2:9]"], ["[CH3:1][CH2-:2]", "[H:8][OH2+:9]"]);
  assert.equal(runMechanism(rd, uphill).verdict, "reject");
  assert.notEqual(runMechanism(rd, uphill, { strictRules: false }).verdict, "reject");
});

test("错误的机理要被拦下", () => {
  const cases: Array<[string, string[], string[]]> = [
    ["五价碳", ["[OH-:1]", "[CH3:2][Br:3]"], ["[OH:1][CH3-:2][Br:3]"]],
    ["氢不守恒", ["[OH-:1]", "[CH3:2][Br:3]"], ["[OH:1][CH2:2]", "[Br-:3]"]],
    ["SN2 构型保持", ["[SH-:1]", "[CH3:2][C@H:3]([CH2:4][CH3:5])[Br:6]"], ["[CH3:2][C@H:3]([CH2:4][CH3:5])[SH:1]", "[Br-:6]"]],
    ["溴苯直接 SN2", ["[OH-:1]", "[c:2]1([Br:3])[cH:4][cH:5][cH:6][cH:7][cH:8]1"], ["[OH:1][c:2]1[cH:4][cH:5][cH:6][cH:7][cH:8]1", "[Br-:3]"]],
    ["写坏的 SMILES", ["[OH-:1", "x"], ["y"]],
  ];
  for (const [name, reactants, products] of cases) {
    const result = runMechanism(rd, one(reactants, products));
    assert.equal(result.verdict, "reject", name);
    assert.ok(explainFailures(result).length > 0, name);
  }
});

test("文字里的化学式补下标，反应名不动", () => {
  assert.equal(chem("H2SO4 和 CH3OH，SN2、E1"), "H₂SO₄ 和 CH₃OH，SN2、E1");
});
