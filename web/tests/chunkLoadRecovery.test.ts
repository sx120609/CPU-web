import assert from "node:assert/strict";
import test from "node:test";
import { claimChunkReload, isChunkLoadError } from "../src/utils/chunkLoadRecovery";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
}

test("only failed chunk downloads count as chunk errors", () => {
  for (const message of [
    "Failed to fetch dynamically imported module: https://static.cputime.cn/assets/Home.js",
    "error loading dynamically imported module: https://static.cputime.cn/assets/Home.js",
    "Importing a module script failed.",
    "Unable to preload CSS for /assets/Home.css",
    "'text/html' is not a valid JavaScript MIME type.",
  ]) assert.equal(isChunkLoadError(new TypeError(message)), true, message);
  for (const error of [new Error("Network Error"), new Error(""), null, undefined, "boom"]) {
    assert.equal(isChunkLoadError(error), false, String(error));
  }
});

test("the same address reloads at most once within 30 seconds", () => {
  const storage = memoryStorage();
  assert.equal(claimChunkReload(() => storage, "/forum", 1_000), true);
  assert.equal(claimChunkReload(() => storage, "/forum", 30_999), false);
  assert.equal(claimChunkReload(() => storage, "/schedule", 31_000), true);
  assert.equal(claimChunkReload(() => storage, "/schedule", 61_000), true);
});

test("never reloads by itself when the marker cannot be stored", () => {
  assert.equal(claimChunkReload(() => { throw new Error("denied"); }, "/forum"), false);
  assert.equal(claimChunkReload(() => ({ getItem: () => null, setItem: () => { throw new Error("quota"); } }), "/forum"), false);
});
