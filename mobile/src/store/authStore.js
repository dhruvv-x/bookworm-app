import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_URL } from "../constants/api";
import {
  saveSession,
  loadSession,
  clearSession,
  hasSession,
  getRefreshToken,
  revokeServerSession,
  setSessionExpiredHandler,
} from "../lib/session";
import { takeStoredPushToken } from "../lib/pushNotifications";
import { authFetch } from "../lib/apiClient";

// Tokens are NOT kept here on purpose (see lib/session.js).
// `user` being set is what means "signed in" for the whole app.
export const useAuthStore = create((set, get) => ({
  user: null,
  isLoading: false,
  isCheckingAuth: true,

  register: async (username, email, password) => {
    set({ isLoading: true });
    try {
      const response = await fetch(`${API_URL}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, email, password }),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Something went wrong");

      await saveSession({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
      });
      await AsyncStorage.setItem("user", JSON.stringify(data.user));

      set({ user: data.user, isLoading: false });
      return { success: true };
    } catch (error) {
      set({ isLoading: false });
      return { success: false, error: error.message };
    }
  },

  login: async (email, password) => {
    set({ isLoading: true });
    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Something went wrong");

      await saveSession({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
      });
      await AsyncStorage.setItem("user", JSON.stringify(data.user));

      set({ user: data.user, isLoading: false });
      return { success: true };
    } catch (error) {
      set({ isLoading: false });
      return { success: false, error: error.message };
    }
  },

  checkAuth: async () => {
    try {
      await loadSession();

      const userJson = await AsyncStorage.getItem("user");
      const user = userJson ? JSON.parse(userJson) : null;

      // Signed in only if we have BOTH the profile and a refresh token.
      // (Sessions from the old single-token version have no refresh token,
      // so those users simply log in once more.)
      if (user && hasSession()) {
        set({ user });
      } else {
        if (user) await AsyncStorage.removeItem("user");
        set({ user: null });
      }

      // Old version kept its token here, in plain text. Remove it.
      await AsyncStorage.removeItem("token");
    } catch (error) {
      console.log("checkAuth error:", error);
      set({ user: null });
    } finally {
      set({ isCheckingAuth: false });
    }
  },

  // Merge new profile fields (e.g. a new username) into the signed-in user
  // and keep the saved copy in sync.
  updateUser: async (patch) => {
    const current = get().user;
    if (!current) return;
    const user = { ...current, ...patch };
    set({ user });
    try {
      await AsyncStorage.setItem("user", JSON.stringify(user));
    } catch (error) {
      console.log("updateUser error:", error);
    }
  },

  // The saved profile can be old (e.g. renamed on another phone): ask the server.
  refreshUser: async () => {
    try {
      const response = await authFetch(`${API_URL}/users/me`);
      if (!response.ok) return;
      const data = await response.json();
      await get().updateUser(data.user);
    } catch (error) {
      console.log("refreshUser error:", error); // offline is fine, keep the saved copy
    }
  },

  // "How usernames work" card was shown: remember it (instantly here, then on the server)
  markUsernameInfoSeen: async () => {
    await get().updateUser({ usernameInfoSeen: true });
    try {
      await authFetch(`${API_URL}/users/me/username-info-seen`, { method: "POST" });
    } catch (error) {
      console.log("markUsernameInfoSeen error:", error);
    }
  },

  logout: async () => {
    try {
      const refreshToken = getRefreshToken();
      const pushToken = await takeStoredPushToken();

      // Server-side cleanup, NOT awaited (a sleeping Render server can take a
      // minute). The refresh token is the proof, so it works even if the
      // access token has already expired.
      revokeServerSession(refreshToken, pushToken);

      await clearSession();
      await AsyncStorage.removeItem("user");
    } catch (error) {
      console.log("logout error:", error);
    } finally {
      set({ user: null });
    }
  },
}));

// When a silent refresh finds the session is over (refresh token expired,
// revoked or reused), send the user back to the login screen.
setSessionExpiredHandler(async () => {
  try {
    await AsyncStorage.removeItem("user");
  } catch (error) {
    console.log("session expired cleanup error:", error);
  }
  useAuthStore.setState({ user: null });
});

export default useAuthStore;
