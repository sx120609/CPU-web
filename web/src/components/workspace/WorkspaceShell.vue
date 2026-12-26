<template>
  <div class="ws sj-theme" :class="{ 'ws--list': listPage, 'ws--docked': docked }">
    <!-- 窄屏用原生对话框隔离焦点、响应 Esc，并在关闭时把焦点还给菜单按钮。 -->
    <component
      :is="overlay ? 'dialog' : 'div'"
      ref="panel"
      class="ws-panel"
      :aria-label="overlay ? title : undefined"
      @click.self="close"
      @close="opened = false"
    >
      <aside class="ws-side" :aria-label="title">
        <div class="ws-side-head">
          <router-link v-if="docked || listPage" class="ws-icon" :to="backTo" :aria-label="backLabel" :title="backLabel">
            <SjIcon name="back" />
          </router-link>
          <strong>{{ title }}</strong>
          <button v-if="overlay" class="ws-icon" type="button" aria-label="关闭侧栏" @click="close"><SjIcon name="x" /></button>
        </div>
        <slot name="tools" :close="close" />
        <div ref="list" class="ws-items">
          <slot name="sidebar" :close="close">
            <nav :aria-label="title">
              <template v-for="(item, i) in items" :key="item.key">
                <h2 v-if="item.group && item.group !== items?.[i - 1]?.group" class="ws-group">{{ item.group }}</h2>
                <button
                  type="button"
                  class="ws-item"
                  :aria-current="active === item.key ? 'page' : undefined"
                  @click="close(); emit('select', item.key)"
                >
                  <AppIcon v-if="item.icon" :name="item.icon" />
                  <span>{{ item.label }}</span>
                  <span v-if="item.badge" class="ws-badge">{{ item.badge }}</span>
                </button>
              </template>
            </nav>
          </slot>
        </div>
        <slot name="footer" :close="close" />
      </aside>
    </component>

    <section v-show="!listPage" class="ws-main" :aria-label="currentTitle">
      <header class="ws-head">
        <template v-if="!docked">
          <slot name="back">
            <router-link class="ws-icon" :to="backTo" :aria-label="backLabel" :title="backLabel"><SjIcon name="back" /></router-link>
          </slot>
          <button type="button" class="ws-icon" :aria-label="'打开' + title + '侧栏'" :aria-expanded="opened" aria-haspopup="dialog" @click="open">
            <SjIcon name="menu" />
          </button>
        </template>
        <h1 :title="currentTitle">{{ currentTitle }}</h1>
        <slot name="actions" :open="open" :docked="docked" />
      </header>
      <div ref="scroll" class="ws-scroll">
        <div class="ws-body">
          <slot :open="open" :docked="docked" />
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts" generic="K extends string = string">
import { computed, onMounted, ref, watch } from "vue";
import AppIcon from "@/components/common/AppIcon.vue";
import { useWorkspaceDocked } from "@/utils/workspaceLayout";
import SjIcon from "@/views/search/SjIcon.vue";
import "@/views/search/sjTheme.css";
import "./workspace.css";

const props = defineProps<{
  title: string;
  heading?: string;
  backTo: string;
  backLabel: string;
  active?: K;
  items?: readonly { key: K; label: string; icon?: string; badge?: number; group?: string }[];
  /** 手机从列表进入详情的页面，在尚未选择条目时直接显示列表。 */
  showList?: boolean;
}>();
const emit = defineEmits<{ select: [key: K] }>();

const docked = useWorkspaceDocked();
const listPage = computed(() => !docked.value && props.showList);
const overlay = computed(() => !docked.value && !listPage.value);
const currentTitle = computed(() => props.heading || props.items?.find((item) => item.key === props.active)?.label || props.title);
const panel = ref<HTMLElement>();
const scroll = ref<HTMLElement>();
const list = ref<HTMLElement>();
const opened = ref(false);
let lastListTop = 0;

function revealCurrent() {
  const current = list.value?.querySelector<HTMLElement>('[aria-current]:not([aria-current="false"])');
  current?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function open() {
  if (!(panel.value instanceof HTMLDialogElement)) return;
  panel.value.showModal();
  if (list.value) list.value.scrollTop = lastListTop;
  opened.value = true;
  revealCurrent();
}

function close() {
  if (opened.value && panel.value instanceof HTMLDialogElement) {
    lastListTop = list.value?.scrollTop ?? 0;
    panel.value.close();
  }
  opened.value = false;
}

onMounted(revealCurrent);
// 列表页和抽屉切换时根元素会重建，先保留滚动位置，返回后继续浏览。
watch(overlay, (next) => {
  if (next) lastListTop = list.value?.scrollTop ?? 0;
  close();
});
watch(overlay, (next) => {
  if (!next && list.value) list.value.scrollTop = lastListTop;
}, { flush: "post" });
watch([() => props.active, docked], () => {
  if (scroll.value) scroll.value.scrollTop = 0;
  revealCurrent();
}, { flush: "post" });
</script>
