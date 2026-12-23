<template>
  <div class="fs-nb">
    <div class="fs-nb-result">
      <span>{{ resultLabel }}</span>
      <b>{{ preview }}</b>
    </div>

    <template v-if="parsed && (advanced || !manual)">
      <div class="fs-nb-parts" :aria-label="`${resultLabel}的组成部分`">
        <span v-if="!parsed.parts.length" class="fs-nb-empty">从下面选择要放进名字里的内容</span>
        <template v-for="(part, index) in parsed.parts" :key="index">
          <i v-if="index > 0" class="fs-nb-sep" aria-hidden="true">{{ sepLabel }}</i>
          <span
            class="fs-nb-part"
            :class="{ 'is-text': part.kind === 'text', 'is-unknown': isUnknown(part), 'is-dragging': dragIndex === index }"
            :title="isUnknown(part) ? '这个字段已经不存在，文件名里这一段会是空的' : undefined"
            draggable="true"
            @dragstart="dragIndex = index"
            @dragend="dragIndex = null"
            @dragover.prevent
            @drop.prevent="dropOn(index)"
          >
            <button
              v-if="index > 0"
              data-cpu-button="surface"
              type="button"
              class="fs-nb-move"
              :aria-label="`把「${partLabel(part)}」往前移`"
              @click="move(index, index - 1)"
            >‹</button>
            <span>{{ partLabel(part) }}</span>
            <button data-cpu-button="surface" type="button" class="fs-nb-remove" :aria-label="`去掉「${partLabel(part)}」`" @click="remove(index)">×</button>
          </span>
        </template>
      </div>

      <div class="fs-nb-add">
        <button
          v-for="token in addableTokens"
          :key="token.key"
          data-cpu-button="surface"
          type="button"
          @click="addToken(token.key)"
        >+ {{ token.label }}</button>
        <span class="fs-nb-text-add">
          <input
            v-model="textDraft"
            type="text"
            maxlength="40"
            placeholder="自定义文字"
            aria-label="自定义文字"
            @keydown.enter.prevent="addText"
          >
          <button data-cpu-button="surface" type="button" :disabled="!cleanedText" @click="addText">添加</button>
        </span>
      </div>

      <div class="fs-nb-foot">
        <span>用</span>
        <el-radio-group :model-value="parsed.sep" size="small" @update:model-value="setSep(String($event))">
          <el-radio-button v-for="item in namingSeparators" :key="item.value" :value="item.value">{{ item.label }}</el-radio-button>
        </el-radio-group>
        <span>连接</span>
      </div>
    </template>

    <p v-else-if="advanced" class="fs-nb-legacy">这条规则拆不成几段，点选方式暂时用不了，在下面直接改。</p>

    <template v-else>
      <p class="fs-nb-legacy">这个任务用的是旧版命名写法，点选方式改不了。打开右上角“高级”可以直接编辑。</p>
      <div class="fs-nb-foot">
        <span class="fs-nb-spacer" />
        <button data-cpu-button="surface" type="button" class="fs-nb-link" @click="resetToBuilder">改用点选方式重新设置</button>
      </div>
    </template>

    <div v-if="advanced" class="fs-nb-advanced">
      <label>
        <span>规则原文</span>
        <el-input v-model="raw" class="fs-nb-raw" :placeholder="defaultTemplate" />
      </label>
      <p class="fs-nb-help">
        <code v-for="token in tokens" :key="token.key">{{ "{" + token.key + "}" }} {{ token.label }}</code>
        <br>加 <code>|last:2</code> 只取最后 2 位，如 <code>{{ "{" + (tokens[0]?.key || "name") + "|last:2}" }}</code>；<code>|first:3</code> 取前 3 位。
      </p>
    </div>

    <p v-if="unknownKeys.length" class="fs-nb-warn">
      「{{ unknownKeys.join("」「") }}」不是当前的字段或问题，文件名里这一段会是空的。
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  buildNamingTemplate,
  cleanNamingText,
  namingSeparators,
  namingTokenKeys,
  parseNamingTemplate,
  type NamingPart,
} from "../editorModel";

export type NamingToken = { key: string; label: string };

const props = defineProps<{
  modelValue: string;
  tokens: NamingToken[];
  preview: string;
  resultLabel: string;
  defaultTemplate: string;
  advanced?: boolean;
}>();
const emit = defineEmits<{ "update:modelValue": [value: string] }>();

const manual = ref(false);
const textDraft = ref("");
const dragIndex = ref<number | null>(null);

const parsed = computed(() => parseNamingTemplate(props.modelValue));
const raw = computed({
  get: () => props.modelValue,
  set: (value: string) => emit("update:modelValue", value),
});
const tokenMap = computed(() => new Map(props.tokens.map((token) => [token.key, token.label])));
const sepLabel = computed(() => (parsed.value?.sep === " " ? "␣" : parsed.value?.sep || "-"));
const usedKeys = computed(() => new Set((parsed.value?.parts || []).flatMap((part) => (part.kind === "token" ? [part.key] : []))));
const addableTokens = computed(() => props.tokens.filter((token) => !usedKeys.value.has(token.key)));
const cleanedText = computed(() => cleanNamingText(textDraft.value, parsed.value?.sep || "-"));
const unknownKeys = computed(() => Array.from(new Set(namingTokenKeys(props.modelValue).filter((key) => !tokenMap.value.has(key)))));

// 拆不开的规则直接进入手动编辑，免得用户看到一个空的拼装器。
watch(parsed, (value) => {
  if (!value) manual.value = true;
}, { immediate: true });

function isUnknown(part: NamingPart) {
  return part.kind === "token" && !tokenMap.value.has(part.key);
}

function partLabel(part: NamingPart) {
  if (part.kind === "text") return `“${part.value}”`;
  const label = tokenMap.value.get(part.key) || part.key;
  if (part.op && part.count) return `${label}（${part.op === "last" ? "后" : "前"} ${part.count} 位）`;
  return label;
}

function commit(parts: NamingPart[], sep = parsed.value?.sep || "-") {
  emit("update:modelValue", buildNamingTemplate(parts, sep));
}

function addToken(key: string) {
  commit([...(parsed.value?.parts || []), { kind: "token", key }]);
}

function addText() {
  const value = cleanedText.value;
  if (!value) return;
  commit([...(parsed.value?.parts || []), { kind: "text", value }]);
  textDraft.value = "";
}

function remove(index: number) {
  const parts = [...(parsed.value?.parts || [])];
  parts.splice(index, 1);
  commit(parts);
}

function move(from: number, to: number) {
  const parts = [...(parsed.value?.parts || [])];
  if (to < 0 || to >= parts.length) return;
  const [item] = parts.splice(from, 1);
  parts.splice(to, 0, item);
  commit(parts);
}

function dropOn(index: number) {
  if (dragIndex.value === null || dragIndex.value === index) return;
  move(dragIndex.value, index);
  dragIndex.value = null;
}

function resetToBuilder() {
  emit("update:modelValue", props.defaultTemplate);
  manual.value = false;
}

function setSep(sep: string) {
  const parts = (parsed.value?.parts || []).map((part) => (part.kind === "text" ? { ...part, value: cleanNamingText(part.value, sep) } : part))
    .filter((part) => part.kind === "token" || part.value);
  commit(parts, sep);
}
</script>

<style scoped lang="scss">
.fs-nb { display: flex; flex-direction: column; gap: 10px; }

.fs-nb-result {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  padding: 10px 12px;
  border-radius: var(--cpu-radius-m);
  background: var(--cpu-primary-soft);
}
.fs-nb-result span { color: var(--cpu-text-secondary); font-size: var(--cpu-fs-xs); }
.fs-nb-result b { color: var(--cpu-primary); font-family: var(--cpu-font-mono); font-size: var(--cpu-fs-m); font-weight: 600; overflow-wrap: anywhere; }

.fs-nb-parts {
  display: flex;
  min-height: 42px;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border: 1px solid var(--cpu-border);
  border-radius: var(--cpu-radius-m);
  background: var(--cpu-card);
}
.fs-nb-empty { color: var(--cpu-text-muted); font-size: var(--cpu-fs-s); }
.fs-nb-sep { color: var(--cpu-text-muted); font-family: var(--cpu-font-mono); font-style: normal; }
.fs-nb-part {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 28px;
  padding: 0 2px 0 10px;
  border-radius: var(--cpu-radius-pill);
  background: var(--cpu-primary);
  color: var(--cpu-on-primary);
  font-size: var(--cpu-fs-s);
  cursor: grab;
  user-select: none;
}
// 悬停只改颜色和透明度，不改尺寸：拼块一变宽就会换行，指针下的元素跑开，悬停反复进出。
.fs-nb-part:has(.fs-nb-move) { padding-left: 2px; }
.fs-nb-part button.fs-nb-move { opacity: 0.35; }
.fs-nb-part:hover button.fs-nb-move { opacity: 0.75; }
.fs-nb-part button.fs-nb-move:hover { opacity: 1; }
@media (hover: none) {
  .fs-nb-part button.fs-nb-move { opacity: 0.75; }
}
.fs-nb-part.is-text { background: var(--cpu-surface-soft); color: var(--cpu-text); box-shadow: inset 0 0 0 1px var(--cpu-border); }
.fs-nb-part.is-unknown { background: var(--cpu-danger-soft, #fdecec); color: var(--cpu-danger); box-shadow: inset 0 0 0 1px var(--cpu-danger); }
.fs-nb-part.is-dragging { opacity: 0.5; }
.fs-nb-part button {
  display: grid;
  width: 22px;
  height: 22px;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 15px;
  line-height: 1;
  opacity: 0.75;
  cursor: pointer;
}
.fs-nb-part button:hover { background: rgb(255 255 255 / 0.22); opacity: 1; }
.fs-nb-part.is-text button:hover,
.fs-nb-part.is-unknown button:hover { background: rgb(0 0 0 / 0.08); }

.fs-nb-add { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.fs-nb-add > button,
.fs-nb-text-add button {
  height: 28px;
  padding: 0 10px;
  border: 1px dashed var(--cpu-border);
  border-radius: var(--cpu-radius-pill);
  background: transparent;
  color: var(--cpu-text);
  font: inherit;
  font-size: var(--cpu-fs-s);
  cursor: pointer;
}
.fs-nb-add > button:hover,
.fs-nb-text-add button:not(:disabled):hover { border-color: var(--cpu-primary); color: var(--cpu-primary); }
.fs-nb-text-add { display: inline-flex; align-items: center; gap: 4px; }
.fs-nb-text-add input {
  width: 108px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--cpu-border);
  border-radius: var(--cpu-radius-pill);
  background: var(--cpu-card);
  color: var(--cpu-text);
  font: inherit;
  font-size: var(--cpu-fs-s);
  outline: none;
}
.fs-nb-text-add input:focus { border-color: var(--cpu-primary); }
.fs-nb-text-add button:disabled { opacity: 0.45; cursor: not-allowed; }

.fs-nb-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-s); }
.fs-nb-spacer { flex: 1; }
.fs-nb-link { padding: 0; border: 0; background: none; color: var(--cpu-primary); font: inherit; font-size: var(--cpu-fs-s); cursor: pointer; }
.fs-nb-link:disabled { color: var(--cpu-text-muted); cursor: not-allowed; }
.fs-nb-raw :deep(input) { font-family: var(--cpu-font-mono); }
.fs-nb-help { margin: 0; color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); line-height: 2; }
.fs-nb-help code { margin-right: 6px; padding: 1px 5px; border-radius: var(--cpu-radius-s); background: var(--cpu-surface-soft); color: var(--cpu-text-secondary); font-family: var(--cpu-font-mono); }
.fs-nb-advanced { display: flex; flex-direction: column; gap: 6px; padding-top: 10px; border-top: 1px dashed var(--cpu-border); }
.fs-nb-advanced label { display: flex; flex-direction: column; gap: 6px; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-s); }
.fs-nb-legacy { margin: 0; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-s); }
.fs-nb-warn { margin: 0; color: var(--cpu-danger); font-size: var(--cpu-fs-xs); }
</style>
