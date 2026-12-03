import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const post = readFileSync(new URL("../src/views/forum/Post.vue", import.meta.url), "utf8");

test("发帖草稿不记住课评板块，免得以后每次打开发帖页都被转去写点评", () => {
  assert.match(post, /function isCourseReviewBoardSlug\(slug: string\)[\s\S]*?b\.type === "coursereview"/u);
  assert.match(post, /draft\.boardSlug === "string" && !form\.boardSlug && !isCourseReviewBoardSlug\(draft\.boardSlug\)/u);
  assert.match(post, /boardSlug: isCourseReviewBoardSlug\(form\.boardSlug\) \? "" : form\.boardSlug,/u);
});
