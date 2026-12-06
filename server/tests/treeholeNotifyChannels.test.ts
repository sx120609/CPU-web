import test from "node:test";
import assert from "node:assert/strict";
import { withTreeholeNotifyCategory } from "../src/services/treeholeNotifyChannels";
import { normalizeNotifyCategories, shouldDeliverWechatNotification, wechatNotificationPriority } from "../src/services/wechatService";

test("the one-time backfill appends treehole to stored channel categories", () => {
  assert.equal(withTreeholeNotifyCategory('["reply","system"]'), '["reply","system","treehole"]');
  assert.equal(withTreeholeNotifyCategory("[]"), '["treehole"]');
  assert.equal(withTreeholeNotifyCategory('["reply","treehole"]'), null);
  assert.equal(withTreeholeNotifyCategory("not json"), null);
  assert.equal(withTreeholeNotifyCategory('{"reply":true}'), null);
});

test("WeChat accepts the treehole category and ranks it with other time-sensitive notices", () => {
  assert.deepEqual(normalizeNotifyCategories(["reply", "treehole", "unknown"]), ["reply", "treehole"]);
  assert.equal(shouldDeliverWechatNotification({ category: "treehole", targetClient: null }, { wechatNotifyEnabled: true }), true);
  assert.equal(shouldDeliverWechatNotification({ category: "treehole", targetClient: null }, { wechatNotifyEnabled: false }), false);
  assert.ok(wechatNotificationPriority({ category: "treehole", payload: "{}" }) > wechatNotificationPriority({ category: "reply", payload: "{}" }));
});
