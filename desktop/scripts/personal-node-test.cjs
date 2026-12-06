#!/usr/bin/env node
// 拾间节点的断言测试。跑之前要先 npm run build。
//
//   node scripts/personal-node-test.cjs
//
// 节点替拾间AI 的任务在这台电脑上打开网页、读写文件，指令最终来自读过不可信网页的模型。
// 这里守的是它碰不到的那几条边：本机和局域网地址、工作文件夹以外的路径、非文本文件，
// 以及和主站那条连接在断线、换设备、主站更新时的表现。

const assert = require("node:assert/strict");
const path = require("node:path");

const dist = path.join(__dirname, "..", "dist", "electron");
let policy;
let clientModule;
try {
  policy = require(path.join(dist, "personal-node-policy.js"));
  clientModule = require(path.join(dist, "personal-node-client.js"));
} catch (error) {
  console.error("找不到编译产物，请先执行 npm run build。");
  console.error(error.message);
  process.exit(1);
}

const {
  checkNodeUrl, isNodeRequestAllowed, isPrivateAddress, isPrivateHostname, safeNodeFileName, nextFreeFileName,
  tidyPageText, slicePage, tidyLinks, unwrapSearchRedirect, createEventStreamParser, reconnectDelayMs
} = policy;
const { createNodeClient, NodeActionError } = clientModule;

let passed = 0;
let failed = 0;
const pending = [];

const check = (name, fn) => {
  const report = (error) => {
    failed += 1;
    console.error(`✗ ${name}\n  ${String(error && error.message || error).split("\n")[0]}`);
  };
  try {
    const result = fn();
    if (result && typeof result.then === "function") {
      pending.push(result.then(() => { passed += 1; }, report));
    } else {
      passed += 1;
    }
  } catch (error) {
    report(error);
  }
};

/* ------------------------------------------------------------------ 网址 */

check("公网网页放行", () => {
  assert.equal(checkNodeUrl("https://www.cnki.net/kns?x=1", ["cputime.cn"]).ok, true);
  assert.equal(checkNodeUrl("http://example.com/", ["cputime.cn"]).ok, true);
});

check("本机、局域网和各种绕法都拦下", () => {
  for (const url of [
    "http://localhost:3000/", "http://127.0.0.1/", "http://192.168.1.1/admin", "http://10.0.0.8/",
    "http://172.20.3.4/", "http://169.254.169.254/latest/meta-data", "http://[::1]/", "http://[fd00::1]/",
    "http://2130706433/", "http://0x7f000001/", "http://router/", "http://nas.local/", "http://printer.lan/",
    "http://100.64.1.1/", "http://[::ffff:127.0.0.1]/"
  ]) {
    assert.equal(checkNodeUrl(url, []).ok, false, url);
  }
});

check("非网页协议、带账号密码的地址、主站自己都不行", () => {
  for (const url of ["file:///C:/Windows/win.ini", "javascript:alert(1)", "chrome://settings", "ftp://example.com/", "not a url", ""]) {
    assert.equal(checkNodeUrl(url, []).ok, false, url);
  }
  assert.equal(checkNodeUrl("https://user:pass@example.com/", []).ok, false);
  assert.equal(checkNodeUrl("https://cputime.cn/forum", ["cputime.cn"]).ok, false);
  assert.equal(checkNodeUrl("https://api.cputime.cn/x", ["cputime.cn"]).ok, false);
  assert.equal(checkNodeUrl(`https://example.com/${"a".repeat(2100)}`, []).ok, false);
});

check("页面里的子请求同样够不到内网", () => {
  assert.equal(isNodeRequestAllowed("https://cdn.example.com/a.js"), true);
  assert.equal(isNodeRequestAllowed("data:text/plain,hi"), true);
  assert.equal(isNodeRequestAllowed("http://192.168.0.1/cgi-bin/reboot"), false);
  assert.equal(isNodeRequestAllowed("ws://localhost:9222/devtools"), false);
  assert.equal(isNodeRequestAllowed("file:///etc/passwd"), false);
});

check("解析结果落在内网段的地址能认出来", () => {
  for (const address of ["127.0.0.1", "10.1.2.3", "192.168.3.4", "172.31.0.1", "::1", "fe80::1", "fd12::1", "::ffff:10.0.0.1"]) {
    assert.equal(isPrivateAddress(address), true, address);
  }
  for (const address of ["8.8.8.8", "172.32.0.1", "2408:8000::1", "220.181.38.148"]) {
    assert.equal(isPrivateAddress(address), false, address);
  }
  assert.equal(isPrivateHostname("www.baidu.com"), false);
});

/* ------------------------------------------------------------------ 文件 */

check("文件名只能是工作文件夹里的文本文件", () => {
  assert.equal(safeNodeFileName("调研报告.md"), "调研报告.md");
  assert.equal(safeNodeFileName("data.CSV"), "data.csv");
  assert.equal(safeNodeFileName("a.b.txt"), "a.b.txt");
  for (const name of [
    "../secret.md", "..\\secret.md", "C:\\Users\\x.txt", "/etc/passwd.txt", "sub/a.md", "run.bat", "a.exe",
    "note", ".md", ".hidden.md", "con.txt", "nul.md", "a.md.", "x<y>.md", "a\u0000.md", "", "a".repeat(90) + ".md",
    "a.lnk", "a.ps1", "a.js"
  ]) {
    assert.equal(safeNodeFileName(name), null, JSON.stringify(name));
  }
});

check("重名时改名而不是覆盖", () => {
  assert.equal(nextFreeFileName("报告.md", new Set()), "报告.md");
  assert.equal(nextFreeFileName("报告.md", new Set(["报告.md"])), "报告 (2).md");
  assert.equal(nextFreeFileName("Report.md", new Set(["report.md", "report (2).md"])), "Report (3).md");
});

/* ------------------------------------------------------------------ 网页 */

check("正文整理和分段读取", () => {
  assert.equal(tidyPageText("  第一段\r\n\r\n\r\n\r\n第二段\t\t 内容 \u00a0 \n"), "第一段\n\n第二段 内容");
  const text = "字".repeat(1000);
  assert.deepEqual(slicePage(text, 0, 300), { text: "字".repeat(300), offset: 0, totalChars: 1000 });
  assert.equal(slicePage(text, 900, 300).text.length, 100);
  assert.equal(slicePage(text, 99999, 300).text, "");
  assert.equal(slicePage(text, -5, 1).text.length, 200);
});

check("搜索结果里包了一层跳转的链接能拆出真实地址", () => {
  const target = "https://www.nature.com/articles/abc?x=1";
  const packed = `a1${Buffer.from(target).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
  assert.equal(unwrapSearchRedirect(`https://www.bing.com/ck/a?!&&p=xyz&u=${packed}&ntb=1`), target);
  assert.equal(unwrapSearchRedirect("https://cn.bing.com/search?q=a"), "https://cn.bing.com/search?q=a");
  assert.equal(unwrapSearchRedirect("https://www.bing.com/ck/a?u=a1!!!"), "https://www.bing.com/ck/a?u=a1!!!");
});

check("链接去重、筛选、限量，丢掉非网页链接", () => {
  const links = tidyLinks([
    { text: " 药学  进展 ", url: "https://a.example.com/1" },
    { text: "重复", url: "https://a.example.com/1#top" },
    { text: "脚本", url: "javascript:void(0)" },
    { text: "", url: "https://a.example.com/empty" },
    { text: "下载", url: "https://b.example.com/file" },
    null, "x"
  ], "", 10);
  assert.deepEqual(links, [
    { text: "药学 进展", url: "https://a.example.com/1" },
    { text: "下载", url: "https://b.example.com/file" }
  ]);
  assert.equal(tidyLinks([{ text: "下载", url: "https://b.example.com/file" }], "药学", 10).length, 0);
  assert.equal(tidyLinks(Array.from({ length: 50 }, (_, i) => ({ text: `第${i}条`, url: `https://x.example.com/${i}` })), "", 5).length, 5);
});

/* ---------------------------------------------------------------- 事件流 */

check("分块到达的事件流能拼回完整事件", () => {
  const events = [];
  const feed = createEventStreamParser((event) => events.push(event));
  feed("event: welcome\ndata: {\"heartbeatMs\":");
  feed("20000}\n\nevent: ping\r\ndata: {\"at\":1}\r\n\r\nevent: bad\ndata: {oops\n\n");
  feed("event: command\ndata: {\"id\":\"abcdefgh\"}\n\n");
  assert.deepEqual(events, [
    { event: "welcome", data: { heartbeatMs: 20000 } },
    { event: "ping", data: { at: 1 } },
    { event: "command", data: { id: "abcdefgh" } }
  ]);
});

check("重连等待逐次拉长并封顶", () => {
  const mid = () => 0.5;
  assert.equal(reconnectDelayMs(0, mid), 1000);
  assert.equal(reconnectDelayMs(3, mid), 8000);
  assert.equal(reconnectDelayMs(50, mid), 60000);
  assert.ok(reconnectDelayMs(2, () => 0) >= 3000 && reconnectDelayMs(2, () => 0.999) <= 5000);
});

/* ------------------------------------------------------------------ 连接 */

const sse = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

/** 假主站：按脚本应答 /node/stream，记录 /node/result 收到的东西。 */
const fakeSite = (script) => {
  const calls = { streams: [], results: [] };
  let index = 0;
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    if (String(url).endsWith("/api/oauth/node/result")) {
      calls.results.push(body);
      return new Response(JSON.stringify({ data: { accepted: true } }), { status: 200 });
    }
    calls.streams.push({ auth: init.headers.authorization, hello: body });
    const step = script[Math.min(index, script.length - 1)];
    index += 1;
    return step(init.signal);
  };
  return { calls, fetchImpl };
};

const streamOf = (chunks, { hold = false } = {}) => (signal) => {
  const encoder = new TextEncoder();
  return new Response(new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      if (!hold) controller.close();
      else signal.addEventListener("abort", () => { try { controller.close(); } catch { /* 已关 */ } });
    }
  }), { status: 200, headers: { "content-type": "text/event-stream" } });
};

const waitFor = async (predicate, label) => {
  for (let i = 0; i < 400; i += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`等不到：${label}`);
};

const hello = () => ({ protocol: 1, nodeId: "node-test-0001", deviceName: "测试机", platform: "win32", appVersion: "0.0.0", features: ["browser.read", "files"] });
const quickSleep = (_ms, signal) => new Promise((resolve) => {
  if (signal.aborted) return resolve();
  const timer = setTimeout(resolve, 5);
  signal.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
});

check("连上后执行指令并交回结果，失败时带上原因", async () => {
  const site = fakeSite([streamOf([
    sse("welcome", { protocol: 1, heartbeatMs: 20000 }),
    sse("command", { id: "cmd-00000001", action: "files.list", input: {}, timeoutMs: 5000 }),
    sse("command", { id: "cmd-00000002", action: "browser.open", input: { url: "http://192.168.1.1/" }, timeoutMs: 5000 })
  ], { hold: true })]);
  const phases = [];
  const client = createNodeClient({
    origin: "https://site.test",
    getToken: async () => "token-1",
    hello,
    execute: async (action) => {
      if (action === "browser.open") throw new NodeActionError("URL_NOT_ALLOWED", "不能打开本机或局域网里的地址");
      return { files: [] };
    },
    onStatus: (status) => phases.push(status.phase),
    fetchImpl: site.fetchImpl,
    sleep: quickSleep
  });
  client.start();
  await waitFor(() => site.calls.results.length === 2, "两条结果");
  client.stop();
  assert.equal(site.calls.streams[0].auth, "Bearer token-1");
  assert.equal(site.calls.streams[0].hello.nodeId, "node-test-0001");
  const byId = Object.fromEntries(site.calls.results.map((result) => [result.id, result]));
  assert.deepEqual(byId["cmd-00000001"], { nodeId: "node-test-0001", id: "cmd-00000001", ok: true, output: { files: [] } });
  assert.equal(byId["cmd-00000002"].ok, false);
  assert.equal(byId["cmd-00000002"].error.code, "URL_NOT_ALLOWED");
  assert.ok(phases.includes("connecting") && phases.includes("online"));
  assert.equal(client.status().phase, "off");
});

check("主站取消的指令会被中止，且不再交结果", async () => {
  let aborted = false;
  const site = fakeSite([streamOf([
    sse("welcome", { heartbeatMs: 20000 }),
    sse("command", { id: "cmd-00000003", action: "browser.open", input: {}, timeoutMs: 60000 }),
    sse("cancel", { id: "cmd-00000003" })
  ], { hold: true })]);
  const client = createNodeClient({
    origin: "https://site.test",
    getToken: async () => "token",
    hello,
    execute: (_action, _input, signal) => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => { aborted = true; reject(new NodeActionError("NODE_CANCELLED", "已取消")); });
    }),
    onStatus: () => {},
    fetchImpl: site.fetchImpl,
    sleep: quickSleep
  });
  client.start();
  await waitFor(() => aborted, "指令被中止");
  await new Promise((resolve) => setTimeout(resolve, 30));
  client.stop();
  assert.equal(site.calls.results.length, 0);
});

check("没登录时不连，登录后自动连上", async () => {
  let token = null;
  const site = fakeSite([streamOf([sse("welcome", { heartbeatMs: 20000 })], { hold: true })]);
  const phases = [];
  const client = createNodeClient({
    origin: "https://site.test",
    getToken: async () => token,
    hello,
    execute: async () => ({}),
    onStatus: (status) => phases.push(status.phase),
    fetchImpl: site.fetchImpl,
    sleep: quickSleep
  });
  client.start();
  await waitFor(() => phases.includes("signed-out"), "未登录状态");
  assert.equal(site.calls.streams.length, 0);
  token = "token-2";
  client.poke();
  await waitFor(() => client.status().phase === "online", "登录后连上");
  client.stop();
});

check("被另一台电脑接管后让位，不自动抢回；用户点接管才重连", async () => {
  const site = fakeSite([
    streamOf([sse("welcome", { heartbeatMs: 20000 }), sse("bye", { reason: "replaced" })]),
    streamOf([sse("welcome", { heartbeatMs: 20000 })], { hold: true })
  ]);
  const holdUntilPoke = (_ms, signal) => new Promise((resolve) => {
    if (signal.aborted) return resolve();
    signal.addEventListener("abort", () => resolve(), { once: true });
  });
  const client = createNodeClient({
    origin: "https://site.test",
    getToken: async () => "token",
    hello,
    execute: async () => ({}),
    onStatus: () => {},
    fetchImpl: site.fetchImpl,
    sleep: holdUntilPoke
  });
  client.start();
  await waitFor(() => client.status().phase === "replaced", "让位状态");
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(site.calls.streams.length, 1);
  client.poke();
  await waitFor(() => client.status().phase === "online", "接管后连上");
  assert.equal(site.calls.streams.length, 2);
  client.stop();
});

check("主站更新时断开后会自己连回去", async () => {
  const site = fakeSite([
    streamOf([sse("welcome", { heartbeatMs: 20000 }), sse("bye", { reason: "restart" })]),
    streamOf([sse("welcome", { heartbeatMs: 20000 })], { hold: true })
  ]);
  const phases = [];
  const client = createNodeClient({
    origin: "https://site.test",
    getToken: async () => "token",
    hello,
    execute: async () => ({}),
    onStatus: (status) => phases.push(status.phase),
    fetchImpl: site.fetchImpl,
    sleep: quickSleep
  });
  client.start();
  await waitFor(() => site.calls.streams.length === 2 && client.status().phase === "online", "重连");
  client.stop();
  assert.ok(phases.includes("retrying"));
});

check("令牌失效、未开放、版本不符各有各的状态", async () => {
  const reply = (status, message) => () => new Response(JSON.stringify({ message }), { status });
  let refreshed = 0;
  const run = async (step) => {
    const site = fakeSite([step]);
    const client = createNodeClient({
      origin: "https://site.test",
      getToken: async () => "token",
      onUnauthorized: () => { refreshed += 1; },
      hello,
      execute: async () => ({}),
      onStatus: () => {},
      fetchImpl: site.fetchImpl,
      sleep: (_ms, signal) => new Promise((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }))
    });
    client.start();
    await waitFor(() => !["off", "connecting"].includes(client.status().phase), "状态落定");
    const status = client.status();
    client.stop();
    return status;
  };
  assert.equal((await run(reply(401, "token 无效"))).phase, "signed-out");
  assert.equal(refreshed, 1);
  const closed = await run(reply(403, "拾间AI 任务暂未开放"));
  assert.equal(closed.phase, "unavailable");
  assert.equal(closed.message, "拾间AI 任务暂未开放");
  assert.equal((await run(reply(400, "桌面端版本和主站对不上，请更新桌面端"))).phase, "outdated");
  assert.equal((await run(reply(502, ""))).phase, "retrying");
});

Promise.all(pending).then(() => {
  console.log(`\n${passed} 项通过，${failed} 项失败。`);
  process.exit(failed === 0 ? 0 : 1);
});
