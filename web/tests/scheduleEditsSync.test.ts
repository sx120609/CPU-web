import assert from "node:assert/strict";
import test from "node:test";
import { createScheduleEditsSync } from "../src/views/schedule/editsSync";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** 每次读写都由测试决定什么时候、以什么结果结束。 */
function setup(initial: { userId?: number | null; semester?: string } = {}) {
  const state = {
    userId: initial.userId === undefined ? 1 : initial.userId as number | null,
    semester: initial.semester ?? "S1",
    enabled: true,
    shown: undefined as string | null | undefined,
    saveErrors: 0,
  };
  const loads: Array<ReturnType<typeof deferred<string>> & { semester: string }> = [];
  const saves: Array<ReturnType<typeof deferred<void>> & { semester: string; edits: string }> = [];
  const sync = createScheduleEditsSync<string>({
    userId: () => state.userId,
    semester: () => state.semester,
    enabled: () => state.enabled && state.userId !== null,
    load: (semester) => {
      const call = { ...deferred<string>(), semester };
      loads.push(call);
      return call.promise;
    },
    save: (semester, edits) => {
      const call = { ...deferred<void>(), semester, edits };
      saves.push(call);
      return call.promise;
    },
    apply: (edits) => { state.shown = edits; },
    onSaveError: () => { state.saveErrors += 1; },
    delay: 5,
  });
  return { state, loads, saves, sync };
}

async function loaded(edits = "cloud", initial?: Parameters<typeof setup>[0]) {
  const context = setup(initial);
  const result = context.sync.load();
  context.loads[0].resolve(edits);
  assert.equal(await result, true);
  assert.equal(context.state.shown, edits);
  return context;
}

test("a semester that was never read cannot be saved", async () => {
  const { state, loads, saves, sync } = setup();
  assert.equal(sync.queue("only this course"), false);
  const result = sync.load();
  loads[0].reject(new Error("offline"));
  assert.equal(await result, false);
  assert.equal(state.shown, null);
  assert.equal(sync.isReady("S1"), false);
  assert.equal(sync.queue("only this course"), false);
  sync.flush();
  assert.equal(saves.length, 0);
});

test("a failed read keeps the edits already known for the same semester", async () => {
  const { state, loads, sync } = await loaded();
  const again = sync.load();
  loads[1].reject(new Error("offline"));
  assert.equal(await again, false);
  assert.equal(state.shown, "cloud");
  assert.equal(sync.isReady("S1"), true);
});

test("an answer for a semester that is no longer selected is dropped and the current one is read", async () => {
  const { state, loads, sync } = setup();
  const result = sync.load();
  state.semester = "S2";
  loads[0].resolve("edits of S1");
  await tick();
  assert.equal(state.shown, null);
  assert.equal(loads[1].semester, "S2");
  loads[1].resolve("edits of S2");
  assert.equal(await result, true);
  assert.equal(state.shown, "edits of S2");
});

test("switching semester does not reuse the read of the previous one, whichever answers first", async () => {
  const { state, loads, sync } = setup();
  const first = sync.load();
  state.semester = "S2";
  const second = sync.load();
  assert.deepEqual(loads.map((item) => item.semester), ["S1", "S2"]);
  loads[1].resolve("edits of S2");
  assert.equal(await second, true);
  loads[0].reject(new Error("late failure"));
  await tick();
  assert.equal(state.shown, "edits of S2");
  loads[2].resolve("edits of S2");
  assert.equal(await first, true);
});

test("the placeholder semester turning into the real one needs its own read before saving", async () => {
  const { state, loads, sync } = await loaded("", { semester: "current" });
  state.semester = "S1";
  assert.equal(sync.queue("edit"), false);
  const result = sync.load();
  assert.equal(state.shown, null);
  loads[1].resolve("cloud");
  assert.equal(await result, true);
  assert.equal(sync.queue("cloud + edit"), true);
  sync.dispose();
});

test("a read waits for the save before it", async () => {
  const { state, loads, saves, sync } = await loaded();
  assert.equal(sync.queue("cloud + A"), true);
  const again = sync.load();
  assert.equal(saves.length, 1);
  assert.equal(loads.length, 1);
  saves[0].resolve();
  await tick();
  assert.equal(loads.length, 2);
  loads[1].resolve("cloud + A");
  assert.equal(await again, true);
  assert.equal(state.shown, "cloud + A");
});

test("a read that started before an edit does not bring the old edits back", async () => {
  const { state, loads, saves, sync } = await loaded();
  const again = sync.load();
  await tick();
  state.shown = "cloud + A";
  assert.equal(sync.queue("cloud + A"), true);
  loads[1].resolve("cloud");
  await tick();
  assert.equal(state.shown, "cloud + A");
  saves[0].resolve();
  await tick();
  loads[2].resolve("cloud + A");
  assert.equal(await again, true);
  assert.equal(state.shown, "cloud + A");
});

test("saves are sent one at a time, newest last", async () => {
  const { saves, sync } = await loaded();
  sync.queue("A");
  sync.flush();
  sync.queue("A + B");
  sync.flush();
  assert.deepEqual(saves.map((item) => item.edits), ["A"]);
  saves[0].resolve();
  await tick();
  assert.deepEqual(saves.map((item) => item.edits), ["A", "A + B"]);
  saves[1].resolve();
});

test("a failed save reports once and goes back to the confirmed edits even when the reload fails too", async () => {
  const { state, loads, saves, sync } = await loaded();
  state.shown = "cloud + A";
  sync.queue("cloud + A");
  sync.flush();
  saves[0].reject(new Error("offline"));
  await tick();
  assert.equal(state.saveErrors, 1);
  assert.equal(loads.length, 2);
  loads[1].reject(new Error("offline"));
  await tick();
  assert.equal(state.shown, "cloud");
});

test("a failed save stays quiet when a newer one is queued", async () => {
  const { state, loads, saves, sync } = await loaded();
  sync.queue("A");
  sync.flush();
  sync.queue("A + B");
  saves[0].reject(new Error("offline"));
  await tick();
  assert.equal(state.saveErrors, 0);
  saves[1].resolve();
  await tick();
  const again = sync.load();
  loads[1].reject(new Error("offline"));
  assert.equal(await again, false);
  assert.equal(state.shown, "A + B");
});

test("another account neither saves nor keeps the previous account's edits", async () => {
  const { state, loads, saves, sync } = await loaded("edits of user 1");
  sync.queue("edits of user 1 + A");
  state.userId = 2;
  assert.equal(sync.isReady("S1"), false);
  assert.equal(sync.queue("edits of user 1 + B"), false);
  const result = sync.load();
  assert.equal(state.shown, null);
  await tick();
  assert.equal(saves.length, 0);
  loads[1].resolve("edits of user 2");
  assert.equal(await result, true);
  assert.equal(state.shown, "edits of user 2");
});

test("signing out or opening a graduate timetable clears the edits without a request", async () => {
  const { state, loads, sync } = await loaded();
  const running = sync.load();
  state.enabled = false;
  assert.equal(await sync.load(), false);
  assert.equal(state.shown, null);
  loads[1].resolve("cloud");
  assert.equal(await running, false);
  assert.equal(state.shown, null);
  assert.equal(loads.length, 2);
});

test("leaving the page still sends the queued save and stops touching the page", async () => {
  const { state, loads, saves, sync } = await loaded();
  sync.queue("cloud + A");
  sync.dispose();
  assert.equal(saves.length, 1);
  state.shown = undefined;
  saves[0].reject(new Error("offline"));
  await tick();
  assert.equal(state.saveErrors, 1);
  assert.equal(state.shown, undefined);
  assert.equal(loads.length, 1);
});
