import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { explainFailures, runMechanism, type RD } from "../src/views/search/chem/engine/index";
import { mechanismSvg } from "../src/views/search/chem/engine/figure";
import { mechanismScheme } from "../src/views/search/chem/engine/scheme";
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
    // 完整机理图：每步一格加产物，窄屏换行后仍不超宽
    for (const width of [24, 12]) {
      const scheme = mechanismScheme(result, item, width);
      assert.ok(scheme);
      assert.equal(scheme.cells.length, result.steps.length + 1);
      assert.ok(Number.isFinite(scheme.w + scheme.h) && scheme.w > 0 && scheme.h > 0);
      assert.equal(scheme.cells.at(-1)!.arrow, null);
    }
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
  const input = { id: "s", title: "由苯合成苯乙酮", steps: [{ title: "傅克酰基化", step_kind: "net", conditions: "AlCl₃", reactants: ["c1ccccc1", "CC(=O)Cl"], products: ["CC(=O)c1ccccc1", "Cl"] }] } as any;
  const route = runMechanism(rd, input);
  assert.notEqual(route.verdict, "reject", JSON.stringify(explainFailures(route)));
  assert.ok(route.steps[0].before && route.steps[0].after);
  assert.match(mechanismSvg(route).svg, /^<svg /u);
  assert.equal(mechanismScheme(route, input)?.cells.length, 2);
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

// 2026-12-02 线上“克莱森酯缩合的机理”的原样回答：碱性条件各步，最后单独一步 H3O+ 酸化
const claisen = () => ({
  id: "ai", title: "克莱森酯缩合",
  steps: [
    { title: "乙氧负离子夺取 α-H", conditions: "NaOEt, EtOH", reactants: ["[CH3:9][CH2:8][O-:7]", "[H:10][CH2:1][C:2](=[O:3])[O:4][CH2:5][CH3:6]"], products: ["[CH3:9][CH2:8][O:7][H:10]", "[CH2-:1][C:2](=[O:3])[O:4][CH2:5][CH3:6]"] },
    { title: "烯醇负离子进攻羰基", conditions: "", reactants: ["[CH2-:1][C:2](=[O:3])[O:4][CH2:5][CH3:6]", "[CH3:11][C:12](=[O:13])[O:14][CH2:15][CH3:16]"], products: ["[CH3:11][C:12]([O-:13])([O:14][CH2:15][CH3:16])[CH2:1][C:2](=[O:3])[O:4][CH2:5][CH3:6]"] },
    { title: "四面体中间体消除", conditions: "", reactants: ["[CH3:11][C:12]([O-:13])([O:14][CH2:15][CH3:16])[CH2:1][C:2](=[O:3])[O:4][CH2:5][CH3:6]"], products: ["[CH3:11][C:12](=[O:13])[CH2:1][C:2](=[O:3])[O:4][CH2:5][CH3:6]", "[CH3:16][CH2:15][O-:14]"] },
    { title: "去质子化 β-酮酯", conditions: "", reactants: ["[CH3:11][C:12](=[O:13])[CH:1]([H:17])[C:2](=[O:3])[O:4][CH2:5][CH3:6]", "[CH3:16][CH2:15][O-:14]"], products: ["[CH3:11][C:12](=[O:13])[CH-:1][C:2](=[O:3])[O:4][CH2:5][CH3:6]", "[CH3:16][CH2:15][O:14][H:17]"] },
    { title: "酸化后处理", conditions: "H3O+", reactants: ["[CH3:11][C:12](=[O:13])[CH-:1][C:2](=[O:3])[O:4][CH2:5][CH3:6]", "[H:19][OH2+:18]"], products: ["[CH3:11][C:12](=[O:13])[CH:1]([H:19])[C:2](=[O:3])[O:4][CH2:5][CH3:6]", "[OH2:18]"] },
  ],
});

test("碱性各步之后单独一步酸化后处理不算介质矛盾（克莱森缩合）", () => {
  for (const conditions of ["H3O+", "H₃O⁺", "稀盐酸", "酸化后处理", "aq. HCl workup"]) {
    const m = claisen(); m.steps[4].conditions = conditions;
    const result = runMechanism(rd, m, { verifyOnly: true });
    assert.deepEqual(explainFailures(result), [], conditions);
    assert.equal(result.verdict, "pass", conditions);
  }
  // 氧负离子在后处理那一步被质子化是淬灭（氰醇）
  const cyanohydrin = {
    id: "c", title: "氰醇",
    steps: [
      { title: "氰根加成", conditions: "NaCN", reactants: ["[C-:1]#[N:2]", "[CH3:3][C:4](=[O:5])[CH3:6]"], products: ["[N:2]#[C:1][C:4]([CH3:3])([O-:5])[CH3:6]"] },
      { title: "酸化", conditions: "H3O+", reactants: ["[N:2]#[C:1][C:4]([CH3:3])([O-:5])[CH3:6]", "[H:8][OH2+:7]"], products: ["[N:2]#[C:1][C:4]([CH3:3])([O:5][H:8])[CH3:6]", "[OH2:7]"] },
    ],
  };
  assert.deepEqual(explainFailures(runMechanism(rd, cyanohydrin, { verifyOnly: true })), []);
});

test("真正自相矛盾的介质仍然要拦", () => {
  const medium = (m: ReturnType<typeof claisen>) => runMechanism(rd, m, { verifyOnly: true }).findings.filter((f) => f.code === "medium");
  // 最后一步没写明后处理：H3O+ 和 EtO⁻ 在同一条碱性机理里
  const unlabeled = claisen(); unlabeled.steps[4].conditions = "";
  assert.equal(medium(unlabeled).length, 1);
  // 碱性阶段中途冒出 H3O+（后处理不在末尾）
  const middle = claisen(); middle.steps[1].conditions = "H3O+";
  assert.equal(medium(middle).length, 1);
  // 后处理那一步里 H3O+ 和游离 EtO⁻ 并存（EtO⁻ 没被质子化）
  const together = claisen();
  together.steps[4].reactants.push("[CH3:21][CH2:22][O-:23]");
  together.steps[4].products.push("[CH3:21][CH2:22][O-:23]");
  const found = medium(together);
  assert.equal(found.length, 1);
  assert.match(found[0].detail, /酸化后处理/u);
});
