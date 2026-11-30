<script setup lang="ts">
import { ref, shallowRef, watch } from "vue";
import { depict } from "./engine/client";
import { bondPrims, bounds, context, labelPrims, type Prim } from "./engine/draw";
import type { Scene } from "./engine/types";
const props = defineProps<{ smi: string }>();
const prims = shallowRef<Prim[]>([]), vb = ref({ x: 0, y: 0, w: 1, h: 1 }), state = ref<"load" | "ok" | "bad">("load"), name = ref("");
watch(() => props.smi, async (s) => {
  state.value = "load";
  try { const r = await depict(s); const c = context(r.scene as Scene); prims.value = [...bondPrims(c), ...labelPrims(c)]; vb.value = bounds([r.scene], [], 0.2); name.value = r.formula; state.value = "ok"; } catch { state.value = "bad"; }
}, { immediate: true });
</script>
<template>
  <svg v-if="state === 'ok'" class="chem-mol" :viewBox="`${vb.x} ${vb.y} ${vb.w} ${vb.h}`" :width="Math.round(vb.w * 26)" :height="Math.round(vb.h * 26)" role="img" :aria-label="name">
    <template v-for="(p, i) in prims" :key="i">
      <line v-if="p.k === 'line'" class="bond" :x1="p.x1" :y1="p.y1" :x2="p.x2" :y2="p.y2" />
      <polygon v-else-if="p.k === 'poly'" class="wedge" :points="p.pts" />
      <circle v-else-if="p.k === 'dot'" class="rdot" :cx="p.x" :cy="p.y" r=".05" />
      <text v-else :x="p.x" :y="p.y" :font-size="p.size">{{ p.s }}</text>
    </template>
  </svg>
  <code v-else-if="state === 'bad'" class="chem-mol-code">{{ smi }}</code>
</template>

<style scoped>
.chem-mol { display: inline-block; vertical-align: middle; margin: 2px 4px; max-width: 100%; height: auto; }
.bond { stroke: var(--cpu-text); stroke-width: .058; stroke-linecap: round; }
.wedge, .rdot { fill: var(--cpu-text); }
text { font-family: Arial, Helvetica, sans-serif; fill: var(--cpu-text); letter-spacing: 0; }
.chem-mol-code { font-size: 12px; overflow-wrap: anywhere; }
</style>
