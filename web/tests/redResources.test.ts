import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { formatPublishedOn, isRedResourceSlug, RED_RESOURCES_PATH, sourceLink } from "../src/views/services/redResources/redResources";

test("red-resource pages accept every published article and display the editorial date without a time-zone shift", () => {
  const articles = JSON.parse(readFileSync(new URL("../../server/src/data/redResources.json", import.meta.url), "utf8"));
  assert.equal(RED_RESOURCES_PATH, "/services/red-resources");
  assert.ok(articles.length);
  for (const item of articles) {
    assert.equal(isRedResourceSlug(item.slug), true);
    assert.match(formatPublishedOn(item.publishedOn), /^\d{4}年\d{1,2}月\d{1,2}日$/);
    for (const link of item.sources) assert.equal(sourceLink(link.url)?.href, link.url);
  }
  assert.equal(formatPublishedOn("2026-01-02"), "2026年1月2日");
});

test("invalid article paths and unsafe source links are never made navigable", () => {
  for (const slug of ["", "a-", "c--d", "A-B", "a?b", "../a", "abc/xyz", "a".repeat(81), null, ["id"]]) {
    assert.equal(isRedResourceSlug(slug), false);
  }
  for (const link of ["", "/services", "http://example.org", "https://user@example.org", "javascript:void(0)"]) {
    assert.equal(sourceLink(link), null);
  }
  assert.equal(sourceLink("https://www.example.org/article")?.host, "example.org");
});
