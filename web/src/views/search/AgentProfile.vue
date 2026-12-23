<template>
  <section ref="rootRef" class="at-set">
    <h4>它记住的关于我<button v-if="hasAny" type="button" class="at-set-link" :disabled="busy" @click="clearAll">全部忘掉</button></h4>
    <p class="at-set-text">拾小间用这些估出门时间、推荐吃什么、判断公告跟你有没有关系。它在聊天里听到会自己记，记错了在这里改；删掉的它就不知道了。</p>
    <p v-if="!view" class="at-set-note">{{ loadError || "正在读取…" }}</p>
    <ul v-else class="pf-list">
      <li v-for="field in view.fields" :key="field.key">
        <template v-if="editing === field.key">
          <span class="pf-text">
            <b>{{ field.title }}</b>
            <span v-if="field.choices" class="at-seg pf-seg" role="radiogroup" :aria-label="field.title">
              <button
                v-for="choice in field.choices"
                :key="choice"
                type="button"
                role="radio"
                :aria-checked="draft === choice"
                :class="{ 'is-on': draft === choice }"
                @click="draft = choice"
              >{{ choice }}</button>
            </span>
            <input v-else ref="inputRef" v-model="draft" class="pf-input" maxlength="120" :placeholder="field.hint" @keydown.enter.prevent="save(field.key, draft)" @keydown.esc.prevent="editing = ''" />
          </span>
          <span class="pf-actions">
            <button type="button" class="pf-btn is-primary" :disabled="busy" @click="save(field.key, draft)">保存</button>
            <button type="button" class="pf-btn" :disabled="busy" @click="editing = ''">取消</button>
          </span>
        </template>
        <template v-else>
          <span class="pf-text">
            <b>{{ field.title }}</b>
            <small v-if="field.value" class="pf-value">{{ field.value }}</small>
            <small v-else class="pf-empty">还不知道 · {{ field.hint }}</small>
            <small v-if="field.value && !field.confirmed" class="pf-source">{{ field.source }}，还没确认</small>
          </span>
          <span class="pf-actions">
            <button v-if="field.value && !field.confirmed" type="button" class="pf-btn is-primary" :disabled="busy" @click="save(field.key, field.value)">对</button>
            <button type="button" class="pf-btn" :disabled="busy" @click="edit(field)">{{ field.value ? "改" : "填" }}</button>
            <button v-if="field.value" type="button" class="pf-btn" :disabled="busy" :aria-label="`删掉${field.title}`" @click="save(field.key, '')">删</button>
          </span>
        </template>
      </li>
    </ul>
    <template v-if="view && view.routes.length">
      <p class="pf-head">你说过的实际用时</p>
      <ul class="pf-list">
        <li v-for="route in view.routes" :key="route.key">
          <span class="pf-text"><small class="pf-value">{{ route.from }} → {{ route.to }}，{{ MODE_NAMES[route.mode] }} {{ route.minutes }} 分钟</small></span>
          <span class="pf-actions"><button type="button" class="pf-btn" :disabled="busy" @click="forgetRoute(route.key)">删</button></span>
        </li>
      </ul>
    </template>
    <template v-if="view && view.meals.length">
      <p class="pf-head">最近吃过<button type="button" class="pf-link" :disabled="busy" @click="clearMeals">清空</button></p>
      <p class="at-set-note">{{ view.meals.map((meal) => meal.shop).join("、") }}（推荐时避开，免得天天同一家）</p>
    </template>
    <p v-if="view && !view.campus" class="at-set-note">你的学校还没有校园地图数据，估不了楼和楼之间要走多久，出门时间只按你说的提前几分钟算。</p>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { agentTaskApi, type AgentProfileView } from "@/api/agentTask";

const quiet = { suppressErrorMessage: true } as const;
const MODE_NAMES = { walk: "走路", bike: "骑车", ebike: "电动车" } as const;

const view = ref<AgentProfileView | null>(null);
const loadError = ref("");
const busy = ref(false);
const editing = ref("");
const draft = ref("");
const rootRef = ref<HTMLElement | null>(null);
const inputRef = ref<HTMLInputElement[] | HTMLInputElement | null>(null);

const hasAny = computed(() => Boolean(view.value && (view.value.fields.some((field) => field.value) || view.value.routes.length || view.value.meals.length)));

async function load() {
  try {
    view.value = await agentTaskApi.profile(quiet);
  } catch {
    loadError.value = "读不到，稍后再试";
  }
}

async function run(work: () => Promise<AgentProfileView>, done = "") {
  busy.value = true;
  try {
    view.value = await work();
    editing.value = "";
    if (done) ElMessage.success(done);
  } catch {
    ElMessage.error("没改成，稍后再试");
  } finally {
    busy.value = false;
  }
}

function edit(field: AgentProfileView["fields"][number]) {
  editing.value = field.key;
  draft.value = field.value;
  void nextTick(() => {
    const input = Array.isArray(inputRef.value) ? inputRef.value[0] : inputRef.value;
    input?.focus();
  });
}

function save(key: string, value: string) {
  void run(() => agentTaskApi.setProfileField(key, value.trim(), quiet));
}

function forgetRoute(key: string) {
  void run(() => agentTaskApi.forgetRoute(key, quiet));
}

function clearMeals() {
  void run(() => agentTaskApi.clearMeals(quiet));
}

async function clearAll() {
  try {
    await ElMessageBox.confirm("拾小间会忘掉这里的全部内容（住哪、通勤、口味、实际用时、最近吃过）。你在“记住的事”里交代的不受影响。", "全部忘掉？", { confirmButtonText: "全部忘掉", cancelButtonText: "取消", type: "warning" });
  } catch {
    return;
  }
  void run(() => agentTaskApi.clearProfile(quiet), "忘掉了");
}

onMounted(() => void load());

defineExpose({ scrollIntoView: () => rootRef.value?.scrollIntoView({ block: "start" }) });
</script>

<style scoped src="./agentTask.css"></style>
<style scoped>
.at-set h4 .at-set-link { color: var(--cpu-primary); font-size: 13px; font-weight: 400; }
.pf-list { display: flex; flex-direction: column; margin: 2px 0 0; padding: 0; list-style: none; }
.pf-list > li { display: flex; align-items: center; gap: 12px; padding: 8px 0; border-top: 0.5px solid var(--cpu-border); }
.pf-list > li:first-child { border-top: 0; }
.pf-text { display: flex; flex: 1; flex-direction: column; gap: 3px; min-width: 0; }
.pf-text b { color: var(--cpu-text); font-size: 13px; font-weight: 500; }
.pf-text small { font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
.pf-value { color: var(--cpu-text-secondary); }
.pf-empty { color: var(--cpu-text-muted); }
.pf-source { color: var(--el-color-warning); }
.pf-actions { display: flex; flex: none; gap: 4px; }
.pf-list .pf-btn { height: 26px; padding: 0 10px; border-radius: 7px; color: var(--cpu-text); background: var(--sj-fill); font-size: 12px; }
.pf-list .pf-btn.is-primary { color: var(--cpu-on-primary); background: var(--cpu-primary); }
.pf-list .pf-btn:disabled { opacity: 0.55; }
.pf-input { width: 100%; height: 30px; padding: 0 8px; border: 0.5px solid var(--cpu-border); border-radius: 8px; color: var(--cpu-text); background: var(--cpu-card); font-size: 13px; }
.pf-input:focus { outline: 2px solid color-mix(in srgb, var(--cpu-primary) 35%, transparent); outline-offset: 0; }
.pf-seg { max-width: 260px; }
.pf-list .pf-seg button { font-size: 12px; }
.pf-list .pf-seg button.is-on { color: var(--cpu-text); background: var(--cpu-card); }
.pf-head { display: flex; align-items: center; gap: 8px; margin: 10px 0 0; color: var(--cpu-text-secondary); font-size: 12px; }
.pf-head .pf-link { color: var(--cpu-primary); font-size: 12px; }
</style>
