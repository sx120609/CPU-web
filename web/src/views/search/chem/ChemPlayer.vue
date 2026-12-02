<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { MechanismInput, MechanismResult } from "./engine/types";
import { siteAtoms } from "./engine/types";
import type { OrganicChemContext } from "@/api/search";
import { ElMessage } from "element-plus";
import { hasNativeImageSaveBridge } from "@/utils/nativeBridge";
import { openImageGallery } from "@/utils/imageViewer";
import { bounds } from "./engine/draw";
import { mechanismDisplay } from "./engine/mechanism-display";
import { mechanismFigureStep } from "./engine/mechanism-figure-layout";
import { FIGURE_FONT, mechanismFigure } from "./engine/figure";
import { chem } from "./formula";
import Canvas from "./ChemCanvas.vue";
import Icon from "../SjIcon.vue";

const props = defineProps<{ result: MechanismResult; input: MechanismInput }>();
// 点了某支箭头或某个原子：接下来的提问就是问它。
const emit = defineEmits<{ context: [context: OrganicChemContext, label: string] }>();
const i = ref(0), t = ref(0), playing = ref(false), active = ref<number | null>(null), atom = ref<number | null>(null), lecture = ref(false), menu = ref(false);
const track = ref<HTMLElement>(), menuEl = ref<HTMLElement>();
const steps = computed(() => props.result.steps);
const step = computed(() => steps.value[i.value]);
// 一帧画成教材里的一步：反应物、反应箭头、产物；旁观的分子不画
const drawingSteps = computed(() => {
  const roles = mechanismDisplay(props.input, props.result);
  return steps.value.map((s, k) => mechanismFigureStep(s, roles[k]));
});
const drawingStep = computed(() => drawingSteps.value[i.value]);
// 一步的时间轴（秒）：引入 0.5，每支箭头 0.9，停 0.5，变形 1.1，停 0.6
const morphOf = (k: number) => 0.5 + steps.value[k].arrows.length * 0.9 + 0.5;
const morphAt = computed(() => morphOf(i.value));
const dur = computed(() => morphAt.value + 1.7);
const rest = computed(() => morphAt.value - 0.05);
const grow = computed(() => step.value.arrows.map((_, k) => Math.max(0, Math.min(1, (t.value - 0.5 - k * 0.9) / 0.75))));
const morph = computed(() => Math.max(0, Math.min(1, (t.value - morphAt.value) / 1.1)));
const intro = computed(() => {
  if (!i.value || t.value > 0.5) return null;
  const prev = drawingSteps.value[i.value - 1]?.after, b = drawingStep.value?.before;
  if (!prev || !b) return null;
  const seen = new Set(prev.atoms.map((a) => a.id));
  return { ids: new Set(b.atoms.filter((a) => !seen.has(a.id)).map((a) => a.id)), t: t.value / 0.5, prev };
});
// 整条机理用同一个画框：换步时键长不变，也不留大片空白
const frame = computed(() => {
  let w = 6.4, h = 3.2;
  for (const s of drawingSteps.value) if (s) { const b = bounds([s.before, s.after], s.curves, 0.4); w = Math.max(w, b.w); h = Math.max(h, b.h); }
  return { w, h };
});
const wrong = (k: number) => !steps.value[k].ok || steps.value[k].findings.some((f) => f.level === "error");
const bad = computed(() => [...new Set([...step.value.findings, ...props.result.findings].filter((f) => f.level === "error").flatMap((f) => f.atoms))]);
const tag = computed(() => (props.result.verdict === "reject" ? { c: "bad", t: "未通过" } : props.result.verdict === "doubt" ? { c: "warn", t: "存疑" } : null));
const failed = computed(() => step.value.checks.filter((c) => !c.ok));
const notes = computed(() => [...step.value.findings, ...(i.value === steps.value.length - 1 ? props.result.findings : [])]);
let raf = 0, last = 0;
function tick(now: number) {
  if (!playing.value) return;
  t.value += Math.min(0.1, (now - last) / 1000); last = now;
  if (t.value >= dur.value) {
    if (i.value < steps.value.length - 1) { i.value++; t.value = 0; active.value = null; atom.value = null; }
    else { t.value = dur.value; playing.value = false; return; }
  }
  raf = requestAnimationFrame(tick);
}
function stop() { playing.value = false; cancelAnimationFrame(raf); }
function play() {
  if (playing.value) { stop(); return; }
  active.value = null; atom.value = null;
  if (t.value >= dur.value - 0.01) { if (i.value === steps.value.length - 1) i.value = 0; t.value = 0; }
  else if (Math.abs(t.value - rest.value) < 0.02) t.value = 0;
  playing.value = true; last = performance.now(); raf = requestAnimationFrame(tick);
}
function go(k: number) { stop(); i.value = Math.max(0, Math.min(steps.value.length - 1, k)); t.value = rest.value; active.value = null; atom.value = null; }
watch(() => props.result, () => go(props.result.verdict === "reject" ? Math.max(0, steps.value.findIndex((_, k) => wrong(k))) : 0), { immediate: true });
// 进度条：每步一段，点或拖到哪就到哪
function seek(e: PointerEvent) {
  const r = track.value!.getBoundingClientRect(), n = steps.value.length;
  const x = Math.max(0, Math.min(0.9999, (e.clientX - r.left) / r.width)) * n, k = Math.floor(x);
  stop(); if (k !== i.value) { active.value = null; atom.value = null; }
  i.value = k; t.value = (x - k) * (morphOf(k) + 1.7);
}
function grab(e: PointerEvent) { track.value!.setPointerCapture(e.pointerId); seek(e); }
function drag(e: PointerEvent) { if (track.value!.hasPointerCapture(e.pointerId)) seek(e); }
const pct = (k: number) => (k < i.value ? 100 : k > i.value ? 0 : Math.min(100, (t.value / dur.value) * 100));
function keys(e: KeyboardEvent) {
  if (!lecture.value) return;
  if (e.key === "Escape") lecture.value = false;
  else if (e.key === "ArrowRight" || e.key === "PageDown") go(i.value + 1);
  else if (e.key === "ArrowLeft" || e.key === "PageUp") go(i.value - 1);
  else if (e.key === " ") play(); else return;
  e.preventDefault();
}
function trackKeys(e: KeyboardEvent) { if (lecture.value) return; if (e.key === "ArrowRight") go(i.value + 1); else if (e.key === "ArrowLeft") go(i.value - 1); else if (e.key === " ") play(); else return; e.preventDefault(); }
const away = (e: Event) => { if (menu.value && !menuEl.value?.contains(e.target as Node)) menu.value = false; };
onMounted(() => { addEventListener("keydown", keys); addEventListener("pointerdown", away); });
onBeforeUnmount(() => { stop(); removeEventListener("keydown", keys); removeEventListener("pointerdown", away); });
function pick(k: number) { stop(); t.value = rest.value; atom.value = null; active.value = active.value === k ? null : k; tell(); }
function pickAtom(id: number) { stop(); if (morph.value) t.value = rest.value; active.value = null; atom.value = atom.value === id ? null : id; tell(); }
// 左右滑动换步
let sx = 0, sy = 0;
const down = (e: TouchEvent) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; };
const up = (e: TouchEvent) => { const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2) go(i.value + (dx < 0 ? 1 : -1)); };

const halo = computed(() => { if (active.value == null) return []; const a = step.value.arrows[active.value]; return [...new Set([...siteAtoms(a.from), a.focus])]; });
const CN: Record<string, string> = { H: "氢", B: "硼", C: "碳", N: "氮", O: "氧", S: "硫", P: "磷", F: "氟", Cl: "氯", Br: "溴", I: "碘" };
const info = computed(() => {
  const id = atom.value; if (id == null || !step.value.before || !step.value.after) return null;
  const b = step.value.before.atoms.find((a) => a.id === id), a = step.value.after.atoms.find((x) => x.id === id);
  if (!b || !a) return null;
  const ch = (c: number) => (c > 0 ? "带正电" : c < 0 ? "带负电" : "中性");
  return { name: `${CN[b.el] ?? b.el}原子`, role: step.value.roles[id] ?? "这一步没有参与", change: b.charge !== a.charge ? `${ch(b.charge)} → ${ch(a.charge)}` : ch(b.charge), lp: b.lp !== a.lp ? `孤对电子 ${b.lp} → ${a.lp}` : b.lp ? `孤对电子 ${b.lp} 对` : "没有孤对电子" };
});
const ctx = (): OrganicChemContext => { const s = props.input.steps[i.value]; return { title: props.result.title.slice(0, 60), step: i.value, stepTitle: step.value.title.slice(0, 60), reactants: s?.reactants, products: s?.products, arrow: active.value != null ? step.value.arrows[active.value]?.text.slice(0, 120) : undefined, atom: info.value ? `${info.value.name}（${info.value.role}）` : undefined }; };
const about = computed(() => `第 ${i.value + 1} 步${active.value != null ? ` · ${step.value.arrows[active.value].text}` : info.value ? ` · ${info.value.name}` : ""}`);
function tell() { if (active.value != null || info.value) emit("context", ctx(), about.value); }
// 导出
async function png(): Promise<Blob> {
  const { svg, texts, w, h, unit } = mechanismFigure(props.result); const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await Promise.all([img.decode(), ...[400, 500, 700].map((x) => document.fonts.load(`${x} 16px 'HarmonyOS Sans SC'`, texts.map((t) => t.s).join("")).catch(() => []))]);
  // 按 3 倍出图；太大的按手机画布的上限缩
  const k = Math.min(3, 4096 / w, 4096 / h, Math.sqrt(16_000_000 / (w * h)));
  const c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext("2d")!; g.drawImage(img, 0, 0, c.width, c.height);
  const u = unit * k; g.textBaseline = "alphabetic";
  for (const t of texts) { g.font = `${t.weight} ${t.size * u}px ${FIGURE_FONT}`; g.fillStyle = t.color; g.textAlign = t.anchor === "middle" ? "center" : t.anchor; g.fillText(t.s, t.x * u, t.y * u); }
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("导出失败"))), "image/png"));
}
function save(b: Blob, ext: string) { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `${props.result.title}.${ext}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
async function exportAs(kind: "png" | "copy") {
  menu.value = false;
  try {
    if (kind === "copy") { await navigator.clipboard.write([new ClipboardItem({ "image/png": png() })]); ElMessage.success("图片已复制"); return; }
    const blob = await png();
    // 客户端里不能直接下载，交给看图组件保存
    if (hasNativeImageSaveBridge()) openImageGallery([{ src: await dataUrl(blob), title: props.result.title, fileName: `${props.result.title}.png` }]);
    else save(blob, "png");
  } catch { ElMessage.warning(kind === "copy" ? "这里不能复制图片，改用“存为图片”" : "导出失败"); }
}
const dataUrl = (blob: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
</script>
<template>
  <Teleport to="body" :disabled="!lecture">
    <div :class="lecture ? 'chem-lecture sj-theme' : 'chem-player-box'" :role="lecture ? 'dialog' : undefined" :aria-label="lecture ? result.title : undefined">
      <div class="chem-player">
        <div class="chem-stage">
          <div class="chem-stage-top"><b>{{ chem(step.title) }}</b><span v-if="tag" class="chem-tag" :class="tag.c">{{ tag.t }}</span><button type="button" class="chem-icon-btn" :aria-label="lecture ? '退出全屏' : '全屏'" :title="lecture ? '退出' : '全屏'" @click="lecture = !lecture"><Icon :name="lecture ? 'x' : 'full'" /></button></div>
          <div class="chem-view" :style="{ '--ratio': (frame.w / frame.h).toFixed(3) }" @touchstart.passive="down" @touchend.passive="up">
            <Canvas v-if="drawingStep" :before="drawingStep.before" :after="drawingStep.after" :reaction-arrow="drawingStep.arrow" :frame="frame" :curves="drawingStep.curves" :grow="drawingStep.curveIndices.map((k) => grow[k])" :morph="morph" :active="active === null ? null : drawingStep.curveIndices.indexOf(active)" :intro="intro" :halo="halo" :bad="result.verdict === 'reject' ? bad : []" :selected="atom" @atom="pickAtom" />
            <div v-else class="chem-canvas chem-canvas-empty">画不出这一步</div>
          </div>
          <div class="chem-ctl">
            <button type="button" class="chem-play" :aria-label="playing ? '暂停' : '播放'" :disabled="!drawingStep" @click="play"><Icon :name="playing ? 'pause' : 'play'" /></button>
            <div ref="track" class="chem-track" role="slider" tabindex="0" aria-label="步骤" :aria-valuemin="1" :aria-valuemax="steps.length" :aria-valuenow="i + 1" :aria-valuetext="`第 ${i + 1} 步`" @pointerdown="grab" @pointermove="drag" @keydown="trackKeys"><span v-for="(_, k) in steps" :key="k" :class="{ bad: wrong(k) }"><i :style="{ width: pct(k) + '%' }" /></span></div>
            <span v-if="steps.length > 1" class="chem-count">{{ i + 1 }}/{{ steps.length }}</span>
            <div v-if="!lecture" ref="menuEl" class="chem-menu"><button type="button" class="chem-icon-btn" aria-label="导出" :aria-expanded="menu" @click="menu = !menu"><Icon name="share2" /></button><div v-if="menu" class="chem-menu-pop" role="menu"><button type="button" role="menuitem" @click="exportAs('copy')">复制图片</button><button type="button" role="menuitem" @click="exportAs('png')">存为图片</button></div></div>
          </div>
        </div>
        <div class="chem-notes">
          <div v-if="info" class="chem-atom"><b>{{ info.name }}</b><br />{{ info.role }}<br />{{ info.change }}，{{ info.lp }}</div>
          <ol v-if="step.arrows.length" class="chem-flows"><li v-for="(a, k) in step.arrows" :key="k"><button type="button" :aria-pressed="active === k" @click="pick(k)"><span class="n">{{ k + 1 }}</span><span>{{ a.text }}</span></button></li></ol>
          <p v-if="step.why">{{ chem(step.why) }}</p>
          <p v-if="step.conditions" class="chem-cond">{{ chem(step.conditions) }}</p>
          <div v-if="notes.length || failed.length" class="chem-checks">
            <div v-for="f in notes" :key="f.code + f.atoms.join()" class="chem-check" :class="f.level === 'error' ? 'no' : f.level"><Icon :name="f.level === 'error' ? 'x' : 'info'" /><div><b>{{ f.title }}</b><br /><span>{{ f.detail }}</span></div></div>
            <div v-for="c in failed" :key="c.key" class="chem-check no"><Icon name="x" /><div><b>{{ c.title }}</b><br /><span>{{ c.detail }}</span></div></div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
button { margin: 0; padding: 0; border: 0; color: inherit; background: none; font: inherit; text-align: left; cursor: pointer; -webkit-tap-highlight-color: transparent; }
button:focus-visible, .chem-track:focus-visible { outline: 2px solid var(--cpu-primary); outline-offset: 2px; }
.chem-player-box { container-type: inline-size; font-family: var(--cpu-font-sans); font-size: 14px; line-height: 1.6; color: var(--cpu-text); }
.chem-player { display: grid; grid-template-columns: minmax(0, 1fr); background: var(--cpu-card); border-radius: 22px; box-shadow: 0 0 0 .5px var(--cpu-border); }
.chem-stage { min-width: 0; display: flex; flex-direction: column; }
.chem-view { flex: 1; display: grid; align-items: center; }
.chem-stage-top { display: flex; align-items: center; gap: 8px; padding: 14px 12px 0 22px; min-height: 50px; }
.chem-stage-top b { flex: 1; min-width: 0; font-size: 15px; font-weight: 600; letter-spacing: -.01em; line-height: 1.4; }
.chem-tag { flex: none; padding: 1px 10px; border-radius: 999px; font-size: 12px; color: var(--cpu-accent); background: var(--cpu-accent-soft); }
.chem-tag.bad { color: var(--cpu-danger); background: var(--cpu-danger-soft); }
.chem-icon-btn { width: 34px; height: 34px; flex: none; display: grid; place-items: center; border-radius: 10px; color: var(--cpu-text-muted); font-size: 17px; transition: background-color .2s, color .2s; }
.chem-ctl { display: flex; align-items: center; gap: 10px; padding: 6px 12px 14px 16px; }
.chem-play { width: 34px; height: 34px; flex: none; display: grid; place-items: center; border-radius: 50%; color: var(--cpu-text); background: var(--sj-fill); font-size: 14px; transition: background-color .2s; }
.chem-play:disabled { opacity: .35; }
.chem-track { flex: 1; min-width: 60px; height: 34px; display: flex; gap: 4px; align-items: center; border-radius: 6px; cursor: pointer; touch-action: none; }
.chem-track span { flex: 1; height: 4px; border-radius: 2px; background: var(--cpu-track); overflow: hidden; }
.chem-track span.bad { background: color-mix(in srgb, var(--cpu-danger) 34%, transparent); }
.chem-track i { display: block; height: 100%; border-radius: 2px; background: var(--cpu-text); opacity: .72; }
.chem-track .bad i { background: var(--cpu-danger); }
.chem-count { min-width: 26px; text-align: right; font-size: 12px; color: var(--cpu-text-muted); font-variant-numeric: tabular-nums; }
.chem-menu { position: relative; }
.chem-menu-pop { position: absolute; right: 0; bottom: calc(100% + 8px); z-index: 12; min-width: 124px; padding: 5px; border-radius: 14px; background: var(--cpu-card); box-shadow: var(--sj-shadow); }
.chem-menu-pop button { width: 100%; padding: 7px 12px; border-radius: 9px; font-size: 13px; white-space: nowrap; }
.chem-notes { min-width: 0; display: flex; flex-direction: column; gap: 14px; padding: 4px 22px 22px; }
.chem-notes p { margin: 0; color: var(--cpu-text-secondary); }
.chem-notes .chem-cond { color: var(--cpu-text-muted); font-size: 13px; }
.chem-flows { list-style: none; margin: -4px -10px; padding: 0; display: flex; flex-direction: column; }
.chem-flows button { width: 100%; padding: 6px 10px; border-radius: 10px; display: flex; gap: 10px; line-height: 1.5; transition: background-color .2s; }
.chem-flows button[aria-pressed="true"] { background: var(--sj-fill); }
.chem-flows .n { flex: none; min-width: 8px; color: var(--sj-flow); font-weight: 500; font-variant-numeric: tabular-nums; }
.chem-atom { color: var(--cpu-text-secondary); font-size: 13px; }
.chem-atom b { color: var(--cpu-text); font-weight: 600; font-size: 14px; }
.chem-checks { display: flex; flex-direction: column; gap: 10px; }
.chem-check { display: grid; grid-template-columns: 16px minmax(0, 1fr); gap: 8px; line-height: 1.5; }
.chem-check > svg { margin-top: 3px; font-size: 13px; color: var(--cpu-text-muted); }
.chem-check.no > svg { color: var(--cpu-danger); }
.chem-check.warn > svg { color: var(--cpu-accent); }
.chem-check b { font-weight: 500; }
.chem-check span { color: var(--cpu-text-muted); font-size: 13px; }
@container (min-width: 620px) {
  .chem-player { grid-template-columns: minmax(0, 1.5fr) minmax(220px, 1fr); }
  .chem-notes { padding: 20px 22px 20px 8px; }
}
@media (hover: hover) {
  .chem-icon-btn:hover { background: var(--sj-fill); color: var(--cpu-text); }
  .chem-play:not(:disabled):hover { background: var(--sj-fill-2); }
  .chem-flows button:hover, .chem-menu-pop button:hover { background: var(--sj-fill); }
}
/* 讲课全屏 */
.chem-lecture { position: fixed; inset: 0; z-index: 2400; container-type: inline-size; display: flex; overflow: auto; box-sizing: border-box; padding: env(safe-area-inset-top, 0px) 0 env(safe-area-inset-bottom, 0px); color: var(--cpu-text); background: var(--cpu-bg); font-family: var(--cpu-font-sans); line-height: 1.6; }
.chem-lecture .chem-player { flex: 1; min-height: 100%; border-radius: 0; background: none; box-shadow: none; }
.chem-lecture :deep(.chem-canvas) { max-height: none; aspect-ratio: auto; height: calc(100dvh - 148px); }
.chem-lecture .chem-stage-top { padding: 24px 24px 0 40px; }
.chem-lecture .chem-stage-top b { font-size: 24px; letter-spacing: -.02em; }
.chem-lecture .chem-stage-top .chem-icon-btn { position: absolute; z-index: 2; top: calc(22px + env(safe-area-inset-top, 0px)); right: 24px; }
.chem-lecture .chem-notes { justify-content: center; padding-right: 48px; font-size: 17px; }
.chem-lecture .chem-ctl { padding: 6px 32px 24px 36px; }
@media (max-width: 820px) {
  .chem-lecture .chem-player { min-height: 0; }
  .chem-lecture :deep(.chem-canvas) { height: 52dvh; }
  .chem-lecture .chem-stage-top { padding: 16px 56px 0 20px; }
  .chem-lecture .chem-stage-top b { font-size: 18px; }
  .chem-lecture .chem-stage-top .chem-icon-btn { top: calc(12px + env(safe-area-inset-top, 0px)); right: 12px; }
  .chem-lecture .chem-notes { justify-content: flex-start; padding: 4px 20px 24px; font-size: 16px; }
  .chem-lecture .chem-ctl { padding: 6px 16px 14px; }
}
</style>
