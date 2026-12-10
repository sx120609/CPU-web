import test from "node:test";
import assert from "node:assert/strict";
import {
  generateTicketCode,
  LUCKY_DRAW_CODE_LENGTH,
  pickIndex,
  runDraw,
  ticketListHash,
  type DrawTicket,
} from "../src/services/luckyDraw/draw";
import { taskForRequest, tasksForSchool, ticketSourceLabel } from "../src/services/luckyDraw/tasks";
import { campaignOpenToSchool, campaignPhase, maskNickname, prizeRankLabel } from "../src/services/luckyDraw/service";

const SEED = "a".repeat(64);

function tickets(spec: Array<[userId: number, count: number]>): DrawTicket[] {
  const list: DrawTicket[] = [];
  for (const [userId, count] of spec) {
    for (let i = 0; i < count; i += 1) list.push({ id: list.length + 1, userId, code: `C${list.length + 1}` });
  }
  return list;
}

test("ticket codes use the unambiguous alphabet", () => {
  for (let i = 0; i < 200; i += 1) {
    const code = generateTicketCode();
    assert.equal(code.length, LUCKY_DRAW_CODE_LENGTH);
    assert.match(code, /^[2-9A-HJKMNP-Z]+$/u);
  }
});

test("picking is deterministic for a seed and stays in range", () => {
  for (let index = 1; index <= 50; index += 1) {
    const picked = pickIndex(SEED, index, 7);
    assert.equal(picked, pickIndex(SEED, index, 7));
    assert.ok(picked >= 0 && picked < 7);
  }
  assert.notDeepEqual(
    Array.from({ length: 20 }, (_, i) => pickIndex(SEED, i + 1, 1000)),
    Array.from({ length: 20 }, (_, i) => pickIndex("b".repeat(64), i + 1, 1000)),
  );
  assert.throws(() => pickIndex(SEED, 1, 0));
});

test("a draw gives each person at most one prize, top prize first", () => {
  const pool = tickets([[1, 5], [2, 1], [3, 3], [4, 1], [5, 2]]);
  const results = runDraw({ seed: SEED, tickets: pool, prizes: [{ id: 30, rank: 3, quantity: 2 }, { id: 10, rank: 1, quantity: 1 }, { id: 20, rank: 2, quantity: 1 }] });
  assert.equal(results.length, 4);
  assert.deepEqual(results.map((row) => row.prizeId), [10, 20, 30, 30]);
  assert.deepEqual(results.map((row) => row.drawIndex), [1, 2, 3, 4]);
  assert.equal(new Set(results.map((row) => row.userId)).size, 4);
  // Same inputs in another order give the same winners.
  const again = runDraw({ seed: SEED, tickets: [...pool].reverse(), prizes: [{ id: 10, rank: 1, quantity: 1 }, { id: 20, rank: 2, quantity: 1 }, { id: 30, rank: 3, quantity: 2 }] });
  assert.deepEqual(again, results);
});

test("prizes stay empty when there are fewer people than prizes", () => {
  const results = runDraw({ seed: SEED, tickets: tickets([[1, 4], [2, 2]]), prizes: [{ id: 1, rank: 1, quantity: 5 }] });
  assert.equal(results.length, 2);
});

test("a redraw skips previous winners and continues the index", () => {
  const pool = tickets([[1, 2], [2, 2], [3, 2]]);
  const [replacement] = runDraw({ seed: SEED, tickets: pool, prizes: [{ id: 1, rank: 1, quantity: 1 }], excludedUserIds: [1, 2], startIndex: 9 });
  assert.equal(replacement.userId, 3);
  assert.equal(replacement.drawIndex, 9);
  assert.deepEqual(runDraw({ seed: SEED, tickets: pool, prizes: [{ id: 1, rank: 1, quantity: 1 }], excludedUserIds: [1, 2, 3] }), []);
});

test("more tickets give better odds", () => {
  let heavyWins = 0;
  const pool = tickets([[1, 9], [2, 1]]);
  for (let round = 0; round < 400; round += 1) {
    const [winner] = runDraw({ seed: `${SEED}${round}`, tickets: pool, prizes: [{ id: 1, rank: 1, quantity: 1 }] });
    if (winner.userId === 1) heavyWins += 1;
  }
  assert.ok(heavyWins > 320 && heavyWins < 390, `heavy holder won ${heavyWins} of 400`);
});

test("the list hash follows the published code order", () => {
  assert.equal(ticketListHash(["A", "B"]), ticketListHash(["A", "B"]));
  assert.notEqual(ticketListHash(["A", "B"]), ticketListHash(["B", "A"]));
});

test("requests map to campaign tasks", () => {
  assert.equal(taskForRequest("GET", "/jwxt/schedule"), "schedule");
  assert.equal(taskForRequest("GET", "/jwxt/schedule-edits/"), "schedule");
  assert.equal(taskForRequest("GET", "/jwxt/exams"), "exams");
  assert.equal(taskForRequest("POST", "/search/assistant/stream"), "assistant");
  assert.equal(taskForRequest("POST", "/search/assistant/personal/stream"), "assistant");
  assert.equal(taskForRequest("POST", "/search/assistant/feedback"), null);
  assert.equal(taskForRequest("GET", "/search/assistant/quota"), null);
  assert.equal(taskForRequest("POST", "/next-sync"), "agenda");
  assert.equal(taskForRequest("GET", "/next-sync"), null);
  assert.equal(taskForRequest("PUT", "/jwxt/schedule-edits"), null);
  assert.equal(taskForRequest("GET", "/topics"), null);
});

test("tasks follow each school's academic views", () => {
  const enabled = ["join", "schedule", "exams", "assistant"];
  assert.deepEqual(tasksForSchool(enabled, ["schedule", "grades"]).map((task) => task.key), ["join", "schedule", "assistant"]);
  assert.deepEqual(tasksForSchool(enabled, []).map((task) => task.key), ["join", "assistant"]);
  assert.deepEqual(tasksForSchool(enabled, null).map((task) => task.key), enabled);
  assert.deepEqual(tasksForSchool(["wechat", "join"], null).map((task) => task.key), ["join", "wechat"]);
});

test("campaign phase, school filter and display helpers", () => {
  const base = { startsAt: new Date("2026-12-12T00:00:00Z"), endsAt: new Date("2026-12-20T00:00:00Z") };
  assert.equal(campaignPhase({ ...base, status: "draft" }, new Date("2026-12-15T00:00:00Z")), "draft");
  assert.equal(campaignPhase({ ...base, status: "published" }, new Date("2026-12-11T00:00:00Z")), "upcoming");
  assert.equal(campaignPhase({ ...base, status: "published" }, new Date("2026-12-15T00:00:00Z")), "running");
  assert.equal(campaignPhase({ ...base, status: "published" }, new Date("2026-12-21T00:00:00Z")), "ended");
  assert.equal(campaignPhase({ ...base, status: "drawn" }, new Date("2026-12-15T00:00:00Z")), "drawn");
  assert.equal(campaignOpenToSchool({ schoolIds: "[]" }, "any"), true);
  assert.equal(campaignOpenToSchool({ schoolIds: '["a"]' }, "a"), true);
  assert.equal(campaignOpenToSchool({ schoolIds: '["a"]' }, "b"), false);
  assert.equal(maskNickname("小明同学"), "小***");
  assert.equal(maskNickname("阿"), "阿*");
  assert.equal(maskNickname(""), "拾间同学");
  assert.equal(prizeRankLabel(1), "一等奖");
  assert.equal(ticketSourceLabel("spot:3", new Map([[3, "图书馆"]])), "打卡：图书馆");
  assert.equal(ticketSourceLabel("task:assistant", new Map()), "问拾间AI 一个问题");
});
