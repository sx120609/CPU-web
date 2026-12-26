<template>
  <div class="admin-page" :class="{ 'is-dark': dark }">
    <ClientOnly>
      <div class="admin-layout" @touchend="handleTouchEnd" @touchstart="handleTouchStart">
        <component
          :is="docked ? 'div' : 'dialog'"
          ref="panel"
          class="admin-panel"
          aria-label="药苑之声管理导航"
          @click.self="closeSidebar"
          @close="sidebarOpen = false"
        >
          <AdminSidebar
            :is-open="sidebarOpen"
            :active-tab="activeTab"
            :current-user="currentUser"
            :permissions="permissions"
            :site-title="siteTitle"
            @navigate="handleNavigate"
            @close="closeSidebar"
            @logout="handleLogout"
          />
        </component>

        <main class="admin-main">
          <header class="admin-header">
            <template v-if="!docked">
              <NuxtLink class="header-icon" to="/" aria-label="返回药苑之声"><ChevronLeft :size="18" /></NuxtLink>
              <button class="header-icon" type="button" aria-label="打开管理侧栏" :aria-expanded="sidebarOpen" aria-haspopup="dialog" @click="openSidebar">
                <Menu :size="18" />
              </button>
            </template>
            <h1>{{ getPageTitle() }}</h1>
          </header>

          <div ref="contentScroller" class="admin-content-scroll" @scroll="handleContentScroll">
            <button v-if="showBackToTop" type="button" aria-label="返回顶部" class="admin-back-to-top" @click="scrollToTop">
              <ChevronUp :size="20" />
            </button>

            <!-- 数据概览 -->
            <div
              v-if="activeTab === 'overview' && permissions.canAccessPage('overview')"
              class="admin-body"
            >
              <LazyAdminOverviewDashboard @navigate="handleNavigate" />
            </div>

            <!-- 歌曲管理 -->
            <div
              v-if="activeTab === 'songs' && permissions.canAccessPage('songs')"
              class="admin-body"
            >
              <LazyAdminSongManagement />
            </div>

            <!-- 排期管理 -->
            <div
              v-if="activeTab === 'schedule' && permissions.canAccessPage('schedule')"
              class="admin-body admin-body--schedule"
            >
              <AdminScheduleManager />
            </div>

            <!-- 数据分析 -->
            <div
              v-if="activeTab === 'data-analysis' && permissions.canAccessPage('data-analysis')"
              class="admin-body"
            >
              <LazyAdminDataAnalysisPanel />
            </div>

            <!-- 消息管理 -->
            <div
              v-if="activeTab === 'notifications' && permissions.canAccessPage('notifications')"
              class="admin-body"
            >
              <LazyAdminNotificationSender />
            </div>

            <!-- 站点配置 -->
            <div
              v-if="activeTab === 'site-config' && permissions.canAccessPage('site-config')"
              class="admin-body"
            >
              <LazyAdminSiteConfigManager />
            </div>

            <!-- QQ 音乐配置 -->
            <div
              v-if="activeTab === 'qq-music' && permissions.canAccessPage('qq-music')"
              class="admin-body"
            >
              <LazyAdminQQMusicManager />
            </div>

          </div>
        </main>
      </div>
    </ClientOnly>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, provide, ref, watch } from 'vue'
import { Menu, ChevronUp, ChevronLeft } from 'lucide-vue-next'
import { useAuth } from '~/composables/useAuth'
import { navigateToCpuWeb } from '~/utils/cpuWebNavigation'
import { usePermissions } from '~/composables/usePermissions'
import { useSiteConfig } from '~/composables/useSiteConfig'

// 使用站点配置
const { siteTitle, initSiteConfig } = useSiteConfig()

// 页面元数据
definePageMeta({
  layout: false
})

useHead({
  htmlAttrs: { class: 'voicehub-admin-viewport' },
  bodyAttrs: { class: 'voicehub-admin-viewport' }
})

// 响应式数据
const activeTab = ref('overview')
const currentUser = ref(null)
const panel = ref(null)
const docked = ref(false)
const sidebarOpen = ref(false)
const dark = ref(false)
let wideScreen
let darkScheme

// 控制台和主站在同一个域名下，沿用用户选择的外观，公开点歌页保持原样。
function syncAppearance() {
  let mode
  try { mode = localStorage.getItem('cpu-appearance-mode-v1') } catch {}
  dark.value = mode === 'dark' || (mode !== 'light' && darkScheme.matches)
}
const showBackToTop = ref(false)
const contentScroller = ref(null)
const beforeNavigateHooks = ref([])

// 提供注册导航拦截钩子的方法
const registerBeforeNavigate = (hook) => {
  beforeNavigateHooks.value.push(hook)
  return () => {
    const index = beforeNavigateHooks.value.indexOf(hook)
    if (index > -1) {
      beforeNavigateHooks.value.splice(index, 1)
    }
  }
}
provide('registerBeforeNavigate', registerBeforeNavigate)

// 服务
let auth = null
const permissions = usePermissions()

// 方法
const getPageTitle = () => {
  const titles = {
    overview: '数据概览',
    'data-analysis': '数据分析',
    songs: '歌曲管理',
    schedule: '排期管理',
    notifications: '主站通知',
    'site-config': '站点配置',
    'qq-music': 'QQ 音乐配置'
  }
  return titles[activeTab.value] || '管理后台'
}

// 动态页面标题
const dynamicTitle = computed(() => {
  const currentPageTitle = getPageTitle()
  if (siteTitle && siteTitle.value) {
    return `${currentPageTitle} | ${siteTitle.value}`
  }
  return `${currentPageTitle} | 校园广播站点歌系统`
})

// 监听activeTab变化，更新页面标题
watch(
  activeTab,
  () => {
    if (typeof document !== 'undefined') {
      document.title = dynamicTitle.value
    }
  },
  { immediate: true }
)

// 监听siteTitle变化，更新页面标题
watch(
  () => siteTitle?.value,
  () => {
    if (typeof document !== 'undefined') {
      document.title = dynamicTitle.value
    }
  }
)

const handleLogout = async () => {
  window.location.assign('/')
}

// 导航方法
const handleNavigate = async (tab) => {
  // 先关闭模态侧栏，让未保存确认框能接收焦点。
  closeSidebar()
  if (tab === 'module-permissions') {
    navigateToCpuWeb('module-permissions')
    return
  }

  if (activeTab.value === tab) return

  // 检查是否有拦截
  for (const hook of beforeNavigateHooks.value) {
    if (!(await hook(tab))) return
  }

  activeTab.value = tab
  showBackToTop.value = false
  await nextTick()
  contentScroller.value?.scrollTo({ top: 0 })
}

function openSidebar() {
  if (docked.value || !panel.value || panel.value.open) return
  panel.value.showModal()
  sidebarOpen.value = true
  panel.value.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' })
}

function closeSidebar() {
  if (panel.value?.open) panel.value.close()
  sidebarOpen.value = false
}

function syncLayout() {
  closeSidebar()
  docked.value = wideScreen.matches
}

// 返回顶部功能
const scrollToTop = () => {
  contentScroller.value?.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
}

// 监听滚动事件
const handleContentScroll = (event) => {
  showBackToTop.value = event.currentTarget.scrollTop > 300
}

// 触摸手势支持
let touchStartX = 0
let touchStartY = 0
let touchEndX = 0
let touchEndY = 0

const handleTouchStart = (e) => {
  touchStartX = e.changedTouches[0].screenX
  touchStartY = e.changedTouches[0].screenY
}

const handleTouchEnd = (e) => {
  touchEndX = e.changedTouches[0].screenX
  touchEndY = e.changedTouches[0].screenY
  handleSwipe()
}

const handleSwipe = () => {
  const deltaX = touchEndX - touchStartX
  const deltaY = touchEndY - touchStartY
  const minSwipeDistance = 50

  // 只在移动端处理滑动手势
  if (docked.value) return

  // 水平滑动距离大于垂直滑动距离，且超过最小滑动距离
  if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > minSwipeDistance) {
    if (deltaX > 0 && touchStartX < 50) {
      // 从左边缘向右滑动，打开侧边栏
      openSidebar()
    } else if (deltaX < 0 && sidebarOpen.value) {
      // 向左滑动，关闭侧边栏
      closeSidebar()
    }
  }
}

onMounted(async () => {
  wideScreen = window.matchMedia('(min-width: 1024px)')
  darkScheme = window.matchMedia('(prefers-color-scheme: dark)')
  syncLayout()
  syncAppearance()
  wideScreen.addEventListener('change', syncLayout)
  darkScheme.addEventListener('change', syncAppearance)
  window.addEventListener('storage', syncAppearance)
  // 初始化站点配置
  await initSiteConfig()

  // 初始化服务
  auth = useAuth()

  // 检查认证状态（plugin已经初始化过了）

  if (!auth.isAuthenticated.value) {
    navigateToCpuWeb('login', '/voicehub/dashboard')
    return
  }

  // 检查用户是否有访问后台的权限
  if (!permissions.canAccessAdmin.value) {
    await navigateTo('/')
    return
  }

  currentUser.value = auth.user.value

  // 设置默认页面
  const userPages = permissions.getUserPages.value
  if (userPages.length > 0 && !userPages.includes(activeTab.value)) {
    activeTab.value = userPages[0]
  }

  // 设置初始页面标题
  if (typeof document !== 'undefined') {
    document.title = dynamicTitle.value
  }
})

onUnmounted(() => {
  wideScreen?.removeEventListener('change', syncLayout)
  darkScheme?.removeEventListener('change', syncAppearance)
  window.removeEventListener('storage', syncAppearance)
})
</script>

<style scoped>
/* VoiceHub 独立打包。与主站拾间 AI 的中性色、断点和导航尺寸一致。 */
.admin-page {
  --sj-bg: #faf9f5;
  --sj-card: #fff;
  --sj-inset: #f3f1eb;
  --sj-text: #1f1e1d;
  --sj-sub: #4a4844;
  --sj-muted: #73716a;
  --sj-line: rgb(31 30 29 / 10%);
  --sj-fill: rgb(61 57 41 / 7%);
  --sj-hover: rgb(61 57 41 / 5%);
  --sj-accent: #08776b;
  --sj-scrim: rgb(31 30 29 / 30%);
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  background: var(--sj-bg);
  color: var(--sj-text);
}
.admin-page.is-dark {
  --sj-bg: #262624;
  --sj-card: #30302e;
  --sj-inset: #1f1e1d;
  --sj-text: #faf9f5;
  --sj-sub: #d1cfc5;
  --sj-muted: #a6a39a;
  --sj-line: rgb(250 249 245 / 10%);
  --sj-fill: rgb(250 249 245 / 8%);
  --sj-hover: rgb(250 249 245 / 5%);
  --sj-accent: #38d3be;
  --sj-scrim: rgb(0 0 0 / 50%);
  color-scheme: dark;
}
.admin-layout {
  display: flex;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  padding-inline: env(safe-area-inset-left, 0px) env(safe-area-inset-right, 0px);
}
.admin-panel { flex: none; width: 256px; min-height: 0; }
dialog.admin-panel {
  position: fixed;
  inset: 0;
  width: 100%;
  max-width: none;
  height: 100%;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
}
dialog.admin-panel::backdrop { background: var(--sj-scrim); }
.admin-main { display: flex; flex: 1; min-width: 0; min-height: 0; flex-direction: column; }
.admin-header {
  display: flex;
  flex: none;
  align-items: center;
  min-height: calc(52px + env(safe-area-inset-top, 0px));
  padding: env(safe-area-inset-top, 0px) 24px 0;
}
.admin-header h1 { margin: 0 4px; font-size: 16px; line-height: 1.4; font-weight: 600; }
.header-icon, .admin-back-to-top {
  display: grid;
  width: 44px;
  height: 44px;
  place-items: center;
  color: var(--sj-sub);
  background: transparent;
  text-decoration: none;
  border: none;
  border-radius: 10px;
  cursor: pointer;
}
.admin-layout :deep(:is(a, button):focus-visible) { outline: 2px solid var(--sj-accent); outline-offset: -2px; }
.admin-content-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-gutter: stable both-edges;
}
.admin-body {
  box-sizing: border-box;
  max-width: 1360px;
  margin-inline: auto;
  padding: 16px 24px calc(40px + env(safe-area-inset-bottom, 0px));
}
.admin-back-to-top {
  position: fixed;
  z-index: 20;
  right: max(16px, env(safe-area-inset-right, 0px));
  bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  border-radius: 50%;
  background: var(--sj-card);
  color: var(--sj-accent);
  box-shadow: 0 2px 10px rgb(0 0 0 / 12%), inset 0 0 0 1px var(--sj-line);
}
:global(html.voicehub-admin-viewport),
:global(body.voicehub-admin-viewport),
:global(body.voicehub-admin-viewport #__nuxt),
:global(body.voicehub-admin-viewport .app),
:global(body.voicehub-admin-viewport .main-content) {
  height: 100%;
  min-height: 0;
  overflow: hidden;
  overscroll-behavior: none;
}

@media (max-width: 1023px) {
  .admin-header { padding-inline: 6px 10px; min-height: calc(48px + env(safe-area-inset-top, 0px)); }
  .admin-content-scroll { scrollbar-gutter: auto; }
  .admin-body { padding: 10px 16px calc(32px + env(safe-area-inset-bottom, 0px)); }
  .admin-body--schedule { padding-bottom: calc(88px + env(safe-area-inset-bottom, 0px)); }
  .admin-body :deep(input:not([type="checkbox"], [type="radio"], [type="range"])),
  .admin-body :deep(textarea),
  .admin-body :deep(select) { font-size: 16px; }
  .admin-body :deep(button:not([role="switch"])) { min-height: 44px; }
}
@media (prefers-reduced-motion: reduce) {
  .admin-page :deep(:is(.animate-ping, .animate-pulse)) { animation: none; }
}
@media (prefers-reduced-motion: no-preference) {
  dialog[open].admin-panel :deep(.admin-sidebar) { animation: enter-panel 220ms cubic-bezier(.2, .8, .2, 1); }
}
@keyframes enter-panel { from { opacity: 0; transform: translateX(-16px); } }

/* 管理面板沿用 Tailwind 的中性色工具类，覆盖公开页的固定浅色主题。 */
.admin-page .admin-body :deep(:is(.bg-zinc-950, [class*='bg-zinc-950/'], [class~='bg-[#f8fbf5]'])) { background-color: var(--sj-inset) !important; }
.admin-page .admin-body :deep(:is(.bg-zinc-900, [class*='bg-zinc-900/'], .bg-white)) { background-color: var(--sj-card) !important; }
.admin-page .admin-body :deep(:is(.bg-zinc-800, [class*='bg-zinc-800/'])) { background-color: var(--sj-fill) !important; }
.admin-page .admin-body :deep(:is([class*='border-zinc-'], [class~='border-[#d5dfcd]'], [class~='border-[#cfdbc7]'])) { border-color: var(--sj-line) !important; }
.admin-page .admin-body :deep(:is(.text-zinc-100, .text-zinc-200, .text-zinc-800, [class~='text-[#1f2a1f]'])) { color: var(--sj-text) !important; }
.admin-page .admin-body :deep(:is(.text-zinc-300, .text-zinc-400, .text-zinc-700, [class~='text-[#526452]'])) { color: var(--sj-sub) !important; }
.admin-page .admin-body :deep(:is(.text-zinc-500, .text-zinc-600, [class~='text-[#6c7c6c]'])) { color: var(--sj-muted) !important; }
.admin-page .admin-body :deep(:is([class~='text-[#2f7d4f]'], [class*='text-blue-'])) { color: var(--sj-accent) !important; }
.admin-page .admin-body :deep(:is(.bg-blue-600, .bg-blue-700, [class~='bg-[#2f7d4f]'])) { background-color: #08776b !important; color: #fff !important; }
.admin-page .admin-body :deep(:is(.bg-blue-600, .bg-blue-700):hover) { background-color: #086259 !important; }
.admin-page .admin-body :deep(:is(.shadow-lg, .shadow-xl, .shadow-2xl)) { box-shadow: none !important; }
</style>
