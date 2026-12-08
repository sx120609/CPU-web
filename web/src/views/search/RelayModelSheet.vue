<template>
  <div :class="floating ? 'at at-model-host' : 'at-model-inline'">
    <div class="at-sheet-scrim" @click.self="emit('close')">
      <section class="at-sheet is-models" :class="{ 'is-compact': hideList }" role="dialog" aria-label="选模型">
        <header>
          <h3>选模型</h3>
          <button type="button" class="at-icon-btn" aria-label="关闭" @click="emit('close')"><SjIcon name="x" /></button>
        </header>
        <slot name="top"></slot>
        <template v-if="!hideList">
          <label class="at-models-search"><SjIcon name="search" /><input v-model="ctl.query.value" type="search" placeholder="搜索模型" aria-label="搜索模型" /></label>
          <p v-if="ctl.priceLegend.value && ctl.groups.value.length" class="at-models-cap"><span>模型</span><span>{{ ctl.priceLegend.value }}</span></p>
          <div ref="listRef" class="at-models" role="menu">
            <template v-for="group in ctl.groups.value" :key="group.name">
              <p v-if="group.name" class="at-models-group">{{ group.name }}</p>
              <button v-for="id in group.models" :key="id" type="button" class="at-models-row" role="menuitemradio" :aria-checked="id === selected" :title="id" @click="emit('pick', id)">
                <b>{{ id }}</b>
                <small v-if="ctl.priceOf(id)">{{ ctl.priceOf(id) }}</small>
                <i><SjIcon v-if="id === selected" name="check" /></i>
              </button>
            </template>
            <p v-if="!ctl.groups.value.length" class="at-models-note">{{ ctl.loading.value ? "正在读取…" : ctl.message.value || "没有找到" }}</p>
          </div>
          <div v-if="showEffort && selected && ctl.models.value.includes(selected)" class="at-effort" aria-live="polite">
            <p><b>推理强度</b><span>{{ ctl.effortNote.value }}</span></p>
            <div v-if="ctl.effortLevels.value.length" class="at-seg" role="radiogroup" aria-label="推理强度">
              <button type="button" role="radio" :aria-checked="!ctl.effort.value" :class="{ 'is-on': !ctl.effort.value }" :disabled="ctl.effortSaving.value" @click="ctl.pickEffort('')">{{ ctl.autoLabel.value }}</button>
              <button v-for="level in ctl.effortLevels.value" :key="level" type="button" role="radio" :aria-checked="ctl.effort.value === level" :class="{ 'is-on': ctl.effort.value === level }" :disabled="ctl.effortSaving.value" @click="ctl.pickEffort(level)">{{ AGENT_TASK_EFFORT_LABELS[level] }}</button>
            </div>
            <p v-else class="at-effort-empty">{{ ctl.effortDetecting.value.includes(selected) ? "正在检测这个模型认哪几档…" : "这个模型不能调推理强度，用它自己的默认。" }}</p>
            <p v-if="ctl.effortProblems.value[selected]" class="at-effort-problem">{{ ctl.effortProblems.value[selected] }}</p>
          </div>
        </template>
        <footer class="at-models-foot">
          <template v-if="!hideList">
            <p v-if="ctl.message.value && ctl.groups.value.length" class="is-warn">{{ ctl.message.value }}</p>
            <p v-else-if="ctl.priceNote.value"><b>{{ ctl.priceNote.value.head }}</b>{{ ctl.priceNote.value.rest }}</p>
          </template>
          <div class="at-models-actions">
            <button v-if="!hideList" type="button" class="at-link-btn" :disabled="ctl.loading.value" title="重新读取模型列表，并重新检测当前模型的推理强度" @click="ctl.refresh()"><SjIcon name="repeat" />{{ ctl.loading.value ? "正在读取…" : "重新读取模型列表" }}</button>
            <span class="at-gap"></span>
            <button type="button" class="at-btn" @click="emit('close')">完成</button>
          </div>
        </footer>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { AGENT_TASK_EFFORT_LABELS } from "@/api/agentTask";
import type { RelayModels } from "./useRelayModels";
import SjIcon from "./SjIcon.vue";

/**
 * 选模型面板：任务、拾小间和对话共用。选了模型面板不关，下面的推理强度马上换成这个模型的档位；
 * 点“完成”、X、遮罩或按 Esc 才关。floating：盖在整页上（对话）；否则盖在所在面板里（任务）。
 */
const props = defineProps<{
  ctl: RelayModels;
  selected: string;
  showEffort: boolean;
  floating?: boolean;
  /** 不列模型（对话选了站内模型时），只留顶上的说明和“完成”。 */
  hideList?: boolean;
}>();

const emit = defineEmits<{
  (event: "pick", id: string): void;
  (event: "close"): void;
}>();

const listRef = ref<HTMLElement | null>(null);

/** 打开模型列表时把当前选的那个滚到看得见的地方，连同它那一组的组名。 */
function revealSelected() {
  const list = listRef.value;
  const row = list?.querySelector<HTMLElement>('[aria-checked="true"]');
  if (!list || !row) return;
  // 列表是定位容器，offsetTop 就是在列表里的位置
  const top = row.offsetTop;
  if (top + row.offsetHeight <= list.clientHeight) return;
  let header: Element | null = row.previousElementSibling;
  while (header && !header.classList.contains("at-models-group")) header = header.previousElementSibling;
  const headerTop = header instanceof HTMLElement ? header.offsetTop : top;
  list.scrollTop = top - headerTop + row.offsetHeight <= list.clientHeight ? headerTop : top - (list.clientHeight - row.offsetHeight) / 2;
}

function closeOnEscape(event: KeyboardEvent) {
  if (event.key !== "Escape") return;
  emit("close");
  event.stopPropagation();
}

// 列表是打开面板后才读回来的：读回来时把选中的那个滚出来
watch(() => props.ctl.loading.value, (loading, was) => {
  if (was && !loading) void nextTick(revealSelected);
});
watch(() => props.hideList, (hidden) => {
  if (!hidden) void nextTick(revealSelected);
});

onMounted(() => {
  props.ctl.query.value = "";
  if (!props.ctl.models.value.length && !props.hideList) void props.ctl.load();
  void nextTick(revealSelected);
  document.addEventListener("keydown", closeOnEscape);
});

onBeforeUnmount(() => {
  document.removeEventListener("keydown", closeOnEscape);
});
</script>

<style scoped src="./agentTask.css"></style>
<style scoped>
.at-model-inline { display: contents; }
.at-model-host { position: fixed; z-index: 2100; inset: 0; display: block; pointer-events: none; }
.at-model-host .at-sheet-scrim { position: fixed; pointer-events: auto; }
/* 用站内模型时只剩两个选项，面板按内容收紧 */
.at-sheet.is-models.is-compact { height: auto; min-height: 0; }

@media (max-width: 640px) {
  .at-model-host .at-sheet-scrim { align-items: end; padding: 0; }
  .at-model-host .at-sheet { width: 100%; max-height: 92%; border-radius: 18px 18px 0 0; }
}
</style>
