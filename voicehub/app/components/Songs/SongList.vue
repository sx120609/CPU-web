<template>
  <div ref="songListRoot" class="song-list">
    <div class="song-list-header">
      <!-- 移动端搜索栏 -->
      <div class="mobile-search-container mobile-only">
        <div class="search-bar-wrapper">
          <div class="search-icon-box">
            <Icon name="search" :size="18" />
          </div>
          <input
            v-model="searchQuery"
            class="mobile-search-input"
            placeholder="搜索点播记录..."
            type="text"
          >
        </div>

        <div class="mobile-tabs" role="group" aria-label="筛选投稿">
          <button
            v-ripple
            :class="{ active: activeTab === 'all' }"
            :aria-pressed="activeTab === 'all'"
            class="mobile-tab-btn"
            @click="setActiveTab('all')"
          >
            全部投稿
          </button>
          <button
            v-if="isAuthenticated"
            v-ripple
            :class="{ active: activeTab === 'mine' }"
            :aria-pressed="activeTab === 'mine'"
            class="mobile-tab-btn"
            @click="setActiveTab('mine')"
          >
            我的投稿
          </button>
          <button
            v-if="isAuthenticated"
            v-ripple
            :class="{ active: activeTab === 'replays' }"
            :aria-pressed="activeTab === 'replays'"
            class="mobile-tab-btn"
            @click="setActiveTab('replays')"
          >
            我的重播
          </button>
        </div>
      </div>

      <!-- 桌面端操作区域 -->
      <div class="desktop-header-content desktop-only">
        <div class="tab-controls" role="group" aria-label="筛选投稿">
          <button
            v-ripple
            :class="{ active: activeTab === 'all' }"
            :aria-pressed="activeTab === 'all'"
            class="tab-button"
            @click="setActiveTab('all')"
          >
            全部投稿
          </button>
          <button
            v-if="isAuthenticated"
            v-ripple
            :class="{ active: activeTab === 'mine' }"
            :aria-pressed="activeTab === 'mine'"
            class="tab-button"
            @click="setActiveTab('mine')"
          >
            我的投稿
          </button>
          <button
            v-if="isAuthenticated"
            v-ripple
            :class="{ active: activeTab === 'replays' }"
            :aria-pressed="activeTab === 'replays'"
            class="tab-button"
            @click="setActiveTab('replays')"
          >
            我的重播
          </button>
        </div>

        <div class="search-actions">
          <div class="search-box">
            <input
              v-model="searchQuery"
              class="search-input"
              placeholder="输入想要搜索的歌曲"
              type="text"
            >
            <span class="search-icon">🔍</span>
          </div>

          <!-- 添加刷新按钮 - 使用SVG图标 -->
          <button
            :disabled="loading"
            :title="loading ? '正在刷新...' : '刷新歌曲列表'"
            class="refresh-button"
            @click="handleRefresh"
          >
            <svg
              :class="{ rotating: loading }"
              class="refresh-icon"
              fill="none"
              height="16"
              stroke="currentColor"
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              viewBox="0 0 24 24"
              width="16"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2"
              />
            </svg>
          </button>
        </div>
      </div>
      <!-- desktop-header-content -->
    </div>

    <div class="song-list-filters" aria-label="歌曲筛选和排序">
      <div class="filter-main-row">
        <div class="status-filter" role="group" aria-label="按歌曲状态筛选">
          <button
            v-for="option in statusOptions"
            :key="option.value"
            :aria-pressed="statusFilter === option.value"
            :class="{ active: statusFilter === option.value }"
            class="status-chip"
            type="button"
            @click="statusFilter = option.value"
          >
            {{ option.label }}
            <span class="status-chip-count">{{ option.count }}</span>
          </button>
        </div>

        <div class="filter-tools">
          <span class="filter-summary">
            <span class="filter-result-count">共 {{ displayedSongs.length }} 首</span>
            <button
              v-if="hasSongFilters"
              class="clear-filter-button"
              type="button"
              @click="clearSongFilters"
            >
              清除筛选
            </button>
          </span>

          <button
            v-if="hasMoreFilters"
            :aria-expanded="showMoreFilters"
            :class="{ active: showMoreFilters || activeMoreFilterCount > 0 }"
            class="more-filter-button"
            type="button"
            @click="showMoreFilters = !showMoreFilters"
          >
            <svg
              fill="none"
              height="14"
              stroke="currentColor"
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              viewBox="0 0 24 24"
              width="14"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path d="M3 5h18M7 12h10M10 19h4" />
            </svg>
            筛选
            <span v-if="activeMoreFilterCount > 0" class="more-filter-badge">
              {{ activeMoreFilterCount }}
            </span>
          </button>

          <select v-model="sortMode" aria-label="歌曲排序方式" class="sort-select">
            <option v-for="option in sortOptions" :key="option.value" :value="option.value">
              {{ option.label }}
            </option>
          </select>
        </div>
      </div>

      <div v-if="hasMoreFilters && showMoreFilters" class="filter-more-row">
        <label v-if="showSemesterFilter" class="filter-control">
          <span>学期</span>
          <select v-model="semesterFilter" aria-label="按学期筛选">
            <option value="all">全部学期</option>
            <option v-for="semester in semesterOptions" :key="semester" :value="semester">
              {{ semester }}
            </option>
          </select>
        </label>

        <label v-if="showPlatformFilter" class="filter-control">
          <span>音源</span>
          <select v-model="platformFilter" aria-label="按音源筛选">
            <option value="all">全部音源</option>
            <option v-for="platform in platformOptions" :key="platform.value" :value="platform.value">
              {{ platform.label }}
            </option>
          </select>
        </label>
      </div>
    </div>

    <!-- 使用Transition组件包裹所有内容 -->
    <Transition mode="out-in" name="tab-switch">
      <div v-if="loading" :key="'loading'" class="loading">加载中...</div>

      <div v-else-if="error" :key="'error'" class="error">
        {{ error }}
      </div>

      <div v-else-if="displayedSongs.length === 0" :key="'empty-' + activeTab" class="empty">
        <template v-if="hasSongFilters">
          <p class="empty-filtered-text">没有符合条件的歌曲</p>
          <button class="clear-filter-button" type="button" @click="clearSongFilters">
            清除筛选
          </button>
        </template>
        <template v-else>
          {{
            activeTab === 'mine'
              ? '您还没有投稿歌曲，马上去点歌吧！'
              : activeTab === 'replays'
                ? '您还没有申请重播的歌曲，去看看已经播放过的歌吧！'
                : '暂无歌曲，马上去点歌吧！'
          }}
        </template>
      </div>

      <div v-else :key="'songs-' + activeTab" class="songs-container">
        <TransitionGroup class="song-cards" name="page" tag="div">
          <div
            v-for="song in paginatedSongs"
            :key="song.id"
            :class="{
              played: song.played,
              scheduled: song.scheduled,
              focused: isSongFocused(song.id),
              playing: isCurrentPlaying(song.id)
            }"
            class="song-card"
            @click="handleSongCardClick(song)"
          >
            <!-- 歌曲卡片主体 -->
            <div class="song-card-main">
              <!-- 添加歌曲封面 -->
              <div class="song-cover" @click.stop="togglePlaySong(song)">
                <template v-if="song.cover">
                  <img
                    :alt="song.title"
                    :src="convertToHttps(song.cover)"
                    class="cover-image"
                    referrerpolicy="no-referrer"
                    @error="handleImageError($event, song)"
                  >
                </template>
                <div v-else class="text-cover">
                  {{ getFirstChar(song.title) }}
                </div>
                <!-- 添加播放按钮 (仅桌面端显示) -->
                <div
                  v-if="(song.musicPlatform && song.musicId) || song.playUrl"
                  class="play-button-overlay"
                >
                  <button :title="isCurrentPlaying(song.id) ? '暂停' : '播放'" class="play-button">
                    <Icon v-if="isCurrentPlaying(song.id)" :size="16" color="white" name="pause" />
                    <Icon v-else :size="16" color="white" name="play" />
                  </button>
                </div>
              </div>

              <div class="song-info">
                <h3 :title="song.title + ' - ' + song.artist" class="song-title">
                  <span class="song-title-text">{{ song.title }} - {{ song.artist }}</span>
                  <span
                    v-if="song.played"
                    :title="
                      song.scheduleDate
                        ? `播放日期：${formatScheduleDate(song.scheduleDate)}`
                        : '已播放'
                    "
                    class="played-tag"
                  >
                    已播放
                  </span>
                  <span
                    v-else-if="song.scheduled"
                    :title="
                      song.scheduleDate
                        ? `排期日期：${formatScheduleDate(song.scheduleDate)}`
                        : '已排期'
                    "
                    class="scheduled-tag"
                  >
                    已排期
                  </span>
                  <span v-else-if="song.isReplay" title="重播歌曲" class="replay-tag"> 重播 </span>
                </h3>
                <div class="song-meta">
                  <span
                    :title="
                      '投稿人: ' + song.requester
                    "
                    class="requester"
                  >
                    <template v-if="song.isReplay">
                      重播申请 ({{ song.replayRequestCount || 0 }})：{{
                        song.replayRequesters
                          ? song.replayRequesters
                              .map((r) => r.name)
                              .slice(0, 3)
                              .join(', ') + (song.replayRequesters.length > 3 ? '...' : '')
                          : ''
                      }}
                    </template>
                    <template v-else>
                      投稿人：{{ song.requester }}
                    </template>
                  </span>
                </div>
              </div>

              <!-- 热度和点赞按钮区域 -->
              <div class="action-area">
                <!-- 热度展示 -->
                <div class="vote-count">
                  <span class="count">{{ song.voteCount }}</span>
                  <span class="label">热度</span>
                </div>

                <!-- 点赞按钮 -->
                <div class="like-button-wrapper">
                  <button
                    :class="{
                      liked: song.voted,
                      disabled: isVoteButtonDisabled(song)
                    }"
                    :disabled="isVoteButtonDisabled(song)"
                    :title="getVoteButtonTitle(song)"
                    :aria-label="getVoteButtonTitle(song)"
                    class="like-button"
                    @click.stop="handleVote(song)"
                  >
                    <Icon name="thumbs-up" :size="18" aria-hidden="true" />
                  </button>
                </div>

                <!-- 评论按钮 -->
                <div class="comment-button-wrapper">
                  <button
                    title="查看歌曲评论"
                    :aria-label="'查看歌曲评论（' + (song.commentCount || 0) + '）'"
                    class="comment-button"
                    @click.stop="openSongComments(song)"
                  >
                    <Icon name="message-circle" :size="16" />
                    <span v-if="song.commentCount" class="comment-badge">{{ song.commentCount > 99 ? '99+' : song.commentCount }}</span>
                  </button>
                </div>
              </div>
            </div>

            <!-- Advice must occupy its own full-width row, outside the fixed-height song header. -->
            <SongAdviceCard
              v-if="isMySong(song) && reviewAdvice[song.id] && !song.played"
              :song-title="`${song.title} - ${song.artist}`"
              :advice="reviewAdvice[song.id]"
              :busy="reviewActing.includes(song.id)"
              :error="reviewActionErrors[song.id]"
              @action="handleReviewAdvice(song.id, $event)"
            />

            <!-- 投稿时间和撤销按钮 -->
            <div class="submission-footer">
              <div class="submission-time">投稿时间：{{ song.requestedAt }}</div>

              <div class="submission-actions">
                <button
                  v-if="isMySong(song) && !song.played && !song.scheduled && !reviewAdvice[song.id]?.requiresConfirmation"
                  :disabled="actionInProgress || props.loading"
                  title="撤回投稿"
                  class="withdraw-button"
                  @click.stop="handleWithdraw(song)"
                >
                  撤回投稿
                </button>

                <!-- 申请/取消重播按钮 -->
                <template v-if="song.played && isAuthenticated">
                  <button
                    v-if="shouldShowCancelButton(song)"
                    :disabled="actionInProgress || props.loading"
                    class="withdraw-button replay-cancel-btn"
                    title="撤回重播申请"
                    @click.stop="handleCancelReplay(song)"
                  >
                    撤回申请
                  </button>
                  <button
                    v-else-if="enableReplayRequests && shouldShowRequestButton(song)"
                    :disabled="isReplayButtonDisabled(song)"
                    class="withdraw-button replay-request-btn"
                    :title="getReplayButtonTitle(song)"
                    @click.stop="handleRequestReplay(song)"
                  >
                    {{ getReplayButtonText(song) }}
                  </button>
                </template>
              </div>
            </div>
          </div>
        </TransitionGroup>

        <!-- 分页控件 -->
        <Pagination
          v-model:current-page="currentPage"
          :total-pages="totalPages"
          :total-items="displayedSongs.length"
          item-name="首歌曲"
          @change="handlePageChange"
        />

        <!-- 确认对话框 -->
        <ConfirmDialog
          :show="confirmDialog.show"
          :title="confirmDialog.title"
          :message="confirmDialog.message"
          :type="confirmDialog.type"
          :loading="actionInProgress || props.loading"
          @confirm="confirmAction"
          @cancel="cancelConfirm"
        />

        <SongCommentsModal
          :show="songCommentsDialog.show"
          :song="songCommentsDialog.song"
          :comments="songCommentsDialog.comments"
          :loading="songCommentsDialog.loading"
          :error="songCommentsDialog.error"
          :submitting="songCommentsDialog.submitting"
          :deleting="songCommentsDialog.deleting"
          :is-authenticated="isAuthenticated"
          :current-user-id="currentUserId"
          :is-admin-user="isAdminUser"
          @close="closeSongCommentsDialog"
          @submit="submitSongComment"
          @delete="deleteSongComment"
          @refresh="refreshSongComments"
        />
      </div>
    </Transition>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useSongReviewAdvice } from '~/composables/useSongReviewAdvice'
import { useAuth } from '~/composables/useAuth'
import { useAudioPlayer } from '~/composables/useAudioPlayer'
import { useMusicSources } from '~/composables/useMusicSources'
import { useAudioQuality } from '~/composables/useAudioQuality'
import { useSongs } from '~/composables/useSongs'
import { useSiteConfig } from '~/composables/useSiteConfig'
import Icon from '~/components/UI/Icon.vue'
import Pagination from '~/components/UI/Common/Pagination.vue'
import ConfirmDialog from '~/components/UI/ConfirmDialog.vue'
import SongAdviceCard from '~/components/Songs/SongAdviceCard.vue'
import SongCommentsModal from '~/components/Songs/SongCommentsModal.vue'
import { convertToHttps } from '~/utils/url'
import { isBilibiliSong } from '~/utils/bilibiliSource'

import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'

const props = defineProps({
  songs: {
    type: Array,
    default: () => []
  },
  loading: {
    type: Boolean,
    default: false
  },
  error: {
    type: String,
    default: ''
  },
  isAdmin: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits([
  'vote',
  'withdraw',
  'cancelReplay',
  'requestReplay',
  'refresh'
])
const voteInProgress = ref(false)
const actionInProgress = ref(false)
const sortMode = ref('popularity') // popularity | newest | oldest | title | artist
const showMoreFilters = ref(false)
const searchQuery = ref('') // 搜索查询
const activeTab = ref('all') // 默认显示全部投稿
const statusFilter = ref('all')
const semesterFilter = ref('all')
const platformFilter = ref('all')
const auth = useAuth()
const { enableReplayRequests } = useSiteConfig()
const isAuthenticated = computed(() => auth && auth.isAuthenticated && auth.isAuthenticated.value)
const currentUserId = computed(() => auth?.user?.value?.id || null)
const { advice: reviewAdvice, refresh: refreshReviewAdvice, act: actOnReviewAdvice, acting: reviewActing, actionErrors: reviewActionErrors } = useSongReviewAdvice(currentUserId)
const handleReviewAdvice = async (songId, action) => {
  if (await actOnReviewAdvice(reviewAdvice.value[songId], action)) emit('refresh')
}
watch(() => props.songs, () => { if (import.meta.client) refreshReviewAdvice() })
const isAdminUser = computed(() => {
  const role = auth?.user?.value?.role
  return props.isAdmin || ['SUPER_ADMIN', 'ADMIN', 'SONG_ADMIN'].includes(role)
})

// 焦点状态管理
const focusedSongId = ref(null)
const adviceRoute = useRoute()
let adviceLinkHandled = false
watch([() => props.songs, currentUserId], () => {
  const target = Number(adviceRoute.query.reviewSong)
  if (adviceLinkHandled || !target || !currentUserId.value) return
  const song = props.songs.find(s => s.id === target && s.requesterId === currentUserId.value)
  if (song) { activeTab.value = 'mine'; searchQuery.value = song.title; focusedSongId.value = target; adviceLinkHandled = true }
}, { immediate: true })

// 处理歌曲卡片焦点切换
const handleSongCardClick = (song) => {
  // 如果点击的是当前已获得焦点的歌曲，则取消焦点
  if (focusedSongId.value === song.id) {
    focusedSongId.value = null
  } else {
    // 否则设置新的焦点歌曲
    focusedSongId.value = song.id
  }
}

// 判断歌曲是否获得焦点
const isSongFocused = (songId) => {
  return focusedSongId.value === songId
}

// 获取完整歌曲数据源
const songsComposable = useSongs()
const { playTimeEnabled } = useSongs()

// 音频播放相关
const audioPlayer = useAudioPlayer()

// 分页相关
const currentPage = ref(1)
const pageSize = ref(12) // 每页显示12首歌曲，适合横向布局
const isMobile = ref(false)
const songListRoot = ref(null)

const handlePageChange = () => {
  requestAnimationFrame(() => {
    songListRoot.value?.scrollIntoView({
      behavior: 'auto',
      block: 'start'
    })
  })
}

// 切换活动标签
const setActiveTab = (tab) => {
  if (activeTab.value === tab) return // 如果点击的是当前标签，不执行切换
  activeTab.value = tab
  currentPage.value = 1 // 重置为第一页
}

// 检测设备是否为移动设备
const checkMobile = () => {
  isMobile.value = window.innerWidth < 768
}

// 组件挂载和卸载时添加/移除窗口大小变化监听
onMounted(async () => {
  checkMobile()
  window.addEventListener('resize', checkMobile)

  await fetchSongCommentCounts(paginatedSongs.value.map((song) => song.id))
  startCommentCountPolling()
})

onUnmounted(() => {
  window.removeEventListener('resize', checkMobile)
  stopCommentCountPolling()
  stopCommentsDialogPolling()
})

// 监听搜索、筛选和排序变化，重置分页
watch([searchQuery, statusFilter, semesterFilter, platformFilter, sortMode], () => {
  currentPage.value = 1
})

dayjs.extend(utc)
dayjs.extend(timezone)

const BEIJING_TIMEZONE = 'Asia/Shanghai'

// 确认对话框
const confirmDialog = ref({
  show: false,
  title: '',
  message: '',
  type: 'warning', // 'warning', 'danger', 'info', 'success'
  action: '',
  data: null
})

// 歌曲评论弹窗状态
const songCommentsDialog = ref({
  show: false,
  song: null,
  comments: [],
  loading: false,
  submitting: false,
  deleting: false,
  error: ''
})

let commentCountPollTimer = null
let commentsDialogPollTimer = null

// 格式化日期为 X年X月X日
const formatDate = (dateString) => {
  if (!dateString) return '未知时间'
  return dayjs(dateString).tz(BEIJING_TIMEZONE).format('YYYY年M月D日')
}

// 格式化日期为 X年X月X日 HH:MM
const formatDateTime = (dateString) => {
  if (!dateString) return '未知时间'
  return dayjs(dateString).tz(BEIJING_TIMEZONE).format('YYYY年M月D日 HH:mm')
}

// 根据播出时段功能开启状态格式化排期日期
const formatScheduleDate = (dateString) => {
  if (!dateString) return ''
  // 如果播出时段功能开启，显示完整的日期时间
  if (playTimeEnabled.value) {
    return formatDateTime(dateString)
  }
  // 如果播出时段功能未开启，只显示日期
  return formatDate(dateString)
}

// 判断是否是自己投稿的歌曲
const isMySong = (song) => {
  return auth && auth.user && auth.user.value && song.requesterId === auth.user.value.id
}

const normalizePlatform = (song) => {
  const platform = String(song?.musicPlatform || '').trim().toLowerCase()
  if (!platform) return 'other'
  if (platform === 'tencent' || platform === 'qq' || platform === 'qqmusic') return 'tencent'
  if (platform === 'bilibili') return 'bilibili'
  if (platform.includes('netease')) return 'netease'
  return platform
}

const platformLabels = {
  netease: '网易云音乐',
  tencent: 'QQ 音乐',
  bilibili: '哔哩哔哩',
  other: '其他音源'
}

const semesterOptions = computed(() => {
  const values = new Set(
    (props.songs || [])
      .map((song) => String(song?.semester || '').trim())
      .filter(Boolean)
  )
  return [...values].sort((a, b) => b.localeCompare(a, 'zh-CN', { numeric: true }))
})

const platformOptions = computed(() => {
  const values = new Set((props.songs || []).map(normalizePlatform))
  return [...values]
    .sort((a, b) => (platformLabels[a] || a).localeCompare(platformLabels[b] || b, 'zh-CN'))
    .map((value) => ({ value, label: platformLabels[value] || value }))
})

const sortOptions = [
  { value: 'popularity', label: '热度最高' },
  { value: 'newest', label: '最新投稿' },
  { value: 'oldest', label: '最早投稿' },
  { value: 'title', label: '按歌名' },
  { value: 'artist', label: '按歌手' }
]

const isPendingSong = (song) => !song.played && !song.scheduled
const isScheduledSong = (song) => !song.played && Boolean(song.scheduled)
const isPlayedSong = (song) => Boolean(song.played)
const statusMatchers = {
  pending: isPendingSong,
  scheduled: isScheduledSong,
  played: isPlayedSong
}

// 只有一个可选值的筛选项没有意义，不展示
const showSemesterFilter = computed(() => semesterOptions.value.length > 1)
const showPlatformFilter = computed(() => platformOptions.value.length > 1)
const hasMoreFilters = computed(() => showSemesterFilter.value || showPlatformFilter.value)
const activeMoreFilterCount = computed(
  () => Number(semesterFilter.value !== 'all') + Number(platformFilter.value !== 'all')
)

// 标签页和排序方式不算筛选条件，清除筛选时保持不变
const hasSongFilters = computed(() => Boolean(
  searchQuery.value.trim() ||
  statusFilter.value !== 'all' ||
  activeMoreFilterCount.value > 0
))

const clearSongFilters = () => {
  searchQuery.value = ''
  statusFilter.value = 'all'
  semesterFilter.value = 'all'
  platformFilter.value = 'all'
}

// 标签页、学期、音源和搜索过滤后的歌曲；各状态的数量基于它统计
const baseSongs = computed(() => {
  if (!props.songs) return []

  let result = [...props.songs]

  if (activeTab.value === 'mine') {
    result = result.filter((song) => isMySong(song))
  } else if (activeTab.value === 'replays') {
    result = result.filter((song) => song.replayRequested || song.replayRequestStatus === 'PENDING')
  }

  if (semesterFilter.value !== 'all') {
    result = result.filter((song) => String(song.semester || '').trim() === semesterFilter.value)
  }

  if (platformFilter.value !== 'all') {
    result = result.filter((song) => normalizePlatform(song) === platformFilter.value)
  }

  if (searchQuery.value.trim()) {
    const query = searchQuery.value.toLowerCase().trim()
    result = result.filter(
      (song) =>
        String(song.title || '').toLowerCase().includes(query) ||
        String(song.artist || '').toLowerCase().includes(query) ||
        String(song.requester || '').toLowerCase().includes(query)
    )
  }

  return result
})

const statusOptions = computed(() => [
  { value: 'all', label: '全部', count: baseSongs.value.length },
  { value: 'pending', label: '待排期', count: baseSongs.value.filter(isPendingSong).length },
  { value: 'scheduled', label: '已排期', count: baseSongs.value.filter(isScheduledSong).length },
  { value: 'played', label: '已播放', count: baseSongs.value.filter(isPlayedSong).length }
])

const submittedAt = (song) => new Date(song.createdAt).getTime() || 0
const compareText = (key) => (a, b) =>
  String(a[key] || '').localeCompare(String(b[key] || ''), 'zh-CN', {
    numeric: true,
    sensitivity: 'base'
  })
const songComparators = {
  // 热度相同的先投稿的在前
  popularity: (a, b) =>
    Number(b.voteCount || 0) - Number(a.voteCount || 0) || submittedAt(a) - submittedAt(b),
  newest: (a, b) => submittedAt(b) - submittedAt(a),
  oldest: (a, b) => submittedAt(a) - submittedAt(b),
  title: compareText('title'),
  artist: compareText('artist')
}

// 应用状态筛选和排序
const displayedSongs = computed(() => {
  const matcher = statusMatchers[statusFilter.value]
  const result = matcher ? baseSongs.value.filter(matcher) : [...baseSongs.value]
  const compare = songComparators[sortMode.value] || songComparators.popularity

  // 默认热度排序保留“待排期 → 已排期 → 已播放”的收听优先级；其他排序按用户选择全局排列。
  if (sortMode.value === 'popularity' && statusFilter.value === 'all') {
    return [isPendingSong, isScheduledSong, isPlayedSong].flatMap((match) =>
      result.filter(match).sort(compare)
    )
  }

  return result.sort(compare)
})
// 计算总页数
const totalPages = computed(() => {
  return Math.max(1, Math.ceil(displayedSongs.value.length / pageSize.value))
})

// 获取当前页的歌曲
const paginatedSongs = computed(() => {
  const startIndex = (currentPage.value - 1) * pageSize.value
  const endIndex = startIndex + pageSize.value
  return displayedSongs.value.slice(startIndex, endIndex)
})

// 计算分页显示的页码
// 处理投票
// 检查点赞按钮是否应该禁用
const isVoteButtonDisabled = (song) => {
  // 仅在请求处理中禁用，其他情况允许点击后给出明确提示
  return voteInProgress.value || props.loading || !song
}

// 获取点赞按钮标题（tooltip）
const getVoteButtonTitle = (song) => {
  if (!song) return '点赞'

  // 已点赞时优先显示“可取消”，避免被学期/排期提示覆盖
  if (song.voted) {
    return '点击取消点赞'
  }

  // 检查状态
  if (song.played) {
    return '已播放的歌曲不能点赞'
  }
  if (song.scheduled) {
    return '已排期的歌曲不能点赞'
  }

  // 检查是否是自己的歌曲
  if (isMySong(song)) {
    return '不允许自己给自己点赞'
  }

  return '点赞'
}

const resolveSongId = (song) => {
  const songId = Number(song?.songId ?? song?.id)
  if (!Number.isInteger(songId) || songId <= 0) {
    return null
  }
  return songId
}

const handleVote = async (song) => {
  // 检查用户是否登录
  if (!isAuthenticated.value) {
    if (window.$showNotification) {
      window.$showNotification('请先登录后再点赞', 'error')
    }
    return
  }

  const isUnvote = !!song.voted

  // 仅“新增点赞”需要校验状态/是否本人投稿；取消点赞允许直接执行
  if (!isUnvote) {
    // 检查歌曲状态
    if (song.played || song.scheduled) {
      if (window.$showNotification) {
        window.$showNotification(
          song.played ? '已播放的歌曲不能点赞' : '已排期的歌曲不能点赞',
          'error'
        )
      }
      return
    }

    // 检查是否是自己的歌曲
    if (isMySong(song)) {
      if (window.$showNotification) {
        window.$showNotification('不允许自己给自己点赞', 'error')
      }
      return
    }
  }

  voteInProgress.value = true
  try {
    const targetSongId = resolveSongId(song)
    if (!targetSongId) {
      if (window.$showNotification) {
        window.$showNotification('歌曲ID无效，无法点赞', 'error')
      }
      return
    }

    emit('vote', {
      songId: targetSongId,
      action: isUnvote ? 'unvote' : 'vote'
    })
  } catch (err) {
    // 投票处理失败
  } finally {
    voteInProgress.value = false
  }
}

// 处理撤回
const handleWithdraw = (song) => {
  if (song.scheduled) {
    return // 已排期的歌曲不能撤回
  }

  if (isMySong(song)) {
    confirmDialog.value = {
      show: true,
      title: '撤回投稿',
      message: `确认撤回歌曲《${song.title}》的投稿吗？`,
      type: 'info',
      action: 'withdraw',
      data: song
    }
  }
}

const handleCancelReplay = (song) => {
  const songId = resolveSongId(song)
  if (!songId) return

  confirmDialog.value = {
    show: true,
    title: '取消重播申请',
    message: `确认取消歌曲《${song.title}》的重播申请吗？`,
    type: 'warning',
    action: 'cancelReplay',
    data: {
      songId,
      title: song.title
    }
  }
}

const handleRequestReplay = (song) => {
  const songId = resolveSongId(song)
  if (!songId) return

  confirmDialog.value = {
    show: true,
    title: '申请重播',
    message: `确认申请重播歌曲《${song.title}》吗？`,
    type: 'info',
    action: 'requestReplay',
    data: {
      songId,
      title: song.title
    }
  }
}

// 获取重播按钮文本
const getReplayButtonText = (song) => {
  if (actionInProgress.value || props.loading) return '处理中...'
  if (!song) return '申请重播'

  // 检查重播申请状态
  if (song.replayRequestStatus === 'REJECTED') {
    // 如果在冷却期内
    if (song.replayRequestCooldownRemaining && song.replayRequestCooldownRemaining > 0) {
      return `已拒绝（${song.replayRequestCooldownRemaining}小时后可重新申请）`
    }
    // 冷却期已过
    return '申请重播'
  }

  if (song.replayRequestStatus === 'FULFILLED') {
    return '已重播'
  }

  if (song.replayRequested || song.replayRequestStatus === 'PENDING') {
    return '撤回申请'
  }

  return '申请重播'
}

// 获取重播按钮标题（tooltip）
const getReplayButtonTitle = (song) => {
  if (!song) return '申请重播'

  // 检查重播申请状态
  if (song.replayRequestStatus === 'REJECTED') {
    if (song.replayRequestCooldownRemaining && song.replayRequestCooldownRemaining > 0) {
      return `申请被拒绝，需要等待 ${song.replayRequestCooldownRemaining} 小时后才能重新申请`
    }
    return '申请重播'
  }

  if (song.replayRequestStatus === 'FULFILLED') {
    return '该歌曲已重播'
  }

  if (song.replayRequested || song.replayRequestStatus === 'PENDING') {
    return '撤回重播申请'
  }

  return '申请重播'
}

// 检查重播按钮是否应该禁用
const isReplayButtonDisabled = (song) => {
  if (actionInProgress.value || props.loading || !song) return true

  // 检查重播申请状态
  if (song.replayRequestStatus === 'REJECTED') {
    // 如果在冷却期内，禁用按钮
    if (song.replayRequestCooldownRemaining && song.replayRequestCooldownRemaining > 0) {
      return true
    }
    // 冷却期已过，允许重新申请
    return false
  }

  if (song.replayRequestStatus === 'FULFILLED') {
    return true
  }

  // PENDING 状态时不禁用，因为可以撤回
  return false
}

// 判断是否应该显示撤回按钮
const shouldShowCancelButton = (song) => {
  if (!song) return false
  // 兼容两种状态来源：
  // 1) 服务端返回 replayRequestStatus = PENDING
  // 2) 前端本地刚申请后仅设置 replayRequested = true
  return song.replayRequested || song.replayRequestStatus === 'PENDING'
}

// 判断是否应该显示申请按钮
const shouldShowRequestButton = (song) => {
  return !shouldShowCancelButton(song)
}

const showToast = (message, type = 'info') => {
  if (window.$showNotification) {
    window.$showNotification(message, type)
  }
}

const normalizeCommentCount = (value) => {
  const parsed = Number(value)
  if (Number.isNaN(parsed) || parsed < 0) {
    return 0
  }
  return parsed
}

const applyCommentCounts = (countsMap = {}) => {
  if (!Array.isArray(props.songs)) return

  props.songs.forEach((song) => {
    const countValue = countsMap[song.id] ?? countsMap[String(song.id)]
    if (countValue !== undefined) {
      song.commentCount = normalizeCommentCount(countValue)
    } else if (song.commentCount === undefined || song.commentCount === null) {
      song.commentCount = 0
    }
  })
}

const fetchSongCommentCounts = async (songIds = []) => {
  const uniqueSongIds = Array.from(
    new Set(
      songIds
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0)
    )
  )

  if (uniqueSongIds.length === 0) {
    applyCommentCounts({})
    return
  }

  try {
    const response = await $fetch('/api/songs/comments/counts', {
      query: {
        songIds: uniqueSongIds.join(',')
      }
    })

    const counts = response?.data?.counts || {}
    applyCommentCounts(counts)
  } catch (error) {
    console.warn('[SongList] 获取评论数失败:', error)
  }
}

const startCommentCountPolling = () => {
  if (commentCountPollTimer) return

  // 只刷新当前页展示的歌曲；页面在后台时跳过
  commentCountPollTimer = setInterval(() => {
    if (document.hidden) return
    fetchSongCommentCounts(paginatedSongs.value.map((song) => song.id))
  }, 15000)
}

const stopCommentCountPolling = () => {
  if (!commentCountPollTimer) return
  clearInterval(commentCountPollTimer)
  commentCountPollTimer = null
}

const loadSongComments = async (songId, silent = false) => {
  if (!songId || Number.isNaN(Number(songId))) return

  if (!silent) {
    songCommentsDialog.value.loading = true
  }
  songCommentsDialog.value.error = ''

  try {
    const response = await $fetch('/api/songs/comments/list', {
      query: { songId }
    })

    const comments = Array.isArray(response?.data?.comments) ? response.data.comments : []
    const total = normalizeCommentCount(response?.data?.total ?? comments.length)

    songCommentsDialog.value.comments = comments

    if (songCommentsDialog.value.song && songCommentsDialog.value.song.id === songId) {
      songCommentsDialog.value.song.commentCount = total
    }
  } catch (error) {
    songCommentsDialog.value.error = '获取评论失败，请稍后重试'
  } finally {
    songCommentsDialog.value.loading = false
  }
}

const startCommentsDialogPolling = (songId) => {
  if (commentsDialogPollTimer) {
    clearInterval(commentsDialogPollTimer)
    commentsDialogPollTimer = null
  }

  commentsDialogPollTimer = setInterval(() => {
    if (document.hidden) return
    if (songCommentsDialog.value.show && songCommentsDialog.value.song?.id === songId) {
      loadSongComments(songId, true)
      fetchSongCommentCounts([songId])
    }
  }, 8000)
}

const stopCommentsDialogPolling = () => {
  if (!commentsDialogPollTimer) return
  clearInterval(commentsDialogPollTimer)
  commentsDialogPollTimer = null
}

const openSongComments = async (song) => {
  songCommentsDialog.value.show = true
  songCommentsDialog.value.song = song
  songCommentsDialog.value.comments = []
  songCommentsDialog.value.error = ''
  songCommentsDialog.value.loading = true
  await loadSongComments(song.id)
  startCommentsDialogPolling(song.id)
}

const closeSongCommentsDialog = () => {
  songCommentsDialog.value.show = false
  songCommentsDialog.value.song = null
  songCommentsDialog.value.comments = []
  songCommentsDialog.value.error = ''
  songCommentsDialog.value.loading = false
  songCommentsDialog.value.submitting = false
  songCommentsDialog.value.deleting = false
  stopCommentsDialogPolling()
}

const refreshSongComments = async () => {
  const currentSongId = songCommentsDialog.value.song?.id
  if (!currentSongId) return
  await loadSongComments(currentSongId)
  fetchSongCommentCounts([currentSongId])
}

const normalizeCommentSubmitPayload = (payload) => {
  if (typeof payload === 'string') {
    return {
      content: payload.trim(),
      parentCommentId: null
    }
  }

  const content = String(payload?.content || '').trim()
  const parsedParentCommentId = Number(payload?.parentCommentId)
  const parentCommentId =
    Number.isInteger(parsedParentCommentId) && parsedParentCommentId > 0
      ? parsedParentCommentId
      : null

  return {
    content,
    parentCommentId
  }
}

const submitSongComment = async (payload) => {
  if (!isAuthenticated.value) {
    showToast('请先登录后再评论', 'error')
    return
  }

  const currentSongId = songCommentsDialog.value.song?.id
  if (!currentSongId) return

  const { content, parentCommentId } = normalizeCommentSubmitPayload(payload)
  if (!content) {
    showToast('评论内容不能为空', 'error')
    return
  }

  songCommentsDialog.value.submitting = true
  try {
    const response = await $fetch('/api/songs/comments', {
      method: 'POST',
      body: {
        songId: currentSongId,
        content,
        ...(parentCommentId ? { parentCommentId } : {})
      }
    })

    const latestCount = normalizeCommentCount(response?.data?.commentCount)
    if (songCommentsDialog.value.song) {
      songCommentsDialog.value.song.commentCount = latestCount
    }

    showToast(parentCommentId ? '回复发布成功' : '评论发布成功', 'success')
    await loadSongComments(currentSongId, true)
    await fetchSongCommentCounts([currentSongId])
  } catch (error) {
    const message = error?.data?.message || error?.message || '评论发布失败，请稍后重试'
    showToast(message, 'error')
  } finally {
    songCommentsDialog.value.submitting = false
  }
}

const deleteSongComment = async (comment) => {
  if (!isAuthenticated.value) {
    showToast('请先登录后再操作', 'error')
    return
  }

  const commentId = Number(comment?.id)
  if (!Number.isInteger(commentId) || commentId <= 0) {
    return
  }

  const isOwner = Number(comment?.userId) === Number(currentUserId.value)
  if (!isOwner && !isAdminUser.value) {
    showToast('仅能删除自己的评论', 'error')
    return
  }

  const currentSongId = songCommentsDialog.value.song?.id
  if (!currentSongId) return

  songCommentsDialog.value.deleting = true
  try {
    const response = await $fetch('/api/songs/comments/delete', {
      method: 'POST',
      body: {
        commentId
      }
    })

    const latestCount = normalizeCommentCount(response?.data?.commentCount)
    if (songCommentsDialog.value.song) {
      songCommentsDialog.value.song.commentCount = latestCount
    }

    showToast('评论删除成功', 'success')
    await loadSongComments(currentSongId, true)
    await fetchSongCommentCounts([currentSongId])
  } catch (error) {
    const message = error?.data?.message || error?.message || '删除评论失败，请稍后重试'
    showToast(message, 'error')
  } finally {
    songCommentsDialog.value.deleting = false
  }
}

// 只为当前页实际渲染的歌曲拉取评论数（翻页或筛选变化时刷新）
watch(
  () => paginatedSongs.value.map((song) => song.id).join(','),
  (idKey) => {
    if (!idKey) return
    fetchSongCommentCounts(paginatedSongs.value.map((song) => song.id))
  },
  { immediate: true }
)

// 处理刷新按钮点击
const handleRefresh = () => {
  emit('refresh')
}

// 确认执行操作
const confirmAction = async () => {
  const { action, data } = confirmDialog.value

  actionInProgress.value = true
  try {
    emit(action, data)
  } catch (err) {
    // 操作执行失败
  } finally {
    actionInProgress.value = false
    confirmDialog.value.show = false
  }
}

// 取消确认
const cancelConfirm = () => {
  confirmDialog.value.show = false
}

// 处理图片加载错误
const handleImageError = (event, song) => {
  if (event?.target) {
    event.target.style.display = 'none'
    if (event.target.parentNode) {
      event.target.parentNode.classList.add('text-cover')
      event.target.parentNode.textContent = getFirstChar(song.title)
    }
  }
}

// 获取歌曲标题的第一个字符作为封面
const getFirstChar = (title) => {
  if (!title) return '音'
  return title.trim().charAt(0)
}

// 播放歌曲的辅助函数，处理 URL 获取和播放列表构建
// 提取此函数以避免在 togglePlaySong 中重复相同的错误处理逻辑
const playSongWithUrlFetching = async (song) => {
  try {
    const url = await getMusicUrl(song)

    // 对于哔哩哔哩视频，即使没有 URL 也允许播放
    if (!url && !isBilibiliSong(song)) {
      if (window.$showNotification) {
        window.$showNotification('无法获取音乐播放链接，请稍后再试', 'error')
      }
      return
    }

    const playableSong = {
      ...song,
      musicUrl: url || null
    }

    // 构建播放列表并设置当前歌曲索引
    const playlist = await buildPlayablePlaylist(song)
    const currentIndex = playlist.findIndex((item) => item.id === song.id)
    audioPlayer.playSong(playableSong, playlist, currentIndex)

    // 后台预取后续歌曲的播放链接（不阻塞当前播放）
    ;(async () => {
      for (let i = currentIndex + 1; i < playlist.length; i++) {
        const s = playlist[i]
        if (!s.musicUrl && ((s.musicPlatform && s.musicId) || s.playUrl)) {
          try {
            s.musicUrl = await getMusicUrl(s)
          } catch (error) {
            console.warn(`后台预取失败: ${s.title}`, error)
            s.musicUrl = null
          }
        }
      }
    })()
  } catch (error) {
    // 对于哔哩哔哩视频，即使获取失败也允许播放
    if (isBilibiliSong(song)) {
      const playableSong = {
        ...song,
        musicUrl: null
      }
      const playlist = await buildPlayablePlaylist(song)
      const currentIndex = playlist.findIndex((item) => item.id === song.id)
      audioPlayer.playSong(playableSong, playlist, currentIndex)
    } else {
      if (window.$showNotification) {
        window.$showNotification('获取音乐播放链接失败', 'error')
      }
    }
  }
}

// 切换歌曲播放/暂停
const togglePlaySong = async (song) => {
  // 检查是否为当前歌曲且正在播放
  if (audioPlayer.isCurrentSong(song.id) && audioPlayer.getPlayingStatus().value) {
    // 如果正在播放，则暂停
    audioPlayer.pauseSong()
    return
  }

  // 如果是当前歌曲但已暂停，则恢复播放
  if (audioPlayer.isCurrentSong(song.id) && !audioPlayer.getPlayingStatus().value) {
    // 检查当前全局歌曲是否有URL
    const currentGlobalSong = audioPlayer.getCurrentSong().value
    if (
      currentGlobalSong &&
      (currentGlobalSong.musicUrl || isBilibiliSong(currentGlobalSong))
    ) {
      // 如果有URL或者是哔哩哔哩视频，直接恢复播放
      audioPlayer.playSong(currentGlobalSong)
    } else {
      // 如果没有URL，重新获取
      if ((song.musicPlatform && song.musicId) || song.playUrl) {
        await playSongWithUrlFetching(song)
      }
    }
    return
  }

  // 如果有平台和ID信息或playUrl，动态获取URL
  if ((song.musicPlatform && song.musicId) || song.playUrl) {
    await playSongWithUrlFetching(song)
  }
}

// 构建可播放的播放列表
const buildPlayablePlaylist = async (currentSong) => {
  // 获取当前显示的歌曲列表（已经过滤和排序）
  const songsToProcess = paginatedSongs.value.filter(
    (song) => ((song.musicPlatform && song.musicId) || song.playUrl) && song.id !== currentSong.id
  )

  // 将当前歌曲添加到列表中正确的位置
  const allSongs = [...paginatedSongs.value]

  // 只返回有播放信息的歌曲，保持原有顺序
  return allSongs.filter((song) => (song.musicPlatform && song.musicId) || song.playUrl)
}

// 动态获取音乐URL
const getMusicUrl = async (song) => {
  const { musicPlatform: platform, musicId, playUrl, sourceInfo } = song

  // 如果有自定义播放链接，优先使用
  if (playUrl && playUrl.trim()) {
    console.log(`[SongList] 使用自定义播放链接: ${playUrl}`)
    return playUrl.trim()
  }

  // 如果没有playUrl，检查platform和musicId是否有效
  if (!platform || !musicId) {
    throw new Error('歌曲缺少音乐平台或音乐ID信息，无法获取播放链接')
  }

  const { getQuality } = useAudioQuality()
  const { getSongUrl } = useMusicSources()

  const quality = getQuality(platform)

  // 使用统一组件的音源选择逻辑
  console.log(
    `[SongList] 使用统一音源选择逻辑获取播放链接: platform=${platform}, musicId=${musicId}`
  )

  // 检查是否为播客内容
  const isPodcast =
    platform === 'netease-podcast' ||
    sourceInfo?.type === 'voice' ||
    (sourceInfo?.source === 'netease-backup' && sourceInfo?.type === 'voice')

  // 如果是播客内容，强制 unblock=false
  const options = isPodcast ? { unblock: false } : {}

  const result = await getSongUrl(musicId, quality, platform, undefined, options)
  if (result.success && result.url) {
    console.log('[SongList] 统一音源选择获取音乐URL成功')
    return result.url
  }
  throw new Error(result?.error || '所有音源都无法获取音乐播放链接')
}

// 判断当前是否正在播放指定ID的歌曲
const isCurrentPlaying = (songId) => {
  return audioPlayer.isCurrentPlaying(songId)
}

/* Legacy semester filtering removed. Historical records remain visible without term selection.
// 学期相关状态
const semesterLoading = ref(false)
const semesterError = ref('')

// 防抖处理学期切换
const debouncedSemesterChange = debounce((semester) => {
  // 增强的状态检查
  if (semesterLoading.value || isDataLoading.value || !isComponentInitialized.value) {
    return
  }

  // 再次检查并清理学期数据
  if (containsCorruptedText(semester)) {
    console.warn('防抖函数检测到乱码学期数据，跳过切换')
    return
  }

  const cleanSemester = cleanCorruptedText(semester)
  if (!cleanSemester) {
    console.warn('防抖函数检测到空学期数据，跳过切换')
    return
  }

  // 检查学期是否仍在可用列表中
  if (!availableSemesters.value.includes(cleanSemester)) {
    console.warn('防抖函数检测到学期不在可用列表中，跳过切换:', cleanSemester)
    return
  }

  // 执行学期切换

  selectedSemester.value = cleanSemester
  showSemesterDropdown.value = false
  currentPage.value = 1 // 重置到第一页

  // 保存到sessionStorage
  try {
    sessionStorage.setItem('voicehub_selected_semester', cleanSemester)
  } catch (error) {
    console.warn('防抖函数无法保存学期选择到sessionStorage:', error)
  }

  emit('semester-change', cleanSemester)
}, 300)

// 乱码检测函数
const containsCorruptedText = (text) => {
  if (!text || typeof text !== 'string') return true

  // 检查Unicode替换字符
  if (text.includes('\uFFFD') || text.includes('�')) {
    return true
  }

  // 检查控制字符（除了常见的空白字符）
  // eslint-disable-next-line no-control-regex
  const controlCharRegex = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/
  if (controlCharRegex.test(text)) {
    return true
  }

  // 检查孤立代理对字符
  const surrogatePairRegex = /[\uD800-\uDFFF]/
  if (surrogatePairRegex.test(text)) {
    return true
  }

  return false
}

// 清理乱码字符串
const cleanCorruptedText = (text) => {
  if (!text || typeof text !== 'string') return ''

  return (
    text
      // 移除Unicode替换字符
      .replace(/\uFFFD/g, '')
      .replace(/�/g, '')
      // 移除控制字符（保留常见空白字符）
      // eslint-disable-next-line no-control-regex
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
      // 移除孤立代理对字符
      .replace(/[\uD800-\uDFFF]/g, '')
      // 规范化Unicode字符
      .normalize('NFC')
      .trim()
  )
}

// 学期相关函数
const fetchAvailableSemesters = async () => {
  // 防止重复请求和并发调用
  if (semesterLoading.value || isFetchingSemesters.value) {
    return
  }

  // 检查是否有歌曲数据，如果没有则等待
  if (!props.songs || props.songs.length === 0) {
    return
  }

  isFetchingSemesters.value = true
  semesterLoading.value = true
  semesterError.value = ''

  // 如果组件正在初始化，设置数据加载状态
  if (!isComponentInitialized.value) {
    isDataLoading.value = true
  }

  try {
    // 使用完整的歌曲数据源而不是过滤后的props.songs
    let completeSongs = allSongsData.value || []

    // 检查数据源状态

    // 如果allSongsData为空，但props.songs有数据，直接使用props.songs作为数据源
    if (completeSongs.length === 0 && props.songs && props.songs.length > 0) {
      completeSongs = props.songs
    }

    // 如果完全没有数据，直接返回
    if (completeSongs.length === 0) {
      availableSemesters.value = []
      return
    }

    // 从完整歌曲数据中提取学期信息，并过滤乱码
    const rawSemesters = [...new Set(completeSongs.map((song) => song.semester).filter(Boolean))]
    const cleanSemesters = rawSemesters
      .filter((semester) => !containsCorruptedText(semester))
      .map((semester) => cleanCorruptedText(semester))
      .filter((semester) => semester.length > 0)

    // 统计每个学期的歌曲数量，只保留有数据的学期
    const semesterStats = {}
    completeSongs.forEach((song) => {
      if (song.semester && !containsCorruptedText(song.semester)) {
        const cleanSemester = cleanCorruptedText(song.semester)
        if (cleanSemester) {
          semesterStats[cleanSemester] = (semesterStats[cleanSemester] || 0) + 1
        }
      }
    })

    // 只保留有数据的学期，按时间倒序排列
    const semestersWithData = Object.keys(semesterStats)
      .filter((semester) => semesterStats[semester] > 0)
      .sort()
      .reverse()

    // 统计有数据的学期

    // 如果用户手动选择了学期，确保该学期保留在可用学期列表中
    const finalSemesters = [...semestersWithData]
    if (
      isUserManuallySelected.value &&
      selectedSemester.value &&
      !finalSemesters.includes(selectedSemester.value)
    ) {
      // 将用户选择的学期添加到列表中，保持时间倒序
      finalSemesters.push(selectedSemester.value)
      finalSemesters.sort().reverse()
    }

    // 更新可用学期列表
    availableSemesters.value = [...finalSemesters]

    // 缓存学期信息到sessionStorage
    try {
      sessionStorage.setItem(
        'voicehub_available_semesters',
        JSON.stringify(availableSemesters.value)
      )
    } catch (error) {
      console.warn('无法缓存学期信息:', error)
    }

    // 如果组件未完全初始化，只设置availableSemesters，不执行学期选择逻辑
    if (!isComponentInitialized.value) {
      return
    }

    // 执行学期选择逻辑
    await selectDefaultSemester()
  } catch (error) {
    console.error('获取学期信息失败:', error)
    semesterError.value = '获取学期信息失败，请刷新页面重试'

    // 错误恢复：使用缓存的学期信息
    try {
      const cachedSemesters = sessionStorage.getItem('voicehub_available_semesters')
      if (cachedSemesters) {
        availableSemesters.value = JSON.parse(cachedSemesters)
      }
    } catch (cacheError) {
      console.warn('无法恢复缓存的学期信息:', cacheError)
    }
  } finally {
    semesterLoading.value = false
    isFetchingSemesters.value = false
    // 如果组件正在初始化，重置数据加载状态
    if (!isComponentInitialized.value) {
      isDataLoading.value = false
    }
  }
}

// 选择默认学期的逻辑
const selectDefaultSemester = async () => {
  // 如果没有可用学期，清空选择
  if (availableSemesters.value.length === 0) {
    selectedSemester.value = ''
    return
  }

  // 优先级1: 总是优先检查当前活跃学期（如果有数据）
  // 即使之前有缓存的选择，只要当前学期有数据且不是用户本次会话手动切换的，优先展示当前学期
  if (currentSemester.value && currentSemester.value.name) {
    const currentSemesterName = currentSemester.value.name

    if (!containsCorruptedText(currentSemesterName)) {
      const cleanCurrentSemester = cleanCorruptedText(currentSemesterName)

      // 检查当前学期是否在有数据的列表中
      if (cleanCurrentSemester && availableSemesters.value.includes(cleanCurrentSemester)) {
        // 如果当前没有选中任何学期，或者虽然有选中但不是用户手动指定的（可能是上次缓存的），强制切回当前学期
        if (!selectedSemester.value || !isUserManuallySelected.value) {
          selectedSemester.value = cleanCurrentSemester

          // 更新缓存
          try {
            sessionStorage.setItem('voicehub_selected_semester', cleanCurrentSemester)
          } catch (error) {
            console.warn('无法保存学期选择:', error)
          }
          return
        }
      }
    }
  }

  // 如果已经有选中的学期且该学期在可用列表中，保持选择（包括从sessionStorage恢复的选择）
  if (selectedSemester.value && availableSemesters.value.includes(selectedSemester.value)) {
    // 保存选择到sessionStorage以确保状态同步
    try {
      sessionStorage.setItem('voicehub_selected_semester', selectedSemester.value)
    } catch (error) {
      console.warn('无法保存学期选择:', error)
    }
    return
  }

  // 优先级2: 尝试从sessionStorage恢复缓存的选择（如果有数据）
  if (!selectedSemester.value) {
    try {
      const savedSemester = sessionStorage.getItem('voicehub_selected_semester')
      if (savedSemester && !containsCorruptedText(savedSemester)) {
        const cleanSavedSemester = cleanCorruptedText(savedSemester)

        // 只有缓存的学期在有数据的列表中才使用
        if (cleanSavedSemester && availableSemesters.value.includes(cleanSavedSemester)) {
          selectedSemester.value = cleanSavedSemester
          return
        } else {
          sessionStorage.removeItem('voicehub_selected_semester')
        }
      }
    } catch (error) {
      console.warn('恢复缓存学期选择失败:', error)
      sessionStorage.removeItem('voicehub_selected_semester')
    }
  }

  // 优先级3: 使用第一个有数据的学期作为默认
  if (!selectedSemester.value && availableSemesters.value.length > 0) {
    selectedSemester.value = availableSemesters.value[0]

    // 保存选择到sessionStorage
    try {
      sessionStorage.setItem('voicehub_selected_semester', availableSemesters.value[0])
    } catch (error) {
      console.warn('无法保存学期选择:', error)
    }
  }
}

// 监听 currentSemester 变化，确保加载完成后能自动选中
watch(currentSemester, (newVal) => {
  if (newVal && newVal.name) {
    // 当当前学期信息加载完成后，尝试重新选择默认学期
    // 只有在没有手动选择的情况下才强制切换
    if (!isUserManuallySelected.value) {
      selectDefaultSemester()
    }
  }
})

const onSemesterChange = (semester) => {
  // 增强的加载状态检查
  if (semesterLoading.value || isDataLoading.value || !isComponentInitialized.value) {
    return // 防止在加载时或组件未初始化时切换
  }

  // 检查并清理学期数据
  if (containsCorruptedText(semester)) {
    console.warn('学期数据包含乱码，忽略切换请求')
    return
  }

  const cleanSemester = cleanCorruptedText(semester)
  if (!cleanSemester) {
    console.warn('清理后的学期数据为空，忽略切换请求')
    return
  }

  // 检查学期是否在可用列表中
  if (!availableSemesters.value.includes(cleanSemester)) {
    console.warn('选择的学期不在可用列表中:', cleanSemester)
    return
  }

  // 标记为用户手动选择
  isUserManuallySelected.value = true

  // 立即更新选中的学期，确保UI响应
  selectedSemester.value = cleanSemester

  // 使用nextTick确保DOM更新后样式能正确应用
  nextTick(() => {
    // DOM已更新，学期选择样式应该已应用
  })

  // 保存学期选择到sessionStorage
  try {
    sessionStorage.setItem('voicehub_selected_semester', cleanSemester)
    sessionStorage.setItem('voicehub_user_manually_selected', 'true')
  } catch (error) {
    console.warn('无法保存学期选择:', error)
  }

  // 关闭下拉菜单
  showSemesterDropdown.value = false

  // 使用防抖处理其他逻辑
  debouncedSemesterChange(cleanSemester)
}

// 重试获取学期信息
const retrySemesterFetch = () => {
  // 检查组件状态，确保可以安全重试
  if (semesterLoading.value || isDataLoading.value) {
    return
  }

  semesterError.value = ''
  fetchAvailableSemesters()
}

// 防抖函数实现
function debounce(func, wait) {
  let timeout
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout)
      func(...args)
    }
    clearTimeout(timeout)
    timeout = setTimeout(later, wait)
  }
}
*/

// 当组件销毁时不需要特殊处理，音频播放由全局管理

// 波纹效果指令
const vRipple = {
  mounted(el) {
    el.addEventListener('click', (e) => {
      const rect = el.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top

      const ripple = document.createElement('span')
      ripple.className = 'ripple-effect'
      ripple.style.left = `${x}px`
      ripple.style.top = `${y}px`

      el.appendChild(ripple)

      setTimeout(() => {
        ripple.remove()
      }, 600) // 与CSS动画时间一致
    })
  }
}
</script>

<style scoped>
.song-list {
  scroll-margin-top: 16px;
  width: 100%;
  position: relative;
  z-index: 2;
}

/* 桌面端/移动端显示控制 */
.desktop-only {
  display: flex !important;
}

.mobile-only {
  display: none !important;
}

@media (max-width: 768px) {
  .desktop-only {
    display: none !important;
  }

  .mobile-only {
    display: flex !important;
  }
}

.song-list-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1.5rem;
}

.desktop-header-content {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
}

.mobile-search-container {
  display: none;
}

@media (max-width: 768px) {
  .song-list-header {
    flex-direction: column;
    align-items: stretch;
    gap: 1.5rem;
  }

  .mobile-search-container {
    display: flex;
    flex-direction: column;
    width: 100%;
    gap: 16px;
    padding: 0 4px;
  }

  .search-bar-wrapper {
    position: relative;
    width: 100%;
    display: flex;
    align-items: center;
  }

  .search-icon-box {
    position: absolute;
    left: 14px;
    color: rgba(255, 255, 255, 0.4);
    display: flex;
    align-items: center;
    pointer-events: none;
    z-index: 1;
  }

  .mobile-search-input {
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 12px;
    padding: 12px 16px 12px 42px;
    font-size: 14px;
    color: #fff;
    width: 100%;
    transition: all 0.2s ease;
  }

  .mobile-search-input:focus {
    background: rgba(255, 255, 255, 0.08);
    border-color: #3b82f6;
    outline: none;
    box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.1);
  }

  .mobile-tabs {
    display: flex;
    gap: 20px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
    padding-bottom: 2px;
  }

  .mobile-tab-btn {
    background: transparent;
    border: none;
    padding: 0 0 8px 0;
    font-size: 14px;
    font-weight: 700;
    color: rgba(255, 255, 255, 0.4);
    cursor: pointer;
    position: relative;
    white-space: nowrap;
    transition: all 0.2s ease;
  }


}

.tab-controls {
  display: flex;
  gap: 1rem;
}

/* 标签切换动画 */
.tab-switch-enter-active,
.tab-switch-leave-active {
  transition:
    opacity 0.16s ease,
    transform 0.16s ease;
}

.tab-switch-enter-from {
  opacity: 0;
  transform: translateY(10px);
}

.tab-switch-leave-to {
  opacity: 0;
  transform: translateY(-10px);
}

/* 标签按钮样式 */
.tab-button {
  position: relative;
  overflow: hidden;
  background: var(--sj-card);
  border: none;
  padding: 0.75rem 1.5rem;
  font-family: 'MiSans-Demibold', sans-serif;
  font-weight: 600;
  font-size: 16px;
  color: var(--sj-sub);
  cursor: pointer;
  transition: all 0.16s cubic-bezier(0.2, 0.8, 0.2, 1);
  border: 1px solid var(--sj-line);
  border-bottom: 3px solid transparent;
  border-radius: 12px;
  margin: 0 0.5rem;
}

.tab-button:hover {
  color: var(--sj-text);
  background: var(--sj-inset);
  transform: translateY(-1px);
}

.tab-button.active {
  color: var(--sj-text);
  background: var(--sj-inset);
  border-bottom-color: var(--sj-accent);
  transform: none;
  box-shadow: none;
}

.tab-button:focus-visible,
.mobile-tab-btn:focus-visible {
  outline: 2px solid var(--sj-accent);
  outline-offset: -2px;
}

/* 波纹效果 */
.ripple-effect {
  position: absolute;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(11, 90, 254, 0.3) 0%, rgba(255, 255, 255, 0.1) 70%);
  transform: scale(0);
  animation: ripple 0.8s cubic-bezier(0.25, 0.8, 0.25, 1);
  pointer-events: none;
  width: 150px;
  height: 150px;
  margin-left: -75px;
  margin-top: -75px;
}

@keyframes ripple {
  to {
    transform: scale(4);
    opacity: 0;
  }
}

.search-actions {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.song-list-filters {
  margin: -0.5rem 0 1.25rem;
}

.filter-main-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.status-filter {
  display: flex;
  gap: 6px;
  min-width: 0;
  margin-left: 0.5rem;
}

.status-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border: 1px solid var(--border-primary);
  border-radius: 999px;
  background: var(--bg-secondary);
  color: var(--text-tertiary);
  font-size: 13px;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background 0.16s ease,
    border-color 0.16s ease,
    color 0.16s ease;
}

.status-chip:hover {
  border-color: var(--primary-border);
  color: var(--text-primary);
}

.status-chip.active {
  border-color: var(--primary);
  background: var(--primary);
  color: var(--sj-on-accent);
}

.status-chip-count {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.filter-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.filter-summary {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}


.more-filter-button,
.sort-select,
.filter-control select {
  height: 32px;
  border: 1px solid var(--border-primary);
  border-radius: 8px;
  background: var(--bg-secondary);
  color: var(--text-secondary);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.more-filter-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px;
  white-space: nowrap;
}

.more-filter-button:hover,
.more-filter-button.active {
  border-color: var(--primary-border);
  color: var(--primary);
}

.more-filter-badge {
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--primary);
  color: #fff;
  font-size: 11px;
  line-height: 16px;
  text-align: center;
}

.sort-select,
.filter-control select {
  padding: 0 26px 0 9px;
}

.sort-select:focus,
.filter-control select:focus,
.more-filter-button:focus-visible,
.status-chip:focus-visible {
  outline: 2px solid var(--primary-light);
  border-color: var(--primary);
}

.filter-more-row {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  margin: 10px 0 0 0.5rem;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--bg-tertiary);
}

.filter-control {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--text-tertiary);
  font-size: 13px;
  white-space: nowrap;
}

.filter-control select {
  min-width: 132px;
}

.clear-filter-button {
  height: 32px;
  padding: 0 6px;
  border: none;
  background: transparent;
  color: var(--primary);
  font-size: 13px;
  white-space: nowrap;
  cursor: pointer;
}

.clear-filter-button:hover {
  text-decoration: underline;
}

.empty-filtered-text {
  margin: 0 0 4px;
}
.filter-result-count {
  margin-left: auto;
  color: var(--text-tertiary);
  font-size: 12px;
  white-space: nowrap;
}

/* 紧凑型学期选择器样式 */
.semester-selector-compact {
  position: relative;
}

.semester-toggle-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  background: var(--sj-inset);
  border: 1px solid var(--sj-line);
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.2s ease;
  color: var(--sj-sub);
  font-size: 14px;
  padding: 0;
}

.semester-toggle-btn:hover {
  background: var(--sj-inset);
  transform: translateY(-2px);
  box-shadow: 0 2px 8px rgba(47, 125, 79, 0.16);
  color: var(--sj-accent);
}

.semester-dropdown {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  background: var(--sj-card);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 8px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
  z-index: 100;
  min-width: 180px;
  overflow: hidden;
}

.semester-option {
  padding: 0.75rem 1rem;
  color: var(--sj-sub);
  cursor: pointer;
  transition: all 0.2s ease;
  font-size: 14px;
  border-bottom: 1px solid var(--sj-inset);
}

.semester-option:last-child {
  border-bottom: none;
}

.semester-option:hover {
  background: rgba(11, 90, 254, 0.1);
  color: var(--sj-text);
}

.semester-option.active {
  background: rgba(11, 90, 254, 0.2);
  color: var(--sj-accent);
  font-weight: 600;
}

.search-box {
  position: relative;
  width: 250px;
}

.search-input {
  background: var(--sj-card);
  border: 1px solid var(--sj-line);
  border-radius: 8px;
  padding: 0.5rem 1rem;
  padding-right: 2.5rem;
  font-family: 'MiSans-Demibold', sans-serif;
  font-size: 14px;
  color: var(--sj-text);
  width: 100%;
  transition: all 0.2s ease;
}

.search-input:focus {
  outline: none;
  border-color: var(--sj-accent);
}

.search-icon {
  position: absolute;
  right: 0.75rem;
  top: 50%;
  transform: translateY(-50%);
  color: var(--sj-muted);
}

.refresh-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  background: var(--sj-inset);
  border: 1px solid var(--sj-line);
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.2s ease;
  color: var(--sj-accent);
  box-shadow: 0 2px 8px var(--primary-light);
}

.refresh-button:hover {
  background: var(--sj-inset);
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(47, 125, 79, 0.2);
}

.refresh-button:active {
  transform: translateY(0);
}

.refresh-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
  transform: none;
  box-shadow: none;
}

.refresh-icon {
  width: 18px;
  height: 18px;
  transition: transform 0.3s ease;
}

.refresh-icon.rotating {
  animation: rotate 1.2s cubic-bezier(0.5, 0.1, 0.5, 1) infinite;
}

/* 加载动画 */
@keyframes spin {
  0% {
    transform: rotate(0deg);
  }
  100% {
    transform: rotate(360deg);
  }
}

.loading {
  text-align: center;
  padding: 3rem;
  color: rgba(255, 255, 255, 0.6);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.loading::before {
  content: '';
  display: block;
  width: 40px;
  height: 40px;
  margin-bottom: 1rem;
  border-radius: 50%;
  border: 3px solid rgba(11, 90, 254, 0.2);
  border-top-color: var(--sj-accent);
  animation: spin 1s linear infinite;
}

.error,
.empty {
  text-align: center;
  padding: 2rem;
  color: rgba(255, 255, 255, 0.6);
}

.error {
  color: #ef4444;
}

.songs-container {
  width: 100%;
}

.song-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 410px), 1fr));
  gap: 16px;
}

.song-card {
  min-width: 0;
  background: transparent;
  border-radius: 10px;
  overflow: visible;
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  cursor: pointer;
  transition: all 0.3s ease;
}

.song-card-main {
  padding: 1rem 0 1rem 1rem; /* 移除右侧内边距，保留左侧、上下内边距 */
  background: var(--sj-inset);
  border: 1px solid var(--sj-line);
  box-shadow: 0px 4px 10px var(--primary-light);
  position: relative;
  min-height: 100px;
  border-radius: 10px;
  width: 100%;
  z-index: 2;
  margin-bottom: -5px;
  overflow: hidden;
  display: flex; /* 使用flex布局 */
  align-items: center; /* 垂直居中 */
  gap: 15px; /* 元素之间的间隔 */
  box-sizing: border-box; /* 确保内边距不会增加元素的总宽度 */
}

/* 已播放歌曲的封面和文字可以保持半透明，以示区别 */
.song-card.played .song-cover,
.song-card.played .song-info {
  opacity: 0.6;
}

/* 歌曲封面样式 */
.song-cover {
  width: 55px;
  height: 55px;
  aspect-ratio: 1;
  flex-shrink: 0;
  position: relative;
  border-radius: 6px;
  overflow: hidden;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
}

.cover-image {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

/* 文字封面样式 */
.text-cover {
  width: 100%;
  height: 100%;
  aspect-ratio: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--sj-accent);
  color: var(--sj-on-accent);
  font-size: 28px;
  font-weight: bold;
  font-family: 'MiSans-Demibold', sans-serif;
}

/* 播放按钮叠加层 */
.play-button-overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
  background: rgba(0, 0, 0, 0.4);
  opacity: 0;
  transition: opacity 0.2s ease;
  cursor: pointer;
}

.song-cover:hover .play-button-overlay {
  opacity: 1;
}

/* 播放按钮样式 */
.play-button {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: rgba(11, 90, 254, 0.8);
  border: none;
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  font-size: 12px;
  cursor: pointer;
  transition: transform 0.2s ease;
}

.play-button:hover {
  transform: scale(1.1);
}

/* 播放图标样式已移至Icon组件 */

/* 修改歌曲信息区域的CSS样式 */
.song-info {
  flex: 1;
  width: 100%; /* 使用100%宽度 */
  min-width: 0; /* 允许内容收缩 */
  padding-right: 10px; /* 添加右侧内边距，而不是外边距 */
  overflow: hidden; /* 确保内容不会溢出 */
}

.song-title {
  font-family: 'MiSans', sans-serif;
  font-weight: 600;
  font-size: 16px;
  letter-spacing: 0.04em;
  color: #ffffff;
  margin-bottom: 0.5rem;
  width: 100%; /* 确保标题占满整个容器宽度 */
  display: flex;
  align-items: center;
}

/* 添加一个包装器来处理歌曲标题和歌手的文本溢出 */
.song-title-text {
  display: -webkit-box;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow-wrap: anywhere;
  white-space: normal;
  line-height: 1.4;
}

.song-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.5rem;
  width: 100%;
}

.requester {
  font-family: 'MiSans', sans-serif;
  font-weight: normal;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
  text-align: left;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}

/* 修改热度和点赞按钮区域的CSS样式 */
.action-area {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 8px;
  margin-left: auto;
  margin-right: 10px;
  flex-shrink: 0;
  width: auto;
  min-width: 0;
  padding-right: 0;
}

/* 热度样式 */
.vote-count {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 45px; /* 增加热度显示的最小宽度 */
}

.vote-count .count {
  font-family: 'MiSans-Demibold', sans-serif;
  font-weight: 600;
  font-size: 20px;
  color: var(--sj-accent);
  text-shadow:
    0px 20px 30px rgba(0, 114, 248, 0.5),
    0px 8px 15px rgba(0, 114, 248, 0.5),
    0px 4px 10px rgba(0, 179, 248, 0.3),
    0px 2px 10px rgba(0, 179, 248, 0.2),
    inset 3px 3px 10px rgba(255, 255, 255, 0.4),
    inset -1px -1px 15px rgba(255, 255, 255, 0.4);
}

.vote-count .label {
  font-family: 'MiSans-Demibold', sans-serif;
  font-weight: 600;
  font-size: 12px;
  color: var(--sj-muted);
}

/* 点赞按钮样式 */
.like-button-wrapper {
  display: inline-flex;
  align-items: center;
}

.comment-button-wrapper {
  display: inline-flex;
  align-items: center;
}

.like-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 45px;
  background: var(--sj-accent);
  color: var(--sj-on-accent);
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.2s ease;
}

.like-button.liked {
  background: var(--sj-card);
  border-color: #242f38;
  background-image: none;
}

.like-button.disabled {
  background: rgba(255, 255, 255, 0.1);
  border-color: rgba(255, 255, 255, 0.2);
  cursor: not-allowed;
  opacity: 0.5;
}

.comment-button {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 45px;
  border-radius: 8px;
  background: var(--primary-light);
  border: 1px solid var(--sj-border);
  color: var(--sj-accent);
  cursor: pointer;
  transition: all 0.2s ease;
}

.comment-button:hover {
  background: var(--primary-light);
  border-color: var(--sj-border);
}

.comment-badge {
  position: absolute;
  top: -8px;
  right: -8px;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--sj-accent);
  color: var(--sj-on-accent);
  border: 2px solid var(--sj-card);
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
}

.scheduled-tag {
  display: inline-flex;
  background: rgba(16, 185, 129, 0.2);
  border: 1px solid rgba(16, 185, 129, 0.4);
  border-radius: 4px;
  padding: 0.15rem 0.4rem;
  font-size: 0.7rem;
  color: #10b981;
  margin-left: 0.5rem;
  flex-shrink: 0; /* 防止标签被压缩 */
  align-self: center; /* 确保垂直居中 */
}

.played-tag {
  display: inline-flex;
  background: rgba(16, 185, 129, 0.2);
  border: 1px solid rgba(16, 185, 129, 0.4);
  border-radius: 4px;
  padding: 0.15rem 0.4rem;
  font-size: 0.7rem;
  color: #10b981;
  margin-left: 0.5rem;
  flex-shrink: 0; /* 防止标签被压缩 */
  align-self: center; /* 确保垂直居中 */
}

.replay-tag {
  display: inline-flex;
  background: rgba(59, 130, 246, 0.2);
  border: 1px solid rgba(59, 130, 246, 0.4);
  border-radius: 4px;
  padding: 0.15rem 0.4rem;
  font-size: 0.7rem;
  color: #3b82f6;
  margin-left: 0.5rem;
  flex-shrink: 0;
  align-self: center;
}

/* 投稿时间和撤销按钮 */
.submission-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: var(--sj-inset);
  border-radius: 0 0 10px 10px;
  padding: 0.5rem 1rem;
  width: 95%;
  position: relative;
  z-index: 1;
  height: 45px;
}

.submission-time {
  font-family: 'MiSans-Demibold', sans-serif;
  font-weight: 600;
  font-size: 12px;
  color: var(--sj-muted);
  text-align: left;
  max-width: 70%;
}

.submission-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin-left: auto;
}

.submission-actions:empty {
  display: none;
}

.withdraw-button {
  background: linear-gradient(180deg, #ff2f2f 0%, #ff654d 100%);
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 8px;
  padding: 0.25rem 0.75rem;
  font-family: 'MiSans-Demibold', sans-serif;
  font-weight: 600;
  font-size: 12px;
  color: #ffffff;
  cursor: pointer;
  transition: all 0.3s ease;
  height: 27px;
  min-width: 51px;
  white-space: nowrap;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-left: auto;
}

.replay-cancel-btn {
  background: var(--sj-accent);
  color: var(--sj-on-accent);
  min-width: 75px;
}

.replay-request-btn {
  background: var(--sj-accent);
  color: var(--sj-on-accent);
  min-width: 75px;
}

.withdraw-button:hover {
  transform: translateY(-2px);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
}

.withdraw-button:active {
  transform: translateY(0);
}

button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
  transform: none;
}

/* 分页控件 */
.pagination {
  display: flex;
  justify-content: center;
  align-items: center;
  margin-top: 1.5rem;
  gap: 0.5rem;
}

.page-button,
.page-number {
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 4px;
  padding: 0.25rem 0.5rem;
  font-size: 0.875rem;
  color: #ffffff;
  cursor: pointer;
  transition: all 0.2s ease;
}

.page-number.active {
  background: var(--sj-accent);
  border-color: var(--sj-accent);
}

.page-info {
  margin-left: 0.5rem;
  color: rgba(255, 255, 255, 0.6);
  font-size: 0.875rem;
}

/* 自定义跳转控件 */
.page-jump {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-left: 1rem;
}

.jump-label {
  color: rgba(255, 255, 255, 0.6);
  font-size: 0.875rem;
  white-space: nowrap;
}

.jump-input {
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 4px;
  padding: 0.25rem 0.5rem;
  font-size: 0.875rem;
  color: #ffffff;
  width: 60px;
  text-align: center;
  transition: all 0.2s ease;
}

.jump-input:focus {
  outline: none;
  border-color: var(--sj-accent);
  background: rgba(255, 255, 255, 0.15);
}

.jump-input::placeholder {
  color: rgba(255, 255, 255, 0.4);
  font-size: 0.75rem;
}

.jump-button {
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 4px;
  padding: 0.25rem 0.5rem;
  font-size: 0.875rem;
  color: #ffffff;
  cursor: pointer;
  transition: all 0.2s ease;
  white-space: nowrap;
}

.jump-button:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.2);
  border-color: rgba(255, 255, 255, 0.3);
}

.jump-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}


@media (max-width: 768px) {
  .song-list {
    padding: 0;
  }

  /* 头部区域 */
  .song-list-header {
    flex-direction: column;
    gap: 12px;
    align-items: stretch;
    margin-bottom: 16px;
  }

  /* 标签按钮 */
  .tab-controls {
    justify-content: flex-start;
    gap: 8px;
    overflow-x: auto;
    scrollbar-width: none;
    -ms-overflow-style: none;
    padding-bottom: 4px;
  }

  .tab-controls::-webkit-scrollbar {
    display: none;
  }

  .tab-button {
    flex: 0 0 auto;
    padding: 8px 16px;
    font-size: 13px;
    font-weight: 500;
    border: none;
    border-radius: 20px;
    background: rgba(255, 255, 255, 0.04);
    color: rgba(255, 255, 255, 0.5);
    margin: 0;
    white-space: nowrap;
  }

  .tab-button:hover {
    transform: none;
    color: rgba(255, 255, 255, 0.8);
    background: rgba(255, 255, 255, 0.08);
  }

  .tab-button.active {
    background: rgba(11, 90, 254, 0.15);
    color: var(--sj-accent);
    border-bottom: none;
    box-shadow: none;
  }

  /* 搜索和操作区域 */
  .search-actions {
    width: 100%;
    justify-content: space-between;
    gap: 8px;
  }

  .search-box {
    width: 100%;
    flex: 1;
  }

  .search-input {
    background: rgba(255, 255, 255, 0.04);
    border: none;
    border-radius: 12px;
    padding: 10px 16px;
    padding-right: 40px;
    font-size: 14px;
  }

  .search-input:focus {
    background: rgba(255, 255, 255, 0.08);
    box-shadow: none;
  }

  .search-icon {
    right: 12px;
    font-size: 14px;
  }

  /* 学期选择器 */
  .semester-selector-compact {
    flex-shrink: 0;
  }

  .semester-toggle-btn {
    width: 40px;
    height: 40px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.04);
    border: none;
  }

  .semester-toggle-btn:hover {
    background: rgba(255, 255, 255, 0.08);
    transform: none;
    box-shadow: none;
  }

  .semester-dropdown {
    background: var(--sj-card);
    border: none;
    border-radius: 12px;
    box-shadow: 0 10px 40px rgba(0, 0, 0, 0.4);
    top: calc(100% + 8px);
  }

  .semester-option {
    padding: 12px 16px;
    font-size: 14px;
  }

  /* 刷新按钮 */
  .refresh-button {
    width: 40px;
    height: 40px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.04);
    border: none;
    flex-shrink: 0;
  }

  .refresh-button:hover {
    background: rgba(255, 255, 255, 0.08);
    transform: none;
    box-shadow: none;
  }

  /* 歌曲卡片 */
  .song-cards {
    gap: 12px;
    display: flex;
    flex-direction: column;
    padding: 4px;
  }

  .song-card {
    width: 100%;
    background: rgba(255, 255, 255, 0.07);
    backdrop-filter: blur(20px);
    -webkit-backdrop-filter: blur(20px);
    border-radius: 20px;
    overflow: hidden;
    transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
    border: 1px solid rgba(255, 255, 255, 0.12);
    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
  }

  .song-card.playing {
    background: rgba(11, 90, 254, 0.12);
    border-color: rgba(11, 90, 254, 0.4);
    box-shadow: 0 0 20px rgba(11, 90, 254, 0.2);
  }

  .song-card.playing .song-title {
    color: var(--sj-accent);
    text-shadow: 0 0 10px rgba(11, 90, 254, 0.3);
  }

  .song-card:active {
    transform: scale(0.97);
    background: rgba(255, 255, 255, 0.1);
    border-color: rgba(255, 255, 255, 0.2);
  }

  .song-card.played {
    opacity: 0.8;
    filter: grayscale(0.35);
    background: rgba(255, 255, 255, 0.08);
    border-color: rgba(255, 255, 255, 0.1);
  }

  .song-card-main {
    height: auto;
    min-height: 80px;
    padding: 12px;
    position: relative;
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 16px;
    background: transparent;
    box-shadow: none;
    border-radius: 0;
    margin: 0;
  }

  /* 歌曲封面 */
  .song-cover {
    width: 60px;
    height: 60px;
    aspect-ratio: 1;
    border-radius: 14px;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
  }

  /* 播放按钮 */
  .play-button-overlay {
    display: none !important;
  }

  .song-info {
    flex: 1;
    min-width: 0;
    padding-right: 0;
  }

  .song-title {
    font-size: 16px;
    font-weight: 700;
    margin-bottom: 4px;
    line-height: 1.2;
    color: #ffffff;
    letter-spacing: 0.01em;
  }

  .requester {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.4);
    font-weight: 400;
    margin-top: 2px;
  }

  /* 操作区域 */
  .action-area {
    gap: 16px;
    margin-left: 0;
    min-width: auto;
    padding-right: 4px;
  }

  .vote-count .count {
    font-size: 20px;
    font-weight: 800;
    color: var(--primary);
    font-family: 'MiSans-Bold', sans-serif;
    line-height: 1;
    text-shadow: 0 0 10px var(--primary-light);
  }

  .vote-count .label {
    font-size: 10px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.3);
    margin-top: 2px;
    text-transform: uppercase;
  }

  .like-button {
    width: 44px;
    height: 44px;
    border-radius: 14px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .like-button.liked {
    background: var(--primary-light);
    border-color: var(--primary);
    color: var(--primary);
  }

  .comment-button {
    width: 44px;
    height: 44px;
    border-radius: 14px;
  }

  /* 投稿时间和操作 */
  .submission-footer {
    background: rgba(255, 255, 255, 0.02);
    padding: 10px 16px;
    height: auto;
    width: 100%;
    border-top: 1px solid rgba(255, 255, 255, 0.04);
  }

  .submission-time {
    font-size: 11px;
    color: rgba(255, 255, 255, 0.3);
    font-weight: 400;
  }

  .submission-actions {
    width: 100%;
    justify-content: flex-end;
  }

  .withdraw-button {
    height: 28px;
    padding: 0 12px;
    font-size: 12px;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.1);
    color: rgba(255, 255, 255, 0.8);
  }

  .withdraw-button.replay-cancel-btn,
  .withdraw-button.replay-request-btn {
    background: var(--primary-light);
    color: var(--primary);
    border-color: var(--primary-border);
  }

  /* 加载和空状态 */
  .loading,
  .error,
  .empty {
    padding: 40px 20px;
    background: transparent;
    border-radius: 0;
  }

  .loading::before {
    width: 32px;
    height: 32px;
    border-width: 2px;
  }

  /* 分页 */
  .pagination {
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
    margin-top: 24px;
    padding-bottom: 16px;
  }

  .page-button,
  .page-number {
    background: rgba(255, 255, 255, 0.04);
    border: none;
    border-radius: 8px;
    padding: 8px 12px;
    font-size: 13px;
  }

  .page-number.active {
    background: rgba(11, 90, 254, 0.15);
    color: var(--sj-accent);
  }

  .page-info {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.4);
  }

  .page-jump {
    margin-top: 12px;
    gap: 8px;
  }

  .jump-input {
    background: rgba(255, 255, 255, 0.04);
    border: none;
    border-radius: 8px;
    width: 50px;
    padding: 8px;
  }

  .jump-button {
    background: rgba(255, 255, 255, 0.08);
    border: none;
    border-radius: 8px;
    padding: 8px 12px;
  }

  /* 移动端分页 */
  .song-list-header {
    gap: 10px;
    margin-bottom: 12px;
  }

  .tab-button {
    padding: 6px 12px;
    font-size: 12px;
  }

  .song-card-main {
    padding: 10px;
    min-height: 60px;
    gap: 10px;
  }

  .song-cover {
    width: 44px;
    height: 44px;
    aspect-ratio: 1;
    border-radius: 8px;
  }

  .song-title {
    font-size: 13px;
  }

  .requester {
    font-size: 11px;
  }

  .vote-count .count {
    font-size: 14px;
  }

  .like-button {
    width: 32px;
    height: 32px;
  }

  .comment-button {
    width: 32px;
    height: 32px;
    border-radius: 10px;
  }

  .comment-badge {
    min-width: 16px;
    height: 16px;
    font-size: 10px;
    top: -7px;
    right: -7px;
  }

  .submission-footer {
    padding: 6px 10px;
  }

  .submission-time {
    font-size: 10px;
  }
}

/* 移动端分页 */
@media (max-width: 768px) {
  .pagination-mobile {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    margin-top: 20px;
    padding: 0 10px 20px;
  }

  .page-nav-btn {
    width: 40px;
    height: 40px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
    color: #fff;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: all 0.2s ease;
  }

  .page-nav-btn:active {
    transform: scale(0.95);
    background: rgba(255, 255, 255, 0.1);
  }

  .page-nav-btn:disabled {
    opacity: 0.3;
    cursor: not-allowed;
  }

  .page-selector {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    background: rgba(255, 255, 255, 0.03);
    border-radius: 12px;
    height: 40px;
    border: 1px solid rgba(255, 255, 255, 0.08);
  }

  .mobile-page-input {
    width: 40px;
    background: transparent;
    border: none;
    color: #fff;
    text-align: center;
    font-size: 14px;
    font-weight: 600;
    padding: 0;
    font-family: 'MiSans', sans-serif;
  }

  .mobile-page-input:focus {
    outline: none;
    color: var(--sj-accent);
  }

  .page-selector .divider {
    color: rgba(255, 255, 255, 0.3);
    font-size: 14px;
  }

  .page-selector .total {
    color: rgba(255, 255, 255, 0.6);
    font-size: 14px;
    font-weight: 500;
  }
}

.page-nav-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.1);
  border-color: #3b82f6;
}

.page-nav-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

.page-indicator {
  display: flex;
  align-items: center;
  gap: 6px;
  font-family: 'MiSans', sans-serif;
  font-weight: 600;
}

.page-indicator .current {
  font-size: 18px;
  color: #3b82f6;
}

.page-indicator .divider {
  font-size: 14px;
  color: rgba(255, 255, 255, 0.2);
}

.page-indicator .total {
  font-size: 14px;
  color: rgba(255, 255, 255, 0.4);
}

@media (max-width: 768px) {
  .pagination-mobile {
    display: flex;
  }
}

/* 投稿筛选与列表使用同一套浅色和深色变量。 */
.song-list .tab-button.active {
  color: var(--sj-accent);
  background: var(--sj-inset) !important;
  border-color: var(--sj-line) !important;
  border-bottom-color: var(--sj-accent) !important;
}

.song-list .search-input {
  background: var(--sj-card) !important;
  border: 1px solid var(--sj-line) !important;
  color: var(--sj-text) !important;
}

.song-list .search-icon {
  color: var(--sj-muted) !important;
}

.song-list .mobile-search-input {
  background: var(--sj-card) !important;
  border: 1px solid var(--sj-line) !important;
  color: var(--sj-text) !important;
  font-family: 'MiSans-Demibold', sans-serif !important;
  font-size: 14px !important;
}

.song-list .search-input::placeholder,
.song-list .mobile-search-input::placeholder {
  color: var(--sj-muted) !important;
}

.song-list .mobile-search-input:focus {
  background: var(--sj-card) !important;
  border-color: var(--sj-accent) !important;
  box-shadow: 0 0 0 2px var(--primary-light) !important;
}

.song-list .search-icon-box {
  color: var(--sj-muted) !important;
}

.song-list .refresh-button {
  background: var(--sj-accent) !important;
  border: 1px solid var(--sj-accent) !important;
  color: var(--sj-on-accent) !important;
  box-shadow: 0 6px 14px rgba(47, 125, 79, 0.25) !important;
}

.song-list .refresh-button:hover {
  background: var(--sj-strong) !important;
  border-color: var(--sj-strong) !important;
  transform: translateY(-1px);
}

.song-list .like-button {
  position: relative !important;
  background: var(--primary-light) !important;
  border: 1px solid var(--sj-border) !important;
  color: var(--sj-accent) !important;
  box-shadow: 0 4px 10px rgba(47, 125, 79, 0.08) !important;
}

.song-list .like-button:hover {
  background: var(--primary-light) !important;
  border-color: var(--sj-border) !important;
}

.song-list .comment-button {
  position: relative !important;
  background: var(--primary-light) !important;
  border: 1px solid var(--sj-border) !important;
  color: var(--sj-accent) !important;
  box-shadow: 0 4px 10px rgba(47, 125, 79, 0.08) !important;
}

.song-list .comment-button:hover {
  background: var(--primary-light) !important;
  border-color: var(--sj-border) !important;
}

.song-list .comment-badge {
  top: -4px;
  right: -3px;
  border: 2px solid var(--sj-card) !important;
}

.song-list .like-button.liked {
  color: var(--sj-on-accent) !important;
  background: var(--sj-strong) !important;
  border-color: var(--sj-strong) !important;
  box-shadow: 0 7px 16px rgba(33, 95, 60, 0.24) !important;
}

.song-list .like-button.liked::after {
  content: '✓';
  position: absolute;
  top: -6px;
  right: -6px;
  width: 16px;
  height: 16px;
  border-radius: 999px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--sj-accent);
  border: 2px solid var(--sj-card);
  color: var(--sj-on-accent);
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
}

.song-list .like-button.liked.disabled {
  opacity: 1 !important;
}

.song-list .like-button.disabled:not(.liked) {
  opacity: 0.62 !important;
}

.song-list .song-card {
  background: var(--sj-card) !important;
  border: 1px solid var(--sj-line) !important;
  border-radius: 12px !important;
  overflow: hidden !important;
  box-shadow: none !important;
}

.song-list .song-card-main {
  height: auto;
  background: transparent !important;
  border: none !important;
  box-shadow: none !important;
  margin-bottom: 0 !important;
  border-radius: 0 !important;
}

.song-list .song-title {
  color: var(--sj-text) !important;
  text-shadow: none !important;
}

.song-list .requester {
  color: var(--sj-muted) !important;
}

.song-list .vote-count .label {
  color: var(--sj-muted) !important;
}

.song-list .submission-footer {
  background: transparent !important;
  border: none !important;
  border-top: 1px solid var(--sj-line) !important;
  width: 100% !important;
  border-radius: 0 !important;
  padding: 0.5rem 1rem !important;
}

.song-list .submission-time {
  color: var(--sj-muted) !important;
}

.song-list .submission-actions {
  gap: 8px !important;
}

.song-list .withdraw-button {
  background: #d54949 !important;
  border: 1px solid var(--sj-danger) !important;
  color: #ffffff !important;
  font-weight: 700 !important;
  box-shadow: 0 4px 10px rgba(182, 58, 58, 0.2) !important;
}

.song-list .withdraw-button:hover:not(:disabled) {
  background: var(--sj-danger) !important;
  border-color: var(--sj-danger) !important;
}

.song-list .withdraw-button.replay-cancel-btn,
.song-list .withdraw-button.replay-request-btn {
  background: var(--sj-accent) !important;
  border: 1px solid var(--sj-strong) !important;
  color: var(--sj-on-accent) !important;
  box-shadow: 0 4px 10px rgba(47, 125, 79, 0.22) !important;
}

.song-list .loading,
.song-list .empty {
  color: var(--sj-muted) !important;
}

@media (max-width: 768px) {
  .song-list .tab-button {
    background: var(--sj-card) !important;
    color: var(--sj-sub) !important;
    border: 1px solid var(--sj-line) !important;
  }

  .song-list .tab-button.active {
    color: var(--sj-text) !important;
    background: var(--sj-inset) !important;
    border-color: var(--sj-line) !important;
  }

  .song-list .refresh-button {
    background: var(--sj-accent) !important;
    border: 1px solid var(--sj-accent) !important;
    color: var(--sj-on-accent) !important;
  }

  .song-list .mobile-search-container {
    gap: 12px !important;
  }

  .song-list .mobile-search-input {
    font-size: 16px !important;
    padding: 11px 14px 11px 42px !important;
    border-radius: 12px !important;
    line-height: 1.3;
  }

  .song-list .search-icon-box {
    left: 14px !important;
  }

  .song-list .like-button {
    background: var(--primary-light) !important;
    border: 1px solid var(--sj-border) !important;
    color: var(--sj-accent) !important;
  }

  .song-list .comment-button {
    background: var(--primary-light) !important;
    border: 1px solid var(--sj-border) !important;
    color: var(--sj-accent) !important;
  }

  .song-list .like-button.liked {
    background: var(--sj-strong) !important;
    border-color: var(--sj-strong) !important;
  }

  .song-list .like-button.liked.disabled {
    opacity: 1 !important;
  }

  .song-list .song-card {
    background: var(--sj-card) !important;
    border: 1px solid var(--sj-line) !important;
    box-shadow: none !important;
  }

  .song-list .song-card-main {
    margin-bottom: 0 !important;
  }

  .song-list .submission-footer {
    background: transparent !important;
    border: none !important;
    border-top: 1px solid var(--sj-line) !important;
    width: 100% !important;
    border-radius: 0 !important;
    display: flex !important;
    flex-wrap: wrap !important;
    gap: 8px !important;
  }

  .song-list .song-title {
    color: var(--sj-text) !important;
  }

  .song-list .requester,
  .song-list .submission-time,
  .song-list .vote-count .label {
    color: var(--sj-muted) !important;
  }

  .song-list .submission-time {
    flex: 1 1 100% !important;
    max-width: 100% !important;
  }

  .song-list .submission-actions {
    flex: 1 1 100% !important;
    justify-content: flex-end !important;
  }

  .song-list .withdraw-button {
    min-height: 34px !important;
    padding: 0 12px !important;
    border-radius: 10px !important;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }
}

/* 翻页动画 */
.page-enter-active,
.page-leave-active {
  transition: all 0.16s ease;
}

.page-enter-from {
  opacity: 0;
  transform: translateY(10px);
}

.page-leave-to {
  opacity: 0;
  transform: translateY(-10px);
}

.page-move {
  transition: transform 0.16s ease;
}

/* Final mobile sizing overrides: all primary controls remain comfortably tappable. */
@media (max-width: 768px) {
  .song-list .song-list-header {
    margin-bottom: 12px;
  }

  .song-list .mobile-search-container {
    gap: 8px !important;
    padding: 0 4px;
  }

  .song-list .mobile-search-input {
    min-height: 46px;
  }

  .song-list .mobile-tabs {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: 4px;
    padding: 4px;
    border: 1px solid var(--sj-line);
    border-radius: 13px;
    background: var(--sj-inset);
  }

  .song-list .mobile-tab-btn {
    min-height: 44px;
    padding: 0 6px;
    border-radius: 9px;
    background: transparent;
    color: var(--sj-sub);
    font-weight: 500;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  .song-list .mobile-tab-btn.active {
    color: var(--sj-accent);
    font-weight: 700;
    background: var(--sj-card);
    box-shadow: 0 1px 4px var(--sj-line);
  }

  .song-list .song-list-filters {
    margin: 0 0 12px;
    padding: 0 4px;
  }

  .song-list .filter-main-row {
    gap: 10px;
  }

  .song-list .status-filter {
    flex: 1 1 100%;
    margin-left: 0;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .song-list .status-filter::-webkit-scrollbar {
    display: none;
  }

  .song-list .status-chip {
    flex: 1 0 auto;
    justify-content: center;
    min-height: 44px;
    padding: 0 10px;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  .song-list .filter-tools {
    flex: 1 1 100%;
    margin-left: 0;
  }

  .song-list .filter-summary {
    margin-right: auto;
  }

  .song-list .more-filter-button,
  .song-list .sort-select,
  .song-list .filter-control select {
    height: 44px;
  }

  .song-list .filter-more-row {
    gap: 8px;
    margin-left: 0;
  }

  .song-list .filter-control {
    flex: 1 1 100%;
  }

  .song-list .filter-control select {
    flex: 1;
    min-width: 0;
  }

  .song-list .song-cards {
    gap: 10px;
    padding: 4px;
  }

  .song-list .song-card-main {
    min-height: 76px;
    padding: 12px !important;
    gap: 10px;
  }

  .song-list .song-cover {
    width: 52px;
    height: 52px;
    border-radius: 10px;
  }

  .song-list .song-title {
    font-size: 14px;
    line-height: 1.35;
  }

  .song-list .action-area {
    margin-right: 0;
    gap: 6px;
    padding-right: 0;
  }

  .song-list .like-button,
  .song-list .comment-button {
    width: 44px;
    height: 44px;
    min-width: 44px;
    min-height: 44px;
    border-radius: 13px;
    touch-action: manipulation;
  }

  .song-list .withdraw-button {
    min-height: 44px !important;
  }
}

@media (max-width: 380px) {
  .song-list .vote-count {
    display: none;
  }

  .song-list .song-cover {
    width: 48px;
    height: 48px;
  }
}
@media (max-width: 480px) {
  .song-list .song-card-main {
    display: grid;
    grid-template-columns: 48px minmax(0, 1fr);
    gap: 6px 10px;
  }
  .song-list .song-info { padding-right: 0; }
  .song-list .action-area { grid-column: 1 / -1; justify-content: end; }
  .song-list .action-area .vote-count {
    display: flex;
    flex-direction: row;
    gap: 4px;
    margin-right: auto;
  }
  .song-list .vote-count .label { font-size: 12px; opacity: 1; }
  .song-list .song-cover { width: 48px; height: 48px; }
}
</style>
