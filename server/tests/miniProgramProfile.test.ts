import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import express, { type ErrorRequestHandler } from "express";
import { ZodError } from "zod";

process.env.REDIS_ENABLED = "false";
process.env.DATABASE_URL = "";

test("mini-program profile uses the existing self-only, reviewed profile flow", async (t) => {
  const { userRouter } = await import("../src/routes/user");
  const { prisma } = await import("../src/prisma");
  const { signToken } = await import("../src/utils/jwt");
  const user: any = { id: 47, username: "test", nickname: "旧昵称", status: "active", schoolId: "cpu",
    role: "user", studentSso: true, createdAt: new Date(), updatedAt: new Date(), postCount: 0, replyCount: 0 };
  const writes: any[] = [];
  const { findUnique, updateMany } = prisma.user;
  t.after(() => { Object.assign(prisma.user, { findUnique, updateMany }); });
  Object.assign(prisma.user, {
    findUnique: async ({ where }: any) => where.id === user.id ? { ...user } : null,
    updateMany: async ({ where, data }: any) => {
      assert.equal(where.id, user.id);
      writes.push(data);
      Object.assign(user, data);
      return { count: 1 };
    },
  });
  const app = express();
  app.use(express.json());
  app.use("/api/user", userRouter);
  const errors: ErrorRequestHandler = (err, _req, res, _next) => {
    res.status(err instanceof ZodError ? 400 : err.status || 500).json({ message: err.message });
  };
  app.use(errors);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/user";
  const bearer = signToken({ userId: user.id, studentId: "test", role: "user", campus: "" });
  const send = (body: object, signed = true, old = false) => fetch(origin + (old ? "/me" : "/mini-program/profile"), {
    method: old ? "PATCH" : "POST",
    headers: { "content-type": "application/json", ...(signed ? { authorization: "Bearer " + bearer } : {}) },
    body: JSON.stringify(body),
  });
  assert.equal((await send({ dataAuthAgreed: true }, false)).status, 401);
  for (const data of [{}, { nickname: "a" }, { role: "admin" }, { dataAuthAgreed: false }, { dataAuthAgreed: "true" },
    { nickname: "新昵称", userId: 123 }, { nickname: "新昵称", dataAuthAgreed: true }, { avatar: null }]) {
    assert.equal((await send(data)).status, 400);
  }
  assert.equal(writes.length, 0);
  const consent = await send({ dataAuthAgreed: true });
  assert.equal(consent.status, 200);
  assert.ok((await consent.json()).data.dataAuthAgreedAt);
  assert.deepEqual(Object.keys(writes[0]), ["dataAuthAgreedAt"]);
  const rename = await send({ nickname: "新昵称" });
  assert.equal(rename.status, 200);
  assert.equal((await rename.json()).data.nickname, "旧昵称");
  assert.equal(JSON.parse(user.pendingProfile).nickname, "新昵称");
  assert.equal(user.profileReviewStatus, "checking");
  assert.equal((await send({ dataAuthAgreed: true }, true, true)).status, 200);
});
