import assert from "node:assert/strict";
import test from "node:test";
import { LIFE_QUESTIONS, LIFE_UNITS } from "../../web/src/views/services/games/cpuLifeContent";
import {
  answerQuestion,
  createLifeState,
  credits,
  currentQuestion,
  LIFE_GOODS,
  LIFE_QUESTS,
  LIFE_RULES,
  LIFE_SCORE,
  lifeDemand,
  lifeEat,
  lifeOpenShop,
  lifeOrder,
  lifePath,
  LIFE_PLACES,
  lifePromote,
  lifeScore,
  lifeSell,
  lifeSleep,
  lifeStudy,
  lifeUpgrade,
  paperBlocked,
  practicePool,
  quitSession,
  restoreLifeState,
  startPaper,
  startPractice,
  type LifeState,
} from "../../web/src/views/services/games/cpuLifeEngine";
import {
  CPU_LIFE_ACHIEVEMENTS,
  CPU_LIFE_GOOD_COSTS,
  CPU_LIFE_HOURS_PER_DAY,
  CPU_LIFE_MAX_BYTES,
  CPU_LIFE_QUESTIONS,
  CPU_LIFE_QUESTS,
  CPU_LIFE_SCORE,
  cpuLifeQuestionUnit,
  cpuLifeTooFast,
  earnedCpuLifeAchievementCodes,
  readCpuLifeSave,
} from "../src/services/cpuLifePolicy";

function seeded(seed: number) {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 2 ** 32;
  };
}

/** 和页面、服务端之间传的一样：只剩 JSON 里有的东西。 */
const copy = (state: LifeState): any => JSON.parse(JSON.stringify(state));

function summaryOf(state: LifeState) {
  const read = readCpuLifeSave(copy(state));
  if ("error" in read) assert.fail(`第 ${state.day} 天的存档被拒：${read.error}`);
  return read.summary;
}

function answerAll(state: LifeState, rng: () => number, accuracy: number) {
  while (state.session) {
    const right = currentQuestion(state)!.correct;
    answerQuestion(state, rng() < accuracy ? right : (right + 1) % 3);
  }
}

/** 从头玩到指定天数，每做一件事都把存档交给服务端校验一次。 */
function play(days: number, seed: number, accuracy: number, check: (state: LifeState) => void) {
  const rng = seeded(seed);
  const state = createLifeState();
  const did = (ok: boolean) => {
    if (ok) check(state);
    return ok;
  };
  while (state.day <= days) {
    for (let guard = 0; guard < 40; guard += 1) {
      if (state.energy < 25 && did(lifeEat(state).ok)) continue;
      if (!state.open && did(lifeOpenShop(state).ok)) continue;
      if (state.open && state.sellsToday < 2) {
        if (did(lifeUpgrade(state).ok)) continue;
        const counts = LIFE_GOODS.map((_, index) => index < state.shopLevel && state.stock[index] < lifeDemand(state, index) ? 20 : 0);
        if (counts.some(Boolean) && did(lifeOrder(state, counts).ok)) continue;
        if (did(lifeSell(state, rng).ok)) continue;
      }
      const course = [0, 1, 2, 3, 4].sort((a, b) => state.units[a] - state.units[b])[0];
      const paper = [0, 1, 2, 3, 4].flatMap((id) => ([0, 1] as const).map((stage) => ({ id, stage }))).find(({ id, stage }) => !paperBlocked(state, id, stage));
      if (paper && startPaper(state, paper.id, paper.stage, rng).ok) {
        answerAll(state, rng, accuracy);
        did(true);
        continue;
      }
      const ready = [0, 1, 2, 3, 4].find((id) => practicePool(state, id).length >= 3);
      if (ready !== undefined && startPractice(state, ready, rng).ok) {
        answerAll(state, rng, accuracy);
        did(true);
        continue;
      }
      if (did(lifeStudy(state, course, true).ok)) continue;
      if (state.open && state.rep < 60 && did(lifePromote(state).ok)) continue;
      break;
    }
    if (!lifeSleep(state, rng).ok) state.hour = 22;
    else check(state);
  }
  return state;
}

test("服务端和页面引擎用的是同一组数值", () => {
  assert.deepEqual({ ...CPU_LIFE_SCORE }, { ...LIFE_SCORE });
  assert.equal(CPU_LIFE_QUESTIONS, LIFE_QUESTIONS.length);
  assert.equal(CPU_LIFE_QUESTS, LIFE_QUESTS.length);
  assert.equal(CPU_LIFE_HOURS_PER_DAY, LIFE_RULES.dayEnd - LIFE_RULES.dayStart);
  assert.deepEqual([...CPU_LIFE_GOOD_COSTS], LIFE_GOODS.map((good) => good.cost));
  for (const question of LIFE_QUESTIONS) {
    assert.deepEqual(cpuLifeQuestionUnit(question.id), { course: question.course, order: LIFE_UNITS[question.unit].order }, `第 ${question.id} 题`);
  }
});

test("题库：100 节课各 5 题，选项不重复，答案有效", () => {
  assert.equal(LIFE_UNITS.length, 100);
  const perUnit = new Map<number, number>();
  LIFE_QUESTIONS.forEach((question, index) => {
    assert.equal(question.id, index);
    assert.equal(new Set(question.options).size, 3, `第 ${index} 题`);
    assert.ok([0, 1, 2].includes(question.correct));
    perUnit.set(question.unit, (perUnit.get(question.unit) ?? 0) + 1);
  });
  assert.deepEqual([...new Set(perUnit.values())], [5]);
});

test("正常玩出来的每一步存档都能通过校验，成长值两边一致", () => {
  for (const [seed, accuracy] of [[1, 1], [7, 0.75], [23, 0.4]] as const) {
    let steps = 0;
    const state = play(45, seed, accuracy, (current) => {
      steps += 1;
      assert.equal(summaryOf(current).score, lifeScore(current));
    });
    assert.ok(steps > 300);
    assert.ok(credits(state) >= LIFE_RULES.graduateCredits);
    assert.ok(state.graduatedDay > 0);
    assert.ok(Buffer.byteLength(JSON.stringify(state)) < CPU_LIFE_MAX_BYTES / 2);
    assert.deepEqual(restoreLifeState(copy(state)), copy(state));
  }
});

test("成长值最多 10000", () => {
  const state = createLifeState();
  Object.assign(state, {
    mastered: LIFE_QUESTIONS.map((question) => question.id),
    scores: state.scores.map(() => [100, 100]),
    profit: 1e6, open: true, shopLevel: 5, room: 5, quest: LIFE_QUESTS.length,
  });
  assert.equal(lifeScore(state), 10_000);
});

test("改过的存档不收", () => {
  const honest = play(12, 5, 0.9, () => undefined);
  const refuse = (change: (state: any) => void, pattern: RegExp) => {
    const state = copy(honest);
    change(state);
    const read = readCpuLifeSave(state);
    assert.ok("error" in read, `没有拦下：${change}`);
    assert.match(read.error, pattern);
  };
  refuse((state) => { state.version = 2; }, /格式/);
  refuse((state) => { state.mastered.push(state.mastered[0]); }, /学分不对/);
  refuse((state) => { state.mastered.push(500); }, /学分不对/);
  refuse((state) => { state.correct = 0; }, /多于答对/);
  refuse((state) => { state.units = [0, 0, 0, 0, 0]; }, /还没学/);
  refuse((state) => { state.scores[0] = [55, -1]; }, /考试成绩/);
  refuse((state) => { state.units[4] = 9; state.scores[4] = [100, -1]; }, /还没学/);
  refuse((state) => { state.day = 1; }, /天数/);
  refuse((state) => { state.sold = 1e6; }, /销量/);
  refuse((state) => { state.profit = 1e7; }, /利润/);
  refuse((state) => { state.open = false; }, /药店/);
  refuse((state) => { state.shopLevel = 9; }, /内容/);
  refuse((state) => { state.logs = [{ day: 1, hour: 8, text: "长".repeat(CPU_LIFE_MAX_BYTES) }]; }, /太大/);
  for (const junk of [null, [], "x", 3, {}]) assert.ok("error" in readCpuLifeSave(junk));
});

test("两次存档之间答题太快不收，正常速度放行", () => {
  assert.equal(cpuLifeTooFast({ attempts: 45, knownAttempts: 5, elapsedMs: 0 }), false);
  assert.equal(cpuLifeTooFast({ attempts: 300, knownAttempts: 5, elapsedMs: 10_000 }), true);
  assert.equal(cpuLifeTooFast({ attempts: 300, knownAttempts: 5, elapsedMs: 3_600_000 }), false);
  assert.equal(cpuLifeTooFast({ attempts: 0, knownAttempts: 300, elapsedMs: -5 }), false);
});

test("成就：代号不重复，按进度解锁", () => {
  assert.equal(CPU_LIFE_ACHIEVEMENTS.length, 14);
  assert.equal(new Set(CPU_LIFE_ACHIEVEMENTS.map((item) => item.code)).size, 14);
  assert.deepEqual(earnedCpuLifeAchievementCodes(summaryOf(createLifeState())), []);
  const codes = earnedCpuLifeAchievementCodes(summaryOf(play(45, 1, 1, () => undefined)));
  for (const code of ["first_day", "credits_160", "paper_first", "shop_open"]) assert.ok(codes.includes(code), code);
});

test("练习可以提前结束，考试不行，中途的题存得下来", () => {
  const rng = seeded(3);
  const state = createLifeState();
  assert.equal(startPractice(state, 0, rng).ok, false);
  assert.ok(lifeStudy(state, 0, true).ok);
  assert.ok(startPractice(state, 0, rng).ok);
  answerQuestion(state, currentQuestion(state)!.correct);
  const restored = restoreLifeState(copy(state))!;
  assert.equal(currentQuestion(restored)!.id, currentQuestion(state)!.id);
  assert.equal(quitSession(restored), true);
  assert.equal(credits(restored), 1);

  const exam = createLifeState();
  exam.units[0] = 10;
  assert.ok(startPaper(exam, 0, 0, rng).ok);
  assert.equal(new Set(exam.session!.ids.map((id) => LIFE_QUESTIONS[id].unit)).size, 10);
  assert.equal(quitSession(exam), false);
  answerAll(exam, rng, 1);
  assert.equal(exam.scores[0][0], 100);
  assert.equal(paperBlocked(exam, 0, 0), "已经满分");
});

test("时间、体力和钱不够时什么都不扣", () => {
  const state = createLifeState();
  state.hour = 21;
  const before = copy(state);
  assert.equal(lifeStudy(state, 0, true).ok, false);
  state.hour = before.hour;
  assert.deepEqual(copy(state), before);
  assert.equal(lifeOpenShop(state).ok, false);
  assert.deepEqual(copy(state), before);
});

test("校园里从任意一扇门都能走到其他门", () => {
  for (const from of LIFE_PLACES) for (const to of LIFE_PLACES) {
    if (from.id !== to.id) assert.ok(lifePath("campus", ...from.door, ...to.door).length > 0, `${from.name} → ${to.name}`);
  }
});

test("坏掉的本机存档读成空，不报错", () => {
  for (const junk of [null, undefined, "x", 1, [], {}, { version: 9 }]) assert.equal(restoreLifeState(junk), null);
  const state = restoreLifeState({ version: 1, day: "x", units: null, mastered: [1, 1, 900], logs: [null, 3], session: { kind: "paper", ids: [1], picks: [] } })!;
  assert.equal(state.day, 1);
  assert.deepEqual(state.mastered, [1]);
  assert.equal(state.session, null);
});
