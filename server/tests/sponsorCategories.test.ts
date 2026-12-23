import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSponsorPaidUserUpdate,
  buildSponsorRanking,
  buildSponsorCategoryStats,
  formatSponsorOrder,
  formatSponsorWallOrder,
  isSponsorCategoryAccepting,
  normalizeSponsorCategories,
  normalizeSponsorConfig,
} from "../src/services/sponsor";

test("paid sponsorship permanently enables VIP while adding its amount", () => {
  assert.deepEqual(buildSponsorPaidUserUpdate(1250), {
    isVip: true,
    sponsorTotalCents: { increment: 1250 },
  });
});

test("default sponsor config includes the featured App Store campaign", () => {
  const config = normalizeSponsorConfig({});
  const campaign = config.categories.find((category) => category.id === "app-store-2026");

  assert.ok(campaign);
  assert.equal(campaign.title, "App Store 首年上架计划");
  assert.equal(campaign.goalAmount, "750.00");
  assert.equal(campaign.deadline, "2026-09-30");
  assert.equal(campaign.featured, true);
});

test("sponsor categories normalize stable ids and keep one featured category", () => {
  const categories = normalizeSponsorCategories([
    {
      id: "APP-STORE-2026",
      title: " App Store 计划 ",
      description: " 首年费用 ",
      goalAmount: 750,
      deadline: "2026-09-30",
      enabled: true,
      featured: true,
    },
    {
      id: "general",
      title: "长期支持",
      description: "",
      goalAmount: null,
      deadline: null,
      enabled: true,
      featured: true,
    },
  ]);

  assert.deepEqual(categories.map((category) => category.id), ["app-store-2026", "general"]);
  assert.equal(categories[0].goalAmount, "750.00");
  assert.equal(categories[0].featured, true);
  assert.equal(categories[1].featured, false);
});

test("sponsor category closes after its configured deadline", () => {
  const category = normalizeSponsorCategories([{
    id: "campaign",
    title: "限时计划",
    description: "",
    goalAmount: "100.00",
    deadline: "2026-09-30",
    enabled: true,
    featured: false,
  }])[0];

  assert.equal(isSponsorCategoryAccepting(category, new Date("2026-09-30T15:59:59.999Z")), true);
  assert.equal(isSponsorCategoryAccepting(category, new Date("2026-09-30T16:00:00.000Z")), false);
});

test("sponsor category stats calculate the public fundraising progress", () => {
  const category = normalizeSponsorCategories([{
    id: "app-store-2026",
    title: "App Store 首年上架计划",
    description: "",
    goalAmount: "750.00",
    deadline: "2026-09-30",
    enabled: true,
    featured: true,
  }])[0];
  const stats = buildSponsorCategoryStats(category, 37500, 8, 6, new Date("2026-08-30T00:00:00.000Z"));

  assert.equal(stats.raisedAmount, "375.00");
  assert.equal(stats.progressPercent, 50);
  assert.equal(stats.paidOrderCount, 8);
  assert.equal(stats.supporterCount, 6);
  assert.equal(stats.goalReached, false);
  assert.equal(stats.accepting, true);
});

test("formatted sponsor orders preserve category snapshots and legacy fallback", () => {
  const current = formatSponsorOrder({
    id: 1,
    outTradeNo: "SP1",
    payType: "alipay",
    amountCents: 1000,
    categoryId: "app-store-2026",
    categoryTitle: "App Store 首年上架计划",
    status: "paid",
  });
  const legacy = formatSponsorOrder({
    id: 2,
    outTradeNo: "SP2",
    payType: "wxpay",
    amountCents: 500,
    status: "paid",
  });

  assert.equal(current.categoryId, "app-store-2026");
  assert.equal(current.categoryTitle, "App Store 首年上架计划");
  assert.equal(legacy.categoryId, "general");
  assert.equal(legacy.categoryTitle, "支持拾间");
});

test("sponsor ranking sorts by total amount and keeps anonymous support apart", () => {
  const users = new Map([
    [1, { id: 1, nickname: "青柠", avatar: null }],
    [2, { id: 2, nickname: "半夏", avatar: "/a.png" }],
  ]);
  const ranking = buildSponsorRanking([
    { userId: 1, displayMode: "public", amountCents: 3000, orderCount: 2, firstOrderId: 4, lastPaidAt: null },
    { userId: 1, displayMode: "anonymous", amountCents: 9000, orderCount: 1, firstOrderId: 9, lastPaidAt: null },
    { userId: 2, displayMode: "public", amountCents: 5000, orderCount: 1, firstOrderId: 6, lastPaidAt: null },
    { userId: 2, displayMode: "hidden", amountCents: 99000, orderCount: 1, firstOrderId: 7, lastPaidAt: null },
    { userId: 3, displayMode: "public", amountCents: 8000, orderCount: 1, firstOrderId: 8, lastPaidAt: null },
  ], users);

  assert.deepEqual(ranking.map((entry) => [entry.key, entry.amount]), [
    ["a9", "90.00"],
    ["u2", "50.00"],
    ["u1", "30.00"],
  ]);
  // 匿名条目不带用户，key 也不含用户 id
  assert.equal(ranking[0].anonymous, true);
  assert.equal(ranking[0].user, null);
  assert.deepEqual(ranking[1].user, { id: 2, nickname: "半夏", avatar: "/a.png" });
});

test("sponsor ranking breaks ties by who sponsored first", () => {
  const users = new Map([
    [1, { id: 1, nickname: "甲", avatar: null }],
    [2, { id: 2, nickname: "乙", avatar: null }],
  ]);
  const ranking = buildSponsorRanking([
    { userId: 1, displayMode: "public", amountCents: 1000, orderCount: 1, firstOrderId: 12, lastPaidAt: null },
    { userId: 2, displayMode: "public", amountCents: 1000, orderCount: 1, firstOrderId: 3, lastPaidAt: null },
  ], users, 1);

  assert.deepEqual(ranking.map((entry) => entry.key), ["u2"]);
});

test("sponsor payloads replace inline avatars with the avatar URL", () => {
  const user = { id: 5, nickname: "青柠", username: "u5", avatar: "data:image/png;base64,AAAA" };
  const expected = /^\/api\/user-avatars\/5\?v=[0-9a-f]{16}$/;
  const order = { id: 1, amountCents: 1000, status: "paid", displayMode: "public", user };
  const ranking = buildSponsorRanking([
    { userId: 5, displayMode: "public", amountCents: 1000, orderCount: 1, firstOrderId: 1, lastPaidAt: null },
  ], new Map([[5, user]]));

  assert.match(formatSponsorOrder(order).user?.avatar ?? "", expected);
  assert.match(formatSponsorWallOrder(order).user?.avatar ?? "", expected);
  assert.match(ranking[0].user?.avatar ?? "", expected);
});
