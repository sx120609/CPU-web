<template>
  <section ref="firstRef" class="at-set">
    <h4>拾小间能做的事</h4>
    <p class="at-set-text">对话之外，任务、跟进、定时和拾小间替你办事都按这里来。对外发言、删掉就回不来的事默认先问你；问你的事会出现在拾小间里，点同意才做。</p>
    <p v-if="!categories.length" class="at-set-note">{{ loadError || "正在读取…" }}</p>
    <div v-else class="ab-preset">
      <b>在你电脑上能做到哪一步</b>
      <small>一次设好下面浏览器、文件、命令和 MCP 几项。</small>
      <span class="ab-preset-row">
        <span class="ab-preset-label">范围</span>
        <span class="at-seg ab-seg" role="radiogroup" aria-label="在电脑上的范围">
          <button v-for="item in SANDBOXES" :key="item.key" type="button" role="radio" :aria-checked="preset.sandbox === item.key" :class="{ 'is-on': preset.sandbox === item.key }" :disabled="saving === 'preset'" :title="item.hint" @click="applyPreset(item.key, preset.approval ?? 'onRequest')">{{ item.label }}</button>
        </span>
      </span>
      <span class="ab-preset-row">
        <span class="ab-preset-label">请示</span>
        <span class="at-seg ab-seg" role="radiogroup" aria-label="什么时候先问你">
          <button v-for="item in APPROVALS" :key="item.key" type="button" role="radio" :aria-checked="preset.approval === item.key" :class="{ 'is-on': preset.approval === item.key }" :disabled="saving === 'preset'" :title="item.hint" @click="applyPreset(preset.sandbox ?? 'workspace', item.key)">{{ item.label }}</button>
        </span>
      </span>
      <small>{{ presetNote }}</small>
    </div>
    <ul v-if="categories.length" class="ab-list">
      <li v-for="category in categories" :key="category.key">
        <span class="ab-text">
          <b>{{ category.title }}</b>
          <small>{{ category.detail }}</small>
        </span>
        <span class="at-seg ab-seg" role="radiogroup" :aria-label="category.title">
          <button
            v-for="choice in category.choices"
            :key="choice"
            type="button"
            role="radio"
            :aria-checked="category.level === choice"
            :class="{ 'is-on': category.level === choice }"
            :disabled="saving === category.key"
            @click="pick(category, choice)"
          >{{ LEVEL_LABELS[choice] }}</button>
        </span>
      </li>
    </ul>
  </section>

  <section class="at-set">
    <h4>正在跟进</h4>
    <p v-if="!activeFollowUps.length" class="at-set-text">还没有。跟拾小间说“帮我盯着药化成绩，出了告诉我”，它会每隔几小时去看一眼，有变化才找你，有了结果就收手。每次用你自己的模型额度。</p>
    <ul v-else class="ab-follow">
      <li v-for="item in activeFollowUps" :key="item.id">
        <span class="ab-text">
          <b>{{ item.topic }}</b>
          <small>每 {{ item.intervalHours }} 小时看一次 · 盯到 {{ day(item.until) }}<template v-if="item.lastRunAt"> · 上次 {{ stamp(item.lastRunAt) }}</template></small>
          <small v-if="item.lastSeen" class="ab-seen">上次看到：{{ item.lastSeen }}</small>
          <small v-if="item.lastError" class="ab-warn">{{ item.lastError }}</small>
        </span>
        <button type="button" class="at-btn is-quiet" :disabled="saving === item.id" @click="stopFollowUp(item)">停掉</button>
      </li>
    </ul>
  </section>

  <section class="at-set">
    <h4>操作记录<button type="button" class="at-set-link" @click="toggleLog">{{ logOpen ? "收起" : "查看" }}</button></h4>
    <p class="at-set-text">它替你做过、请示过、被拦下的每一件事都记着，最近的在最上面。</p>
    <template v-if="logOpen">
      <p v-if="!actions" class="at-set-note">正在读取…</p>
      <p v-else-if="!actions.length" class="at-set-note">还没有记录。</p>
      <ol v-else class="ab-log">
        <li v-for="item in actions" :key="item.id">
          <time>{{ stamp(item.at) }}</time>
          <span class="ab-state" :class="`is-${item.status}`">{{ STATUS_LABELS[item.status] }}</span>
          <span class="ab-text">
            <b>{{ item.label }}</b>
            <small>{{ [item.sourceName, item.categoryTitle, item.detail].filter(Boolean).join(" · ") }}</small>
          </span>
        </li>
      </ol>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { ElMessage } from "element-plus";
import { agentTaskApi, type AgentAction, type AgentFollowUp, type AgentPermissionCategory, type AgentPermissionLevel } from "@/api/agentTask";

/** 设置里的三节：拾小间能做的事（按类别的档位）、正在跟进的事、操作记录。 */
const emit = defineEmits<{ (event: "changed"): void }>();

const quiet = { suppressErrorMessage: true } as const;
const LEVEL_LABELS: Record<AgentPermissionLevel, string> = { allow: "直接做", ask: "先问我", deny: "不许做" };
const STATUS_LABELS: Record<AgentAction["status"], string> = {
  done: "做了",
  failed: "没做成",
  asked: "请示",
  approved: "你同意",
  denied: "你拒绝",
  blocked: "拦下",
  expired: "作废",
};

/**
 * 仿 Codex 的两档预设，只管在用户电脑上做的几类事：
 * 范围（只读／工作文件夹／完全）决定哪些类别打开，请示（每步都问／需要时问／不问）决定打开的类别是直接做还是先问。
 * 站内数据、发消息、日程、以你的名义发言这些不动。
 */
type Sandbox = "readOnly" | "workspace" | "full";
type Approval = "always" | "onRequest" | "never";
const NODE_KEYS = ["browser", "files", "computerRead", "computer", "mcp"] as const;
const SANDBOX_OPEN: Record<Sandbox, ReadonlyArray<string>> = {
  readOnly: ["computerRead"],
  workspace: ["browser", "files", "computerRead", "mcp"],
  full: NODE_KEYS,
};
const SANDBOXES: Array<{ key: Sandbox; label: string; hint: string }> = [
  { key: "readOnly", label: "只读", hint: "只能看你电脑上的文件，不点网页、不写文件、不运行命令" },
  { key: "workspace", label: "工作文件夹", hint: "能用 AI 浏览器、在工作文件夹里存改文件、用 MCP，不运行命令" },
  { key: "full", label: "完全", hint: "再加上运行命令、改任意位置的文件" },
];
const APPROVALS: Array<{ key: Approval; label: string; hint: string }> = [
  { key: "always", label: "每步都问", hint: "每一步都等你点同意" },
  { key: "onRequest", label: "需要时问", hint: "运行命令和 MCP 先问你，其余直接做" },
  { key: "never", label: "不问", hint: "打开的都直接做" },
];

function presetLevels(sandbox: Sandbox, approval: Approval) {
  const levels: Record<string, AgentPermissionLevel> = {};
  for (const key of NODE_KEYS) {
    const category = categories.value.find((item) => item.key === key);
    if (!category) continue;
    const pick = (level: AgentPermissionLevel) => (category.choices.includes(level) ? level : category.default);
    if (!SANDBOX_OPEN[sandbox].includes(key)) levels[key] = pick("deny");
    else if (approval === "always") levels[key] = pick("ask");
    else if (approval === "never") levels[key] = pick("allow");
    else levels[key] = category.default === "deny" ? pick("ask") : category.default;
  }
  return levels;
}

const presetChoice = ref<{ sandbox: Sandbox; approval: Approval } | null>(null);
/** 当前档位对得上哪一组预设；对不上就是“自定义”。 */
const preset = computed<{ sandbox: Sandbox | null; approval: Approval | null }>(() => {
  const current = Object.fromEntries(categories.value.map((item) => [item.key, item.level]));
  const matches = (sandbox: Sandbox, approval: Approval) => Object.entries(presetLevels(sandbox, approval)).every(([key, level]) => current[key] === level);
  const chosen = presetChoice.value;
  if (chosen && matches(chosen.sandbox, chosen.approval)) return chosen;
  for (const approval of ["onRequest", "always", "never"] as Approval[]) {
    for (const sandbox of ["workspace", "full", "readOnly"] as Sandbox[]) {
      if (matches(sandbox, approval)) return { sandbox, approval };
    }
  }
  return { sandbox: null, approval: null };
});
const presetNote = computed(() => {
  if (!preset.value.sandbox) return "现在是自定义：下面各项是你单独调过的。点上面任意一档会按那一档重新设好。";
  if (preset.value.sandbox === "full") return "“完全”还要在那台电脑的桌面端“工具 → 拾间节点”里打开完全权限才生效。";
  return "要运行命令、改别处的文件，选“完全”。";
});

async function applyPreset(sandbox: Sandbox, approval: Approval) {
  presetChoice.value = { sandbox, approval };
  saving.value = "preset";
  try {
    categories.value = (await agentTaskApi.setPermissions(presetLevels(sandbox, approval), quiet)).categories;
    emit("changed");
  } catch {
    ElMessage.error("没改成，稍后再试");
  } finally {
    saving.value = "";
  }
}

const categories = ref<AgentPermissionCategory[]>([]);
const followUps = ref<AgentFollowUp[]>([]);
const actions = ref<AgentAction[] | null>(null);
const loadError = ref("");
const saving = ref("");
const logOpen = ref(false);
const firstRef = ref<HTMLElement | null>(null);

const activeFollowUps = computed(() => followUps.value.filter((item) => item.status === "active"));

const DAY = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "numeric", day: "numeric" });
const STAMP = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const day = (at: string) => DAY.format(new Date(at));
const stamp = (at: string) => STAMP.format(new Date(at));

async function load() {
  const [permissions, follow] = await Promise.allSettled([agentTaskApi.permissions(quiet), agentTaskApi.followUps(quiet)]);
  if (permissions.status === "fulfilled") categories.value = permissions.value.categories;
  else loadError.value = "读不到，稍后再试";
  if (follow.status === "fulfilled") followUps.value = follow.value.followUps;
}

async function pick(category: AgentPermissionCategory, level: AgentPermissionLevel) {
  if (category.level === level) return;
  const before = category.level;
  category.level = level;
  saving.value = category.key;
  try {
    categories.value = (await agentTaskApi.setPermissions({ [category.key]: level }, quiet)).categories;
    emit("changed");
  } catch {
    category.level = before;
    ElMessage.error("没改成，稍后再试");
  } finally {
    saving.value = "";
  }
}

async function stopFollowUp(item: AgentFollowUp) {
  saving.value = item.id;
  try {
    const { followUp } = await agentTaskApi.setFollowUp(item.id, "stopped", quiet);
    followUps.value = followUps.value.map((entry) => (entry.id === item.id ? followUp : entry));
    ElMessage.success("不再跟进这件事了");
  } catch {
    ElMessage.error("没停掉，稍后再试");
  } finally {
    saving.value = "";
  }
}

async function toggleLog() {
  logOpen.value = !logOpen.value;
  if (!logOpen.value) return;
  try {
    actions.value = (await agentTaskApi.actions(quiet)).actions;
  } catch {
    actions.value = [];
    ElMessage.error("操作记录读不到，稍后再试");
  }
}

onMounted(() => void load());

defineExpose({ scrollIntoView: () => firstRef.value?.scrollIntoView({ block: "start" }) });
</script>

<style scoped src="./agentTask.css"></style>
<style scoped>
/* 和外层 .at 的 :where(button) 重置同级时靠加载顺序，这几处多套一层保证压过它 */
.at-set h4 .at-set-link { color: var(--cpu-primary); font-size: 13px; font-weight: 400; }
.at-set .ab-seg button.is-on { color: var(--cpu-text); background: var(--cpu-card); }
.ab-follow .at-btn.is-quiet { color: var(--cpu-text); background: var(--sj-fill); }
.ab-preset { display: flex; flex-direction: column; gap: 8px; margin-top: 2px; padding: 12px; border: 0.5px solid var(--cpu-border); border-radius: 12px; }
.ab-preset > b { color: var(--cpu-text); font-size: 13px; font-weight: 500; }
.ab-preset > small { color: var(--cpu-text-muted); font-size: 12px; line-height: 1.5; }
.ab-preset-row { display: flex; align-items: center; gap: 12px; }
.ab-preset .ab-seg button { min-width: 64px; padding: 0 10px; white-space: nowrap; }
.ab-preset-label { flex: none; width: 28px; color: var(--cpu-text-secondary); font-size: 12px; }
.ab-list, .ab-follow, .ab-log { display: flex; flex-direction: column; margin: 2px 0 0; padding: 0; list-style: none; }
.ab-list > li, .ab-follow > li { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-top: 0.5px solid var(--cpu-border); }
.ab-list > li:first-child, .ab-follow > li:first-child { border-top: 0; }
.ab-text { display: flex; flex: 1; flex-direction: column; gap: 2px; min-width: 0; }
.ab-text b { color: var(--cpu-text); font-size: 13px; font-weight: 500; }
.ab-text small { color: var(--cpu-text-muted); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
.ab-seen { color: var(--cpu-text-secondary) !important; }
.ab-warn { color: var(--el-color-warning) !important; }
.ab-seg { flex: none; }
.ab-seg button { min-width: 52px; padding: 0 8px; font-size: 12px; }
.ab-log > li { display: grid; grid-template-columns: auto auto 1fr; align-items: baseline; gap: 4px 8px; padding: 8px 0; border-top: 0.5px solid var(--cpu-border); }
.ab-log > li:first-child { border-top: 0; }
.ab-log time { color: var(--cpu-text-muted); font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ab-state { padding: 0 6px; border-radius: 6px; color: var(--cpu-text-secondary); background: var(--sj-fill); font-size: 12px; white-space: nowrap; }
.ab-state.is-failed, .ab-state.is-blocked { color: var(--el-color-danger); }
.ab-state.is-asked { color: var(--el-color-warning); }
.ab-state.is-approved, .ab-state.is-done { color: var(--el-color-success); }

@media (max-width: 640px) {
  .ab-list > li { flex-direction: column; align-items: stretch; gap: 8px; }
  .ab-seg { display: flex; }
  .ab-preset-row .ab-seg { flex: 1; }
  .ab-seg button { flex: 1; }
  .ab-log > li { grid-template-columns: auto 1fr; }
  .ab-log .ab-text { grid-column: 1 / -1; }
}
</style>
