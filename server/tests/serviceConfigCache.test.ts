import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

process.env.REDIS_ENABLED = "false";
process.env.DATABASE_URL = "";

function replace(t: TestContext, target: any, key: string, value: any) {
  const original = target[key];
  target[key] = value;
  t.after(() => { target[key] = original; });
}

test("服务号配置先只读查询、短时缓存，并在本进程更新后立即失效", async (t) => {
  const { prisma } = await import("../src/prisma");
  const wechat = await import("../src/services/wechatService");
  let row: any = {
    id: 1,
    enabled: false,
    accountName: "",
    wechatId: "",
    appId: "",
    appSecret: "",
    token: "",
    encodingAesKey: "",
    messageMode: "safe",
    notificationEnabled: true,
    assistantEnabled: true,
    notifyCategories: "[\"reply\",\"system\"]",
    notificationTemplateId: "",
    workOrderTemplateId: "",
    paymentSuccessTemplateId: "",
    templateTitleField: "",
    templateContentField: "",
    templateTimeField: "",
    templateRemarkField: "",
    subscriptionEnabled: false,
    subscriptionTemplateId: "",
    subscriptionTitleField: "",
    subscriptionContentField: "",
    subscriptionTimeField: "",
    subscriptionRemarkField: "",
    createdAt: new Date("2026-09-01T00:00:00.000Z"),
    updatedAt: new Date("2026-09-01T00:00:00.000Z"),
  };
  const calls = { findUnique: 0, upsert: 0, update: 0 };
  replace(t, prisma.wechatServiceConfig, "findUnique", async () => {
    calls.findUnique += 1;
    return { ...row };
  });
  replace(t, prisma.wechatServiceConfig, "upsert", async () => {
    calls.upsert += 1;
    return { ...row };
  });
  replace(t, prisma.wechatServiceConfig, "update", async ({ data }: any) => {
    calls.update += 1;
    row = { ...row, ...data };
    return { ...row };
  });

  assert.equal((await wechat.getWechatServiceConfigRaw()).accountName, "");
  assert.equal((await wechat.getWechatServiceConfigRaw()).accountName, "");
  assert.deepEqual(calls, { findUnique: 1, upsert: 0, update: 0 });

  const updated = await wechat.updateWechatServiceConfig({ accountName: "药大拾间" });
  assert.equal(updated.accountName, "药大拾间");
  assert.deepEqual(calls, { findUnique: 2, upsert: 0, update: 1 });
  assert.equal((await wechat.getWechatServiceConfigRaw()).accountName, "药大拾间");
  assert.deepEqual(calls, { findUnique: 3, upsert: 0, update: 1 });
});
