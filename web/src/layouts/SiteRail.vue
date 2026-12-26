<template>
  <aside class="site-rail" :class="{ 'is-mini': mini }" aria-label="侧栏">
    <div class="rail-head">
      <strong v-if="!mini">快捷入口</strong>
      <button
        type="button" class="rail-toggle" data-cpu-button="surface"
        :aria-label="mini ? '展开侧栏' : '收起侧栏'"
        :title="mini ? '展开侧栏' : '收起侧栏'"
        aria-controls="site-rail-links" :aria-expanded="!mini" @click="$emit('toggle')"
      >
        <el-icon aria-hidden="true"><Expand v-if="mini" /><Fold v-else /></el-icon>
      </button>
    </div>
    <nav id="site-rail-links" class="rail-list" aria-label="快捷入口">
      <div v-for="(group, index) in sections" :key="group.title" class="rail-group" role="group" :aria-label="group.title">
        <h2 v-if="!mini && index > 0">{{ group.title }}</h2>
        <router-link
          v-for="link in group.links"
          :key="link.to" :to="link.to"
          class="rail-link" :class="{ 'is-action': link.to === '/post' }"
          :title="mini ? link.label : undefined" :aria-label="link.label"
        >
          <AppIcon :name="link.icon" />
          <span v-if="!mini">{{ link.label }}</span>
        </router-link>
      </div>
    </nav>
    <div v-if="tools || assistant" class="rail-widgets">
      <button
        v-if="tools" type="button" class="rail-link" data-cpu-button="surface"
        title="PC 小工具" aria-label="打开 PC 小工具" :aria-expanded="toolsOpen"
        @click="$emit('toggleTools')"
      >
        <el-icon aria-hidden="true"><Monitor /></el-icon>
        <span v-if="!mini">PC 小工具</span>
      </button>
      <button
        v-if="assistant" type="button" class="rail-link" data-cpu-button="surface"
        title="拾间 AI 小窗" aria-label="打开拾间AI" :aria-expanded="assistantOpen"
        @click="$emit('toggleAssistant')"
      >
        <el-icon aria-hidden="true"><ChatDotRound /></el-icon>
        <span v-if="!mini">AI 小窗</span>
      </button>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { ChatDotRound, Expand, Fold, Monitor } from "@element-plus/icons-vue";
import AppIcon from "@/components/common/AppIcon.vue";
import { useAuthStore } from "@/stores/auth";
import { useSiteStore } from "@/stores/site";
import { siteRailSections } from "./siteRail";

const props = defineProps<{
  mini: boolean;
  assistant: boolean;
  assistantOpen: boolean;
  tools: boolean;
  toolsOpen: boolean;
  shortcuts: string[];
}>();
defineEmits<{ toggle: []; toggleAssistant: []; toggleTools: [] }>();
const site = useSiteStore();
const auth = useAuthStore();
const sections = computed(() => siteRailSections({
  shortcuts: props.shortcuts,
  assistant: props.assistant,
  forum: site.features.forum && auth.canAccessForum && !auth.forumHidden,
  market: site.features.market,
  loggedIn: auth.isLoggedIn,
  enabled: path => site.pathEnabled(path),
}));
</script>

<style scoped>
.site-rail {
  position: fixed;
  inset: calc(64px + var(--cpu-safe-area-inset-top, 0px)) auto 0 0;
  width: var(--site-rail-width);
  display: flex;
  flex-direction: column;
  z-index: 90;
  background: var(--sj-inset);
  border-inline-end: 1px solid var(--cpu-border-soft);
  color: var(--cpu-text);
  padding: 8px 10px max(12px, env(safe-area-inset-bottom, 0px));
  font-size: 14px;
}
.rail-head, .rail-link, .rail-toggle { display: flex; gap: 10px; align-items: center; border-radius: 10px; }
.rail-head { justify-content: space-between; padding-left: 10px; min-height: 44px; }
.rail-head strong { font-weight: 600; font-size: 16px; }
.rail-toggle {
  width: 40px;
  height: 40px;
  padding: 0;
  justify-content: center;
  font-size: 18px;
  border: 0;
  background: none;
  color: var(--cpu-text-secondary);
  cursor: pointer;
}
.rail-list { min-height: 0; flex: 1; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.rail-group { display: grid; gap: 2px; }
.rail-group + .rail-group { border-top: 1px solid var(--cpu-border-soft); margin-top: 8px; padding-top: 4px; }
.rail-group h2 { font-size: 12px; font-weight: 500; margin: 6px 10px 4px; color: var(--cpu-text-muted); }
.rail-link {
  min-height: 38px;
  padding: 6px 10px;
  color: var(--cpu-text-secondary);
  text-decoration: none;
  font-weight: 500;
  line-height: 1.5;
}
.rail-widgets {
  display: flex;
  flex: none;
  gap: 4px;
  border-top: 1px solid var(--cpu-border-soft);
  padding-top: 8px;
}
.is-mini .rail-widgets { flex-direction: column; }
.rail-widgets button {
  flex: 1;
  justify-content: center;
  gap: 6px;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 13px;
  padding-inline: 2px;
  cursor: pointer;
}
.rail-link .el-icon { font-size: 17px; color: inherit; }
.rail-link.is-action { color: var(--cpu-hue-brand-ink); }
.rail-link:focus-visible { outline-offset: -2px; }
@media (hover: hover) {
  :is(.rail-toggle, .rail-link):hover { background: var(--sj-hover); color: var(--cpu-text); }
}
.rail-link[aria-expanded="true"], .rail-link.router-link-exact-active { color: var(--cpu-hue-brand-ink); background: var(--sj-fill); font-weight: 600; }
.is-mini :is(.rail-head, .rail-link) { justify-content: center; padding-inline: 0; }
@media (pointer: coarse) {
  .rail-link, .rail-toggle { min-height: 44px; }
}
</style>
