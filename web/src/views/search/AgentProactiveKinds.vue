<template>
  <div class="pk">
    <div class="pk-cap">
      <span class="pk-text">
        <b>不紧急的每天最多几条</b>
        <small>当天的考试、24 小时内截止、调课换教室这类不算在内。夜里和上课时不发，同一时间的几件合成一条。</small>
      </span>
      <span class="at-seg pk-seg" role="radiogroup" aria-label="每天最多几条">
        <button
          v-for="value in CAP_CHOICES"
          :key="value"
          type="button"
          role="radio"
          :aria-checked="view?.cap === value"
          :class="{ 'is-on': view?.cap === value }"
          :disabled="!view || saving === 'cap'"
          @click="setCap(value)"
        >{{ value }} 条</button>
      </span>
    </div>
    <p class="pk-head">主动说哪些事</p>
    <p v-if="!view" class="at-set-note">{{ loadError || "正在读取…" }}</p>
    <ul v-else class="pk-list">
      <li v-for="kind in view.kinds" :key="kind.key">
        <label class="pk-row">
          <span class="pk-text">
            <b>{{ kind.title }}</b>
            <small>{{ kind.detail }}</small>
            <small v-if="kind.on && kind.pausedUntil" class="pk-paused">{{ kind.pausedReason }}，{{ day(kind.pausedUntil) }} 后再说；想现在就恢复，关掉再打开</small>
          </span>
          <input
            type="checkbox"
            role="switch"
            :checked="kind.on"
            :disabled="saving === kind.key"
            :aria-label="kind.title"
            @change="toggle(kind.key, ($event.target as HTMLInputElement).checked)"
          />
        </label>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import { ElMessage } from "element-plus";
import { agentTaskApi, type ProactiveKindKey, type ProactiveKindsView } from "@/api/agentTask";

/** 拾小间设置里“主动找我”下面：每天最多几条、每一类说不说。 */
const quiet = { suppressErrorMessage: true } as const;
const CAP_CHOICES = [1, 2, 4] as const;

const view = ref<ProactiveKindsView | null>(null);
const loadError = ref("");
const saving = ref("");

const DAY = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "numeric", day: "numeric" });
const day = (at: string) => DAY.format(new Date(at));

async function load() {
  try {
    view.value = await agentTaskApi.proactiveKinds(quiet);
  } catch {
    loadError.value = "读不到，稍后再试";
  }
}

async function save(key: string, input: Parameters<typeof agentTaskApi.setProactiveKinds>[0]) {
  saving.value = key;
  try {
    view.value = await agentTaskApi.setProactiveKinds(input, quiet);
  } catch {
    ElMessage.error("没改成，稍后再试");
    await load();
  } finally {
    saving.value = "";
  }
}

function toggle(key: ProactiveKindKey, on: boolean) {
  void save(key, { kinds: { [key]: on } });
}

function setCap(value: number) {
  if (view.value?.cap === value) return;
  void save("cap", { cap: value });
}

onMounted(() => void load());
</script>

<style scoped src="./agentTask.css"></style>
<style scoped>
.pk { display: flex; flex-direction: column; gap: 6px; margin-top: 4px; }
.pk-cap, .pk-row { display: flex; align-items: flex-start; gap: 12px; }
.pk-row { padding: 8px 0; border-top: 0.5px solid var(--cpu-border); cursor: pointer; }
.pk-list { display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none; }
.pk-list > li:first-child .pk-row { border-top: 0; }
.pk-text { display: flex; flex: 1; flex-direction: column; gap: 2px; min-width: 0; }
.pk-text b { color: var(--cpu-text); font-size: 13px; font-weight: 500; }
.pk-text small { color: var(--cpu-text-muted); font-size: 12px; line-height: 1.55; }
.pk-text .pk-paused { color: var(--el-color-warning); }
.pk-head { margin: 8px 0 0; color: var(--cpu-text-secondary); font-size: 12px; }
.pk-row input { flex: none; width: 36px; height: 20px; margin-top: 2px; accent-color: var(--cpu-primary); cursor: pointer; }
.pk-row input:disabled { cursor: not-allowed; opacity: 0.5; }
.pk .pk-seg { flex: none; width: 150px; }
.pk .pk-seg button { font-size: 12px; }
.pk .pk-seg button.is-on { color: var(--cpu-text); background: var(--cpu-card); }

@media (max-width: 640px) {
  .pk-cap { flex-direction: column; align-items: stretch; gap: 8px; }
  .pk .pk-seg { width: auto; }
}
</style>
