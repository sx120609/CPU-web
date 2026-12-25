import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import test from "node:test";
import express from "express";
import { PHARMACY_WECHAT, PHARMACY_WECHAT_QR_URL, matchesPharmacyWechat } from "../src/shared/pharmacyWechat";

process.env.REDIS_ENABLED = "false";
process.env.DATABASE_URL = "";

test("the selected article and the original QR shortcut have distinct destinations", () => {
  assert.equal(PHARMACY_WECHAT.url, "https://mp.weixin.qq.com/s/7gzDV-QRvUuQZtyLluEoCg");
  assert.equal(PHARMACY_WECHAT_QR_URL, "/services?open=pharmacy-wechat");
  assert.equal(PHARMACY_WECHAT.wechatQr, "/pharmacy-wechat.png");
  for (const q of ["药学卷王", "  卷王 ", "微信公众号", "药学 公众号", "公众号  卷王", "二维码", "卷王 二维码",
    "卷王文章", "药学卷王 文章", "药学卷王公众号文章", "药学卷王二维码"]) {
    assert.equal(matchesPharmacyWechat(q), true, q);
  }
  for (const q of ["", " ", "学", "文章", "微信支付", "拾小间", "公众号 其他", "药学卷王.com"]) {
    assert.equal(matchesPharmacyWechat(q), false, q);
  }
});

test("CPU guests see one account in both school metadata and search, other schools see neither", async (t) => {
  const rows = { findMany: async () => [] };
  Object.assign(globalThis, { prisma: { serviceCard: rows, topic: rows, course: rows } });
  t.after(() => { Reflect.deleteProperty(globalThis, "prisma"); });
  const { schoolsRouter } = await import("../src/routes/schools");
  const { searchRouter } = await import("../src/routes/search");
  const app = express();
  app.use("/api/schools", schoolsRouter);
  app.use("/api/search", searchRouter);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  }));
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  async function read(path: string, school: string) {
    const res = await fetch(origin + "/api/" + path, { headers: { "X-CPU-School": school } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("set-cookie"), null);
    const { code, data } = await res.json();
    assert.equal(code, 0);
    return data;
  }

  for (const school of ["cpu", "njmu"]) {
    const data = await read("schools/current", school);
    assert.equal(data.id, school);
    const account = (link: { name: string; url: string }) =>
      link.name === PHARMACY_WECHAT.name || link.url === PHARMACY_WECHAT.url;
    assert.deepEqual(data.featuredLinks.filter(account), school === "cpu" ? [PHARMACY_WECHAT] : []);
    for (const query of ["药学卷王", "公众号&scope=services", "卷王 文章&scope=services", "卷王 二维码&scope=services", "药学卷王二维码"]) {
      const { services } = await read("search?q=" + query, school);
      const found = services.filter(account);
      assert.equal(found.length, school === "cpu" ? 1 : 0);
      if (school === "cpu") {
        assert.equal(found[0].name, "药学卷王");
        const qr = query.includes("二维码");
        assert.equal(found[0].url, qr ? PHARMACY_WECHAT_QR_URL : PHARMACY_WECHAT.url);
        assert.equal(found[0].description, qr ? "查看药学卷王公众号二维码" : "阅读药学卷王公众号文章");
        assert.equal(found[0].requireLogin, false);
        assert.equal(found[0].needSso, false);
      }
    }
  }
});
