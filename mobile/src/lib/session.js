import * as SecureStore from "expo-secure-store";
import { API_URL } from "../constants/api";

// Tokens live in the phone's secure storage (Android Keystore), NOT in
// AsyncStorage (plain text) and NOT in React state. Keeping them outside
// React state also means a silent refresh never re-renders screens or
// re-triggers their data loading.
const ACCESS_KEY = "accessToken";
const REFRESH_KEY = "refreshToken";

let accessToken = null;
let refreshToken = null;
let refreshPromise = null;
let onSessionExpired = () => {};

// authStore registers this so a dead session sends the user to the login screen.
export const setSessionExpiredHandler = (fn) => {
  onSessionExpired = fn;
};

export const getAccessToken = () => accessToken;
export const getRefreshToken = () => refreshToken;
export const hasSession = () => !!refreshToken;

// Call once on app start: copy saved tokens into memory.
export const loadSession = async () => {
  try {
    accessToken = await SecureStore.getItemAsync(ACCESS_KEY);
    refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
  } catch (error) {
    // e.g. keystore could not decrypt (restored backup): treat as logged out
    console.log("loadSession error:", error);
    accessToken = null;
    refreshToken = null;
  }
};

export const saveSession = async (tokens) => {
  // Memory first: the app keeps working even if persisting fails.
  accessToken = tokens.accessToken;
  refreshToken = tokens.refreshToken;
  try {
    await SecureStore.setItemAsync(ACCESS_KEY, accessToken);
    await SecureStore.setItemAsync(REFRESH_KEY, refreshToken);
  } catch (error) {
    console.log("saveSession error:", error);
  }
};

export const clearSession = async () => {
  accessToken = null;
  refreshToken = null;
  try {
    await SecureStore.deleteItemAsync(ACCESS_KEY);
    await SecureStore.deleteItemAsync(REFRESH_KEY);
  } catch (error) {
    console.log("clearSession error:", error);
  }
};

// Returns "ok" (new tokens saved) or "dead" (session is over, user was sent to login).
// THROWS on network / server trouble: a flaky connection must NOT log anyone out.
const doRefresh = async () => {
  const current = refreshToken;
  if (!current) return "dead";

  const response = await fetch(`${API_URL}/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken: current }),
  });

  if (response.status === 401 || response.status === 400) {
    await clearSession();
    onSessionExpired();
    return "dead";
  }
  if (!response.ok) {
    throw new Error("Could not refresh your session. Please try again.");
  }

  const data = await response.json();
  await saveSession({
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
  });
  return "ok";
};

// "Single flight": if five requests hit 401 together, only ONE refresh call is
// made and all five wait for it. Refresh tokens are single-use, so two
// simultaneous refreshes would make the server think one of them was stolen.
export const refreshSession = () => {
  if (!refreshPromise) {
    refreshPromise = doRefresh().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
};

// Tell the server to kill this device's session (and forget its push token).
// Fire-and-forget: logout must never hang on a sleeping server.
export const revokeServerSession = (refreshTokenValue, pushToken) => {
  if (!refreshTokenValue) return;
  fetch(`${API_URL}/auth/logout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      refreshToken: refreshTokenValue,
      ...(pushToken ? { pushToken } : {}),
    }),
  }).catch((error) => console.log("revokeServerSession error:", error));
};