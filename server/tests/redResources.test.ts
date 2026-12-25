import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import test from "node:test";
import express, { type ErrorRequestHandler } from "express";

process.env.REDIS_ENABLED = "false";
process.env.DATABASE_URL = "";

test("site search finds the public section by name and opens matching articles directly", async () => {
  const { searchRedResources } = await import("../src/services/redResources");
  const path = "/services/red-resources";
  assert.deepEqual(searchRedResources(" 红色资源 ").map(item => item.url), [path]);
  for (const keyword of ["精神谱系", "孔繁森", "红色资源 药箱", "石库门", "实验记录", "中国共产党人精神谱系"]) {
    const item = searchRedResources(keyword).find(result => result.url === path + "/spirit-lineage");
    assert.ok(item, keyword);
    assert.equal(item.requireLogin, false);
    assert.equal(item.needSso, false);
    assert.ok(!("sections" in item || "sources" in item));
  }
  for (const keyword of ["", " ", "的", "未收录的项目", "https://www.xiaohongshu.com"]) {
    assert.deepEqual(searchRedResources(keyword), []);
  }
});

test("guest red-resource catalogue and articles agree, including the public page metadata", async (t) => {
  const { servicesRouter } = await import("../src/routes/services");
  const { resolveStaticPageSeo } = await import("../src/services/seo");
  const { HttpError, fail } = await import("../src/utils/response");
  const app = express();
  app.use("/api/services", servicesRouter);
  const onError: ErrorRequestHandler = (error, _req, res, next) => {
    if (error instanceof HttpError) return fail(res, error.code, error.message, error.status);
    next(error);
  };
  app.use(onError);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  await once(server, "listening");
  const path = "/services/red-resources";
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api${path}`;
  const read = async (endpoint: string) => {
    const response = await fetch(endpoint);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("set-cookie"), null);
    const { code, data } = await response.json();
    assert.equal(code, 0);
    return data;
  };

  const { items } = await read(url);
  assert.ok(Array.isArray(items) && items.length);
  assert.ok(items.some((item) => item.slug === "spirit-lineage"));
  assert.equal(resolveStaticPageSeo(path)?.index, true);
  assert.equal(new Set(items.map((item) => item.slug)).size, items.length);
  let previousDate = "9999-12-31";
  for (const entry of items) {
    assert.deepEqual(Object.keys(entry).sort(), ["category", "publishedOn", "slug", "summary", "title"]);
    assert.ok(entry.publishedOn <= previousDate);
    previousDate = entry.publishedOn;
    const { sources, sections, ...meta } = await read(`${url}/${entry.slug}`);
    assert.deepEqual(meta, entry);
    assert.ok(sections.length && sources.length);
    for (const section of sections) {
      assert.ok(section.heading && section.paragraphs.length);
      for (const text of section.paragraphs) assert.ok(typeof text === "string" && text.trim());
    }
    for (const source of sources) {
      const link = new URL(source.url);
      assert.equal(link.protocol, "https:");
      assert.equal(link.username + link.password + link.search + link.hash, "");
    }
    const seo = resolveStaticPageSeo(path + "/" + entry.slug);
    assert.equal(seo?.index, true);
    assert.equal(seo?.description, entry.summary);
    assert.ok(seo?.title.startsWith(entry.title));
    if (entry.slug === "spirit-lineage") {
      const body = sections.flatMap((part: { paragraphs: string[] }) => part.paragraphs).join("");
      for (const theme of ["建党", "长征", "抗战", "抗美援朝", "两弹一星", "雷锋", "焦裕禄",
        "孔繁森", "改革开放", "脱贫攻坚", "三牛"]) assert.ok(body.includes(theme), theme);
      assert.ok(sources.some((link: { url: string }) =>
        link.url === "https://www.xiaohongshu.com/explore/67dbc637000000000903ab11"));
    }
  }
  for (const slug of ["no-such-article", "constructor", "__proto__", "a%2Fb"]) {
    const response = await fetch(url + "/" + slug);
    assert.equal(response.status, 404);
    const error = await response.json();
    assert.equal(error.code, 4004);
    assert.equal(error.data, null);
  }
  assert.equal(resolveStaticPageSeo(path + "/no-such-article")?.index, false);
  for (const method of ["POST", "PUT", "DELETE"]) {
    assert.equal((await fetch(url + "/spirit-lineage", { method })).status, 404);
  }
});
