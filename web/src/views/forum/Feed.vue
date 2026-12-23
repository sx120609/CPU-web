<template>
  <div class="feed-page">
    <div class="feed-head">
      <div>
        <h2 class="title">{{ isHot ? "热榜 Top 10" : "最新内容" }}</h2>
        <p class="desc">
          {{ isHot ? "这里优先展示近 24 小时新发布且互动活跃的内容。" : "这里按照发布时间查看近期更新。" }}
        </p>
      </div>
    </div>
    <SiteSearchBar />

    <section class="cpu-card" v-loading="loading">
      <div v-if="error && !loading" class="feed-error">
        <el-empty :description="error">
          <el-button type="primary" @click="load">重试</el-button>
        </el-empty>
      </div>

      <template v-else-if="isHot">
        <ForumAdCarousel v-if="forumAds.length" :ads="forumAds" compact />
        <div
          v-for="item in hotList"
          :key="item.id"
          class="rank-row"
          role="button"
          tabindex="0"
          @click="openHotTopic(item.id)"
          @keydown.enter.prevent="openHotTopic(item.id)"
          @keydown.space.prevent="openHotTopic(item.id)"
        >
          <div class="rank-no" :class="{ top3: item.rank <= 3 }">{{ item.rank }}</div>
          <div class="rank-main">
            <div class="rank-title">{{ item.title }}</div>
            <div class="rank-meta">
              <span>{{ item.board?.name }}</span>
              <span>{{ item.replyCount }} 回</span>
              <span>{{ item.likeCount }} 赞</span>
              <span>{{ fmtRelative(item.createdAt) }}</span>
            </div>
          </div>
          <div class="rank-score">{{ Math.round(item.hotScore || 0) }}</div>
        </div>
      </template>

      <template v-else>
        <div v-if="pinnedList.length" class="pin-section">
          <div class="section-head">
            <h3>全局置顶</h3>
            <span>{{ pinnedList.length }} 条</span>
          </div>
          <TopicListItem v-for="t in pinnedList" :key="`pin-${t.id}`" :topic="t" />
        </div>
        <ForumAdCarousel v-if="forumAds.length" :ads="forumAds" compact />
        <div v-if="latestList.length || latestTotal" class="section-head latest-summary">
          <div class="section-head-copy">
            <h3>最新内容</h3>
            <span>按最近发布与回复时间排列</span>
          </div>
          <div class="section-count" aria-label="当前已加载数量">
            <strong>{{ latestList.length }}</strong>
            <span>/ {{ latestTotal }}</span>
          </div>
        </div>
        <TopicListItem v-for="t in latestList" :key="t.id" :topic="t" />
        <div v-if="latestTotal > latestSize" class="latest-actions">
          <div v-if="loadMoreError" class="auto-load-sentinel error">
            <span>{{ loadMoreError }}</span>
            <el-button text size="small" :loading="loadingMore" @click="loadMore">重试</el-button>
          </div>
          <div
            v-else-if="canLoadMore"
            ref="loadMoreSentinelRef"
            class="auto-load-sentinel"
            :class="{ loading: loadingMore }"
          >
            {{ loadingMore ? "正在加载更多…" : "继续下滑自动加载更多" }}
          </div>
          <div v-else-if="latestList.length" class="auto-load-sentinel done">
            已加载全部内容
          </div>
          <el-button v-if="latestList.length > latestSize" text @click="backToTop">
            回到顶部
          </el-button>
        </div>
      </template>

      <el-empty v-if="!error && !loading && !currentList.length" description="暂无内容" />
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { onBeforeRouteLeave, useRoute, useRouter } from "vue-router";
import TopicListItem from "@/components/forum/TopicListItem.vue";
import ForumAdCarousel from "@/components/forum/ForumAdCarousel.vue";
import SiteSearchBar from "@/components/search/SiteSearchBar.vue";
import { homeApi } from "@/api/home";
import { forumAdsApi, type ForumAd } from "@/api/forumAds";
import { fmtRelative } from "@/utils/format";
import { clearForumListRestoreState, readForumListRestoreState, writeForumListRestoreState } from "@/utils/forumListRestore";
import { useAuthStore } from "@/stores/auth";
import {
  forumCacheScope,
  readForumHotFeed,
  readForumLatestFeed,
  writeForumHotFeed,
  writeForumLatestFeed,
} from "@/utils/forumCache";

type LatestFeedRestoreState = {
  scrollY: number;
  latestPage?: number;
  savedAt: number;
};

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const isHot = computed(() => route.name === "forum-hot");
const loading = ref(false);
const loadingMore = ref(false);
const error = ref("");
const loadMoreError = ref("");
const hotList = ref<any[]>([]);
const pinnedList = ref<any[]>([]);
const latestList = ref<any[]>([]);
const latestTotal = ref(0);
const latestPage = ref(1);
const latestSize = ref(15);
const loadMoreSentinelRef = ref<HTMLElement | null>(null);
const currentList = computed(() => isHot.value ? hotList.value : [...pinnedList.value, ...latestList.value]);
const canLoadMore = computed(() => !isHot.value && latestList.value.length < latestTotal.value);
const forumAds = ref<ForumAd[]>([]);
let loadMoreObserver: IntersectionObserver | null = null;
let pendingRestoreState: LatestFeedRestoreState | null = null;
let loadSeq = 0;
// A background refresh rewrites the list from page 1, so loadMore() must wait for it.
let refreshing = false;

watch(() => route.fullPath, () => {
  resetState();
  pendingRestoreState = !isHot.value ? readForumListRestoreState<LatestFeedRestoreState>(route.fullPath) : null;
  if (pendingRestoreState?.latestPage && pendingRestoreState.latestPage > 1) {
    latestPage.value = pendingRestoreState.latestPage;
  }
  void load();
  void loadAd();
}, { immediate: true });

watch(canLoadMore, async (value) => {
  if (!loadMoreObserver) return;
  loadMoreObserver.disconnect();
  if (!value) return;
  await nextTick();
  if (loadMoreSentinelRef.value) {
    loadMoreObserver.observe(loadMoreSentinelRef.value);
  }
});

onMounted(() => {
  if (typeof window === "undefined" || typeof IntersectionObserver === "undefined") return;
  loadMoreObserver = new IntersectionObserver((entries) => {
    const entry = entries[0];
    if (!entry?.isIntersecting || loading.value || loadingMore.value || loadMoreError.value || !canLoadMore.value) return;
    void loadMore();
  }, {
    root: null,
    rootMargin: "240px 0px 320px 0px",
    threshold: 0.01,
  });
  if (canLoadMore.value && loadMoreSentinelRef.value) {
    loadMoreObserver.observe(loadMoreSentinelRef.value);
  }
});

onBeforeUnmount(() => {
  loadMoreObserver?.disconnect();
  loadMoreObserver = null;
});

async function load() {
  const seq = ++loadSeq;
  refreshing = true;
  const scope = forumCacheScope(auth.user);
  const cachedHot = isHot.value ? readForumHotFeed(scope) : null;
  const cachedLatest = !isHot.value ? readForumLatestFeed(scope, "forum") : null;
  if (cachedHot?.length) hotList.value = cachedHot;
  if (cachedLatest) {
    pinnedList.value = cachedLatest.pins;
    latestList.value = cachedLatest.list.slice(0, latestPage.value * latestSize.value);
    latestTotal.value = cachedLatest.total;
  }
  const hasCached = Boolean(cachedHot?.length || cachedLatest);
  loading.value = !hasCached;
  error.value = "";
  loadMoreError.value = "";
  // Cached rows reaching the last restored page are enough to put the page back now;
  // waiting for the refresh would pull the user back after they started scrolling.
  if (pendingRestoreState && latestList.value.length > (latestPage.value - 1) * latestSize.value) void nextTick(restoreScrollIfNeeded);
  try {
    if (isHot.value) {
      const nextHotList = await homeApi.hotRanking({ stream: "forum" }, { suppressErrorMessage: true });
      if (seq !== loadSeq) return;
      hotList.value = nextHotList;
      writeForumHotFeed(scope, nextHotList);
      pinnedList.value = [];
      latestList.value = [];
      latestTotal.value = 0;
      return;
    }
    if (latestPage.value > 1) {
      const pages = await Promise.all(
        Array.from({ length: latestPage.value }, (_, index) => homeApi.latestFeed({ page: index + 1, size: latestSize.value, stream: "forum" }, { suppressErrorMessage: true })),
      );
      if (seq !== loadSeq) return;
      pinnedList.value = pages[0]?.pins ?? [];
      latestTotal.value = pages[0]?.total ?? 0;
      latestList.value = dedupeTopicsById(pages.flatMap((pageResult) => pageResult.list ?? []));
    } else {
      const res = await homeApi.latestFeed({ page: latestPage.value, size: latestSize.value, stream: "forum" }, { suppressErrorMessage: true });
      if (seq !== loadSeq) return;
      pinnedList.value = res.pins ?? [];
      latestList.value = res.list ?? [];
      latestTotal.value = res.total;
    }
    writeForumLatestFeed(scope, {
      pins: pinnedList.value,
      list: latestList.value,
      total: latestTotal.value,
      page: latestPage.value,
    }, "forum");
  } catch (e) {
    if (seq !== loadSeq) return;
    if (!hasCached) {
      hotList.value = [];
      pinnedList.value = [];
      latestList.value = [];
      latestTotal.value = 0;
      error.value = normalizeFeedError(e);
    }
  } finally {
    if (seq !== loadSeq) return;
    loading.value = false;
    refreshing = false;
    if (!isHot.value && !error.value) {
      await nextTick();
      await restoreScrollIfNeeded();
      if (loadMoreObserver && canLoadMore.value && loadMoreSentinelRef.value) {
        loadMoreObserver.disconnect();
        loadMoreObserver.observe(loadMoreSentinelRef.value);
      }
    }
  }
}

async function loadAd() {
  forumAds.value = [];
  try {
    forumAds.value = await forumAdsApi.list("forum-feed-inline");
  } catch {
    forumAds.value = [];
  }
}

function resetState() {
  loadMoreObserver?.disconnect();
  hotList.value = [];
  pinnedList.value = [];
  latestList.value = [];
  latestTotal.value = 0;
  latestPage.value = 1;
  loadingMore.value = false;
  loadMoreError.value = "";
}

async function loadMore() {
  if (!canLoadMore.value || loading.value || loadingMore.value || refreshing) return;
  const seq = loadSeq;
  loadingMore.value = true;
  loadMoreError.value = "";
  loadMoreObserver?.disconnect();
  const nextPage = latestPage.value + 1;
  try {
    const res = await homeApi.latestFeed({ page: nextPage, size: latestSize.value, stream: "forum" }, { suppressErrorMessage: true });
    if (seq !== loadSeq || isHot.value) return;
    latestPage.value = nextPage;
    pinnedList.value = res.pins ?? pinnedList.value;
    latestTotal.value = res.total;
    latestList.value = dedupeTopicsById([...latestList.value, ...(res.list ?? [])]);
    writeForumLatestFeed(forumCacheScope(auth.user), {
      pins: pinnedList.value,
      list: latestList.value,
      total: latestTotal.value,
      page: latestPage.value,
    }, "forum");
  } catch (e) {
    if (seq === loadSeq) {
      loadMoreError.value = normalizeFeedError(e);
    }
  } finally {
    if (seq === loadSeq) loadingMore.value = false;
    await nextTick();
    if (seq === loadSeq && loadMoreObserver && canLoadMore.value && !loadMoreError.value && loadMoreSentinelRef.value) {
      loadMoreObserver.observe(loadMoreSentinelRef.value);
    }
  }
}

function backToTop() {
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function dedupeTopicsById(items: any[]) {
  const seen = new Set<number>();
  return items.filter((item) => {
    const id = Number(item?.id || 0);
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function normalizeFeedError(error: unknown) {
  const status = (error as { response?: { status?: number; data?: { message?: string } } })?.response?.status;
  if (status && status < 500) {
    return (error as { response?: { data?: { message?: string } } })?.response?.data?.message || "内容加载失败";
  }
  return "内容加载失败，请稍后再试";
}

async function restoreScrollIfNeeded() {
  if (!pendingRestoreState) return;
  const scrollY = Math.max(0, Number(pendingRestoreState.scrollY || 0));
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      window.scrollTo({ top: scrollY, behavior: "auto" });
      resolve();
    });
  });
  clearForumListRestoreState(route.fullPath);
  pendingRestoreState = null;
}

function persistRestoreState() {
  if (isHot.value || !latestList.value.length || !route.fullPath) return;
  writeForumListRestoreState(route.fullPath, {
    scrollY: window.scrollY,
    latestPage: latestPage.value,
  });
}

function openHotTopic(id: number) {
  router.push({
    path: `/forum/topic/${id}`,
    query: { from: route.fullPath },
  });
}

onBeforeRouteLeave((to) => {
  if (to.name === "topic") persistRestoreState();
});
</script>

<style scoped>
.feed-page { display: flex; max-width: 860px; margin: 0 auto; flex-direction: column; gap: 12px; color: var(--cpu-text); font-size: var(--cpu-fs-m); line-height: 1.6; }
.feed-head { margin: 0 4px; }
.title { margin: 0; font-size: var(--cpu-fs-xxl); font-weight: 700; line-height: 1.3; }
.desc { margin: 2px 0 0; color: var(--cpu-text-muted); font-size: var(--cpu-fs-s); }
.cpu-card { padding: 0; overflow: hidden; border: 0; border-radius: var(--cpu-radius-l); background: var(--cpu-card); box-shadow: none; }
.cpu-card:hover { transform: none; box-shadow: none; }
.cpu-card :deep(.forum-ad-carousel) { padding: 12px 12px 0; }
.cpu-card :deep(.forum-ad-card) { border-radius: var(--cpu-radius-m); background: var(--cpu-surface-soft); }
.feed-error { padding: 24px 12px; }
.pin-section { box-shadow: inset 0 -1px 0 var(--cpu-border-soft); }
.section-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 14px 16px 6px; }
.section-head h3 { margin: 0; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-s); font-weight: 500; }
.section-head span { color: var(--cpu-text-muted); font-size: var(--cpu-fs-s); }
.section-head-copy { display: flex; min-width: 0; align-items: baseline; gap: 8px; }
.section-count { display: inline-flex; flex: 0 0 auto; align-items: baseline; gap: 4px; color: var(--cpu-text-muted); font-size: var(--cpu-fs-s); font-variant-numeric: tabular-nums; }
.section-count strong { font-weight: 500; }
/* 热榜：名次是数字，前三名用琥珀色 */
.rank-row { display: grid; min-width: 0; grid-template-columns: 28px minmax(0, 1fr) auto; align-items: center; gap: 12px; padding: 12px 16px; cursor: pointer; }
.rank-row + .rank-row { box-shadow: inset 0 1px 0 var(--cpu-border-soft); }
/* Touch screens keep :hover after a tap, so the tint is for mice only; taps get :active feedback. */
@media (hover: hover) { .rank-row:hover { background: var(--cpu-surface-soft); } }
.rank-row:active { background: var(--cpu-surface-soft); }
.rank-row:focus-visible { outline: 2px solid var(--cpu-primary); outline-offset: -2px; }
.rank-no { color: var(--cpu-text-muted); font-size: var(--cpu-fs-xl); font-weight: 800; line-height: 1; text-align: center; font-variant-numeric: tabular-nums; }
.rank-no.top3 { color: var(--cpu-rank-top); }
.rank-main { min-width: 0; }
.rank-title { font-weight: 500; line-height: 1.5; overflow-wrap: anywhere; }
.rank-meta { display: flex; min-width: 0; flex-wrap: wrap; gap: 0 12px; margin-top: 2px; color: var(--cpu-text-muted); font-size: var(--cpu-fs-s); }
.rank-score { min-width: 44px; color: var(--cpu-text-muted); font-size: var(--cpu-fs-s); text-align: right; font-variant-numeric: tabular-nums; }
.latest-actions { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 12px 16px 16px; }
.auto-load-sentinel { width: 100%; padding: 10px; color: var(--cpu-text-muted); font-size: var(--cpu-fs-s); text-align: center; }
.auto-load-sentinel.error { display: flex; align-items: center; justify-content: center; gap: 8px; color: var(--cpu-danger); }
@media (max-width: 700px) {
  .title { font-size: var(--cpu-fs-xl); }
  .rank-row { grid-template-columns: 28px minmax(0, 1fr); }
  .rank-score { display: none; }
}
</style>
