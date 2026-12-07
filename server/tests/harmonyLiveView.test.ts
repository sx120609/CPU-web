import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { harmonyLiveViewAudience, liveStep, mergeCourses, parseLivePlan, type LiveActive, type LivePlan } from "../src/services/harmonyLiveView";
import { parseServiceAccount, pushOutcome, signPushToken, type HarmonyLiveViewConfig } from "../src/services/harmonyPush";
import type { LiveCourse } from "../src/services/harmonyLiveViewTimeline";

const at = (text: string, date = "2026-11-30") => Date.parse(`${date}T${text}:00+08:00`);
const lesson = (name: string, start: string, end: string, location = "A101"): LiveCourse => ({ name, location, teacher: "示例教师", startAt: at(start), endAt: at(end) });
const plan = (courses = [lesson("药物设计学", "08:00", "09:40"), lesson("药理学", "09:55", "11:35", "江宁 C101")]): LivePlan => ({ leadMinutes: 15, courses });
const data = (payload: Record<string, unknown>) => payload.activityData as { notificationData: Record<string, any>; capsuleData: Record<string, any> };
const sent = (step: ReturnType<typeof liveStep>) => { assert.notEqual(step.kind, "none"); return step as Exclude<typeof step, { kind: "none" }>; };

/** Runs the plan through the day the way the scheduler does. */
function run(value: LivePlan, from: string, to: string, generation = 0) {
  const log: Array<{ at: string; kind: string; title: string; mute: unknown; version: number }> = [];
  let active: LiveActive | null = null;
  let now = at(from);
  for (let guard = 0; guard < 500 && now <= at(to); guard += 1) {
    const step = liveStep(value, active, generation, now);
    if (step.kind !== "none") {
      const body = data(step.payload);
      log.push({ at: new Date(now + 8 * 3600_000).toISOString().slice(11, 16), kind: step.kind, title: body.notificationData.contentTitle,
        mute: step.payload.mute, version: step.payload.version as number });
    }
    active = step.active;
    if (step.next === undefined) break;
    now = Math.max(now, step.next);
    if (step.kind === "none" && step.next <= now && liveStep(value, active, generation, now).kind === "none" && step.next === undefined) break;
  }
  return { log, active };
}

test("a morning is one live view: created, kept up to date, ended", () => {
  const { log, active } = run(plan(), "07:00", "12:00");
  assert.equal(active, null);
  assert.deepEqual(log.map((item) => `${item.at} ${item.kind} ${item.title}`), [
    "07:45 create 药物设计学 即将上课",
    ...["08:00", "08:15", "08:30", "08:45", "09:00", "09:15", "09:30"].map((time) => `${time} update 药物设计学 上课中`),
    "09:40 update 下一节 药理学",
    ...["09:55", "10:10", "10:25", "10:40", "10:55", "11:10", "11:25"].map((time) => `${time} update 药理学 上课中`),
    "11:35 end 药理学 已下课",
  ]);
  assert.deepEqual(log.filter((item) => item.mute === false).map((item) => item.at), ["07:45", "09:40"], "it rings when it appears and at the break");
  const versions = log.map((item) => item.version);
  assert.ok(versions.every((value, index) => index === 0 || value > versions[index - 1]));
});

test("missed moments are made up for: a late start shows what is on now, and an outage ends what is left", () => {
  const late = sent(liveStep(plan(), null, 0, at("10:20")));
  assert.equal(late.kind, "create");
  assert.equal(data(late.payload).notificationData.contentTitle, "药理学 上课中");
  assert.equal(sent(liveStep(plan(), late.active, 0, at("11:40"))).kind, "end");
  // Long gone from the screen by itself: nothing to send.
  assert.equal(liveStep(plan(), late.active, 0, at("13:00")).kind, "none");
});

test("the same moment is never sent twice", () => {
  const first = sent(liveStep(plan(), null, 0, at("07:45")));
  assert.equal(liveStep(plan(), first.active, 0, at("07:50")).kind, "none");
  assert.equal(liveStep(plan(), first.active, 0, at("07:50")).next, at("08:00"));
});

test("a changed room updates and rings, a cancelled morning ends, a cancelled first class starts anew", () => {
  const first = sent(liveStep(plan(), null, 0, at("07:45")));
  const moved = sent(liveStep(plan([lesson("药物设计学", "08:00", "09:40", "B202"), lesson("药理学", "09:55", "11:35")]), first.active, 0, at("07:50")));
  assert.equal(moved.kind, "update");
  assert.match(data(moved.payload).notificationData.contentTitle, /换教室$/);
  assert.equal(moved.payload.mute, false);
  assert.equal(data(moved.payload).capsuleData.remind, "FLIP");
  const during = sent(liveStep(plan(), first.active, 0, at("08:00")));
  const movedInClass = sent(liveStep(plan([lesson("药物设计学", "08:00", "09:40", "B202")]), during.active, 0, at("08:05")));
  assert.equal(movedInClass.payload.mute, false);
  assert.match(data(movedInClass.payload).notificationData.contentTitle, /上课中$/);
  const cancelled = sent(liveStep(plan([]), first.active, 0, at("07:50")));
  assert.deepEqual([cancelled.kind, data(cancelled.payload).notificationData.keepTime], ["end", 0], "cut short, it leaves nothing behind");
  const replaced = sent(liveStep(plan([lesson("药理学", "08:05", "09:40")]), first.active, 0, at("07:51")));
  assert.equal(replaced.kind, "end");
  assert.equal(replaced.next, at("07:51"));
  assert.equal(sent(liveStep(plan([lesson("药理学", "08:05", "09:40")]), replaced.active, 0, at("07:51"))).kind, "create");
});

test("switched off and on again it is a new live view; a refused one is left alone", () => {
  const first = sent(liveStep(plan(), null, 0, at("07:45")));
  const again = sent(liveStep(plan(), null, 1, at("07:46")));
  assert.notEqual(first.payload.activityId, again.payload.activityId);
  const dead: LiveActive = { ...first.active!, dead: true };
  for (const time of ["07:50", "08:00", "09:40"]) assert.equal(liveStep(plan(), dead, 0, at(time)).kind, "none");
  const afternoon = plan([...plan().courses, lesson("人工智能药学", "13:30", "15:10")]);
  assert.equal(sent(liveStep(afternoon, dead, 0, at("13:15"))).kind, "create");
  const unsure: LiveActive = { ...first.active!, unsure: true };
  assert.equal(sent(liveStep(plan(), unsure, 0, at("07:46"))).kind, "create", "an unanswered create is sent once more");
});

test("messages carry what Push Kit requires of a created 课程提醒", () => {
  for (const time of ["07:45", "08:30", "09:45"]) {
    const step = sent(liveStep(plan(), null, 3, at(time)));
    const { notificationData, capsuleData } = data(step.payload);
    assert.equal(step.payload.event, "SCHEDULE");
    assert.equal(step.payload.operation, 0);
    assert.ok(Number.isInteger(step.payload.activityId) && Math.abs(step.payload.activityId as number) < 2 ** 31);
    assert.ok(notificationData.contentTitle && notificationData.contentText.length);
    assert.ok(notificationData.contentText.every((part: { text: string }) => part.text.trim()));
    assert.deepEqual(notificationData.clickAction, { actionType: 1, uri: "cpuweb://schedule" });
    if (notificationData.type === 3) assert.ok(notificationData.richProgress.nodeIcons.length >= 2);
    else assert.ok(notificationData.type === 4 && notificationData.descPic && notificationData.singleTextBlock.firstLine && notificationData.singleTextBlock.secondLine);
    assert.ok(capsuleData.type === 2 && capsuleData.content && capsuleData.capsuleTimer.countDown && capsuleData.capsuleTimer.time > 0);
    assert.ok(Buffer.byteLength(JSON.stringify(step.payload)) < 3000);
    assert.ok(step.ttlSeconds >= 60);
  }
  const hall = sent(liveStep(plan([lesson("体育", "08:00", "09:40", "体育馆 2 号场")]), null, 0, at("07:45")));
  const { notificationData: wide } = data(hall.payload);
  assert.ok(wide.type === 5 && wide.spaceIcon && wide.firstTextBlock.secondLine && wide.lastTextBlock.secondLine, "a place too long for the large type");
  const end = sent(liveStep(plan(), sent(liveStep(plan(), null, 0, at("11:00"))).active, 0, at("11:35")));
  assert.deepEqual([end.payload.operation, data(end.payload).notificationData.keepTime], [2, 300]);
});

test("what is kept of a live view holds no course text", () => {
  const step = sent(liveStep(plan(), null, 0, at("08:30")));
  assert.doesNotMatch(JSON.stringify(step.active), /药物|A101|示例/);
});

test("plans are checked, and their days replace only those days", () => {
  const now = at("07:00");
  const input = (patch: Record<string, unknown> = {}) => ({ installationId: "a".repeat(32), token: "MAMz".repeat(8), leadMinutes: 15,
    from: at("00:00"), to: at("00:00", "2026-12-07"), courses: [{ name: " 药理学 ", location: "江宁\n A1", teacher: "王", startAt: at("08:00"), endAt: at("09:40") }], ...patch });
  assert.deepEqual(parseLivePlan(input(), now).courses, [{ name: "药理学", location: "江宁 A1", teacher: "王", startAt: at("08:00"), endAt: at("09:40") }]);
  for (const bad of [{ installationId: "x" }, { token: "含空 格" }, { leadMinutes: 20 }, { from: at("00:00", "2026-01-01") }, { to: at("00:00", "2027-02-01") },
    { courses: [{ name: "", startAt: at("08:00"), endAt: at("09:00") }] }, { courses: [{ name: "甲", startAt: at("08:00", "2026-12-20"), endAt: at("09:00", "2026-12-20") }] },
    { courses: [{ name: "甲", startAt: at("09:00"), endAt: at("08:00") }] }, { courses: Array.from({ length: 601 }, () => ({})) }, { courses: null }]) {
    assert.throws(() => parseLivePlan(input(bad), now), /^Error: [一-鿿]/);
  }
  assert.throws(() => parseLivePlan(null, now));
  const kept = mergeCourses([lesson("旧", "08:00", "09:00"), { ...lesson("后", "08:00", "09:00"), startAt: at("08:00", "2026-12-10"), endAt: at("09:00", "2026-12-10") },
    { ...lesson("去年", "08:00", "09:00"), startAt: 0, endAt: 1 }], [lesson("新", "10:00", "11:00")], at("00:00"), at("00:00", "2026-12-07"), now);
  assert.deepEqual(kept.map((item) => item.name), ["新", "后"]);
});

test("it is offered to nobody, administrators and testers, or everyone", () => {
  const config = (mode: HarmonyLiveViewConfig["mode"]): HarmonyLiveViewConfig => ({ mode, testers: [7], keyPath: "", testMessage: true, configured: false });
  const admin = { role: "admin", userId: 1 }, tester = { role: "user", userId: 7 }, user = { role: "user", userId: 8 };
  assert.deepEqual((["off", "admin", "on"] as const).map((mode) => [admin, tester, user].map((who) => harmonyLiveViewAudience(config(mode), who))),
    [[false, false, false], [true, true, false], [true, true, true]]);
});

test("the service account signs a PS256 token Huawei can check", () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const file = JSON.stringify({ project_id: "101653523864901999", key_id: "kid", sub_account: "sub", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) });
  const account = parseServiceAccount(file);
  const token = signPushToken(account, 1_800_000_000);
  const [header, payload, signature] = token.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(header, "base64url").toString()), { kid: "kid", typ: "JWT", alg: "PS256" });
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
  assert.deepEqual([claims.iss, claims.exp - claims.iat, claims.aud], ["sub", 3600, "https://oauth-login.cloud.huawei.com/oauth2/v3/token"]);
  assert.ok(crypto.verify("sha256", Buffer.from(`${header}.${payload}`), { key: publicKey, padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 }, Buffer.from(signature, "base64url")));
  for (const bad of ["", "{}", JSON.stringify({ project_id: "1", key_id: "k", sub_account: "s", private_key: "x" }), file.replace("101653523864901999", "../etc")]) {
    assert.throws(() => parseServiceAccount(bad), /服务账号/);
  }
});

test("Push Kit's answers: done, try again, or the phone is gone", () => {
  assert.equal(pushOutcome(200, { code: "80000000", msg: "Success" }).ok, true);
  assert.equal(pushOutcome(200, { code: "80300007", msg: "All the tokens are invalid" }).tokenInvalid, true);
  assert.equal(pushOutcome(200, { code: "80100000", msg: "{\"illegal_tokens\":[\"x\"]}" }).tokenInvalid, true);
  for (const [status, body] of [[503, null], [500, {}], [429, {}], [400, { code: "80200005" }], [400, { code: "81000001" }]] as const) assert.equal(pushOutcome(status, body).retry, true);
  const refused = pushOutcome(400, { code: "80300002", msg: "no right" });
  assert.deepEqual([refused.ok, refused.retry, refused.tokenInvalid], [false, false, false]);
});
