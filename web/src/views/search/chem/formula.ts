// 文字里的化学式补下标：CH3OH → CH₃OH。SN2、E1、sp3、编号这类不动。
const EL = new Set("H He Li Be B C N O F Na Mg Al Si P S Cl K Ca Cr Mn Fe Cu Zn Br Ag Sn I Pt Hg Pb Pd Os Ti Ni Co Se".split(" "));
const DIATOMIC = new Set(["H2", "O2", "N2", "F2", "Cl2", "Br2", "I2", "O3"]);
const SKIP = new Set(["SN1", "SN2", "SNAr", "SNi", "SE1", "SE2", "E1", "E2"]);
const SUB = "₀₁₂₃₄₅₆₇₈₉";
const R = /^(?:Me|Et|Ph|Ac|Bu|Pr|Ts|Ms|Tf)$/;
export function chem(s: string): string {
  return s.replace(/[A-Za-z()[\]0-9]+/g, (t) => {
    if (!/\d/.test(t) || SKIP.has(t) || !/^[A-Z([]/.test(t)) return t;
    const parts = t.match(/[A-Z][a-z]?\d*|[()[\]]\d*/g);
    if (!parts || parts.join("") !== t) return t;
    const els = parts.filter((p) => /^[A-Z]/.test(p)).map((p) => p.replace(/\d+$/, ""));
    if (!els.length || !els.every((e) => EL.has(e) || R.test(e))) return t;
    if (parts.length === 1 && !DIATOMIC.has(t)) return t;
    return t.replace(/\d/g, (d) => SUB[+d]);
  });
}
