<script setup lang="ts">
// 一条机理：在浏览器里推箭头、核对、画图。算不动的设备退回文字步骤。
import { computed, shallowRef, ref, watch } from "vue";
import type { OrganicChemContext, OrganicMechanism } from "@/api/search";
import type { MechanismResult } from "./engine/types";
import { runMechanism } from "./engine/client";
import { chem } from "./formula";
import ChemPlayer from "./ChemPlayer.vue";
import ChemScheme from "./ChemScheme.vue";
import { mechanismScheme } from "./engine/scheme";

const props = defineProps<{ mechanism: OrganicMechanism }>();
const emit = defineEmits<{ context: [context: OrganicChemContext, label: string]; ready: [] }>();
const result = shallowRef<MechanismResult | null>(null);
const failed = ref(false);
/** 先看整条路线，想一步步看再切到动画。 */
const view = ref<"scheme" | "player">("scheme");
const hasScheme = computed(() => Boolean(result.value && mechanismScheme(result.value, props.mechanism)));
watch(() => props.mechanism, async (mechanism) => {
  failed.value = false;
  try {
    const next = await runMechanism(mechanism);
    if (props.mechanism === mechanism) result.value = next;
  } catch {
    failed.value = true;
  }
  emit("ready");
}, { immediate: true });
</script>

<template>
  <div v-if="result" class="chem-answer">
    <div v-if="hasScheme" class="chem-views" role="group" aria-label="机理展示方式">
      <button type="button" :aria-pressed="view === 'scheme'" @click="view = 'scheme'">完整机理图</button>
      <button type="button" :aria-pressed="view === 'player'" @click="view = 'player'">逐步动画</button>
    </div>
    <figure v-if="hasScheme && view === 'scheme'" class="chem-scheme-card">
      <figcaption>{{ chem(result.title) }}<small v-if="result.subtitle">{{ chem(result.subtitle) }}</small></figcaption>
      <ChemScheme :result="result" :input="mechanism" />
    </figure>
    <ChemPlayer v-else :result="result" :input="mechanism" @context="(context, label) => emit('context', context, label)" />
  </div>
  <ol v-else-if="failed" class="chem-plain">
    <li v-for="(step, index) in mechanism.steps" :key="index"><b>{{ chem(step.title) }}</b><span v-if="step.why">{{ chem(step.why) }}</span></li>
  </ol>
  <div v-else class="chem-loading" role="status">正在画机理…</div>
</template>

<style scoped>
.chem-answer { display: flex; flex-direction: column; gap: 10px; }
.chem-views { align-self: flex-start; display: inline-flex; padding: 2px; border-radius: 9px; background: var(--sj-fill, rgba(118, 118, 128, .12)); }
.chem-views button { padding: 4px 14px; border: 0; border-radius: 7px; background: none; color: var(--cpu-text); font: inherit; font-size: 13px; cursor: pointer; transition: background-color .2s, box-shadow .2s; }
.chem-views button[aria-pressed="true"] { background: var(--cpu-card); box-shadow: 0 3px 8px rgba(0, 0, 0, .12), 0 3px 1px rgba(0, 0, 0, .04); font-weight: 600; }
.chem-scheme-card { margin: 0; padding: 18px 22px 20px; border-radius: 22px; background: var(--cpu-card); box-shadow: 0 0 0 .5px var(--cpu-border); }
.chem-scheme-card figcaption { margin-bottom: 8px; font-family: var(--cpu-font-sans); font-size: 15px; font-weight: 600; color: var(--cpu-text); }
.chem-scheme-card figcaption small { margin-left: 10px; font-size: 13px; font-weight: 400; color: var(--cpu-text-muted); }
.chem-plain { margin: 0; padding-left: 1.3em; display: flex; flex-direction: column; gap: 10px; font-size: 14px; line-height: 1.6; }
.chem-plain b { display: block; font-weight: 600; }
.chem-plain span { color: var(--cpu-text-secondary); }
.chem-loading { display: grid; place-items: center; aspect-ratio: 2.2; border-radius: 22px; color: var(--cpu-text-muted); background: var(--cpu-card); box-shadow: 0 0 0 .5px var(--cpu-border); font-size: 13px; }
</style>
