<script setup lang="ts">
// 有机机理的讲解文字：只认 **加粗**、列表和 {{mol:SMILES}}，其余原样显示，不拼 HTML。
import { computed } from "vue";
import { chem } from "./formula";
import Mol from "./ChemMol.vue";
const props = defineProps<{ text: string }>();
type Bit = { k: "t" | "b" | "m"; v: string };
function bits(s: string): Bit[] {
  const out: Bit[] = []; const re = /\{\{mol:([^{}\s]{1,200})\}\}|\*\*([^*]+)\*\*/g; let at = 0;
  for (const m of s.matchAll(re)) { if (m.index > at) out.push({ k: "t", v: chem(s.slice(at, m.index)) }); out.push(m[1] ? { k: "m", v: m[1] } : { k: "b", v: chem(m[2]) }); at = m.index + m[0].length; }
  if (at < s.length) out.push({ k: "t", v: chem(s.slice(at)) });
  return out;
}
const blocks = computed(() => {
  // 流式写到一半的 {{mol: 先不显示
  const lines = props.text.replace(/\{\{[^}]*$/, "").split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const out: { list: boolean; rows: Bit[][] }[] = [];
  for (const l of lines) { const li = /^[-•·]\s+/.test(l); const row = bits(li ? l.replace(/^[-•·]\s+/, "") : l); const last = out[out.length - 1]; if (li && last?.list) last.rows.push(row); else out.push({ list: li, rows: [row] }); }
  return out;
});
</script>
<template>
  <div class="chem-rich">
    <template v-for="(b, i) in blocks" :key="i">
      <ul v-if="b.list"><li v-for="(r, j) in b.rows" :key="j"><template v-for="(x, k) in r" :key="k"><b v-if="x.k === 'b'">{{ x.v }}</b><Mol v-else-if="x.k === 'm'" :smi="x.v" /><template v-else>{{ x.v }}</template></template></li></ul>
      <p v-else><template v-for="(x, k) in b.rows[0]" :key="k"><b v-if="x.k === 'b'">{{ x.v }}</b><Mol v-else-if="x.k === 'm'" :smi="x.v" /><template v-else>{{ x.v }}</template></template></p>
    </template>
  </div>
</template>
