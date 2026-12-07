<script setup lang="ts">
// 完整机理图：一张路线图看完整条机理。试剂用蓝色画在反应箭头上方，弯箭头画在每个中间体上。
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import type { MechanismInput, MechanismResult } from "./engine/types";
import { bondPrims, context, curvePath, headPoints, labelPrims } from "./engine/draw";
import { reactionArrowPath } from "./engine/mechanism-figure-layout";
import { mechanismScheme } from "./engine/scheme";
import { chem } from "./formula";

const props = defineProps<{ result: MechanismResult; input: MechanismInput }>();
// 按卡片宽度换行：一个键长约 24 像素，窄屏每行少放几步，字不会缩得太小
const root = ref<SVGSVGElement>();
const width = ref(760);
const scheme = computed(() => mechanismScheme(props.result, props.input, Math.max(12, Math.min(24, width.value / 24))));
let observer: ResizeObserver | null = null;
onMounted(() => {
  const box = root.value?.parentElement;
  if (!box) return;
  width.value = box.clientWidth || width.value;
  observer = new ResizeObserver(([entry]) => { if (entry.contentRect.width) width.value = entry.contentRect.width; });
  observer.observe(box);
});
onBeforeUnmount(() => observer?.disconnect());
const cells = computed(() => (scheme.value?.cells ?? []).map((cell) => {
  const c = context(cell.scene);
  const aux = (ref: string) => ref.split("-").some((id) => cell.reagents.has(+id));
  return { cell, prims: [...bondPrims(c), ...labelPrims(c)].map((p) => ({ p, aux: aux(p.ref) })) };
}));
defineExpose({ ready: computed(() => Boolean(scheme.value)) });
</script>

<template>
  <svg v-if="scheme" ref="root" class="chem-scheme" :viewBox="`${scheme.x} ${scheme.y} ${scheme.w} ${scheme.h}`" role="img" :aria-label="`完整机理图：${result.title}`">
    <g v-for="({ cell, prims }, k) in cells" :key="k">
      <template v-for="({ p, aux }, i) in prims" :key="i">
        <line v-if="p.k === 'line'" class="bond" :class="{ aux }" :x1="p.x1" :y1="p.y1" :x2="p.x2" :y2="p.y2" />
        <polygon v-else-if="p.k === 'poly'" class="wedge" :class="{ aux }" :points="p.pts" />
        <circle v-else-if="p.k === 'dot'" class="rdot" :class="{ aux }" :cx="p.x" :cy="p.y" r=".045" />
        <text v-else :class="[p.cls, { aux }]" :x="p.x" :y="p.y" :font-size="p.size">{{ p.s }}</text>
      </template>
      <template v-for="(curve, j) in cell.curves" :key="'c' + j">
        <circle v-for="(d, n) in curve.dots" :key="n" class="pair" :cx="d.x" :cy="d.y" r=".035" />
        <path class="flow" :d="curvePath(curve)" />
        <polyline class="flow head" :points="headPoints(curve)" />
      </template>
      <template v-if="cell.arrow">
        <path class="arrow" :d="reactionArrowPath(cell.arrow)" />
        <text v-if="cell.conditions" class="cond" :x="(cell.arrow.x1 + cell.arrow.x2) / 2" :y="cell.arrow.y + 0.5" font-size=".3" text-anchor="middle">{{ chem(cell.conditions) }}</text>
      </template>
    </g>
  </svg>
</template>

<style scoped>
.chem-scheme { display: block; width: 100%; height: auto; max-height: 70vh; }
.bond { stroke: var(--cpu-text); stroke-width: .05; stroke-linecap: round; }
.wedge, .rdot, .pair { fill: var(--cpu-text); }
text { font-family: Arial, Helvetica, sans-serif; fill: var(--cpu-text); letter-spacing: 0; }
/* 加进来的试剂 */
.bond.aux { stroke: var(--sj-aux, #3a6fd8); }
.wedge.aux, .rdot.aux, text.aux { fill: var(--sj-aux, #3a6fd8); }
.flow { fill: none; stroke: var(--sj-flow); stroke-width: .045; stroke-linecap: round; stroke-linejoin: round; }
.flow.head { stroke-width: .05; }
.arrow { fill: none; stroke: var(--cpu-text); stroke-width: .045; stroke-linecap: round; stroke-linejoin: round; }
.cond { fill: var(--cpu-text-muted); font-family: var(--cpu-font-sans); }
</style>
