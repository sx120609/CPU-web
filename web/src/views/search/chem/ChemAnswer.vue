<script setup lang="ts">
// 一条机理：在浏览器里推箭头、核对、画图。算不动的设备退回文字步骤。
import { shallowRef, ref, watch } from "vue";
import type { OrganicChemContext, OrganicMechanism } from "@/api/search";
import type { MechanismResult } from "./engine/types";
import { runMechanism } from "./engine/client";
import { chem } from "./formula";
import ChemPlayer from "./ChemPlayer.vue";

const props = defineProps<{ mechanism: OrganicMechanism }>();
const emit = defineEmits<{ context: [context: OrganicChemContext, label: string]; ready: [] }>();
const result = shallowRef<MechanismResult | null>(null);
const failed = ref(false);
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
  <ChemPlayer v-if="result" :result="result" :input="mechanism" @context="(context, label) => emit('context', context, label)" />
  <ol v-else-if="failed" class="chem-plain">
    <li v-for="(step, index) in mechanism.steps" :key="index"><b>{{ chem(step.title) }}</b><span v-if="step.why">{{ chem(step.why) }}</span></li>
  </ol>
  <div v-else class="chem-loading" role="status">正在画机理…</div>
</template>

<style scoped>
.chem-plain { margin: 0; padding-left: 1.3em; display: flex; flex-direction: column; gap: 10px; font-size: 14px; line-height: 1.6; }
.chem-plain b { display: block; font-weight: 600; }
.chem-plain span { color: var(--cpu-text-secondary); }
.chem-loading { display: grid; place-items: center; aspect-ratio: 2.2; border-radius: 22px; color: var(--cpu-text-muted); background: var(--cpu-card); box-shadow: 0 0 0 .5px var(--cpu-border); font-size: 13px; }
</style>
