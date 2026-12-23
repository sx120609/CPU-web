import { defineStore } from "pinia";
import { messageApi } from "@/api/message";
import { useAuthStore } from "@/stores/auth";
import { visibleNativeNotices } from "@/utils/nativeForumVisibility";

export type MessageNotice = {
  id: number;
  category?: string;
  title?: string;
  content?: string;
  link?: string | null;
  payload?: Record<string, unknown>;
  readAt?: string | null;
  createdAt?: string;
};

export const useMessageStore = defineStore("message", {
  state: () => ({
    unreadCount: 0,
    directUnreadCount: 0,
    latestDirectNotice: null as MessageNotice | null,
  }),
  actions: {
    async refresh() {
      const userId = useAuthStore().user?.id;
      try {
        const list = await messageApi.list(undefined, { cacheTtlMs: 0, suppressErrorMessage: true }) as MessageNotice[];
        if (useAuthStore().user?.id !== userId) return;
        this.setNotices(list);
      } catch { /* ignore */ }
    },
    setNotices(list: MessageNotice[]) {
      const unread = visibleNativeNotices(list, useAuthStore().forumHidden).filter((notice) => !notice.readAt);
      const directUnread = unread
        .filter((notice) => notice.category === "direct-message")
        .sort((a, b) => {
          const timeDelta = new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
          return timeDelta || b.id - a.id;
        });
      this.unreadCount = unread.length;
      this.directUnreadCount = directUnread.length;
      this.latestDirectNotice = directUnread[0] || null;
      // The iOS native shell hides the Web top bar. Mirror the same unread
      // totals through its bridge so its bell still exposes new messages.
      if (typeof window !== "undefined") {
        (window as any).CPUTimeNative?.notificationsChanged?.(
          this.unreadCount,
          this.directUnreadCount,
        );
      }
    },
  },
});
