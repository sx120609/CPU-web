import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { DEFAULT_AGENT_TASK_CONFIG } from "../src/services/agentTask/config";
import { runAgentTask, type AgentTaskDeps, type AgentTaskRecord, type AgentTaskStepRecord } from "../src/services/agentTask/engine";
import { followUpGoal, skipQuietHours } from "../src/services/agentTask/followUps";
import {
  AGENT_PERMISSION_CATEGORIES,
  agentToolCategory,
  agentToolIsAction,
  agentToolPermission,
  describeAgentPermissionsForPrompt,
  resolveAgentPermissionLevels,
  type AgentPermissionLevels,
} from "../src/services/agentTask/permissions";
import type { AgentTaskTool } from "../src/services/agentTask/tools";

test("权限档位：没设的用默认，对外和不可逆的默认先问，乱填的不认", () => {
  const levels = resolveAgentPermissionLevels({ delete: "allow", post: "allow", read: "ask", agenda: "deny", nonsense: "allow" });
  assert.equal(levels.delete, "allow");
  // 以你的名义发言没有“直接做”，读数据没有“先问”
  assert.equal(levels.post, "ask");
  assert.equal(levels.read, "allow");
  assert.equal(levels.agenda, "deny");
  assert.equal("nonsense" in levels, false);
  const defaults = resolveAgentPermissionLevels(null);
  assert.equal(defaults.post, "ask");
  assert.equal(defaults.delete, "ask");
  assert.equal(defaults.computer, "ask");
  assert.equal(defaults.notify, "allow");
  for (const category of AGENT_PERMISSION_CATEGORIES) assert.ok(category.choices.includes(category.default), category.key);
});

test("工具归类：站内读数据的算读，没登记的新工具按先问那一档处理", () => {
  assert.equal(agentToolCategory("academic_grades_analysis", true), "read");
  assert.equal(agentToolCategory("agenda_delete"), "delete");
  assert.equal(agentToolCategory("forum_post"), "post");
  assert.equal(agentToolCategory("some_new_tool"), "delete");
  assert.equal(agentToolIsAction("web_search"), false);
  assert.equal(agentToolIsAction("file_read"), false);
  assert.equal(agentToolIsAction("agenda_add"), true);
  assert.equal(agentToolIsAction("academic_grades_analysis", true), false);
  const levels = resolveAgentPermissionLevels({});
  assert.equal(agentToolPermission(levels, "computer_run"), "ask");
  assert.equal(agentToolPermission(levels, "computer_list"), "allow");
  assert.match(describeAgentPermissionsForPrompt(levels), /先问用户：加、改日程、删除、以你的名义发言、在你电脑上运行命令、改文件/u);
});

test("跟进：夜里 23 点到 7 点不去看，推到早上 7 点", () => {
  const at = (iso: string) => new Date(iso);
  assert.equal(skipQuietHours(at("2026-12-08T12:00:00+08:00")).toISOString(), at("2026-12-08T12:00:00+08:00").toISOString());
  assert.equal(skipQuietHours(at("2026-12-08T23:30:00+08:00")).toISOString(), at("2026-12-09T07:00:00+08:00").toISOString());
  assert.equal(skipQuietHours(at("2026-12-09T03:10:00+08:00")).toISOString(), at("2026-12-09T07:00:00+08:00").toISOString());
  assert.equal(skipQuietHours(at("2026-12-09T07:00:00+08:00")).toISOString(), at("2026-12-09T07:00:00+08:00").toISOString());
  const goal = followUpGoal({ id: "fu-1", topic: "药物化学成绩出没出", how: "查成绩", lastSeen: "还没出", lastRunAt: null, until: new Date() });
  assert.match(goal, /follow_up_update（id fu-1）/u);
  assert.match(goal, /还没出/u);
});

// ---------- 引擎按档位放行、请示、拦下 ----------

function tool(name: string, extra: Partial<AgentTaskTool<any>> = {}): AgentTaskTool<any> & { runs: number } {
  const def = {
    name,
    description: name,
    schema: z.object({ text: z.string() }).strict(),
    label: (args: { text: string }) => `${name} ${args.text}`,
    usesNode: false,
    runs: 0,
    async execute(args: { text: string }) {
      def.runs += 1;
      return { ok: true, text: args.text };
    },
    ...extra,
  };
  return def;
}

const call = (name: string, text: string) => ({ tool: name, args: { text } });
const round = (...calls: Array<{ tool: string; args: unknown }>) => JSON.stringify({ note: "", toolCalls: calls, final: null });
const final = JSON.stringify({ note: "", toolCalls: [], final: { title: "好了", answer: "办完了", files: [] } });

function harness(tools: AgentTaskTool<any>[], levels: AgentPermissionLevels | null, replies: string[]) {
  const record: AgentTaskRecord = {
    id: "t1", userId: 7, schoolId: "cpu", goal: "办事", status: "running", pauseReason: "", model: "deepseek-v4.1-flash-1017",
    keySource: "own", tokenLimit: 0, scheduleId: "", costMicros: 0, inputTokens: 0, cachedTokens: 0,
    outputTokens: 0, modelCalls: 0, stepCount: 0, usesNode: false, title: "", result: "", artifacts: "[]", context: "", error: "",
  };
  const steps = new Map<number, AgentTaskStepRecord>();
  const asked: Array<{ tool: string; category: string; proposal?: unknown }> = [];
  const actions: Array<{ tool: string; status: string }> = [];
  const prompts: string[] = [];
  const messages: string[] = [];
  let index = 0;
  const deps: AgentTaskDeps = {
    config: DEFAULT_AGENT_TASK_CONFIG,
    load: async () => ({ ...record }),
    update: async (_id, patch) => { Object.assign(record, patch); },
    lastStepSeq: async () => Math.max(0, ...steps.keys()),
    saveStep: async (_id, step) => { steps.set(step.seq, { ...step }); },
    callModel: async (input) => {
      prompts.push(input.systemPrompt);
      messages.push(input.messages.at(-1)!.content);
      return { content: replies[Math.min(index++, replies.length - 1)], costMicros: 0, input: 100, cached: 0, output: 10 };
    },
    describeSituation: async () => "【现在】北京时间 2026-12-08 10:00（周二）。",
    buildToolContext: async (_task, signal, addArtifact) => ({ userId: 7, signal, addArtifact, personal: { forumAccessEnabled: true } as never }),
    nodeOnline: () => false,
    waitForNode: async () => false,
    brandName: () => "药大拾间",
    sleep: async () => undefined,
    tools: new Map(tools.map((item) => [item.name, item])),
    ...(levels ? {
      permissions: async () => levels,
      requestApproval: async (_task, input) => {
        asked.push({ tool: input.tool, category: input.category, ...(input.proposal ? { proposal: input.proposal } : {}) });
        return { id: `a${asked.length}`, duplicate: false };
      },
      recordAction: async (_task, input) => { actions.push({ tool: input.tool, status: input.status }); },
    } : {}),
  };
  const toolSteps = () => [...steps.values()].sort((a, b) => a.seq - b.seq).filter((step) => step.kind === "tool").map((step) => `${step.tool}:${step.status}${step.detail ? `=${step.detail}` : ""}`);
  return { deps, record, asked, actions, prompts, messages, toolSteps };
}

test("直接做的照做并记一笔；先问的不做、请示用户；不许做的不进工具清单，硬调也拦下", async () => {
  const add = tool("agenda_add");
  const remove = tool("agenda_delete");
  const run = tool("computer_run");
  const levels = resolveAgentPermissionLevels({ computer: "deny", agenda: "allow" });
  const h = harness([add, remove, run], levels, [round(call("agenda_add", "a"), call("agenda_delete", "b"), call("computer_run", "c")), final]);
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(h.record.status, "done");
  assert.equal(add.runs, 1);
  assert.equal(remove.runs, 0);
  assert.equal(run.runs, 0);
  assert.deepEqual(h.asked, [{ tool: "agenda_delete", category: "delete" }]);
  assert.deepEqual(h.actions, [{ tool: "agenda_add", status: "done" }, { tool: "computer_run", status: "blocked" }]);
  assert.deepEqual(h.toolSteps(), ["agenda_add:done", "agenda_delete:blocked=等你确认", "computer_run:blocked=你设了不许做"]);
  // 不许做的工具没写进清单；先问的照常在
  assert.doesNotMatch(h.prompts[0], /- computer_run/u);
  assert.match(h.prompts[0], /agenda_delete/u);
  assert.match(h.messages[1], /ASKED_USER/u);
  assert.match(h.messages[1], /NOT_ALLOWED/u);
});

test("起草发帖：不管档位怎么设都只出卡片，不直接发；草稿不合格的退回给模型", async () => {
  const post = tool("forum_post", {
    prepareApproval: async (args: { text: string }) => (args.text === "坏" ? { error: "草稿没通过检查" } : { proposal: { type: "forum.post", title: args.text } }),
  } as never);
  const h = harness([post], resolveAgentPermissionLevels({}), [round(call("forum_post", "好"), call("forum_post", "坏")), final]);
  await runAgentTask("t1", new AbortController().signal, h.deps);
  assert.equal(post.runs, 0);
  assert.deepEqual(h.asked, [{ tool: "forum_post", category: "post", proposal: { type: "forum.post", title: "好" } }]);
  assert.match(h.messages[1], /INVALID_DRAFT/u);
  // 没有权限设置（老的调用方）时，起草工具也不会直接执行
  const bare = harness([post], null, [round(call("forum_post", "好")), final]);
  await runAgentTask("t1", new AbortController().signal, bare.deps);
  assert.equal(post.runs, 0);
  assert.match(bare.messages[1], /NOT_ALLOWED/u);
});
