<template>
  <div class="message-list">
    <el-empty v-if="!list.length" description="暂无消息" class="empty-state" />
    <button data-cpu-button="surface"
      v-for="n in list"
      :key="n.id"
      type="button"
      class="row"
      :class="{ unread: !n.readAt }"
      @click="onClick(n)"
    >
      <span class="message-icon" :class="`message-icon-${n.category || 'default'}`" aria-hidden="true">
        <el-icon><component :is="categoryIcon(n.category)" /></el-icon>
      </span>
      <div class="info">
        <div class="top-line">
          <div class="tags">
            <span class="tag" :class="[`tag-${n.category}`, `lv-${n.level}`]">{{ categoryLabel(n.category) }}</span>
            <span v-if="platformTag(n.targetClient)" class="tag tag-target" :class="platformTagClass(n.targetClient)">
              {{ platformTag(n.targetClient) }}
            </span>
            <span v-if="n.level === 'strong'" class="tag tag-strong">强提醒</span>
          </div>
          <span class="time">{{ fmtRelative(n.createdAt) }}</span>
        </div>
        <div class="title">{{ n.title }}</div>
        <div v-if="noticeContent(n)" class="content">{{ noticeContent(n) }}</div>
        <div class="meta">{{ n.source || "校内" }}<span v-if="n.link"> · 点按查看</span></div>
      </div>
      <el-icon class="arrow"><ArrowRight /></el-icon>
    </button>
  </div>
</template>

<script setup lang="ts">
import {
  ArrowRight,
  Bell,
  ChatDotRound,
  ChatLineRound,
  Location,
  Message,
  Notification,
  Star,
  Tools,
} from "@element-plus/icons-vue";
import { fmtRelative } from "@/utils/format";
import { forumContentExcerpt } from "@/utils/forumContent";

const emit = defineEmits<{ (e: "read", id: number): void; (e: "open", item: any): void }>();
defineProps<{ list: any[] }>();

const platformLabels: Record<string, string> = {
  ios: "iOS",
  android: "安卓",
  harmony: "鸿蒙",
  web: "网页版",
};

function noticeContent(notice: any) {
  return forumContentExcerpt(notice?.content, 120);
}

function onClick(n: any) {
  if (!n.readAt) emit("read", n.id);
  emit("open", n);
}

function parseTargetClient(targetClient?: string | null) {
  if (!targetClient || targetClient === "all") return [];
  const selected = new Set(
    targetClient
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter((item) => platformLabels[item]),
  );
  return Object.keys(platformLabels).filter((item) => selected.has(item));
}

function platformTag(targetClient?: string | null) {
  const targets = parseTargetClient(targetClient);
  return targets.map((item) => platformLabels[item]).join(" / ");
}

function platformTagClass(targetClient?: string | null) {
  const targets = parseTargetClient(targetClient);
  return targets.length === 1 ? `tag-target-${targets[0]}` : "tag-target-multi";
}

function categoryLabel(category?: string | null) {
  if (category === "reply") return "回复";
  if (category === "like") return "点赞";
  if (category === "system") return "系统";
  if (category === "school" || category === "school-feed") return "公告";
  if (category === "service-tool") return "小工具";
  if (category === "lost-found") return "失物招领";
  if (category === "direct-message") return "私聊";
  if (category === "treehole") return "艾绒树洞";
  return category || "消息";
}

function categoryIcon(category?: string | null) {
  if (category === "reply") return ChatDotRound;
  if (category === "like") return Star;
  if (category === "system") return Bell;
  if (category === "school" || category === "school-feed") return Notification;
  if (category === "service-tool") return Tools;
  if (category === "lost-found") return Location;
  if (category === "direct-message") return Message;
  if (category === "treehole") return ChatLineRound;
  return Bell;
}
</script>

<style scoped lang="scss">
@use "../../styles/compact" as *;

.message-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}
.empty-state {
  padding: 18px 0;
}
.message-icon {
  display: grid;
  width: 40px;
  height: 40px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: var(--cpu-radius-m);
  background: var(--cpu-primary-soft);
  color: var(--cpu-primary);
  font-size: var(--cpu-fs-xl);
}
.message-icon-like { background: var(--cpu-danger-soft); color: var(--cpu-danger); }
.message-icon-system { background: var(--cpu-surface-soft); color: var(--cpu-text-secondary); }
.message-icon-school,
.message-icon-school-feed { background: var(--cpu-primary-soft); color: var(--cpu-primary); }
.message-icon-service-tool { background: color-mix(in srgb, #0ea5e9 10%, var(--cpu-card)); color: var(--cpu-text-secondary); }
.message-icon-lost-found,
.message-icon-direct-message { background: color-mix(in srgb, #14b8a6 11%, var(--cpu-card)); color: #0f9f8f; }
.row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border: 1px solid var(--cpu-border-soft);
  background: var(--cpu-card);
  cursor: pointer;
  border-radius: var(--cpu-radius-l);
  appearance: none;
  color: inherit;
  font: inherit;
  min-width: 0;
  overflow: hidden;
  text-align: left;
  transition: background 0.15s, border-color 0.15s, box-shadow 0.15s, transform 0.15s;
}
.row:hover {
  background: var(--cpu-surface-soft);
  border-color: var(--cpu-border);
}
.row.unread {
  border-color: rgba(59, 130, 246, 0.35);
  background: var(--cpu-primary-soft);
}
.row:focus-visible {
  outline: 2px solid var(--cpu-primary);
  outline-offset: 2px;
}

.tag {
  min-width: 46px;
  height: 24px;
  padding: 0 8px;
  font-size: var(--cpu-fs-xs);
  border-radius: var(--cpu-radius-pill);
  text-align: center;
  line-height: 24px;
  flex-shrink: 0;
}
.tag-target {
  min-width: 0;
}
.tag-reply { background: rgba(59, 130, 246, 0.14); color: var(--cpu-text-secondary); }
.tag-like { background: rgba(239, 68, 68, 0.14); color: var(--cpu-danger); }
.tag-system { background: rgba(124, 58, 237, 0.14); color: var(--cpu-text-secondary); }
.tag-school { background: rgba(34, 197, 94, 0.14); color: var(--cpu-hue-green-ink); }
.tag-service-tool { background: rgba(14, 165, 233, 0.14); color: var(--cpu-hue-blue-ink); }
.tag-lost-found { background: rgba(16, 185, 129, 0.14); color: var(--cpu-hue-green-ink); }
.tag-direct-message { background: rgba(20, 184, 166, 0.14); color: var(--cpu-hue-brand-ink); }
.tag-事务 { background: rgba(239, 68, 68, 0.14); color: var(--cpu-danger); }
.tag-通知 { background: rgba(59, 130, 246, 0.14); color: var(--cpu-text-secondary); }
.tag-服务 { background: rgba(34, 197, 94, 0.14); color: var(--cpu-hue-green-ink); }
.tag-资讯 { background: rgba(124, 58, 237, 0.14); color: var(--cpu-text-secondary); }
.tag-strong {
  background: rgba(245, 158, 11, 0.14);
  color: var(--cpu-hue-orange-ink);
}
.lv-strong { box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.18); }
.tag-target-ios { background: rgba(99, 102, 241, 0.14); color: var(--cpu-hue-violet-ink); }
.tag-target-android { background: rgba(34, 197, 94, 0.14); color: var(--cpu-hue-green-ink); }
.tag-target-harmony { background: rgba(245, 158, 11, 0.14); color: var(--cpu-hue-orange-ink); }
.tag-target-web { background: rgba(14, 165, 233, 0.14); color: var(--cpu-hue-blue-ink); }
.tag-target-multi { background: var(--cpu-surface-subtle); color: var(--cpu-text-secondary); }

.info { flex: 1; min-width: 0; }
.top-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.tags {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex-wrap: wrap;
}
.time {
  flex-shrink: 0;
  color: var(--cpu-text-muted);
  font-size: var(--cpu-fs-xs);
}
.title {
  margin-top: 8px;
  font-size: var(--cpu-fs-m);
  color: var(--cpu-text);
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.unread .title { font-weight: 500; }
.unread .title::after {
  content: "";
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--cpu-danger);
  margin-left: 6px;
}
.content {
  font-size: var(--cpu-fs-xs);
  color: var(--cpu-text-secondary);
  margin-top: 4px;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.meta { font-size: var(--cpu-fs-xs); color: var(--cpu-text-muted); margin-top: 6px; overflow-wrap: anywhere; }
.arrow {
  color: #cbd5e1;
  flex-shrink: 0;
  font-size: var(--cpu-fs-l);
}

@include compact-layout {
  .message-list {
    gap: 8px;
  }

  .row {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr) auto;
    align-items: start;
    gap: 10px;
    padding: 13px 12px 12px;
    border-radius: var(--cpu-radius-m);
    box-shadow: none;
  }

  .row:hover {
    transform: none;
    box-shadow: none;
  }

  .info {
    padding-top: 1px;
  }

  .content {
    -webkit-line-clamp: 2;
    line-height: 1.5;
  }

  .arrow {
    align-self: center;
    margin-top: 0;
  }

  .top-line {
    align-items: center;
    flex-direction: row;
    gap: 6px;
  }

  .time {
    margin-left: auto;
    font-size: var(--cpu-fs-xs);
  }

  .tag {
    min-width: 0;
    height: 20px;
    padding: 0 6px;
    font-size: var(--cpu-fs-xs);
    line-height: 20px;
  }

  .title {
    margin-top: 6px;
    font-size: var(--cpu-fs-m);
    font-weight: 500;
  }

  .meta {
    margin-top: 5px;
  }
}

@media (max-width: 420px) {
  .row {
    grid-template-columns: 36px minmax(0, 1fr) auto;
    padding: 12px 10px 11px;
  }

  .message-icon {
    width: 36px;
    height: 36px;
    border-radius: var(--cpu-radius-m);
    font-size: var(--cpu-fs-l);
  }

  .title {
    margin-top: 6px;
  }

}
</style>
