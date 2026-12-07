import type { MechanismResult } from "./types";

/** 给模型看的不通过原因，用于要求它重写 */
export function explainFailures(res: MechanismResult): string[] {
  const out: string[] = [];
  res.steps.forEach((s, i) => {
    for (const c of s.checks) if (!c.ok) out.push(`第 ${i + 1} 步「${c.title}」不通过：${c.detail}`);
    for (const f of s.findings) if (f.level === "error") out.push(`第 ${i + 1} 步「${f.title}」：${f.detail}`);
  });
  for (const f of res.findings) if (f.level === "error") out.push(`${f.title}：${f.detail}`);
  return out;
}
