import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { ASSISTANT_TASK_TOOLS } from "../src/services/agentTask/assistantTools";
import { buildAgentTaskSystemPrompt, completionNeedsNotice, runAgentTask, type AgentTaskDeps, type AgentTaskRecord, type AgentTaskStepRecord } from "../src/services/agentTask/engine";
import {
  isPublicIp,
  parseBaiduResults,
  parseBingResults,
  parseHtmlPage,
  publicLookup,
  serverFetch,
  unwrapBingUrl,
} from "../src/services/agentTask/serverWeb";
import { ALL_AGENT_TASK_TOOLS, NODE_TASK_TOOLS, type AgentTaskTool, type AgentTaskToolContext } from "../src/services/agentTask/tools";
import { PersonalNodeError, PersonalNodeErrorCode } from "../src/services/personalNode/protocol";

// ---------- 服务器代读网页 ----------

test("只连公网地址：本机、局域网、保留地址和绕回内网的 IPv6 都不放", () => {
  for (const ip of ["8.8.8.8", "114.114.114.114", "2408:8000::1"]) assert.equal(isPublicIp(ip), true, ip);
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "198.18.0.1",
    "::1", "::", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "64:ff9b::7f00:1", "2002:7f00:1::1"]) {
    assert.equal(isPublicIp(ip), false, ip);
  }
});

test("解析域名时发现指向本机就不连", async () => {
  const error = await new Promise<NodeJS.ErrnoException | null>((resolve) => {
    publicLookup("localhost", {}, (err) => resolve(err));
  });
  assert.equal(error?.code, "EPRIVATE");
});

test("代取网页：内网地址、奇怪端口、站内地址一律拦下", async () => {
  await assert.rejects(serverFetch("http://127.0.0.1/"), { code: "URL_NOT_ALLOWED" });
  await assert.rejects(serverFetch("http://[::1]/"), { code: "URL_NOT_ALLOWED" });
  await assert.rejects(serverFetch("https://example.com:22/"), { code: "URL_NOT_ALLOWED" });
  await assert.rejects(serverFetch("file:///etc/passwd"), { code: "URL_NOT_ALLOWED" });
  await assert.rejects(serverFetch("https://cputime.cn/api/me", { siteHosts: ["cputime.cn"] }), { code: "URL_NOT_ALLOWED" });
});

test("网页拆成标题、按行的正文和链接；跳转页记下要去的地址", () => {
  const page = parseHtmlPage(`<html><head><title> 通知 </title><style>.a{}</style></head><body>
    <nav><a href="/">首页</a></nav>
    <article><h1>关于期末考试的通知</h1><p>考试时间：1 月 6 日</p><p>地点：<b>教一</b> 101</p><script>alert(1)</script>
    <a href="files/a.pdf">附件</a><a href="javascript:void 0">坏链接</a></article></body></html>`, "https://jwc.example.edu/news/1.html");
  assert.equal(page.title, "通知");
  assert.match(page.text, /关于期末考试的通知\n考试时间：1 月 6 日\n地点：教一 101/u);
  assert.doesNotMatch(page.text, /alert/u);
  assert.deepEqual(page.links.map((link) => link.url), ["https://jwc.example.edu/", "https://jwc.example.edu/news/files/a.pdf"]);
  assert.equal(page.redirect, undefined);

  const jump = parseHtmlPage(`<html><head><meta http-equiv="refresh" content="0;URL='https://real.example.com/p'"></head></html>`, "https://www.baidu.com/link?url=x");
  assert.equal(jump.redirect, "https://real.example.com/p");
  const script = parseHtmlPage(`<script>window.location.replace("https://real.example.com/q")</script>`, "https://www.baidu.com/link?url=y");
  assert.equal(script.redirect, "https://real.example.com/q");
});

test("搜索结果：必应拆出真实网址，百度留跳转地址", () => {
  const target = "https://www.cpu.edu.cn/info/1.htm";
  const wrapped = `https://www.bing.com/ck/a?!&&p=abc&u=a1${Buffer.from(target).toString("base64url")}&ntb=1`;
  assert.equal(unwrapBingUrl(wrapped), target);
  assert.equal(unwrapBingUrl("https://example.com/x"), "https://example.com/x");
  const bing = parseBingResults(`<ol><li class="b_algo"><h2><a href="${wrapped.replace(/&/gu, "&amp;")}">中国药科大学 通知</a></h2><div class="b_caption"><p>摘要一</p></div></li>
    <li class="b_algo"><h2><a href="https://example.org/2">第二条</a></h2></li><li class="b_ad"><h2><a href="https://ad.example">广告</a></h2></li></ol>`);
  assert.deepEqual(bing, [
    { title: "中国药科大学 通知", url: target, snippet: "摘要一" },
    { title: "第二条", url: "https://example.org/2", snippet: "" },
  ]);
  const baidu = parseBaiduResults(`<div class="result c-container"><h3><a href="http://www.baidu.com/link?url=abc">标题一</a></h3><span class="c-abstract">摘要</span></div>`);
  assert.deepEqual(baidu, [{ title: "标题一", url: "http://www.baidu.com/link?url=abc", snippet: "摘要" }]);
});

test("电脑不在线：读网页改由服务器代读，不再报 NODE_OFFLINE", async () => {
  const offline = async () => { throw new PersonalNodeError(PersonalNodeErrorCode.offline, "不在线"); };
  const context: AgentTaskToolContext = { userId: 7, signal: new AbortController().signal, addArtifact: () => undefined, personal: { username: "2020240444" } as never, node: offline as never };
  const open = NODE_TASK_TOOLS.find((tool) => tool.name === "web_open")!;
  // .invalid 永远解析不出真地址：走到了服务器这条路，只是网页打不开
  // （开着假 IP 代理的电脑上它会解析到 198.18.x.x，同样被当成内网地址拦下）
  const result = await open.execute({ url: "https://nothing.invalid/" }, context) as any;
  assert.equal(result.via, "server");
  assert.ok(["FETCH_FAILED", "URL_NOT_ALLOWED"].includes(result.errorCode), result.errorCode);
  // 还没打开过网页就接着读：让模型先 web_open
  const more = await NODE_TASK_TOOLS.find((tool) => tool.name === "web_read_more")!.execute({ offset: 10 }, context) as any;
  assert.equal(more.errorCode, "NO_PAGE");
  // 服务器读过一页后，接着读和找链接都对着那一页
  context.web = { via: "server", page: { url: "https://a.example/", title: "A", text: "一".repeat(7_000), links: [{ text: "下一页", url: "https://a.example/2" }, { text: "关于", url: "https://a.example/about" }] } };
  const rest = await NODE_TASK_TOOLS.find((tool) => tool.name === "web_read_more")!.execute({ offset: 6_000 }, context) as any;
  assert.equal(rest.text.length, 1_000);
  assert.equal(rest.via, "server");
  const links = await NODE_TASK_TOOLS.find((tool) => tool.name === "web_links")!.execute({ filter: "下一" }, context) as any;
  assert.deepEqual(links.links, [{ text: "下一页", url: "https://a.example/2" }]);
  // 点网页、存文件这些还是要电脑
  for (const name of ["web_search", "web_open", "web_read_more", "web_links", "doc_read"]) assert.equal(NODE_TASK_TOOLS.find((tool) => tool.name === name)!.nodeOptional, true, name);
  for (const name of ["page_click", "file_save", "file_download", "computer_run"]) assert.ok(!NODE_TASK_TOOLS.find((tool) => tool.name === name)!.nodeOptional, name);
});

// ---------- 引擎：电脑掉线后读网页照样可以 ----------

function harness(replies: string[], tools: AgentTaskTool<any>[]) {
  const record: AgentTaskRecord = {
    id: "t1", userId: 7, schoolId: "cpu", goal: "查一下", status: "running", pauseReason: "", model: "m", keySource: "own", tokenLimit: 0,
    scheduleId: "", costMicros: 0, inputTokens: 0, cachedTokens: 0, outputTokens: 0, modelCalls: 0, stepCount: 0, usesNode: false,
    title: "", result: "", artifacts: "[]", context: "", error: "",
  };
  const steps = new Map<number, AgentTaskStepRecord>();
  const calls: string[] = [];
  let index = 0;
  const deps: AgentTaskDeps = {
    config: { enabled: true, maxSteps: 40, maxMinutes: 30 } as never,
    load: async () => ({ ...record }),
    update: async (_id, patch) => { Object.assign(record, patch); },
    lastStepSeq: async () => Math.max(0, ...steps.keys()),
    saveStep: async (_id, step) => { steps.set(step.seq, { ...step }); },
    callModel: async (input) => {
      calls.push(input.messages.at(-1)!.content);
      return { content: replies[Math.min(index++, replies.length - 1)], costMicros: 0, input: 10, cached: 0, output: 10 };
    },
    describeSituation: async () => "【电脑】不在线",
    buildToolContext: async (_task, signal, addArtifact) => ({ userId: 7, signal, addArtifact, personal: {} as never }),
    nodeOnline: () => false,
    waitForNode: async () => false,
    brandName: () => "药大拾间",
    sleep: async () => undefined,
    tools: new Map(tools.map((tool) => [tool.name, tool])),
  };
  return { deps, record, steps, calls };
}

const twoCalls = (...tools: string[]) => JSON.stringify({ note: "", toolCalls: tools.map((tool) => ({ tool, args: {} })), final: null });
const done = JSON.stringify({ note: "", toolCalls: [], final: { title: "好了", answer: "做完了", files: [] } });

test("同一轮里电脑掉线：要电脑的拦下，服务器能代读的照常做，也不算用了电脑", async () => {
  const save: AgentTaskTool<any> = {
    name: "file_save", description: "", schema: z.object({}).strict(), label: () => "存文件", usesNode: true,
    execute: async () => { throw new PersonalNodeError(PersonalNodeErrorCode.offline, "不在线"); },
  };
  const click: AgentTaskTool<any> = { ...save, name: "page_click", label: () => "点按钮", execute: async () => ({ ok: true }) };
  const read: AgentTaskTool<any> = { ...save, name: "web_open", label: () => "打开网页", nodeOptional: true, execute: async () => ({ ok: true, via: "server", text: "正文" }) };
  const h = harness([twoCalls("file_save", "page_click", "web_open"), done], [save, click, read]);
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "done");
  assert.equal(h.record.usesNode, false);
  const statuses = [...h.steps.values()].filter((step) => step.kind === "tool").map((step) => `${step.tool}:${step.status}`);
  assert.deepEqual(statuses, ["file_save:blocked", "page_click:blocked", "web_open:done"]);
  assert.match(h.calls[1], /"via":"server"/u);
});

// ---------- 提示词和工具清单 ----------

test("定时任务做完不再补发“任务做完了”：它说不发就是不发", () => {
  // 目标写了“没低于提醒线就不发”，任务照做没调 notify_me：不能再替它发一条
  assert.equal(completionNeedsNotice({ scheduleId: "s1" }, false), false);
  assert.equal(completionNeedsNotice({ scheduleId: "s1" }, true), false);
  // 用户当场交代的任务：页面关了也要告诉他做完了，除非任务自己已经发过
  assert.equal(completionNeedsNotice({ scheduleId: "" }, false), true);
  assert.equal(completionNeedsNotice({ scheduleId: "" }, true), false);
});

test("私人助理的工具都在清单和提示词里，提示词要求主动办成而不是推脱", () => {
  const names = ASSISTANT_TASK_TOOLS.map((tool) => tool.name);
  for (const name of ["notify_me", "task_schedule_create", "task_schedule_list", "task_schedule_update", "task_schedule_delete", "agenda_add", "agenda_update", "agenda_delete", "memory_save", "memory_forget", "campus_knowledge_search"]) {
    assert.ok(names.includes(name), name);
    assert.ok(ALL_AGENT_TASK_TOOLS.some((tool) => tool.name === name), name);
  }
  assert.equal(new Set(ALL_AGENT_TASK_TOOLS.map((tool) => tool.name)).size, ALL_AGENT_TASK_TOOLS.length);
  const prompt = buildAgentTaskSystemPrompt("药大拾间");
  assert.match(prompt, /私人助理/u);
  assert.match(prompt, /task_schedule_create 设好/u);
  assert.match(prompt, /当场把这件事做一遍/u);
  assert.match(prompt, /定时任务的，最后一律用 notify_me/u);
  assert.match(prompt, /目标里写明这种情况不用发/u);
  assert.doesNotMatch(prompt, /未授权时照样调用一次/u);
});

test("定时任务里不能再设定时任务；时间写错直接说", async () => {
  const create = ASSISTANT_TASK_TOOLS.find((tool) => tool.name === "task_schedule_create")!;
  const base = { userId: 7, signal: new AbortController().signal, addArtifact: () => undefined, personal: {} as never };
  const inSchedule = await create.execute({ goal: "每天发课表给我", time: "21:30" }, { ...base, task: { id: "t", scheduleId: "s1", model: "m", keySource: "own", schoolId: "cpu" } }) as any;
  assert.equal(inSchedule.errorCode, "NOT_HERE");
  const badTime = await create.execute({ goal: "每天发课表给我", time: "9点半" }, { ...base, task: { id: "t", scheduleId: "", model: "m", keySource: "own", schoolId: "cpu" }, createSchedule: async () => { throw new Error("不该到这"); } }) as any;
  assert.equal(badTime.errorCode, "INVALID_ARGS");
});

test("主动找我：到点那一次不能再设；能打开、改主动程度和关掉", async () => {
  const tool = ASSISTANT_TASK_TOOLS.find((item) => item.name === "proactive_set")!;
  const base = { userId: 7, signal: new AbortController().signal, addArtifact: () => undefined, personal: {} as never };
  assert.equal((await tool.execute({ enabled: true }, { ...base, proactiveRun: true }) as any).errorCode, "NOT_HERE");
  const calls: unknown[] = [];
  const on = await tool.execute({ enabled: true, level: "high" }, {
    ...base,
    setProactive: async (input) => { calls.push(input); return { enabled: true, level: input.level ?? "normal", useModel: true }; },
  }) as any;
  assert.equal(on.ok, true);
  assert.equal(on.level, "多");
  assert.match(on.hint, /不是固定时间/u);
  assert.deepEqual(calls, [{ enabled: true, level: "high" }]);
  const off = await tool.execute({ enabled: false }, { ...base, setProactive: async () => ({ enabled: false, level: "normal", useModel: true }) }) as any;
  assert.equal(off.enabled, false);
  assert.equal(off.hint, "已关掉");
  const prompt = buildAgentTaskSystemPrompt("药大拾间");
  assert.match(prompt, /proactive_set 打开“主动找我”。它是全天候的/u);
  assert.match(prompt, /顺手 memory_save 或 agenda_add 记下/u);
});

test("提示词按模型补说话提醒：GPT 一类要说人话，Claude 不加", () => {
  const gpt = buildAgentTaskSystemPrompt("药大拾间", undefined, "gpt-6.2-astra");
  const claude = buildAgentTaskSystemPrompt("药大拾间", undefined, "claude-opus-5-5");
  assert.match(gpt, /【特别提醒】你写东西容易像工作日志/u);
  assert.doesNotMatch(claude, /【特别提醒】/u);
  assert.match(claude, /【说话方式】/u);
  assert.match(claude, /"say"/u);
  assert.equal(buildAgentTaskSystemPrompt("药大拾间"), buildAgentTaskSystemPrompt("药大拾间", undefined, ""));
});
