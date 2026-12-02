import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

// 2026-12-02 线上：几乎同时发三个拾间AI 提问，其中一个回 500。当天第一次提问要建额度行，
// 旧写法 upsert 在 Prisma 里是先查后建，并发时撞唯一约束（P2002）。
test("concurrent first-of-day 拾间AI questions all reserve quota on PostgreSQL", {
  skip: !process.env.ASSISTANT_QUOTA_TEST_DATABASE_URL,
  timeout: 120_000,
}, async () => {
  const url = new URL(process.env.ASSISTANT_QUOTA_TEST_DATABASE_URL!);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.searchParams.get("schema"), "assistant_quota_test");
  const serverRoot = path.resolve(__dirname, "..");
  await promisify(execFile)(process.execPath, [
    path.join(serverRoot, "node_modules/prisma/build/index.js"), "db", "push", "--skip-generate", "--schema", path.join(serverRoot, "prisma/schema.prisma"),
  ], { cwd: serverRoot, env: { ...process.env, DATABASE_URL: url.href } });
  const previousUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = url.href;
  const db = new PrismaClient({ datasources: { db: { url: url.href } } });
  (globalThis as any).prisma = db;
  const users: number[] = [];
  try {
    const { consumeCampusAssistantQuota, campusAssistantDateKey } = await import("../src/services/campusAssistantQuota");
    for (let round = 0; round < 10; round += 1) {
      // 老账号、活跃、点数为 0：日额度够三次，不够时也只能是“额度用完”这样的业务错误
      const user = await db.user.create({
        data: {
          username: `quota-${randomUUID()}`, nickname: "并发", passwordHash: "test",
          createdAt: new Date(Date.now() - 400 * 86_400_000), postCount: 50, replyCount: 200, assistantPoints: 0,
        },
      });
      users.push(user.id);
      const date = new Date(Date.UTC(2026, 11, 2 + round, 1));
      const results = await Promise.allSettled([0, 1, 2].map(() => consumeCampusAssistantQuota(user.id, date)));
      for (const result of results) {
        if (result.status === "fulfilled") continue;
        const reason = result.reason as { code?: unknown; statusCode?: unknown; status?: unknown; message?: unknown };
        assert.notEqual(reason.code, "P2002", "concurrent questions must not hit the unique constraint");
        assert.equal(reason.statusCode ?? reason.status, 403, `unexpected error: ${String(reason.message)}`);
      }
      const reserved = results.filter((result) => result.status === "fulfilled").length;
      const row = await db.campusAssistantDailyUsage.findUnique({
        where: { userId_dateKey: { userId: user.id, dateKey: campusAssistantDateKey(date) } },
      });
      assert.equal(row?.used, reserved, "each successful reservation counts once");
      assert.ok(reserved >= 1);
    }
  } finally {
    await db.campusAssistantDailyUsage.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
    delete (globalThis as any).prisma;
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
  }
});
