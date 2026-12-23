import assert from "node:assert/strict";
import test from "node:test";
import { decodeReplyForViewer, decodeTopicForViewer } from "../src/services/forumPresentation";

const AUTHOR_ID = 7001;
const REPLIER_ID = 7002;
const REVIEWER_ID = 7003;

const outsiders = [undefined, null, { userId: 9001, role: "user" }];
const author = { userId: AUTHOR_ID, role: "user" };
const staff = [{ userId: 9002, role: "admin" }, { userId: 9003, role: "mod" }];

const reviewFields = {
  aiReviewStatus: "approved_manual",
  aiReviewReason: "审核通过",
  aiRiskScore: 12,
  aiReviewDetail: "内部审核明细",
  aiModel: "review-model",
};

function topicRow() {
  return {
    id: 101,
    title: "标题",
    content: "正文",
    authorId: AUTHOR_ID,
    submissionId: "submission-1",
    lastReplyById: REPLIER_ID,
    manualReviewedById: REVIEWER_ID,
    manualReviewNote: "内部备注",
    ...reviewFields,
    metadata: "{}",
    isAnonymous: true,
    anonymousAlias: "匿名小熊",
    board: { slug: "treehole", name: "树洞", type: "normal" },
    author: { id: AUTHOR_ID, nickname: "真实昵称", avatar: null, role: "user" },
    tags: [],
  };
}

function replyRow() {
  return {
    id: 201,
    topicId: 101,
    content: "回复",
    authorId: AUTHOR_ID,
    submissionId: "submission-2",
    manualReviewedById: REVIEWER_ID,
    ...reviewFields,
    isAnonymous: true,
    anonymousAlias: "匿名小鹿",
    author: { id: AUTHOR_ID, nickname: "真实昵称", avatar: null, role: "user" },
  };
}

// 与接口返回一致：undefined 字段在序列化后不存在
function payload(value: unknown) {
  return JSON.parse(JSON.stringify(value));
}

const decoders = [
  { name: "帖子", decode: (viewer: any) => payload(decodeTopicForViewer(topicRow(), viewer)), hasNote: true },
  { name: "回复", decode: (viewer: any) => payload(decodeReplyForViewer(replyRow(), viewer)), hasNote: false },
];

for (const { name, decode, hasNote } of decoders) {
  test(`${name}：内部关联字段不属于任何查看者的对外数据`, () => {
    for (const viewer of [...outsiders, author, ...staff]) {
      const decoded = decode(viewer);
      assert.equal("submissionId" in decoded, false);
      assert.equal("lastReplyById" in decoded, false);
      assert.equal("manualReviewedById" in decoded, false);
    }
  });

  test(`${name}：普通读者只拿到匿名身份和公开的审核状态`, () => {
    for (const viewer of outsiders) {
      const decoded = decode(viewer);
      assert.equal(decoded.authorId, null);
      assert.equal(decoded.author.id, null);
      assert.equal("realAuthor" in decoded, false);
      assert.equal("aiReviewDetail" in decoded, false);
      assert.equal("aiModel" in decoded, false);
      assert.equal("manualReviewNote" in decoded, false);
      assert.equal(decoded.aiReviewStatus, "approved_manual");
      assert.equal(decoded.aiReviewReason, "审核通过");
      assert.equal(decoded.aiRiskScore, 12);
      const text = JSON.stringify(decoded);
      for (const id of [AUTHOR_ID, REPLIER_ID, REVIEWER_ID]) assert.equal(text.includes(String(id)), false);
      assert.equal(text.includes("真实昵称"), false);
    }
  });

  test(`${name}：作者本人和管理人员仍能看到真实作者与审核细节`, () => {
    for (const viewer of [author, ...staff]) {
      const decoded = decode(viewer);
      assert.equal(decoded.authorId, AUTHOR_ID);
      assert.equal(decoded.realAuthor.nickname, "真实昵称");
      assert.equal(decoded.aiReviewDetail, "内部审核明细");
      assert.equal(decoded.aiModel, "review-model");
      if (hasNote) assert.equal(decoded.manualReviewNote, "内部备注");
    }
  });
}
