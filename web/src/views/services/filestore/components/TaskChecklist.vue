<template>
  <div v-if="detail" class="fs-check">
    <section class="fs-check-block">
      <header>
        <div>
          <b>缺交名单</b>
          <span>{{ stats?.expected ? `名单 ${stats.expected} 人，${missing.length} 人未提交` : "未导入应提交名单" }}</span>
        </div>
        <el-button :icon="CopyDocument" :disabled="!missing.length" @click="copyMissing">复制名单</el-button>
      </header>
      <div v-if="missing.length" class="fs-check-chips is-warn">
        <span v-for="item in missing" :key="item">{{ item }}</span>
      </div>
      <p v-else class="fs-check-empty">{{ stats?.expected ? "名单内的人都已提交。" : "编辑任务，在“谁需要交”里贴上名单，这里会列出未提交的人。" }}</p>
    </section>
    <section class="fs-check-block">
      <header>
        <div>
          <b>名单外提交</b>
          <span>身份信息不在名单里的提交，可能是填错了学号 / 考试号，点一下就能改</span>
        </div>
      </header>
      <div v-if="unexpected.length" class="fs-check-chips is-info">
        <button v-for="item in unexpected" :key="item.id" type="button" class="fs-check-chip-btn" :aria-label="`修改 ${unexpectedLabel(item)} 的提交`" @click="openSubmissionEditor(item.id)">{{ unexpectedLabel(item) }}<small v-if="item.name && item.identity">{{ item.name }}</small><el-icon aria-hidden="true"><EditPen /></el-icon></button>
      </div>
      <p v-else class="fs-check-empty">暂无名单外提交。</p>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { CopyDocument, EditPen } from "@element-plus/icons-vue";
import { unexpectedLabel } from "../shared";
import { useInjectedFilestoreWorkspace } from "../workspace";

const { detail, copyMissing, openSubmissionEditor } = useInjectedFilestoreWorkspace();
const stats = computed(() => detail.value?.stats);
const missing = computed(() => stats.value?.missing || []);
const unexpected = computed(() => stats.value?.unexpected || []);
</script>

<style scoped lang="scss">
@use "../../../../styles/compact" as *;

.fs-check { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.fs-check-block { display: flex; min-width: 0; flex-direction: column; gap: 12px; padding: 14px; border: 1px solid var(--cpu-border-soft); border-radius: var(--cpu-radius-l); background: var(--cpu-surface-soft); }
.fs-check-block header { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
.fs-check-block header > div { display: flex; min-width: 0; flex-direction: column; gap: 2px; }
.fs-check-block header b { font-size: var(--cpu-fs-m); font-weight: 500; }
.fs-check-block header span { color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); line-height: 1.5; }
.fs-check-block header .el-button { flex: 0 0 auto; margin: 0; }
.fs-check-chips { --tone: var(--cpu-warn); display: flex; flex-wrap: wrap; gap: 6px; }
.fs-check-chips.is-info { --tone: #0284c7; }
.fs-check-chips span {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  padding: 3px 9px;
  border-radius: var(--cpu-radius-pill);
  background: color-mix(in srgb, var(--tone) 12%, var(--cpu-card));
  color: color-mix(in srgb, var(--tone) 85%, var(--cpu-text));
  font-family: var(--cpu-font-mono);
  font-size: var(--cpu-fs-xs);
  font-weight: 500;
}
.fs-check-chip-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border: 0;
  border-radius: var(--cpu-radius-pill);
  background: color-mix(in srgb, var(--tone) 12%, var(--cpu-card));
  color: color-mix(in srgb, var(--tone) 85%, var(--cpu-text));
  font: inherit;
  font-family: var(--cpu-font-mono);
  font-size: var(--cpu-fs-xs);
  font-weight: 500;
  cursor: pointer;
}
.fs-check-chip-btn .el-icon { font-size: 12px; opacity: 0.7; }
.fs-check-chip-btn:hover { background: color-mix(in srgb, var(--tone) 20%, var(--cpu-card)); }
.fs-check-chip-btn:focus-visible { outline: 2px solid var(--tone); outline-offset: 2px; }
.fs-check-chips small { color: var(--cpu-text-secondary); font-family: var(--cpu-font-sans); font-size: var(--cpu-fs-xs); font-weight: 500; }
.fs-check-empty { margin: 0; color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); line-height: 1.6; }

// compact-header is "960 px or any compact layout": the phone tree on a tablet up to 1023 px keeps these too.
@include compact-header {
  .fs-check { grid-template-columns: minmax(0, 1fr); gap: 10px; }
}
@include compact-layout {
  .fs-check-block { border-radius: var(--cpu-radius-l); background: var(--cpu-card); box-shadow: var(--cpu-shadow-sm); }
}
</style>
