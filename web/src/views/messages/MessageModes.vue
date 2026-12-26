<template>
  <nav class="ws-switch" aria-label="消息中心主要功能">
    <button v-if="!auth.forumHidden" type="button" :aria-pressed="tab === 'private'" @click="emit('select', 'private')">
      私聊<span v-if="msg.directUnreadCount" class="ws-badge">{{ Math.min(99, msg.directUnreadCount) }}</span>
    </button>
    <button type="button" :aria-pressed="tab !== 'private' && tab !== 'settings'" @click="emit('select', 'all')">
      通知<span v-if="unread" class="ws-badge">{{ Math.min(99, unread) }}</span>
    </button>
    <button type="button" :aria-pressed="tab === 'settings'" @click="emit('select', 'settings')">设置</button>
  </nav>
</template>

<script setup lang="ts">
import { useAuthStore } from "@/stores/auth";
import { useMessageStore } from "@/stores/message";

defineProps<{ tab: string; unread: number }>();
const emit = defineEmits<{ select: [value: "private" | "all" | "settings"] }>();
const auth = useAuthStore();
const msg = useMessageStore();
</script>
