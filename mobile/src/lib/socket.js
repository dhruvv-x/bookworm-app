import { io } from "socket.io-client";
import { AppState } from "react-native";
import { SOCKET_URL } from "../constants/api";
import { getAccessToken, refreshSession } from "./session";

// ONE socket for the whole app, created once and never replaced, so screens can
// attach listeners at any time and they survive reconnects.
let socket = null;
let signedIn = false;
let hasConnectedBefore = false;
let retryTimer = null;

const joinedBooks = new Set(); // book rooms to re-join after every reconnect
const joinedReviews = new Set(); // comment threads to re-join after every reconnect
const resyncListeners = new Set();

const scheduleRetry = (ms = 5000) => {
  clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    if (signedIn && socket && !socket.active) socket.connect();
  }, ms);
};

const getSocket = () => {
  if (socket) return socket;

  socket = io(SOCKET_URL, {
    // Skip HTTP long-polling: it needs sticky sessions on multi-server hosts.
    transports: ["websocket"],
    autoConnect: false,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 15000,
    // A function, so EVERY (re)connect attempt sends the newest access token.
    auth: (cb) => cb({ token: getAccessToken() }),
  });

  socket.on("connect", () => {
    // Server forgets rooms when a connection drops: join them again.
    joinedBooks.forEach((key) => socket.emit("book:join", key));
    joinedReviews.forEach((id) => socket.emit("review:join", id));

    // We may have missed events while offline: tell screens to re-fetch.
    if (hasConnectedBefore) resyncListeners.forEach((fn) => fn());
    hasConnectedBefore = true;
  });

  socket.on("connect_error", async (error) => {
    // The server refused us in its auth middleware. socket.io does NOT retry
    // those by itself, so we do it by hand.
    if (error?.data?.code === "TOKEN_EXPIRED") {
      try {
        const result = await refreshSession(); // single-flight, shared with REST
        if (result === "ok" && signedIn && !socket.active) socket.connect();
      } catch {
        scheduleRetry(); // network trouble: try again later, never log out
      }
      return;
    }
    if (error?.data?.code === "TOKEN_INVALID") return; // REST layer handles dead sessions
    if (!socket.active) scheduleRetry(); // e.g. server hiccup during auth
  });

  return socket;
};

// Run (or stop) the socket depending on login state and app foreground state.
// In the background Android kills sockets anyway, and push notifications cover
// that case, so we disconnect on purpose to save battery and server load.
const sync = () => {
  const shouldRun = signedIn && AppState.currentState === "active";
  if (shouldRun) {
    const s = getSocket();
    if (!s.active) s.connect();
  } else if (socket) {
    clearTimeout(retryTimer);
    socket.disconnect();
  }
};

AppState.addEventListener("change", sync);

export const connectSocket = () => {
  signedIn = true;
  sync();
};

export const disconnectSocket = () => {
  signedIn = false;
  joinedBooks.clear();
  joinedReviews.clear();
  hasConnectedBefore = false;
  sync();
};

/**
 * Listen to a server event. Returns an unsubscribe function (use it in the
 * cleanup of useEffect). The special event "resync" fires after a RE-connect:
 * re-fetch your data then, because events may have been missed.
 */
export const onSocket = (event, handler) => {
  if (event === "resync") {
    resyncListeners.add(handler);
    return () => resyncListeners.delete(handler);
  }
  const s = getSocket();
  s.on(event, handler);
  return () => s.off(event, handler);
};

export const joinBook = (titleKey) => {
  joinedBooks.add(titleKey);
  if (socket?.connected) socket.emit("book:join", titleKey);
};

export const leaveBook = (titleKey) => {
  joinedBooks.delete(titleKey);
  if (socket?.connected) socket.emit("book:leave", titleKey);
};

// Live comment thread of one review (comments screen)
export const joinReview = (reviewId) => {
  joinedReviews.add(reviewId);
  if (socket?.connected) socket.emit("review:join", reviewId);
};

export const leaveReview = (reviewId) => {
  joinedReviews.delete(reviewId);
  if (socket?.connected) socket.emit("review:leave", reviewId);
};
