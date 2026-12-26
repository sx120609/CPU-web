import assert from "node:assert/strict";
import test from "node:test";
import { siteRailSections } from "../src/layouts/siteRail";

const base = {
  shortcuts: ["system-post", "system-admin", "system-download"],
  assistant: true,
  forum: true,
  market: true,
  loggedIn: true,
  enabled: (_path: string) => true,
};

function routes(options: Partial<typeof base>) {
  return siteRailSections({ ...base, ...options }).flatMap(group => group.links.map(link => link.to));
}

test("the desktop shortcuts follow school modules, role and client permissions", () => {
  const all = routes({});
  assert.equal(new Set(all).size, all.length);
  for (const path of ["/forum/b/market", "/post", "/search", "/admin", "/messages", "/download"]) {
    assert.ok(all.includes(path), path);
  }
  const hidden = routes({ shortcuts: [], assistant: false, market: false });
  for (const path of ["/forum/b/market", "/post", "/search", "/admin", "/download"]) {
    assert.ok(!hidden.includes(path), path);
  }
  assert.ok(hidden.includes("/forum/latest"));
  assert.ok(hidden.includes("/search/results"));
  const guest = routes({ loggedIn: false, shortcuts: [], forum: false });
  assert.ok(guest.every(path => !/^\/(?:profile|messages|post|forum|admin)\b/u.test(path)));
  const limited = routes({ enabled: path => ["/home", "/forum/b/market", "/guide"].includes(path) });
  assert.deepEqual(limited, ["/home", "/guide"]);
  assert.deepEqual(siteRailSections({ ...base, enabled: () => false }), []);
});
