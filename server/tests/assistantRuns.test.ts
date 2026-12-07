import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { dropAssistantRun, findAssistantRun, resetAssistantRunsForTests, startAssistantRun, tooManyAssistantRuns } from "../src/services/assistantRuns";

function fakeResponse() {
  const res: any = new EventEmitter();
  Object.assign(res, { text: "", writableEnded: false, destroyed: false, status() { return res; }, setHeader() {}, flushHeaders() {}, write(chunk: string) { res.text += chunk; }, end() { res.writableEnded = true; } });
  return res;
}
const events = (res: any) => [...res.text.matchAll(/event: (\S+)\ndata: (.*)\n/gu)].map((m: any) => [m[1], JSON.parse(m[2])]).filter(([name]) => name !== "status");

test("离开后继续跑，回来从头重放再接着推", () => {
  resetAssistantRunsForTests();
  const run = startAssistantRun(1, "run-aaaaaaaa");
  const first = fakeResponse();
  run.attach(first);
  run.emit("step", { id: "a", label: "查资料", status: "running" });
  run.emit("delta", { delta: "你" });
  first.emit("close");
  assert.equal(run.signal.aborted, false);
  run.emit("step", { id: "a", label: "查资料", status: "done" });
  run.emit("delta", { delta: "好" });
  const second = fakeResponse();
  findAssistantRun(1, "run-aaaaaaaa")!.attach(second);
  assert.deepEqual(events(second), [["step", { id: "a", label: "查资料", status: "done" }], ["delta", { delta: "你好" }]]);
  run.emit("delta", { delta: "。" });
  run.emit("done", { answer: "你好。" });
  run.finish();
  assert.equal(second.writableEnded, true);
  assert.deepEqual(events(second).slice(2), [["delta", { delta: "。" }], ["done", { answer: "你好。" }]]);
  // 跑完以后再回来，照样拿得到；再来的推送不算
  run.emit("delta", { delta: "多余" });
  const third = fakeResponse();
  findAssistantRun(1, "run-aaaaaaaa")!.attach(third);
  assert.equal(third.writableEnded, true);
  assert.deepEqual(events(third).at(-1), ["done", { answer: "你好。" }]);
  assert.deepEqual(events(third)[1], ["delta", { delta: "你好。" }]);
});

test("只认本人的，没带编号的断开就取消，点停止才取消", () => {
  resetAssistantRunsForTests();
  const run = startAssistantRun(1, "run-bbbbbbbb");
  assert.equal(findAssistantRun(2, "run-bbbbbbbb"), null);
  assert.equal(findAssistantRun(1, undefined), null);
  const old = startAssistantRun(1, undefined);
  const res = fakeResponse();
  old.attach(res);
  res.emit("close");
  assert.equal(old.signal.aborted, true);
  assert.equal(run.signal.aborted, false);
  run.stop();
  assert.equal(run.signal.aborted, true);
  assert.equal(run.stoppedByUser, true);
});

test("同时最多三个；没开始就失败的不占位", () => {
  resetAssistantRunsForTests();
  const runs = ["run-00000001", "run-00000002", "run-00000003"].map((id) => startAssistantRun(1, id));
  assert.equal(tooManyAssistantRuns(1), true);
  assert.equal(tooManyAssistantRuns(2), false);
  dropAssistantRun(runs[0]);
  assert.equal(findAssistantRun(1, "run-00000001"), null);
  assert.equal(tooManyAssistantRuns(1), false);
  resetAssistantRunsForTests();
});
