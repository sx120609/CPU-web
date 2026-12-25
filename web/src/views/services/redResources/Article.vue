<template>
  <div class="rr rr-reader">
    <router-link class="rr-back" :to="RED_RESOURCES_PATH"><el-icon aria-hidden="true"><ArrowLeft /></el-icon>{{ RED_RESOURCES_TITLE }}</router-link>

    <div v-if="article" class="rr-reader-layout" :class="{ 'has-toc': headings.length > 1 }">
      <article class="rr-paper">
        <header class="rr-paper-head">
          <p class="rr-meta">
            <b v-if="article.category">{{ article.category }}</b>
            <time v-if="article.publishedOn" :datetime="article.publishedOn">{{ formatPublishedOn(article.publishedOn) }}</time>
          </p>
          <h1>{{ article.title }}</h1>
          <p v-if="article.summary" class="rr-lead">{{ article.summary }}</p>
        </header>

        <section v-for="(section, index) in article.sections" :key="index" class="rr-section">
          <h2 v-if="section.heading" :id="`rr-section-${index}`" tabindex="-1">{{ section.heading }}</h2>
          <p v-for="(paragraph, line) in section.paragraphs" :key="line">{{ paragraph }}</p>
        </section>

        <footer v-if="article.sources.length" class="rr-sources" aria-labelledby="rr-sources-title">
          <h2 id="rr-sources-title">资料来源</h2>
          <ol>
            <li v-for="(source, index) in sources" :key="index">
              <a v-if="source.link" :href="source.link.href" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">
                <span>{{ source.name || source.link.host }}</span>
                <small>{{ source.link.host }}<span class="rr-sr">（在新页面打开）</span></small>
              </a>
              <span v-else>{{ source.name }}</span>
            </li>
          </ol>
        </footer>
      </article>

      <nav v-if="headings.length > 1" class="rr-toc" aria-label="本文目录">
        <b>本文目录</b>
        <button v-for="item in headings" :key="item.index" data-cpu-button="surface" type="button" @click="jumpTo(item.index)">{{ item.heading }}</button>
      </nav>
    </div>

    <div v-else-if="loading" class="rr-paper rr-paper--wait" role="status" aria-busy="true">
      <div class="rr-skeleton"><i /><i /><i /><i /><i /></div>
      <span class="rr-sr">正在加载正文</span>
    </div>

    <div v-else class="rr-sheet" role="alert">
      <div v-if="missing" class="rr-state">
        <b>没有找到这篇内容</b>
        <p>链接可能不完整，或者内容已经下线。</p>
        <router-link class="rr-action" :to="RED_RESOURCES_PATH">查看全部红色资源</router-link>
      </div>
      <div v-else class="rr-state">
        <b>正文暂时没有加载出来</b>
        <p>检查网络后再试一次。</p>
        <button data-cpu-button="surface" type="button" class="rr-action" @click="load">重新加载</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { ArrowLeft } from "@element-plus/icons-vue";
import { redResourcesApi, type RedResourceDetail } from "@/api/redResources";
import { useDocumentTitle } from "@/utils/documentTitle";
import { RED_RESOURCES_PATH, RED_RESOURCES_TITLE, formatPublishedOn, isRedResourceSlug, sourceLink } from "./redResources";
import "./red-resources.css";

const route = useRoute();
const ownRoute = route.name;
const article = ref<RedResourceDetail | null>(null);
const loading = ref(true);
const missing = ref(false);
let seq = 0;

const headings = computed(() => (article.value?.sections ?? [])
  .map((section, index) => ({ heading: section.heading, index }))
  .filter((item) => item.heading));
const sources = computed(() => (article.value?.sources ?? []).map((source) => ({ name: source.name, link: sourceLink(source.url) })));

useDocumentTitle(() => article.value?.title);

// 离开时路由先变、组件后卸载，只认本页自己的地址。
watch(() => route.params.slug, () => { if (route.name === ownRoute) void load(); }, { immediate: true });
onBeforeUnmount(() => { seq += 1; });

async function load() {
  const current = ++seq;
  const slug = route.params.slug;
  article.value = null;
  missing.value = false;
  if (!isRedResourceSlug(slug)) {
    missing.value = true;
    loading.value = false;
    return;
  }
  loading.value = true;
  try {
    const result = await redResourcesApi.detail(slug);
    if (current !== seq) return;
    if (result) article.value = { ...result, sections: result.sections ?? [], sources: result.sources ?? [] };
    else missing.value = true;
  } catch (error) {
    if (current !== seq) return;
    const status = (error as { response?: { status?: number } })?.response?.status;
    missing.value = status === 404 || status === 400;
  } finally {
    if (current === seq) loading.value = false;
  }
}

function jumpTo(index: number) {
  const target = document.getElementById(`rr-section-${index}`);
  if (!target) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
  target.focus({ preventScroll: true });
}
</script>

<style scoped>
.rr-reader { container: rr-reader / inline-size; max-width: 760px; margin: 0 auto; }
.rr-reader:has(.has-toc) { max-width: 1008px; }

.rr-paper {
  min-width: 0;
  padding: 22px 20px 26px;
  border: 1px solid var(--rr-line);
  border-top: 3px solid var(--rr-red);
  border-radius: 4px 4px var(--cpu-radius-l) var(--cpu-radius-l);
  background: var(--rr-paper);
}
.rr-paper--wait { min-height: 320px; }
.rr-paper--wait .rr-skeleton { padding: 8px 0; }

.rr-paper-head { padding-bottom: 20px; border-bottom: 1px solid var(--rr-rule); }
.rr-paper-head .rr-meta { margin: 0 0 8px; }
.rr-paper-head h1 {
  margin: 0;
  font-family: var(--rr-serif);
  font-size: 25px;
  font-weight: 700;
  line-height: 1.45;
  overflow-wrap: anywhere;
  text-wrap: balance;
}
.rr-lead { margin: 12px 0 0; color: var(--cpu-text-secondary); font-size: 15px; line-height: 1.85; overflow-wrap: anywhere; }

.rr-section { margin-top: 28px; }
.rr-section h2 {
  margin: 0 0 10px;
  /* 全站暗色规则给 h2 写了 !important */
  color: var(--rr-red) !important;
  font-family: var(--rr-serif);
  font-size: 19px;
  font-weight: 700;
  line-height: 1.5;
  overflow-wrap: anywhere;
  scroll-margin-top: 84px;
}
.rr-section h2:focus { outline: 0; }
.rr-section p {
  margin: 0;
  font-family: var(--rr-serif);
  font-size: 17px;
  line-height: 1.95;
  overflow-wrap: anywhere;
  text-align: justify;
  text-indent: 2em;
}
.rr-section p + p { margin-top: .7em; }

.rr-sources { margin-top: 36px; padding-top: 18px; border-top: 1px solid var(--rr-rule); }
.rr-sources h2 { margin: 0 0 4px; font-size: var(--cpu-fs-m); font-weight: 700; }
.rr-sources ol { margin: 0; padding: 0 0 0 1.6em; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-m); line-height: 1.65; }
.rr-sources li { padding: 5px 0; overflow-wrap: anywhere; }
.rr-sources a { display: block; min-height: 34px; color: inherit; text-decoration: none; }
.rr-sources a > span { color: var(--rr-red); text-decoration: underline; text-decoration-color: var(--rr-rule); text-underline-offset: 4px; }
.rr-sources small { display: block; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-xs); }

/* 目录只在旁边有空位时出现；窄屏直接读正文 */
.rr-toc { display: none; }

@container rr-reader (max-width: 320px) {
  .rr-paper-head h1 { font-size: 21px; }
}
@container rr-reader (min-width: 600px) {
  .rr-paper { padding: 44px 56px 48px; }
  .rr-paper-head { padding-bottom: 26px; }
  .rr-paper-head h1 { font-size: 32px; }
  .rr-lead { font-size: 16px; }
  .rr-section { margin-top: 36px; }
  .rr-section h2 { font-size: 21px; }
  .rr-section p { font-size: 18px; line-height: 2; }
}
@container rr-reader (min-width: 940px) {
  .has-toc { display: grid; grid-template-columns: minmax(0, 760px) 200px; align-items: start; justify-content: center; gap: 48px; }
  .rr-toc {
    position: sticky;
    top: 88px;
    display: flex;
    max-height: calc(100vh - 120px);
    flex-direction: column;
    align-items: stretch;
    padding-left: 16px;
    border-left: 1px solid var(--rr-rule);
    overflow-y: auto;
  }
  .rr-toc b { margin-bottom: 4px; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-xs); font-weight: 500; }
  .rr-toc button {
    padding: 7px 0;
    border: 0;
    background: none;
    color: var(--cpu-text-secondary);
    font: inherit;
    font-size: var(--cpu-fs-s);
    line-height: 1.55;
    text-align: left;
    white-space: normal;
    cursor: pointer;
  }
  .rr-toc button:hover { color: var(--rr-red); }
}
@media print { .rr-back, .rr-toc { display: none !important; } .rr-paper { border: 0; background: none; } }
</style>
