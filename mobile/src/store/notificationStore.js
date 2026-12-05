import { create } from "zustand";
import * as Notifications from "expo-notifications";
import { API_URL } from "../constants/api";
import { authFetch } from "../lib/apiClient";

// The number on the bell icon. The server is the source of truth: it sends the
// fresh number over the socket every time something changes.
export const useNotificationStore = create((set, get) => ({
  unreadCount: 0,

  setUnread: (count) => {
    const unreadCount = Math.max(0, Number(count) || 0);
    if (unreadCount === get().unreadCount) return;
    set({ unreadCount });
    // Launcher icon badge (only where the phone supports it)
    try {
      Notifications.setBadgeCountAsync(unreadCount).catch(() => {});
    } catch {
      // badge not supported here (e.g. some launchers): the bell still works
    }
  },

  fetchUnread: async () => {
    try {
      const response = await authFetch(`${API_URL}/notifications/unread-count`);
      if (!response.ok) return;
      const data = await response.json();
      get().setUnread(data.count);
    } catch (error) {
      console.log("fetchUnread error:", error); // offline: keep the old number
    }
  },

  reset: () => get().setUnread(0),
}));
