import assert from "node:assert/strict";
import test from "node:test";
import { importSessionSnapshot, logout } from "../src/services/jwxtClient";
import { getGrades, gradeSemestersToBackfill } from "../src/services/jwxtFacade";

test("only semesters newer than the newest listed grade are backfilled, at most two", () => {
  const options = ["2026-2027-2", "2026-2027-1", "2025-2026-2", "2025-2026-1"];
  assert.deepEqual(gradeSemestersToBackfill(["2025-2026-1", "2025-2026-2"], options), ["2026-2027-2", "2026-2027-1"]);
  assert.deepEqual(gradeSemestersToBackfill(["2026-2027-1"], options), ["2026-2027-2"]);
  assert.deepEqual(gradeSemestersToBackfill([], options), ["2026-2027-2", "2026-2027-1"]);
  assert.deepEqual(gradeSemestersToBackfill(["2026-2027-2"], [...options, ""]), []);
});

test("all-semester grades include a current term the upstream all-semester list leaves out", async () => {
  const token = "grades-backfill-test-token";
  const now = Date.now();
  await importSessionSnapshot(token, {
    version: 1,
    jar: { "jwxt.cpu.edu.cn": { JSESSIONID: "modern-valid" }, "id.cpu.edu.cn": { SESSION: "unified-session" } },
    username: "2020240444",
    createdAt: now,
    lastSeenAt: now,
  });
  const row = (semester: string, code: string, name: string, score: number) => ({
    xnxqid: semester, kch: code, kc_mc: name, zcj: score, zcjstr: String(score), xf: 2,
  });
  const listed: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (url.pathname === "/jsxsd/kscj/cjcx_frm") {
      return new Response(`<select id="kksj" name="kksj"><option value="" selected>全部学期</option>
        <option value="2026-2027-2">2026-2027-2</option><option value="2026-2027-1">2026-2027-1</option>
        <option value="2025-2026-2">2025-2026-2</option></select>`, { status: 200 });
    }
    if (url.pathname === "/jsxsd/kscj/cjcx_list") {
      const kksj = url.searchParams.get("kksj") ?? "";
      listed.push(kksj);
      const data = kksj === "" ? [row("2025-2026-2", "C001", "药理学", 70)]
        : kksj === "2026-2027-1" ? [row("2026-2027-1", "1112120056", "工程伦理", 83)]
        : [];
      return new Response(JSON.stringify({ code: 0, count: data.length, data }), { status: 200 });
    }
    throw new Error(`unexpected request: ${url.toString()}`);
  }) as typeof fetch;

  try {
    const grades = await getGrades(token, { refresh: true });
    assert.deepEqual(listed.sort(), ["", "2026-2027-1", "2026-2027-2"]);
    assert.deepEqual(grades.semesters.map((item) => item.value), ["2026-2027-1", "2025-2026-2"]);
    assert.deepEqual(grades.list.map((item) => item.courseName), ["工程伦理", "药理学"]);

    listed.length = 0;
    await getGrades(token, { semester: "2025-2026-2", refresh: true });
    assert.deepEqual(listed, ["2025-2026-2"]);
  } finally {
    globalThis.fetch = originalFetch;
    await logout(token);
  }
});
