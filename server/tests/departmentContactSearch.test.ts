import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import express from "express";
import { prisma } from "../src/prisma";
import { loadFeatures } from "../src/services/siteSettings";
import { clearDepartmentContactSearchCache, readCachedDepartmentContactSearch, searchDepartmentContactsWithAi } from "../src/services/departmentContactSearch";
import { isCancelledAiLogError } from "../src/services/aiReviewLog";
import { departmentContactGaps, isDepartmentContactCampus, listDepartmentContacts, isExactDepartmentContactQuery, getDepartmentContact, queryDepartmentContacts } from "../src/services/departmentContacts";
import { readDepartmentContactToolQueries } from "../src/services/departmentContactsAssistant";
import { searchRouter } from "../src/routes/search";

test("only exact directory names and numbers bypass the model", () => {
  for (const campus of queryDepartmentContacts().campuses) {
    assert.equal(isDepartmentContactCampus(campus), true);
    assert.doesNotThrow(() => readDepartmentContactToolQueries({ departmentContactQueries: [{ q: "联系部门", campus }] }));
  }
  assert.equal(isDepartmentContactCampus("镇江"), false);
  assert.throws(() => readDepartmentContactToolQueries({ departmentContactQueries: [{ q: "联系部门", campus: "不存在的校区" }] }));
  for (const q of ["饮食服务中心", "025-86185042", "CPU-0022", "教务处"]) assert.equal(isExactDepartmentContactQuery(q), true);
  for (const q of ["食堂", "吃饭找谁", "饮食服务中心 报销", "图书馆借书", "<script>alert(1)</script>"]) assert.equal(isExactDepartmentContactQuery(q), false);
  assert.equal(queryDepartmentContacts({ q: "CPU-0022" }).contacts[0].id, "CPU-0022");
  assert.ok(queryDepartmentContacts({ q: "教务处" }).contacts.every((r) => r.department === "教务处"));
});

// Tests the real configured-provider transport with synthetic model decisions,
// not actual LLM understanding. Model IDs cannot carry display facts.
test("AI search offers the model every published window without phone facts and shows only real scoped records", async () => {
  let result: any;
  await withSyntheticDirectoryModel(() => result, async ({ calls }) => {
    for (const [q, id] of [["食堂", "CPU-0022"], ["饭不好吃找谁", "CPU-0022"], ["想申请助学贷款", "CPU-0011"],
      ["想预约心理辅导", "CPU-0045"], ["体测问题联系谁", "CPU-0168"], ["玄武门宿舍漏水", "CPU-0024"]]) {
      calls.length = 0; result = { contactIds: [id], clarification: null };
      const output = await searchDepartmentContactsWithAi({ q });
      assert.equal(output.searchMode, "ai"); assert.equal(output.contacts[0].id, id);
      const { relevanceScore, ...contact } = output.contacts[0];
      assert.ok(relevanceScore > 0); assert.deepEqual(contact, getDepartmentContact(id));
      assert.equal(calls.length, 1); assert.equal(calls[0].model, "configured-assistant-model");
      assert.equal(JSON.parse(calls[0].messages[1].content).query, q);
      assert.doesNotMatch(JSON.stringify(calls[0].messages), /025-|sourceUrls|86185042|@/);
      const prompt = calls[0].messages[0].content as string;
      for (const record of listDepartmentContacts()) assert.ok(prompt.includes(record.id), record.id);
      assert.ok(prompt.length < 16_000, String(prompt.length));
    }
    for (const campus of ["江北", "无锡"]) {
      result = { contactIds: ["CPU-0022"], clarification: null };
      for (const input of [{ q: "食堂", campus }, { q: `${campus}校区食堂` }]) {
        const output = await searchDepartmentContactsWithAi(input);
        assert.equal(output.campus, campus);
        assert.equal(output.total, 0);
        assert.match(output.clarification!, new RegExp(campus));
      }
    }
    result = { contactIds: [], clarification: null };
    assert.equal((await searchDepartmentContactsWithAi({ q: "食堂 报销凭证" })).total, 0);
    assert.equal((await searchDepartmentContactsWithAi({ q: "不存在的外星人办公室" })).total, 0);
    // Invented IDs, unsafe hints and extra keys are dropped; they do not take the real records down with them.
    result = { contactIds: ["CPU-9999", "CPU-0022"], clarification: "拨打025-12345678", phones: ["025-12345678"] };
    const cleaned = await searchDepartmentContactsWithAi({ q: "食堂" });
    assert.deepEqual(cleaned.contacts.map((r) => r.id), ["CPU-0022"]);
    assert.equal(cleaned.clarification, null);
    assert.doesNotMatch(JSON.stringify(cleaned), /12345678/);
    result = { contactIds: ["CPU-0022"], clarification: `CPU-0022 不是投诉专线。${"长".repeat(400)}` };
    const trimmed = (await searchDepartmentContactsWithAi({ q: "食堂" })).clarification!;
    assert.match(trimmed, /^饮食服务中心 不是投诉专线/); assert.equal(trimmed.length, 160);
    calls.length = 0;
    assert.equal((await searchDepartmentContactsWithAi({ q: "食堂", category: "不存在的分类" })).total, 0);
    assert.equal(calls.length, 0);
    result = { contactIds: ["CPU-0032", "CPU-0034"], clarification: null };
    assert.match((await searchDepartmentContactsWithAi({ q: "上不了网" })).clarification!, /校区/);
    assert.deepEqual((await searchDepartmentContactsWithAi({ q: "上不了网", campus: "江宁" })).contacts.map((r) => r.id), ["CPU-0034"]);
    result = { contactIds: ["CPU-0045"], clarification: null };
    assert.equal((await searchDepartmentContactsWithAi({ q: "饭堂", category: "后勤生活" })).total, 0);
    // Special records wait behind the filter while ordinary windows exist, and are shown with warnings when alone.
    result = { contactIds: ["CPU-0023", "CPU-0228"], clarification: null };
    const ordinary = await searchDepartmentContactsWithAi({ q: "宿舍物业" });
    assert.deepEqual(ordinary.contacts.map((r) => r.id), ["CPU-0023"]);
    assert.equal(ordinary.hiddenSpecialCount, 1);
    assert.equal((await searchDepartmentContactsWithAi({ q: "宿舍物业", includeSpecial: true })).total, 2);
    result = { contactIds: ["CPU-0228"], clarification: null };
    const historical = await searchDepartmentContactsWithAi({ q: "A组团物业" });
    assert.ok(historical.contacts[0].warnings.length);
    assert.match(historical.contacts[0].note, /07-13/);
    const controller = new AbortController(); controller.abort(new Error("test-cancelled"));
    const count = calls.length;
    await assert.rejects(searchDepartmentContactsWithAi({ q: "食堂", signal: controller.signal }), /cancelled/);
    assert.equal(calls.length, count);
  });
});

// Production 11-18..12-01: “宿舍报修”“补办校园卡” came back as {"ids":[],"clarification":"哪个校区？"}, so the page
// said 0 条 although the directory itself matched both campuses' windows.
test("a model that only asks back or fails cannot hide what the directory already finds", async () => {
  let reply: unknown = { contactIds: [], clarification: "请问宿舍位于江宁校区还是玄武门校区？" };
  await withSyntheticDirectoryModel(() => reply, async ({ logUpdates }) => {
    const repair = await searchDepartmentContactsWithAi({ q: "宿舍报修", cache: true });
    assert.deepEqual(new Set(repair.contacts.map((r) => r.campus)), new Set(["江宁", "玄武门"]));
    assert.ok(repair.contacts.some((r) => r.office === "水电保障与维修中心"));
    assert.match(repair.clarification!, /校区/);
    assert.equal(repair.degraded, false);
    assert.deepEqual((await searchDepartmentContactsWithAi({ q: "补办校园卡" })).contacts.map((r) => r.id).sort(), ["CPU-0035", "CPU-0036"]);
    assert.ok((await searchDepartmentContactsWithAi({ q: "教务咨询" })).total > 0);
    // Nothing anywhere: the question stands, and the empty answer is not cached for the next person.
    assert.equal((await searchDepartmentContactsWithAi({ q: "高通量", cache: true })).total, 0);
    assert.equal(readCachedDepartmentContactSearch({ q: "高通量" }), null);
    reply = "not json";
    const degraded = await searchDepartmentContactsWithAi({ q: "补办校园卡", cache: true });
    assert.equal(degraded.degraded, true);
    assert.equal(degraded.contacts.length, 2);
    assert.equal(logUpdates.at(-1).status, "error");
    assert.equal(readCachedDepartmentContactSearch({ q: "补办校园卡" }), null);
    await assert.rejects(searchDepartmentContactsWithAi({ q: "饭不好吃找谁" }));
  });
});

test("gaps named inside a longer question are reported", () => {
  assert.ok(departmentContactGaps("图书馆怎么借书").some((gap) => gap.unit === "图书馆"));
  assert.deepEqual(departmentContactGaps("食堂"), []);
});

test("semantic endpoint shares assistant authentication gate", async () => {
  const app = express(); app.use(express.json()); app.use("/search", searchRouter);
  app.use((error: any, _req: any, res: any, _next: any) => res.status(error.status || 500).json({ message: error.message }));
  const server = app.listen(0, "127.0.0.1"); await new Promise<void>((resolve) => server.once("listening", resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/search/assistant/department-contacts`,
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ q: "食堂" }) });
    assert.equal(res.status, 401);
  } finally { server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); }
});

/** Serves synthetic model decisions from `answer` and records every upstream call and AI log update. */
async function withSyntheticDirectoryModel(answer: (body: any, req: import("node:http").IncomingMessage) => unknown,
  run: (state: { calls: any[]; logUpdates: any[] }) => Promise<void>) {
  const state = { calls: [] as any[], logUpdates: [] as any[] };
  const server = createServer(async (req, res) => {
    let raw = ""; for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw); state.calls.push(body);
    const output = await answer(body, req);
    if (output === undefined || res.destroyed) return;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(output) } }] }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const endpoint = `http://127.0.0.1:${(server.address() as { port: number }).port}/v1/chat/completions`;
  const settings = prisma.siteSetting as any, logs = prisma.aiReviewLog as any;
  const saved = { findMany: settings.findMany, create: logs.create, findUnique: logs.findUnique, update: logs.update };
  settings.findMany = async () => [{ key: "forum.anonymous.policyVersion", value: "new-user-weekly-v2" }, { key: "ai.review.enabled", value: "on" },
    { key: "ai.services", value: JSON.stringify([{ id: "directory-fixture", name: "Synthetic directory provider", provider: "openai", apiUrl: endpoint, apiKey: "test-only" }]) },
    { key: "assistant.serviceId", value: "directory-fixture" }, { key: "assistant.model", value: "configured-assistant-model" }];
  logs.create = async () => ({ id: 41, startedAt: new Date() });
  logs.findUnique = async () => ({ startedAt: new Date(Date.now() - 1000) });
  logs.update = async ({ data }: any) => { state.logUpdates.push(data); return data; };
  clearDepartmentContactSearchCache();
  try {
    await loadFeatures();
    await run(state);
  } finally {
    Object.assign(settings, { findMany: saved.findMany });
    Object.assign(logs, { create: saved.create, findUnique: saved.findUnique, update: saved.update });
    clearDepartmentContactSearchCache();
    server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

// Production 10-17..10-27: every failed 部门联系 AI 搜索 was "AI 审核请求失败：AI_SEARCH_ABORTED", i.e. the
// page aborted the request when the user clicked the next quick chip or left. They were counted as model failures.
test("a department search the user abandons is logged as cancelled, not as a failed model call", async () => {
  const canteen = getDepartmentContact("CPU-0022")!;
  let upstreamReached!: () => void;
  const reached = new Promise<void>((resolve) => { upstreamReached = resolve; });
  await withSyntheticDirectoryModel(async (_body, req) => {
    upstreamReached();
    await new Promise((resolve) => req.socket.once("close", resolve));
    return undefined;
  }, async ({ logUpdates }) => {
    const controller = new AbortController();
    const search = searchDepartmentContactsWithAi({ q: "宿舍报修", category: canteen.category, signal: controller.signal, cache: true });
    await reached;
    controller.abort(new Error("AI_SEARCH_ABORTED"));
    await assert.rejects(search);
    const finished = logUpdates.at(-1);
    assert.equal(finished.status, "error");
    assert.match(finished.errorMessage, /^REQUEST_ABORTED: /);
    assert.equal(isCancelledAiLogError(finished.errorMessage), true);
    assert.equal(readCachedDepartmentContactSearch({ q: "宿舍报修", category: canteen.category }), null);
  });
  // Rows written before this fix are still recognised; real failures are not.
  assert.equal(isCancelledAiLogError("AI 审核请求失败：AI_SEARCH_ABORTED"), true);
  assert.equal(isCancelledAiLogError("请求已取消"), true);
  for (const message of ["DEPARTMENT_SEARCH_UNKNOWN_REFERENCE", "DEPARTMENT_CONTACT_UNGROUNDED_PHONE", "AI 审核请求失败：503 upstream overloaded", "fetch failed", null]) {
    assert.equal(isCancelledAiLogError(message), false);
  }
});

test("repeated department searches reuse the finished answer without another model call", async () => {
  let selection: unknown = { contactIds: ["CPU-0022"], clarification: null };
  await withSyntheticDirectoryModel(() => selection, async ({ calls, logUpdates }) => {
    const first = await searchDepartmentContactsWithAi({ q: "食堂", cache: true });
    assert.equal(calls.length, 1);
    assert.equal(logUpdates.at(-1).status, "success");
    const again = await searchDepartmentContactsWithAi({ q: "  食堂 ", cache: true });
    assert.equal(calls.length, 1);
    assert.deepEqual(again, first);
    assert.deepEqual(readCachedDepartmentContactSearch({ q: "食堂" }), first);
    // Different scope, an assistant chat context, or an uncached caller all ask the model again.
    assert.equal(readCachedDepartmentContactSearch({ q: "食堂", campus: "江宁" }), null);
    await searchDepartmentContactsWithAi({ q: "食堂", cache: true, contextMessage: "上一轮问的是报销" });
    await searchDepartmentContactsWithAi({ q: "食堂" });
    assert.equal(calls.length, 3);
    // Failures are never cached, so a retry gets a fresh model answer.
    selection = { contactIds: "CPU-0022" };
    await assert.rejects(searchDepartmentContactsWithAi({ q: "吃饭找谁", cache: true }));
    assert.equal(readCachedDepartmentContactSearch({ q: "吃饭找谁" }), null);
  });
});
