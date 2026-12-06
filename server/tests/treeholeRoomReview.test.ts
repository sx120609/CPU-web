import test from "node:test";
import assert from "node:assert/strict";
import { reviewRoomMessageWithAi } from "../src/services/treeholeRoomReview";

type Call = { messages: Array<{ role: string; content: string }>; options: Record<string, unknown> | undefined };

function deps(reply: () => unknown, input: { enabled?: boolean; now?: () => number } = {}) {
  const calls: Call[] = [];
  return {
    calls,
    deps: {
      enabled: () => input.enabled ?? true,
      now: input.now ?? (() => 0),
      request: async (messages: Call["messages"], options: Call["options"]) => {
        calls.push({ messages, options });
        return { content: reply() };
      },
    },
  };
}

test("a blocked verdict stops the message; only the prompt and the message text go upstream, and no AI log is written", async () => {
  const stub = deps(() => '{"decision":"block","category":"political"}');
  assert.deepEqual(await reviewRoomMessageWithAi("一条需要审核的消息", stub.deps), { blocked: true, category: "political" });
  assert.equal(stub.calls.length, 1);
  const [system, user] = stub.calls[0].messages;
  assert.equal(stub.calls[0].messages.length, 2);
  assert.equal(system.role, "system");
  assert.equal(user.content, "待审核的消息：\n<<<\n一条需要审核的消息\n>>>");
  assert.equal(stub.calls[0].options?.logContext, undefined);
});

test("a pass verdict lets the message through", async () => {
  const stub = deps(() => ({ decision: "pass", category: "none" }));
  assert.deepEqual(await reviewRoomMessageWithAi("今天有点难过，想找人说说话", stub.deps), { blocked: false });
});

test("nothing is sent when site review is off or there is nothing to review", async () => {
  const off = deps(() => '{"decision":"block","category":"abuse"}', { enabled: false });
  assert.deepEqual(await reviewRoomMessageWithAi("关着审核的时候直接放行", off.deps), { blocked: false });
  assert.equal(off.calls.length, 0);
  const on = deps(() => '{"decision":"block","category":"abuse"}');
  assert.deepEqual(await reviewRoomMessageWithAi("😭😭😭", on.deps), { blocked: false });
  assert.deepEqual(await reviewRoomMessageWithAi("嗯", on.deps), { blocked: false });
  assert.equal(on.calls.length, 0);
});

test("an unreadable answer lets the message through", async () => {
  const stub = deps(() => "我不确定");
  assert.deepEqual(await reviewRoomMessageWithAi("这条消息模型答非所问", stub.deps), { blocked: false });
});

test("an outage lets messages through and pauses the review for a minute", async () => {
  let now = 1_000_000;
  let calls = 0;
  const failing = {
    enabled: () => true,
    now: () => now,
    request: async () => {
      calls += 1;
      throw new Error("connect ECONNREFUSED");
    },
  };
  assert.deepEqual(await reviewRoomMessageWithAi("审核服务挂了也要能发出去", failing), { blocked: false });
  assert.equal(calls, 1);
  now += 30_000;
  assert.deepEqual(await reviewRoomMessageWithAi("暂停期间不再请求", failing), { blocked: false });
  assert.equal(calls, 1);
  now += 31_000;
  const recovered = deps(() => '{"decision":"block","category":"abuse"}', { now: () => now });
  assert.deepEqual(await reviewRoomMessageWithAi("一分钟后恢复审核", recovered.deps), { blocked: true, category: "abuse" });
});
