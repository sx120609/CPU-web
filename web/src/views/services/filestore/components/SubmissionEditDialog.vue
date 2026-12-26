<template>
  <el-dialog
    v-model="submissionEditVisible"
    width="min(520px, calc(100vw - 32px))"
    class="fs-edit-dialog sj-theme"
    modal-class="cpu-overlay-above-native-bar"
    append-to-body
    align-center
    :close-on-click-modal="!savingSubmission"
    @open="reset"
  >
    <template #header>
      <div class="fs-edit-head">
        <b>修改提交</b>
        <span v-if="submission">#{{ submission.id }} · {{ formatDateTime(submission.createdAt) }} 提交</span>
      </div>
    </template>

    <form v-if="detail && submission" class="fs-edit" @submit.prevent="save">
      <section v-if="detail.fields.length" class="fs-edit-group">
        <h3>身份信息</h3>
        <label v-for="field in detail.fields" :key="field.key" class="fs-edit-row">
          <span>{{ field.label }}<em v-if="field.required">*</em></span>
          <el-input
            v-model="data[field.key]"
            :class="{ 'is-changed': fieldChanged(field.key) }"
            :placeholder="field.placeholder || ''"
            maxlength="300"
            :disabled="savingSubmission"
          />
          <small v-if="fieldChanged(field.key)">原来是 <s>{{ submission.data[field.key] || "空" }}</s></small>
        </label>
      </section>

      <section v-if="surveyFields.length" class="fs-edit-group">
        <h3>问卷答案</h3>
        <div v-for="field in surveyFields" :key="field.id" class="fs-edit-row">
          <span>{{ field.label }}<em v-if="field.required">*</em></span>
          <el-select
            v-if="field.type === 'single'"
            v-model="answers[field.id] as string"
            clearable
            placeholder="未选择"
            :disabled="savingSubmission"
          >
            <el-option v-for="option in field.options || []" :key="option" :label="option" :value="option" />
          </el-select>
          <el-select
            v-else-if="field.type === 'multiple'"
            v-model="answers[field.id] as string[]"
            multiple
            clearable
            placeholder="未选择"
            :disabled="savingSubmission"
          >
            <el-option v-for="option in field.options || []" :key="option" :label="option" :value="option" />
          </el-select>
          <el-input
            v-else-if="field.type === 'textarea'"
            v-model="answers[field.id] as string"
            type="textarea"
            :autosize="{ minRows: 2, maxRows: 6 }"
            :maxlength="field.maxLength || 2000"
            :disabled="savingSubmission"
          />
          <el-date-picker
            v-else-if="field.type === 'date'"
            v-model="answers[field.id] as string"
            type="date"
            value-format="YYYY-MM-DD"
            placeholder="选择日期"
            :disabled="savingSubmission"
          />
          <el-input
            v-else
            v-model="answers[field.id] as string"
            :type="field.type === 'number' || field.type === 'rating' ? 'number' : 'text'"
            :min="field.type === 'rating' ? field.min ?? 1 : field.min"
            :max="field.type === 'rating' ? field.max ?? 5 : field.max"
            :maxlength="field.type === 'text' ? field.maxLength || 300 : undefined"
            :placeholder="field.type === 'rating' ? `${field.min ?? 1}–${field.max ?? 5} 分` : ''"
            :disabled="savingSubmission"
          />
        </div>
      </section>

      <section v-if="submission.files.length" class="fs-edit-group">
        <div class="fs-edit-files-head">
          <h3>文件名</h3>
          <el-checkbox v-model="renameFiles" :disabled="savingSubmission">按新信息重新命名</el-checkbox>
        </div>
        <ul class="fs-edit-files">
          <li v-for="item in filePreview" :key="item.id" :class="{ 'is-changed': item.changed }">
            <FileBadge :name="item.next" :size="28" />
            <div>
              <b>{{ item.next }}</b>
              <small v-if="item.changed">原来是 <s>{{ item.current }}</s></small>
            </div>
          </li>
        </ul>
      </section>

      <p class="fs-edit-note">修改会直接覆盖提交者填的内容，提交者那边不会收到通知。</p>
      <button type="submit" hidden />
    </form>

    <template #footer>
      <el-button :disabled="savingSubmission" @click="submissionEditVisible = false">取消</el-button>
      <el-button type="primary" :loading="savingSubmission" :disabled="!dirty" @click="save">保存修改</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import type { FilestoreSurveyAnswer } from "@/api/filestore";
import { formatDateTime, previewStoredFileName } from "../shared";
import { useInjectedFilestoreWorkspace } from "../workspace";
import FileBadge from "./FileBadge.vue";

const { detail, submissionEditVisible, editingSubmission: submission, savingSubmission, saveSubmissionEdit } = useInjectedFilestoreWorkspace();

const data = reactive<Record<string, string>>({});
const answers = reactive<Record<string, FilestoreSurveyAnswer>>({});
const renameFiles = ref(true);
const surveyFields = computed(() => detail.value?.surveyFields || []);

function reset() {
  const current = submission.value;
  for (const key of Object.keys(data)) delete data[key];
  for (const key of Object.keys(answers)) delete answers[key];
  renameFiles.value = true;
  if (!current || !detail.value) return;
  for (const field of detail.value.fields) data[field.key] = current.data[field.key] || "";
  for (const field of surveyFields.value) {
    const value = current.answers?.[field.id];
    answers[field.id] = field.type === "multiple"
      ? (Array.isArray(value) ? [...value] : value ? [String(value)] : [])
      : (Array.isArray(value) ? value.join("、") : String(value ?? ""));
  }
}

function sameAnswer(left: FilestoreSurveyAnswer | undefined, right: FilestoreSurveyAnswer | undefined) {
  const normalize = (value: FilestoreSurveyAnswer | undefined) => (Array.isArray(value) ? value.join("\u0000") : String(value ?? "").trim());
  return normalize(left) === normalize(right);
}

function fieldChanged(key: string) {
  return (data[key] ?? "").trim() !== (submission.value?.data[key] || "");
}

const changedData = computed(() => {
  const result: Record<string, string> = {};
  for (const field of detail.value?.fields || []) {
    if (fieldChanged(field.key)) result[field.key] = (data[field.key] ?? "").trim();
  }
  return result;
});

const changedAnswers = computed(() => {
  const result: Record<string, FilestoreSurveyAnswer> = {};
  for (const field of surveyFields.value) {
    const value = answers[field.id];
    if (!sameAnswer(value, submission.value?.answers?.[field.id])) {
      result[field.id] = Array.isArray(value) ? [...value] : String(value ?? "").trim();
    }
  }
  return result;
});

const dirty = computed(() => Object.keys(changedData.value).length > 0 || Object.keys(changedAnswers.value).length > 0);

// 与服务端一样：问卷答案也能出现在命名模板里，同名时以身份字段为准。
const filePreview = computed(() => {
  const current = submission.value;
  const task = detail.value;
  if (!current || !task) return [];
  const merged: Record<string, string> = {};
  for (const [key, value] of Object.entries({ ...(current.answers || {}), ...answers })) {
    merged[key] = Array.isArray(value) ? value.filter(Boolean).join("、") : String(value ?? "");
  }
  const namingData = { ...merged, ...current.data, ...Object.fromEntries(Object.entries(data).map(([key, value]) => [key, value.trim()])) };
  return current.files.map((file, index) => {
    const next = renameFiles.value
      ? previewStoredFileName(task.renameTemplate, namingData, file.originalName, index + 1, current.files.length)
      : file.storedName;
    return { id: file.id, current: file.storedName, next, changed: next !== file.storedName };
  });
});

async function save() {
  if (!dirty.value || savingSubmission.value) return;
  await saveSubmissionEdit({
    data: Object.keys(changedData.value).length ? changedData.value : undefined,
    answers: Object.keys(changedAnswers.value).length ? changedAnswers.value : undefined,
    renameFiles: renameFiles.value,
  });
}
</script>

<style scoped>
.fs-edit-head { display: flex; flex-direction: column; gap: 2px; }
.fs-edit-head b { font-size: var(--cpu-fs-l); font-weight: 700; }
.fs-edit-head span { color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); }

.fs-edit { display: flex; flex-direction: column; gap: 14px; }
.fs-edit-group { display: flex; flex-direction: column; gap: 10px; }
.fs-edit-group h3 { margin: 0; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-xs); font-weight: 600; }
.fs-edit-row { display: grid; grid-template-columns: 96px minmax(0, 1fr); align-items: center; gap: 4px 12px; }
.fs-edit-row > span { color: var(--cpu-text); font-size: var(--cpu-fs-s); overflow-wrap: anywhere; }
.fs-edit-row > span em { margin-left: 2px; color: var(--cpu-danger); font-style: normal; }
.fs-edit-row > small { grid-column: 2; color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); }
.fs-edit-row :deep(.el-select),
.fs-edit-row :deep(.el-date-editor) { width: 100%; }
.fs-edit-row :deep(.is-changed .el-input__wrapper) { box-shadow: 0 0 0 1px var(--cpu-primary) inset; }

.fs-edit-files-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.fs-edit-files-head :deep(.el-checkbox) { height: auto; }
.fs-edit-files { display: flex; flex-direction: column; margin: 0; padding: 8px 10px; border-radius: var(--cpu-radius-m); background: var(--cpu-surface-soft); list-style: none; }
.fs-edit-files li { display: flex; align-items: center; gap: 10px; padding: 5px 0; }
.fs-edit-files li + li { border-top: 1px solid var(--cpu-border-soft); }
.fs-edit-files li > div { display: flex; min-width: 0; flex-direction: column; gap: 1px; }
.fs-edit-files b { overflow: hidden; font-size: var(--cpu-fs-s); font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
.fs-edit-files li.is-changed b { color: var(--cpu-primary); }
.fs-edit-files small { overflow: hidden; color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); text-overflow: ellipsis; white-space: nowrap; }
.fs-edit-note { margin: 0; color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); }

@media (max-width: 520px) {
  .fs-edit-row { grid-template-columns: minmax(0, 1fr); }
  .fs-edit-row > small { grid-column: 1; }
}
</style>
