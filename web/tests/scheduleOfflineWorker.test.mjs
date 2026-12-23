import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const origin = "https://cputime.cn";

function startWorker(cachedUrls = [], cacheNames = []) {
  const listeners = new Map();
  const stored = new Set(cachedUrls);
  const requested = [];
  const deleted = [];
  runInNewContext(source, {
    URL,
    Request,
    Response,
    fetch: async (request) => {
      requested.push(request.url);
      return new Response("ok");
    },
    caches: {
      open: async () => ({
        match: async (url) => (stored.has(url) ? new Response("cached") : undefined),
        put: async (request) => { stored.add(request.url); },
      }),
      keys: async () => cacheNames,
      delete: async (name) => { deleted.push(name); return true; },
    },
    self: {
      location: { origin },
      clients: { claim: async () => undefined, matchAll: async () => [] },
      skipWaiting: async () => undefined,
      addEventListener: (name, listener) => listeners.set(name, listener),
    },
  });
  const dispatch = async (name, event = {}) => {
    let done;
    listeners.get(name)({ ...event, waitUntil: (value) => { done = value; } });
    await done;
  };
  return {
    requested,
    deleted,
    dispatch,
    warm: (urls) => dispatch("message", { data: { type: "cpu-schedule-offline-warmup", urls } }),
  };
}

test("warmup skips the timetable page and copies that never change", async () => {
  const worker = startWorker([`${origin}/assets/a.js`, `${origin}/icon-192-v3.png?v=1`]);
  const urls = ["/schedule", "/schedule/share/x", "/assets/a.js", "/icon-192-v3.png?v=1", "/assets/b.js", "/icon-512-v3.png?v=1"];
  await worker.warm(urls);
  assert.deepEqual(worker.requested, [`${origin}/assets/b.js`, `${origin}/icon-512-v3.png?v=1`]);
  await worker.warm(urls);
  assert.equal(worker.requested.length, 2);
});

test("unversioned files are refreshed once per worker lifetime even when cached", async () => {
  const worker = startWorker([`${origin}/brand/logo.svg`]);
  await worker.warm(["/brand/logo.svg"]);
  await worker.warm(["/brand/logo.svg"]);
  assert.deepEqual(worker.requested, [`${origin}/brand/logo.svg`]);
});

test("activation keeps the asset cache and removes the unused page cache", async () => {
  const assets = `${/const SW_VERSION = "([^"]+)"/u.exec(source)[1]}:assets`;
  const shell = assets.replace(/assets$/u, "shell");
  const worker = startWorker([], [assets, shell, "someone-else"]);
  await worker.dispatch("activate");
  assert.deepEqual(worker.deleted, [shell]);
});
