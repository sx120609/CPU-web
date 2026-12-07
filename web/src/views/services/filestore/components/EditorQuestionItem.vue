<template>
  <div class="fs-item" :class="{ 'is-active': active }">
    <button v-if="!active" data-cpu-button="surface" type="button" class="fs-item-view" @click="emit('activate')">
      <span class="fs-item-label">{{ index + 1 }}. {{ field.label || "还没写问题" }}<em v-if="field.required">*</em><code v-if="advanced" class="fs-item-key">{{ "{" + field.id + "}" }}</code></span>
      <span v-if="field.description" class="fs-item-desc">{{ field.description }}</span>
      <span v-if="field.type === 'single' || field.type === 'multiple'" class="fs-item-options">
        <span v-for="option in field.options || []" :key="option" class="fs-item-option">
          <i :class="field.type === 'single' ? 'is-radio' : 'is-check'" aria-hidden="true" />{{ option }}
        </span>
      </span>
      <span v-else-if="field.type === 'rating'" class="fs-item-rating">
        <i v-for="score in ratingScores" :key="score">{{ score }}</i>
      </span>
      <span v-else class="fs-item-mock" :class="{ 'is-tall': field.type === 'textarea' }">{{ mockText }}</span>
      <span v-for="line in branchSummary" :key="line" class="fs-item-branch">{{ line }}</span>
      <span class="fs-item-edit" aria-hidden="true"><el-icon><EditPen /></el-icon></span>
    </button>

    <div v-else class="fs-item-panel">
      <label class="fs-item-field">
        <span>问题</span>
        <el-input ref="labelInput" v-model="field.label" maxlength="80" placeholder="例如：是否需要纸质版？" />
      </label>

      <div class="fs-item-field">
        <span>怎么回答</span>
        <div class="fs-item-types" role="radiogroup" aria-label="回答方式">
          <button
            v-for="type in surveyTypeOptions"
            :key="type.value"
            data-cpu-button="option"
            type="button"
            role="radio"
            :aria-checked="field.type === type.value"
            :class="{ active: field.type === type.value }"
            @click="setType(type.value)"
          >{{ type.label }}</button>
        </div>
      </div>

      <div v-if="field.type === 'single' || field.type === 'multiple'" class="fs-item-field">
        <span>选项</span>
        <div class="fs-item-option-list">
          <div v-for="(option, optionIndex) in field.options || []" :key="optionIndex" class="fs-item-option-row">
            <i :class="field.type === 'single' ? 'is-radio' : 'is-check'" aria-hidden="true" />
            <el-input
              :ref="(el) => setOptionRef(el, optionIndex)"
              :model-value="option"
              maxlength="40"
              :placeholder="`选项 ${optionIndex + 1}`"
              @update:model-value="setOption(optionIndex, $event)"
              @keydown.enter.prevent="addOption(optionIndex + 1)"
              @paste="pasteOptions(optionIndex, $event)"
            />
            <el-button text :icon="Close" :disabled="(field.options || []).length <= 2" :aria-label="`删除选项 ${optionIndex + 1}`" @click="removeOption(optionIndex)" />
          </div>
          <el-button text type="primary" :icon="Plus" class="fs-item-add-option" @click="addOption((field.options || []).length)">添加选项</el-button>
        </div>
      </div>

      <div v-if="advanced && field.type === 'single' && (field.options || []).some((option) => option.trim())" class="fs-item-field">
        <span>跳题：选了某个选项之后</span>
        <div class="fs-item-branch-list">
          <div v-for="option in (field.options || []).filter((item) => item.trim())" :key="option" class="fs-item-branch-row">
            <span class="fs-item-branch-option"><i class="is-radio" aria-hidden="true" />{{ option }}</span>
            <el-select
              :model-value="branchValue(option)"
              :teleported="teleported"
              size="small"
              :aria-label="`选「${option}」之后`"
              @update:model-value="setBranch(option, String($event))"
            >
              <el-option value="next" label="继续下一题" />
              <el-option v-for="target in laterQuestions" :key="target.id" :value="`jump:${target.id}`" :label="`跳到第 ${target.number} 题：${target.label}`" />
              <el-option value="end" label="结束问题（直接上传文件）" />
            </el-select>
          </div>
        </div>
      </div>

      <div v-if="field.type === 'number' || field.type === 'rating'" class="fs-item-field">
        <span>{{ field.type === "rating" ? "分数范围" : "允许的范围（选填）" }}</span>
        <div class="fs-item-inline">
          <el-input-number v-model="field.min" :min="field.type === 'rating' ? 0 : undefined" :max="field.type === 'rating' ? 9 : undefined" controls-position="right" placeholder="不限" />
          <span class="fs-item-unit">到</span>
          <el-input-number v-model="field.max" :min="field.type === 'rating' ? 1 : undefined" :max="field.type === 'rating' ? 10 : undefined" controls-position="right" placeholder="不限" />
        </div>
      </div>

      <label class="fs-item-field">
        <span>补充说明（选填）</span>
        <el-input v-model="field.description" maxlength="200" placeholder="显示在问题下方的小字" />
      </label>

      <div v-if="advanced" class="fs-item-grid">
        <label class="fs-item-field">
          <span>题目 ID（导出、命名规则里用）</span>
          <el-input v-model="idDraft" class="fs-mono" @blur="commitId" @keydown.enter.prevent="commitId" />
        </label>
        <label v-if="field.type === 'text' || field.type === 'textarea' || field.type === 'number'" class="fs-item-field">
          <span>输入框里的提示</span>
          <el-input v-model="field.placeholder" maxlength="60" />
        </label>
        <label v-if="field.type === 'text' || field.type === 'textarea'" class="fs-item-field">
          <span>最多字数</span>
          <el-input-number v-model="field.maxLength" :min="1" :max="2000" controls-position="right" />
        </label>
        <label v-if="field.type === 'number'" class="fs-item-field">
          <span>步进</span>
          <el-input-number v-model="field.step" :min="0.01" :step="0.01" controls-position="right" />
        </label>
      </div>

      <footer class="fs-item-foot">
        <el-switch v-model="field.required" active-text="必答" />
        <span class="fs-item-spacer" />
        <el-button text :icon="Top" :disabled="index === 0" aria-label="上移" title="上移" @click="emit('move', -1)" />
        <el-button text :icon="Bottom" :disabled="index >= questions.length - 1" aria-label="下移" title="下移" @click="emit('move', 1)" />
        <el-button text :icon="CopyDocument" @click="emit('duplicate')">复制</el-button>
        <el-button text type="danger" :icon="Delete" @click="emit('remove')">删除</el-button>
        <el-button type="primary" plain @click="emit('done')">完成</el-button>
      </footer>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch, type ComponentPublicInstance } from "vue";
import { ElMessage } from "element-plus";
import { Bottom, Close, CopyDocument, Delete, EditPen, Plus, Top } from "@element-plus/icons-vue";
import type { FilestoreSurveyField } from "@/api/filestore";
import type { QuestionnaireFieldType } from "@/api/tools";
import { surveyTypeOptions } from "../editorModel";
import { normalizeSurveyFieldId } from "../shared";

const props = defineProps<{
  field: FilestoreSurveyField;
  index: number;
  active: boolean;
  advanced: boolean;
  usedIds: string[];
  questions: Array<{ id: string; label: string }>;
  teleported?: boolean;
}>();
const emit = defineEmits<{
  activate: [];
  done: [];
  remove: [];
  duplicate: [];
  "change-type": [type: QuestionnaireFieldType];
  "rename-id": [from: string, to: string];
  move: [delta: number];
}>();

const labelInput = ref<{ focus: () => void } | null>(null);
const optionRefs: Array<{ focus: () => void } | null> = [];
const idDraft = ref(props.field.id);

const ratingScores = computed(() => {
  const min = Math.max(0, Math.round(Number(props.field.min ?? 1)));
  const max = Math.min(10, Math.max(min, Math.round(Number(props.field.max ?? 5))));
  return Array.from({ length: max - min + 1 }, (_, offset) => min + offset);
});
const mockText = computed(() => {
  if (props.field.placeholder) return props.field.placeholder;
  if (props.field.type === "date") return "选择日期";
  if (props.field.type === "number") return "填数字";
  return "填写回答";
});

const laterQuestions = computed(() => props.questions
  .map((question, offset) => ({ id: question.id, label: question.label || "未命名", number: offset + 1 }))
  .slice(props.index + 1));
// 跳题规则在提交页和服务端都生效，所以不论是否高级模式都在预览里写出来。
const branchSummary = computed(() => {
  if (props.field.type !== "single" || !props.field.branching) return [];
  return Object.entries(props.field.branching).flatMap(([option, rule]) => {
    if (rule.action === "end") return [`选「${option}」→ 结束问题`];
    const target = props.questions.findIndex((question) => question.id === rule.targetId);
    return target > props.index ? [`选「${option}」→ 跳到第 ${target + 1} 题`] : [];
  });
});

function branchValue(option: string) {
  const rule = props.field.branching?.[option];
  if (!rule) return "next";
  return rule.action === "end" ? "end" : `jump:${rule.targetId}`;
}

function setBranch(option: string, value: string) {
  const branching = { ...(props.field.branching || {}) };
  if (!value || value === "next") delete branching[option];
  else if (value === "end") branching[option] = { action: "end" };
  else branching[option] = { action: "jump", targetId: value.slice("jump:".length) };
  props.field.branching = Object.keys(branching).length ? branching : undefined;
}

watch(() => props.active, async (active) => {
  if (!active) return;
  idDraft.value = props.field.id;
  if (!props.field.label) {
    await nextTick();
    labelInput.value?.focus();
  }
}, { immediate: true });

watch(() => props.field.id, (id) => {
  idDraft.value = id;
});

function setOptionRef(el: Element | ComponentPublicInstance | null, index: number) {
  optionRefs[index] = el as unknown as { focus: () => void } | null;
}

function setType(type: QuestionnaireFieldType) {
  if (props.field.type === type) return;
  emit("change-type", type);
}

function setOption(index: number, value: string) {
  const options = [...(props.field.options || [])];
  const previous = options[index];
  options[index] = value;
  props.field.options = options;
  // 跳题规则按选项文字记，改了选项文字要跟着搬过去。
  const others = options.filter((_, position) => position !== index);
  if (previous !== undefined && props.field.branching?.[previous] && !others.includes(previous)) {
    const branching = { ...props.field.branching };
    branching[value] = branching[previous];
    delete branching[previous];
    props.field.branching = branching;
  }
}

async function addOption(at: number) {
  const options = [...(props.field.options || [])];
  if (options.length >= 20) {
    ElMessage.info("最多 20 个选项");
    return;
  }
  options.splice(at, 0, "");
  props.field.options = options;
  await nextTick();
  optionRefs[at]?.focus();
}

function removeOption(index: number) {
  const options = [...(props.field.options || [])];
  const [removed] = options.splice(index, 1);
  props.field.options = options;
  if (removed !== undefined && !options.includes(removed) && props.field.branching?.[removed]) {
    const branching = { ...props.field.branching };
    delete branching[removed];
    props.field.branching = Object.keys(branching).length ? branching : undefined;
  }
}

// 一次粘贴多行时拆成多个选项，方便从别处复制一整列。
function pasteOptions(index: number, event: ClipboardEvent) {
  const text = event.clipboardData?.getData("text") || "";
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2) return;
  event.preventDefault();
  const options = [...(props.field.options || [])];
  const replaceCurrent = !options[index]?.trim();
  options.splice(index, replaceCurrent ? 1 : 0, ...lines);
  props.field.options = options.slice(0, 20);
}

function commitId() {
  const next = normalizeSurveyFieldId(idDraft.value);
  const previous = props.field.id;
  if (!next || next === previous) {
    idDraft.value = previous;
    return;
  }
  if (props.usedIds.includes(next)) {
    ElMessage.warning(`「${next}」已经被别的问题用了`);
    idDraft.value = previous;
    return;
  }
  props.field.id = next;
  emit("rename-id", previous, next);
}
</script>

<style scoped lang="scss">
@use "./editorItem" as *;
</style>
