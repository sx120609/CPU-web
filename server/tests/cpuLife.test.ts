import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { LIFE_SCORE, lifePlayed, lifeProgress, lifeSaveScore, repairLifeSave, upgradeLifeSave } from "../../web/src/views/services/games/cpuLifeSave";
import { cpuLifeGameHeaders } from "../src/middleware/securityHeaders";
import {
  CPU_LIFE_ACHIEVEMENTS,
  CPU_LIFE_COURSES,
  CPU_LIFE_GOOD_COSTS,
  CPU_LIFE_MAX_BYTES,
  CPU_LIFE_QUESTIONS,
  CPU_LIFE_QUESTS,
  CPU_LIFE_SCORE,
  CPU_LIFE_UNITS,
  cpuLifeQuestionUnit,
  cpuLifeTooFast,
  earnedCpuLifeAchievementCodes,
  readCpuLifeSave,
} from "../src/services/cpuLifePolicy";
import { isPublicCdnAsset } from "../src/utils/webStaticAssets";

const PUBLIC = path.resolve(__dirname, "../../web/public");
const page = readFileSync(path.join(PUBLIC, "games/cpu-life/index.html"), "utf8");

/** 在没有浏览器的环境里跑导入的游戏脚本：页面元素全用空壳代替，只用它的规则和题库。 */
function loadGame() {
  const stub: any = new Proxy(function () {}, {
    get: (_target, key) => (key === Symbol.toPrimitive ? () => "" : key === Symbol.iterator ? function* () {} : stub),
    apply: () => stub,
    construct: () => stub,
    set: () => true,
  });
  const none = () => undefined;
  const store = { getItem: () => null, setItem: none, removeItem: none };
  const context: any = vm.createContext({
    document: stub, navigator: stub, history: stub, indexedDB: stub, Image: stub, Audio: stub, Path2D: stub,
    ResizeObserver: stub, IntersectionObserver: stub, MutationObserver: stub, matchMedia: () => stub, getComputedStyle: () => stub,
    location: { hash: "", href: "https://example.test/", origin: "https://example.test" },
    HostStore: store, HostPage: "https://example.test/",
    addEventListener: none, removeEventListener: none, scrollTo: none,
    setTimeout: () => 0, clearTimeout: none, setInterval: () => 0, clearInterval: none, requestAnimationFrame: () => 0, cancelAnimationFrame: none,
    console, performance, TextEncoder, TextDecoder, URL, crypto,
    innerWidth: 390, innerHeight: 800, devicePixelRatio: 1,
  });
  context.window = context;
  for (const [, file] of page.matchAll(/<script defer src="([^"]+)"/gu)) {
    vm.runInContext(readFileSync(path.join(PUBLIC, file), "utf8"), context, { filename: file });
  }
  return vm.runInContext("({ Engine, BANK, UNITS, GOODS, QUESTS, COURSES, Life })", context);
}

const game = loadGame();
const { Engine } = game;
const copy = (state: unknown): any => JSON.parse(JSON.stringify(state));

function seeded(seed: number) {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 2 ** 32;
  };
}

function summaryOf(state: any) {
  const read = readCpuLifeSave(copy(state));
  if ("error" in read) assert.fail(`第 ${state.day} 天的存档被拒：${read.error}`);
  return read.summary;
}

/** 按游戏自己的规则从头玩到指定天数，每做一件事都交给服务端校验一次。 */
function play(days: number, seed: number, accuracy: number, check: (state: any) => void) {
  const rng = seeded(seed);
  const state = Engine.fresh();
  const act = (id: string, arg?: unknown) => {
    const result = Engine.act(state, id, arg, rng);
    if (result.ok) check(state);
    while (state.activeQuiz !== null) {
      const right = game.BANK[state.activeQuiz].correct;
      Engine.answer(state, rng() < accuracy ? right : (right + 1) % 3);
      check(state);
    }
    return result.ok as boolean;
  };
  while (state.day <= days) {
    for (let step = 0; step < 14 && state.hour < 22; step += 1) {
      if (state.energy < 25) act("eat") || act("rest");
      const course = Math.floor(rng() * game.COURSES.length);
      if (!state.open) act("open");
      else if (state.stock.some((count: number) => count < 10)) act("buy", Math.floor(rng() * 12));
      if (state.open && rng() < 0.4) act("sell");
      if (state.open && rng() < 0.2) act("upgrade") || act("marketing");
      if (rng() < 0.1) act("room");
      // 前一阵专心学一门，保证考得到试。
      const focus = rng() < 0.6 ? 0 : course;
      act("study", focus);
      act("paper", focus * 2 + Math.floor(rng() * 2));
      act("exam", focus);
      act("review");
      if (state.cash < 200) act("work");
    }
    while (state.hour < 12) act("rest");
    if (!act("sleep")) break;
  }
  return state;
}

test("题库、商品和目标与服务端规则一致", () => {
  assert.equal(game.BANK.length, CPU_LIFE_QUESTIONS);
  assert.equal(game.COURSES.length, CPU_LIFE_COURSES);
  assert.equal(game.UNITS.length, CPU_LIFE_COURSES * CPU_LIFE_UNITS);
  assert.equal(game.QUESTS.length, CPU_LIFE_QUESTS);
  assert.deepEqual(copy(game.GOODS.map((good: any) => good.cost)), [...CPU_LIFE_GOOD_COSTS]);
  for (const [index, question] of game.BANK.entries()) {
    assert.equal(question.id, index);
    assert.equal(new Set(question.opts).size, question.opts.length, `第 ${index} 题`);
    assert.ok(question.opts[question.correct], `第 ${index} 题`);
    assert.deepEqual(cpuLifeQuestionUnit(index), { course: question.course, order: game.UNITS[question.unit].n }, `第 ${index} 题`);
  }
  assert.deepEqual({ ...LIFE_SCORE }, { ...CPU_LIFE_SCORE });
});

test("正常玩出来的每一步存档都能通过校验，成长值两边一致", () => {
  for (const [seed, accuracy] of [[1, 1], [7, 0.75], [23, 0.4]] as const) {
    let steps = 0;
    const state = play(40, seed, accuracy, (current) => {
      steps += 1;
      assert.equal(summaryOf(current).score, lifeSaveScore(copy(current)));
    });
    assert.ok(steps > 300, `只走了 ${steps} 步`);
    assert.ok(state.day > 40);
    assert.ok(state.open && state.salesCount > 0 && state.mastered.length > 20);
    assert.ok(state.scores.some((pair: number[]) => pair[0] >= 0));
    assert.ok(Buffer.byteLength(JSON.stringify(state)) < CPU_LIFE_MAX_BYTES / 2);
  }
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
  refuse((state) => { state.version = 1; }, /刷新页面/);
  refuse((state) => { state.version = 4; }, /格式/);
  refuse((state) => { state.mastered.push(state.mastered[0]); }, /学分不对/);
  refuse((state) => { state.mastered.push(CPU_LIFE_QUESTIONS); }, /学分不对/);
  refuse((state) => { state.correct = 0; }, /多于答对/);
  refuse((state) => { state.units = state.units.map(() => 0); }, /还没学/);
  refuse((state) => { state.scores[0] = [55, -1]; }, /考试成绩/);
  refuse((state) => { state.units[14] = 9; state.scores[14] = [100, -1]; }, /还没学/);
  refuse((state) => { state.day = 1; }, /天数/);
  refuse((state) => { state.salesCount = 1e6; }, /销量/);
  refuse((state) => { state.profit = 1e7; }, /利润/);
  refuse((state) => { state.open = false; }, /药店/);
  refuse((state) => { state.shopLevel = 9; }, /内容/);
  refuse((state) => { state.mastered = state.mastered.slice(0, 5); state.life.year = 4; state.life.career = 1; }, /毕业/);
  refuse((state) => { state.logs = [{ day: 1, hour: 8, text: "长".repeat(CPU_LIFE_MAX_BYTES) }]; }, /太大/);
  for (const junk of [null, [], "x", 3, {}]) assert.ok("error" in readCpuLifeSave(junk));
});

/** 十二月第一版玩到第 9 天的存档，考到第三题。 */
const OLD_SAVE = {
  version: 1, day: 9, hour: 15, cash: 812, energy: 46,
  knowledge: [140, 20, 0, 0, 0], units: [11, 1, 0, 0, 0],
  scores: [[70, -1], [-1, -1], [-1, -1], [-1, -1], [-1, -1]],
  sitting: [[7, 0], [0, 0], [0, 0], [0, 0], [0, 0]],
  mastered: [0, 1, 2, 50, 51, 54, 58, 10], wrong: [3], asked: [50, 51],
  attempts: 24, correct: 15, studied: 12, lastCourse: 1, rep: 9, weather: 1, market: 96,
  open: true, shopLevel: 2, stock: [4, 0, 5], prices: [32, 50, 80], sellsToday: 1, sold: 21, profit: -412,
  room: 1, quest: 5, challengeDay: 9, researchDay: 8, graduatedDay: 0,
  logs: [{ day: 9, hour: 14, text: "营业结束" }],
  session: { kind: "paper", course: 0, stage: 0, ids: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], picks: [0, 1], earned: 0 },
  scene: "class", x: 11, y: 8,
};

test("旧版存档换过来，进度、成绩和考到一半的卷子都在", () => {
  const upgraded = upgradeLifeSave(copy(OLD_SAVE))!;
  assert.ok(lifePlayed(upgraded));
  const state = Engine.normalize(copy(upgraded));
  const same = ["day", "hour", "cash", "energy", "rep", "attempts", "correct", "open", "shopLevel", "profit", "room", "challengeDay"] as const;
  for (const key of same) assert.equal(state[key], OLD_SAVE[key], key);
  assert.deepEqual(copy(state.mastered), OLD_SAVE.mastered);
  assert.deepEqual(copy(state.units.slice(0, 5)), OLD_SAVE.units);
  assert.deepEqual(copy(state.scores[0]), [70, -1]);
  assert.deepEqual(copy(state.stock), [4, 0, 5, 0]);
  assert.equal(state.salesCount, 21);
  assert.equal(state.studyCount, 12);
  assert.equal(state.marketDay, 8);
  assert.equal(state.lesson, 1);
  assert.equal(state.quest, 5);
  assert.deepEqual(copy(state.examDay), { 50: 9, 51: 9 });
  assert.equal(state.activeQuiz, 2);
  assert.deepEqual(copy(state.paper.responses), [0, 1]);
  assert.equal(state.version, 5);
  assert.equal(summaryOf(state).score, lifeSaveScore(upgraded));
  // 接着考完，成绩照常记下。
  while (state.activeQuiz !== null) Engine.answer(state, game.BANK[state.activeQuiz].correct);
  assert.equal(state.paper, null);
  assert.equal(state.attempts, OLD_SAVE.attempts + 8);
  summaryOf(state);
});

test("旧版存档换两次和换一次一样", () => {
  const once = upgradeLifeSave(copy(OLD_SAVE))!;
  assert.deepEqual(upgradeLifeSave(copy(once)), once);
});

test("卖出件数丢了的存档能补回来，没坏的不动", () => {
  const rich = { ...copy(OLD_SAVE), day: 27, shopLevel: 5, profit: 14_800, sold: 520, rep: 100 };
  const good = copy(Engine.normalize(copy(upgradeLifeSave(copy(rich)))));
  summaryOf(good);
  assert.equal(repairLifeSave(good, [rich]), good);

  const broken = { ...copy(good), salesCount: 6, studyCount: 2 };
  const refused = readCpuLifeSave(copy(broken));
  assert.ok("error" in refused && /利润与销量/u.test(refused.error));
  const restored = repairLifeSave(broken, [null, rich]);
  assert.equal(restored.salesCount, 526);
  assert.equal(restored.studyCount, 2 + OLD_SAVE.studied);
  assert.equal(summaryOf(restored).score, summaryOf(good).score);
  // 旧版存档已经没了：补到够解释利润为止。
  const guessed = repairLifeSave(broken, [null, undefined]);
  summaryOf(guessed);
  assert.equal(guessed.profit, broken.profit);

  // 判断坏没坏的标准和服务端一样。
  for (const salesCount of [0, 1, 50, 127, 128, 200]) for (const stock of [[0, 0, 0, 0], [40, 9, 30, 7]]) {
    const state = { ...copy(good), salesCount, stock };
    assert.equal(repairLifeSave(state, []) === state, "summary" in readCpuLifeSave(copy(state)), `${salesCount} 件`);
  }
});

test("新版存档原样通过转换，读不懂的不收", () => {
  const state = copy(Engine.fresh());
  assert.equal(upgradeLifeSave(state), state);
  assert.equal(lifePlayed(state), false);
  for (const junk of [null, [], "x", 3, {}, { version: 9 }]) assert.equal(upgradeLifeSave(junk), null);
});

test("比较两份进度时不看站位和键的顺序", () => {
  const state = copy(Engine.fresh());
  const moved = Object.fromEntries(Object.entries({ ...state, scene: "park", x: 3, y: 5 }).reverse());
  assert.equal(lifeProgress(moved), lifeProgress(state));
  assert.notEqual(lifeProgress({ ...state, cash: 5 }), lifeProgress(state));
});

test("两次存档之间答题太快不收，正常速度放行", () => {
  assert.equal(cpuLifeTooFast({ attempts: 45, knownAttempts: 5, elapsedMs: 0 }), false);
  assert.equal(cpuLifeTooFast({ attempts: 300, knownAttempts: 5, elapsedMs: 10_000 }), true);
  assert.equal(cpuLifeTooFast({ attempts: 300, knownAttempts: 5, elapsedMs: 3_600_000 }), false);
  assert.equal(cpuLifeTooFast({ attempts: 0, knownAttempts: 300, elapsedMs: -5 }), false);
});

test("成就：代号不重复，按进度解锁", () => {
  assert.equal(CPU_LIFE_ACHIEVEMENTS.length, 17);
  assert.equal(new Set(CPU_LIFE_ACHIEVEMENTS.map((item) => item.code)).size, 17);
  assert.deepEqual(earnedCpuLifeAchievementCodes(summaryOf(Engine.fresh())), []);
  const codes = earnedCpuLifeAchievementCodes(summaryOf(play(40, 1, 1, () => undefined)));
  for (const code of ["first_day", "credits_40", "paper_first", "shop_open"]) assert.ok(codes.includes(code), code);
});

test("游戏页引用的文件都在，都走 CDN，文件名带内容摘要", () => {
  const files = new Set<string>();
  const collect = (text: string) => {
    for (const [file] of text.matchAll(/\/games\/cpu-life\/(?:assets|js|papers)\/[\w.]+/gu)) {
      if (files.has(file)) continue;
      files.add(file);
      assert.ok(isPublicCdnAsset(file.slice(1)), file);
      const text = /\.(?:js|css)$/u.test(file) ? readFileSync(path.join(PUBLIC, file), "utf8") : "";
      assert.ok(existsSync(path.join(PUBLIC, file)), file);
      if (file.endsWith(".css")) {
        // 样式从 CDN 返回，图片地址按 CDN 上的位置解析，只能写相对地址。
        const urls = [...text.matchAll(/url\(["']?([^"')]+)/gu)].map(([, url]) => url).filter((url) => !/^(?:data:|#)/u.test(url));
        assert.ok(urls.length > 0);
        for (const url of urls) {
          assert.match(url, /^\.\.\/(?:assets|papers)\//u, `${file} 里的 ${url}`);
          collect(new URL(url, `https://cdn.test${file}`).pathname);
        }
      } else collect(text);
    }
  };
  collect(page);
  assert.ok(files.size > 200, `只找到 ${files.size} 个`);
  assert.equal(isPublicCdnAsset("games/cpu-life/index.html"), false);
});

test("游戏页只允许本站页面嵌入，不能连别的网站", () => {
  const headers = new Map<string, string>();
  let passed = false;
  cpuLifeGameHeaders({} as any, { setHeader: (name: string, value: string) => headers.set(name.toLowerCase(), value) } as any, () => { passed = true; });
  const csp = headers.get("content-security-policy") ?? "";
  assert.ok(passed);
  assert.equal(headers.get("x-frame-options"), "SAMEORIGIN");
  assert.match(csp, /frame-ancestors 'self'/u);
  assert.match(csp, /default-src 'none'|default-src 'self'/u);
  assert.doesNotMatch(csp, /script-src[^;]*'unsafe/u);
});
