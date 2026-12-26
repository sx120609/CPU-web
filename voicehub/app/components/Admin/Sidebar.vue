<template>
  <aside class="admin-sidebar" aria-label="药苑之声控制台">
    <header class="sidebar-title">
      <NuxtLink class="sidebar-icon" to="/" title="返回药苑之声" aria-label="返回药苑之声">
        <ChevronLeft :size="18" />
      </NuxtLink>
      <strong>{{ siteTitle || '药苑之声' }}</strong>
      <button v-if="isOpen" class="sidebar-icon" type="button" aria-label="关闭侧栏" @click="emit('close')">
        <X :size="18" />
      </button>
    </header>
    <nav aria-label="管理分区">
      <section v-for="group in visibleGroups" :key="group.section">
        <h2>{{ group.section }}</h2>
        <button
          v-for="item in group.items"
          :key="item.id"
          type="button"
          class="sidebar-link"
          :aria-current="activeTab === item.id ? 'page' : undefined"
          @click="emit('navigate', item.id)"
        >
          <component :is="item.icon" :size="16" aria-hidden="true" />
          {{ item.label }}
        </button>
      </section>
    </nav>
    <footer>
      <img v-if="currentUser?.avatar && !avatarError" :src="currentUser.avatar" alt="" @error="avatarError = true">
      <span v-else class="initial">{{ (currentUser?.name || '管').charAt(0) }}</span>
      <div class="user">
        <strong>{{ currentUser?.name || '管理员' }}</strong>
        <small>{{ getRoleDisplayName(currentUser?.role) }}</small>
      </div>
      <button class="sidebar-icon" type="button" title="返回药大拾间" aria-label="返回药大拾间" @click="emit('logout')">
        <LogOut :size="16" />
      </button>
    </footer>
  </aside>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { LayoutDashboard, CalendarDays, Music2, BarChart3, Bell, LogOut, Globe, ChevronLeft, X } from 'lucide-vue-next'

const avatarError = ref(false)
const props = defineProps({
  isOpen: Boolean,
  activeTab: String,
  currentUser: Object,
  permissions: Object,
  siteTitle: String
})
const emit = defineEmits(['navigate', 'close', 'logout'])
watch(() => props.currentUser?.avatar, () => { avatarError.value = false })

const menuGroups = [
  {
    section: '概览',
    items: [{ icon: LayoutDashboard, label: '数据概览', id: 'overview' }]
  },
  {
    section: '内容管理',
    items: [
      { icon: CalendarDays, label: '排期管理', id: 'schedule' },
      { icon: Music2, label: '歌曲管理', id: 'songs' },
      { icon: BarChart3, label: '数据分析', id: 'data-analysis', permissionId: 'data-analysis' }
    ]
  },
  {
    section: '系统管理',
    items: [
      { icon: Bell, label: '主站通知', id: 'notifications' },
      { icon: Globe, label: '站点配置', id: 'site-config' },
      { icon: Music2, label: 'QQ 音乐', id: 'qq-music' }
    ]
  }
]

const visibleGroups = computed(() => menuGroups
  .map(group => ({ ...group, items: group.items.filter(item => props.permissions?.canAccessPage(item.permissionId || item.id)) }))
  .filter(group => group.items.length))

const getRoleDisplayName = (role) => {
  const roleNames = {
    USER: '普通用户',
    SONG_ADMIN: '歌曲管理员',
    ADMIN: '管理员',
    SUPER_ADMIN: '超级管理员'
  }
  return roleNames[role] || role
}
</script>

<style scoped>
.admin-sidebar {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: calc(10px + env(safe-area-inset-top, 0px)) 10px calc(12px + env(safe-area-inset-bottom, 0px));
  gap: 10px;
  background: var(--sj-inset);
  color: var(--sj-text);
}
.sidebar-title, footer { display: flex; align-items: center; gap: 4px; }
.sidebar-title strong, .user strong { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.sidebar-title strong { flex: 1; font-size: 16px; }
.sidebar-icon, .sidebar-link {
  display: flex;
  align-items: center;
  background: transparent;
  border: 0;
  border-radius: 10px;
  cursor: pointer;
  text-decoration: none;
  transition: background-color 160ms;
}
.sidebar-icon { flex: none; justify-content: center; width: 36px; height: 36px; color: var(--sj-sub); }
nav { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
section + section { margin-top: 14px; }
h2 { margin: 2px 10px 4px; color: var(--sj-sub); font-size: 12px; line-height: 1.55; font-weight: 400; }
.sidebar-link { width: 100%; gap: 10px; padding: 8px 10px; color: inherit; font-size: 13px; line-height: 1.6; text-align: left; }
.sidebar-link svg { color: var(--sj-sub); }
.sidebar-link[aria-current] { background: var(--sj-fill); font-weight: 500; }
.sidebar-link[aria-current] svg { color: var(--sj-accent); }
footer { gap: 10px; padding: 10px 0 0 8px; border-top: 1px solid var(--sj-line); }
footer img, .initial { width: 32px; height: 32px; border-radius: 50%; object-fit: cover; }
.initial { display: grid; place-items: center; background: var(--sj-fill); color: var(--sj-accent); font-size: 14px; font-weight: 600; }
.user { min-width: 0; flex: 1; font-size: 13px; }
.user strong, .user small { display: block; }
.user small { color: var(--sj-sub); font-size: 12px; }
@media (hover: hover) {
  .sidebar-icon:hover, .sidebar-link:not([aria-current]):hover { background: var(--sj-hover); }
}
@media (max-width: 1023px) {
  .admin-sidebar {
    width: min(calc(300px + env(safe-area-inset-left, 0px)), 84%);
    padding-left: calc(10px + env(safe-area-inset-left, 0px));
    background: var(--sj-bg);
    box-shadow: 0 8px 30px rgb(0 0 0 / 14%);
  }
}
@media (max-height: 320px) {
  .admin-sidebar { overflow-y: auto; }
  nav { flex: none; overflow: visible; }
}
@media (max-width: 1023px), (pointer: coarse) {
  .sidebar-icon { width: 44px; height: 44px; }
  .sidebar-link { min-height: 44px; font-size: 14px; }
}
@media (prefers-reduced-motion: reduce) {
  .sidebar-icon, .sidebar-link { transition: none; }
}
</style>
