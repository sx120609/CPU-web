<script setup lang="ts">
// 画一帧：反应前后两个场景按 morph 插值；弯箭头按 grow 逐支画出来。
import { computed, ref, watch } from "vue";
import type { Curve, Scene, Site } from "./engine/types";
import { bkey } from "./engine/types";
import { bondPrims, bounds, context, curveAt, curvePath, headPoints, labelPrims, type Prim } from "./engine/draw";
import { reactionArrowPath, type ReactionArrow } from "./engine/mechanism-figure-layout";

const props = defineProps<{ before: Scene; after?: Scene | null; curves: Curve[]; reactionArrow?: ReactionArrow; morph?: number; grow?: number[]; active?: number | null; intro?: { ids: Set<number>; t: number; prev?: Scene | null } | null; halo?: number[]; bad?: number[]; selected?: number | null; pickable?: boolean; picked?: Site | null; hint?: number[]; frame?: { w: number; h: number } }>();
const emit = defineEmits<{ atom: [id: number]; bond: [a: number, b: number] }>();

const m = computed(() => { const t = props.morph ?? 0; return t * t * (3 - 2 * t); });
const iu = computed(() => { const t = props.intro?.t ?? 1; return t * t * (3 - 2 * t); });
// 换步时上一步留下来的原子从原位置滑到新位置
const lerped = (s: Scene): Scene => {
  if (props.intro?.prev && props.intro.t < 1 && !m.value) {
    const u = iu.value;
    const P = new Map(props.intro.prev.atoms.map((a) => [a.id, a]));
    return { bonds: s.bonds, atoms: s.atoms.map((a) => { const p = P.get(a.id); return p ? { ...a, x: p.x + (a.x - p.x) * u, y: p.y + (a.y - p.y) * u } : a; }) };
  }
  if (!props.after || !m.value) return s;
  const A = new Map(props.before.atoms.map((a) => [a.id, a])), B = new Map(props.after.atoms.map((a) => [a.id, a]));
  return { bonds: s.bonds, atoms: s.atoms.map((a) => { const p = A.get(a.id) ?? a, q = B.get(a.id) ?? a; return { ...a, x: p.x + (q.x - p.x) * m.value, y: p.y + (q.y - p.y) * m.value }; }) };
};
const prims = computed(() => {
  const a = context(lerped(props.before));
  const pa = [...bondPrims(a), ...labelPrims(a)];
  if (!props.after || !m.value) {
    const out = pa.map((p) => ({ p, o: 1 }));
    // 上一步离开的分子淡出
    if (props.intro?.prev && props.intro.t < 1) {
      const keep = new Set(props.before.atoms.map((x) => x.id));
      const leaving = new Set(props.intro.prev.atoms.filter((x) => !keep.has(x.id)).map((x) => x.id));
      if (leaving.size) {
        const pc = context(props.intro.prev);
        for (const p of [...bondPrims(pc), ...labelPrims(pc)]) if (p.ref.split("-").some((x) => leaving.has(+x))) out.push({ p, o: 1 - iu.value });
      }
    }
    return out;
  }
  const b = context(lerped(props.after));
  const pb = [...bondPrims(b), ...labelPrims(b)];
  const group = (l: Prim[]) => { const g = new Map<string, Prim[]>(); for (const p of l) { const k = (p.k === "text" ? "t" : p.k === "dot" ? "d" : "b") + p.ref; g.set(k, [...(g.get(k) ?? []), p]); } return g; };
  const sig = (l?: Prim[]) => (l ?? []).map((p) => (p.k === "text" ? p.s + p.cls : p.k)).join("|");
  const ga = group(pa), gb = group(pb); const out: { p: Prim; o: number }[] = [];
  for (const [k, l] of ga) { const same = sig(l) === sig(gb.get(k)); for (const p of l) out.push({ p, o: same ? 1 : 1 - m.value }); }
  for (const [k, l] of gb) if (sig(l) !== sig(ga.get(k))) for (const p of l) out.push({ p, o: m.value });
  return out;
});
const fade = (ref: string) => { const i = props.intro; if (!i || i.t >= 1) return 1; return ref.split("-").some((x) => i.ids.has(+x)) ? iu.value : 1; };
// 分子很小时不要放得太大，保持键长和线宽比例接近教材
const target = computed(() => {
  const b = bounds(props.after ? [props.before, props.after] : [props.before], props.curves, 0.4);
  const w = Math.max(b.w, props.frame?.w ?? 6.8), h = Math.max(b.h, props.frame?.h ?? 3.8);
  return { x: b.x - (w - b.w) / 2, y: b.y - (h - b.h) / 2, w, h };
});
const vb = ref(target.value);
let raf = 0;
watch(target, (n, o) => {
  cancelAnimationFrame(raf);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !o) { vb.value = n; return; }
  const s = { ...vb.value }; const t0 = performance.now();
  const tick = (t: number) => { const k = Math.min(1, (t - t0) / 420), e = k * (2 - k); vb.value = { x: s.x + (n.x - s.x) * e, y: s.y + (n.y - s.y) * e, w: s.w + (n.w - s.w) * e, h: s.h + (n.h - s.h) * e }; if (k < 1) raf = requestAnimationFrame(tick); };
  raf = requestAnimationFrame(tick);
});
const visible = computed(() => props.before.atoms.filter((a) => !a.hidden));
const at = computed(() => new Map(lerped(props.before).atoms.map((a) => [a.id, a])));
const pickedRing = computed(() => (props.picked && props.picked.kind !== "bond" ? at.value.get(props.picked.atom) : null));
const pickedBond = computed(() => { const p = props.picked; if (p?.kind !== "bond") return null; return { a: at.value.get(p.a)!, b: at.value.get(p.b)! }; });
const partial = (c: Curve, t: number) => { if (t >= 1) return curvePath(c); let d = `M${c.p0.x},${c.p0.y}`; const n = Math.max(1, Math.round(t * 24)); for (let i = 1; i <= n; i++) { const q = curveAt(c, (t * i) / n); d += ` L${q.x.toFixed(3)},${q.y.toFixed(3)}`; } return d; };
</script>

<template>
  <svg class="chem-canvas" :viewBox="`${vb.x} ${vb.y} ${vb.w} ${vb.h}`" preserveAspectRatio="xMidYMid meet" role="img" aria-label="反应机理图">
    <path v-if="reactionArrow" class="reaction-arrow" :d="reactionArrowPath(reactionArrow)" fill="none" stroke="currentColor" stroke-width=".05" stroke-linecap="round" stroke-linejoin="round" />
    <circle v-for="id in halo?.filter((x) => at.has(x))" :key="'h' + id" class="halo" :cx="at.get(id)?.x" :cy="at.get(id)?.y" r=".36" />
    <circle v-for="id in bad?.filter((x) => at.has(x))" :key="'x' + id" class="halo bad" :cx="at.get(id)?.x" :cy="at.get(id)?.y" r=".36" />
    <circle v-for="id in hint" :key="'t' + id" class="halo hint" :cx="at.get(id)?.x" :cy="at.get(id)?.y" r=".36" />
    <line v-if="pickedBond" class="pickb" :x1="pickedBond.a.x" :y1="pickedBond.a.y" :x2="pickedBond.b.x" :y2="pickedBond.b.y" />
    <template v-for="({ p, o }, i) in prims" :key="i">
      <line v-if="p.k === 'line'" class="bond" :x1="p.x1" :y1="p.y1" :x2="p.x2" :y2="p.y2" :opacity="o * fade(p.ref)" />
      <polygon v-else-if="p.k === 'poly'" class="wedge" :points="p.pts" :opacity="o * fade(p.ref)" />
      <circle v-else-if="p.k === 'dot'" class="rdot" :cx="p.x" :cy="p.y" r=".045" :opacity="o * fade(p.ref)" />
      <text v-else :class="p.cls" :x="p.x" :y="p.y" :font-size="p.size" :opacity="o * fade(p.ref)">{{ p.s }}</text>
    </template>
    <g v-if="m < 0.6" :opacity="m ? 1 - m / 0.6 : 1">
      <g v-for="(c, i) in curves" :key="'c' + i" v-show="(grow?.[i] ?? 1) > 0">
        <circle v-for="(d, j) in c.dots" :key="j" class="dot" :cx="d.x" :cy="d.y" r=".038" />
        <path class="flow" :class="{ dim: active != null && active !== i }" :d="partial(c, grow?.[i] ?? 1)" />
        <polyline v-if="(grow?.[i] ?? 1) > 0.97" class="flow" :class="{ dim: active != null && active !== i }" :points="headPoints(c)" />
      </g>
    </g>
    <circle v-if="pickedRing" class="pick" :cx="pickedRing.x" :cy="pickedRing.y" r=".36" />
    <circle v-if="selected != null && at.get(selected)" class="pick" :cx="at.get(selected)!.x" :cy="at.get(selected)!.y" r=".36" />
    <template v-if="m === 0">
      <template v-if="pickable"><line v-for="b in before.bonds" :key="bkey(b.a, b.b)" class="bhit" :x1="at.get(b.a)!.x" :y1="at.get(b.a)!.y" :x2="at.get(b.b)!.x" :y2="at.get(b.b)!.y" @click="emit('bond', b.a, b.b)" /></template>
      <circle v-for="a in visible" :key="'p' + a.id" class="hit" :cx="a.x" :cy="a.y" r=".31" @click="emit('atom', a.id)" />
    </template>
  </svg>
</template>

<style scoped>
.chem-canvas { width: 100%; display: block; aspect-ratio: clamp(1.18, var(--ratio, 1.6), 2.3); max-height: 54vh; touch-action: pan-y pinch-zoom; }
.bond { stroke: var(--cpu-text); stroke-width: .05; stroke-linecap: round; }
.wedge, .rdot { fill: var(--cpu-text); }
text { font-family: Arial, Helvetica, sans-serif; fill: var(--cpu-text); letter-spacing: 0; }
.flow { fill: none; stroke: var(--sj-flow); stroke-width: .045; stroke-linecap: round; stroke-linejoin: round; transition: opacity .2s; }
.flow.dim { opacity: .16; }
.dot { fill: var(--sj-flow); }
.halo { fill: var(--cpu-primary); opacity: .14; }
.halo.bad { fill: var(--cpu-danger); opacity: .16; }
.halo.hint { fill: #f5a623; opacity: .32; }
.hit { fill: transparent; cursor: pointer; }
.bhit { stroke: transparent; stroke-width: .42; cursor: pointer; }
.pick { fill: none; stroke: var(--cpu-primary); stroke-width: .045; }
.pickb { stroke: var(--cpu-primary); stroke-width: .2; opacity: .26; stroke-linecap: round; }
</style>
