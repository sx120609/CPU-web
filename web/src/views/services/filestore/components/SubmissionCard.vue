<template>
  <article v-if="detail" class="fs-sub">
    <header>
      <span class="fs-sub-avatar" aria-hidden="true">{{ owner.slice(0, 1) }}</span>
      <div class="fs-sub-who">
        <b>{{ owner }}</b>
        <span>{{ identifier || `提交 #${submission.id}` }}</span>
      </div>
      <el-button text :icon="EditPen" aria-label="修改提交" @click="openSubmissionEditor(submission)" />
      <el-button text type="danger" :icon="Delete" aria-label="删除提交" @click="deleteSubmission(submission)" />
    </header>

    <dl v-if="extraRows.length" class="fs-sub-fields">
      <div v-for="row in extraRows" :key="row.key">
        <dt>{{ row.label }}</dt>
        <dd>{{ row.value || "-" }}</dd>
      </div>
    </dl>

    <ul class="fs-sub-files">
      <li v-for="file in submission.files" :key="file.id">
        <FileBadge :name="file.storedName" :size="34" />
        <div class="fs-sub-file-copy">
          <b :title="file.storedName">{{ file.storedName }}</b>
          <span><span :title="file.originalName">{{ file.originalName }}</span>{{ formatBytes(file.size) }}</span>
        </div>
        <FileActions :file="file" />
      </li>
    </ul>
    <footer>
      <time :datetime="submission.createdAt">{{ formatDateTime(submission.createdAt) }}</time>
      <span>IP {{ submission.ip || "-" }}</span>
    </footer>
  </article>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { Delete, EditPen } from "@element-plus/icons-vue";
import type { FilestoreSubmission } from "@/api/filestore";
import { formatBytes } from "@/views/services/fileCollectExport";
import { formatDateTime, formatSurveyAnswer, submissionIdentifier, submissionOwner } from "../shared";
import { useInjectedFilestoreWorkspace } from "../workspace";
import FileActions from "./FileActions.vue";
import FileBadge from "./FileBadge.vue";

const props = defineProps<{ submission: FilestoreSubmission }>();
const { detail, openSubmissionEditor, deleteSubmission } = useInjectedFilestoreWorkspace();

const owner = computed(() => (detail.value ? submissionOwner(detail.value, props.submission) : ""));
const identifier = computed(() => (detail.value ? submissionIdentifier(detail.value, props.submission) : ""));
// 身份字段里已经作为标题展示的姓名和编号不再重复列出。
const extraRows = computed(() => {
  const task = detail.value;
  if (!task) return [];
  const shown = new Set([owner.value, identifier.value]);
  return [
    ...task.fields
      .filter((field) => !shown.has(props.submission.data[field.key] || ""))
      .map((field) => ({ key: `f-${field.key}`, label: field.label, value: props.submission.data[field.key] || "" })),
    ...(task.surveyFields || []).map((field) => ({ key: `q-${field.id}`, label: field.label, value: formatSurveyAnswer(props.submission.answers?.[field.id]) })),
  ];
});
</script>

<style scoped>
.fs-sub { min-width: 0; display: flex; flex-direction: column; gap: 10px; padding: 12px 12px 10px; border: 1px solid var(--cpu-border-soft); border-radius: var(--cpu-radius-l); background: var(--cpu-card); box-shadow: var(--cpu-shadow-sm); }
.fs-sub header { display: flex; align-items: center; gap: 6px; }
.fs-sub-avatar { display: grid; width: 34px; height: 34px; flex: 0 0 auto; place-items: center; border-radius: 50%; background: var(--cpu-primary-soft); color: var(--cpu-primary); font-size: var(--cpu-fs-m); font-weight: 700; }
.fs-sub-who { display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 1px; }
.fs-sub-who b { overflow: hidden; font-size: var(--cpu-fs-m); font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
.fs-sub-who span { color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); overflow-wrap: anywhere; }
.fs-sub header .el-button { width: 44px; height: 44px; margin: 0; padding: 0; }

.fs-sub-fields { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 8px 10px; border-radius: var(--cpu-radius-m); background: var(--cpu-surface-soft); }
.fs-sub-fields > div { display: flex; gap: 10px; font-size: var(--cpu-fs-xs); line-height: 1.55; }
.fs-sub-fields dt { overflow-wrap: anywhere; width: 84px; flex: 0 0 auto; color: var(--cpu-text-muted); }
.fs-sub-fields dd { min-width: 0; margin: 0; color: var(--cpu-text); overflow-wrap: anywhere; }

.fs-sub-files { display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none; }
.fs-sub-files li { display: flex; align-items: center; gap: 10px; padding: 6px 0; }
.fs-sub-files li + li { border-top: 1px solid var(--cpu-border-soft); }
.fs-sub-file-copy { display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 1px; }
.fs-sub-file-copy b { display: -webkit-box; overflow: hidden; overflow-wrap: anywhere; font-size: var(--cpu-fs-s); font-weight: 500; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.fs-sub-file-copy > span { display: flex; gap: 6px; color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); white-space: nowrap; }
.fs-sub-file-copy > span > span { overflow: hidden; text-overflow: ellipsis; }
.fs-sub footer { display: flex; justify-content: space-between; gap: 2px 10px; flex-wrap: wrap; overflow-wrap: anywhere; color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); }
</style>
