<template>
  <div class="fs-item" :class="{ 'is-active': active }">
    <button v-if="!active" data-cpu-button="surface" type="button" class="fs-item-view" @click="emit('activate')">
      <span class="fs-item-label">{{ field.label || "未命名" }}<em v-if="field.required">*</em><code v-if="advanced" class="fs-item-key">{{ "{" + field.key + "}" }}</code></span>
      <span class="fs-item-mock">{{ field.placeholder || `请输入${field.label || ""}` }}</span>
      <span v-if="hint" class="fs-item-hint">{{ hint }}</span>
      <code v-if="advanced && field.pattern" class="fs-item-rule-code">{{ field.pattern }}</code>
      <span class="fs-item-edit" aria-hidden="true"><el-icon><EditPen /></el-icon></span>
    </button>

    <div v-else class="fs-item-panel">
      <div class="fs-item-grid">
        <label class="fs-item-field">
          <span>名称</span>
          <el-input ref="labelInput" v-model="field.label" maxlength="20" placeholder="例如 宿舍号" />
        </label>
        <label class="fs-item-field">
          <span>要求怎么填</span>
          <div class="fs-item-inline">
            <el-select :model-value="kind" :teleported="teleported" @update:model-value="setKind">
              <el-option v-for="option in fieldFormatOptions" :key="option.value" :value="option.value" :label="option.label" />
            </el-select>
            <el-input-number
              v-if="kind === 'digits_n'"
              :model-value="digits"
              :min="1"
              :max="40"
              controls-position="right"
              class="fs-item-digits"
              @update:model-value="setDigits"
            />
            <span v-if="kind === 'digits_n'" class="fs-item-unit">位</span>
          </div>
        </label>
      </div>

      <div v-if="kind === 'custom'" class="fs-item-rule">
        <p v-if="field.pattern && !advanced" class="fs-item-rule-set">
          <el-icon aria-hidden="true"><CircleCheckFilled /></el-icon>
          {{ ruleDescription || describeCustomPattern(field.pattern) }}{{ field.placeholder ? `，例如 ${exampleFromPlaceholder}` : "" }}
        </p>
        <div class="fs-item-inline">
          <el-input
            v-model="ruleText"
            :placeholder="field.pattern ? '想改规则？用一句话重新描述' : '用一句话描述，例如：以 2024 开头的 10 位数字'"
            @keydown.enter.prevent="generateRule"
          />
          <el-button :icon="MagicStick" :loading="generating" :disabled="!ruleText.trim()" @click="generateRule">生成规则</el-button>
        </div>
      </div>

      <label v-if="advanced" class="fs-item-field">
        <span>正则表达式（留空表示不检查）</span>
        <el-input v-model="field.pattern" class="fs-mono" placeholder="例如 ^\d{10}$" @input="forcedCustom = false" />
        <small v-if="patternError" class="fs-item-error">{{ patternError }}</small>
      </label>

      <label class="fs-item-field">
        <span>输入框里的提示</span>
        <el-input v-model="field.placeholder" maxlength="60" :placeholder="`请输入${field.label || ''}`" />
      </label>

      <label v-if="advanced" class="fs-item-field">
        <span>内部名称（命名规则、导出表格里用）</span>
        <el-input v-model="keyDraft" class="fs-mono" @blur="commitKey" @keydown.enter.prevent="commitKey" />
      </label>

      <footer class="fs-item-foot">
        <el-switch v-model="field.required" active-text="必填" />
        <span class="fs-item-spacer" />
        <el-button text :icon="Top" :disabled="!canMoveUp" aria-label="上移" title="上移" @click="emit('move', -1)" />
        <el-button text :icon="Bottom" :disabled="!canMoveDown" aria-label="下移" title="下移" @click="emit('move', 1)" />
        <el-button text type="danger" :icon="Delete" :disabled="!canDelete" @click="emit('remove')">删除</el-button>
        <el-button type="primary" plain @click="emit('done')">完成</el-button>
      </footer>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { Bottom, CircleCheckFilled, Delete, EditPen, MagicStick, Top } from "@element-plus/icons-vue";
import { filestoreApi, type FilestoreField } from "@/api/filestore";
import { describeCustomPattern, detectFieldFormat, fieldFormatHint, fieldFormatOptions, fieldFormatPattern, type FieldFormatKind } from "../editorModel";
import { normalizeFieldKey, requestErrorMessage } from "../shared";

const props = defineProps<{
  field: FilestoreField;
  active: boolean;
  advanced: boolean;
  canDelete: boolean;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  usedKeys: string[];
  teleported?: boolean;
}>();
const emit = defineEmits<{ activate: []; done: []; remove: []; move: [delta: number]; "rename-key": [from: string, to: string] }>();

const forcedCustom = ref(false);
const ruleText = ref("");
const ruleDescription = ref("");
const generating = ref(false);
const keyDraft = ref(props.field.key);
const labelInput = ref<{ focus: () => void } | null>(null);

const detected = computed(() => detectFieldFormat(props.field.pattern));
const kind = computed<FieldFormatKind>(() => (forcedCustom.value ? "custom" : detected.value.kind));
const digits = computed(() => detected.value.digits);
const hint = computed(() => (kind.value === "custom" ? describeCustomPattern(props.field.pattern) : fieldFormatHint(kind.value, digits.value)));
const exampleFromPlaceholder = computed(() => /例如\s*(.+)$/.exec(props.field.placeholder)?.[1] || props.field.placeholder);
const patternError = computed(() => {
  if (!props.field.pattern) return "";
  try {
    new RegExp(props.field.pattern);
    return "";
  } catch {
    return "这个正则表达式写得不对";
  }
});

watch(() => props.active, async (active) => {
  if (!active) return;
  keyDraft.value = props.field.key;
  if (!props.field.label) {
    await nextTick();
    labelInput.value?.focus();
  }
}, { immediate: true });

watch(() => props.field.key, (key) => {
  keyDraft.value = key;
});

function setKind(value: FieldFormatKind) {
  if (value === "custom") {
    forcedCustom.value = true;
    return;
  }
  forcedCustom.value = false;
  props.field.pattern = fieldFormatPattern(value, digits.value);
}

function setDigits(value: number | undefined) {
  props.field.pattern = fieldFormatPattern("digits_n", Number(value) || 1);
}

async function generateRule() {
  const prompt = ruleText.value.trim();
  if (!prompt || generating.value) return;
  generating.value = true;
  try {
    const result = await filestoreApi.generateRegex(`${props.field.label ? `字段「${props.field.label}」：` : ""}${prompt}`);
    if (!result.regex) throw new Error("没有生成出规则，换个说法试试");
    new RegExp(result.regex);
    props.field.pattern = result.regex;
    if (result.placeholder) props.field.placeholder = `例如 ${result.placeholder}`;
    ruleDescription.value = result.description || prompt;
    ruleText.value = "";
  } catch (error) {
    ElMessage.error(requestErrorMessage(error, "规则生成失败"));
  } finally {
    generating.value = false;
  }
}

function commitKey() {
  const next = normalizeFieldKey(keyDraft.value);
  const previous = props.field.key;
  if (!next || next === previous) {
    keyDraft.value = previous;
    return;
  }
  if (props.usedKeys.includes(next)) {
    ElMessage.warning(`「${next}」已经被别的字段用了`);
    keyDraft.value = previous;
    return;
  }
  props.field.key = next;
  props.field.id = next;
  emit("rename-key", previous, next);
}
</script>

<style scoped lang="scss">
@use "./editorItem" as *;
</style>
