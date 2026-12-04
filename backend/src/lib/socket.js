import jwt from "jsonwebtoken";
import { Server } from "socket.io";
import User from "../models/User.js";
import { makeTitleKey } from "./normalizeTitle.js";

// Every signed-in socket is in FEED_ROOM (home feed updates).
// A socket that opens a book screen also joins "book:<titleKey>" (live reviews).
const FEED_ROOM = "feed";
const MAX_BOOK_ROOMS = 5; // stops one client from joining thousands of rooms

let io = null;

const bookRoom = (titleKey) => `book:${makeTitleKey(titleKey)}`;

// Runs once per (re)connect. Same JWT as the REST API, same pinned algorithm.
// NOTE: an open socket is NOT re-checked when the access token expires (15m).
// That is fine here because the events are public feed data, and the app
// reconnects with a fresh token whenever the connection drops.
const authenticate = async (socket, next) => {
  const fail = (message, code) => {
    const err = new Error(message);
    err.data = { code };
    next(err);
  };

  try {
    const token = socket.handshake.auth?.token;
    if (typeof token !== "string" || !token) {
      return fail("No authentication token", "TOKEN_INVALID");
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET, {
        algorithms: ["HS256"],
      });
    } catch (error) {
      return error.name === "TokenExpiredError"
        ? fail("Access token expired", "TOKEN_EXPIRED")
        : fail("Token is not valid", "TOKEN_INVALID");
    }

    // Account deleted since the token was issued?
    if (!(await User.exists({ _id: decoded.userId }))) {
      return fail("Token is not valid", "TOKEN_INVALID");
    }

    socket.data.userId = String(decoded.userId);
    next();
  } catch (error) {
    console.error("socket auth error:", error.message);
    next(new Error("Server error"));
  }
};

export const initSocket = (httpServer) => {
  io = new Server(httpServer, {
    // Native apps send no Origin header, so CORS is not needed for them.
    // Small message cap: clients only ever send tiny join/leave events.
    maxHttpBufferSize: 1e4,
    pingInterval: 25000,
    pingTimeout: 20000,
  });

  io.use(authenticate);

  io.on("connection", (socket) => {
    socket.join(FEED_ROOM);

    socket.on("book:join", (titleKey) => {
      if (typeof titleKey !== "string" || titleKey.length > 200) return;
      const room = bookRoom(titleKey);
      if (room === "book:") return;

      const joined = [...socket.rooms].filter((r) => r.startsWith("book:"));
      if (joined.length >= MAX_BOOK_ROOMS && !socket.rooms.has(room)) return;
      socket.join(room);
    });

    socket.on("book:leave", (titleKey) => {
      if (typeof titleKey !== "string" || titleKey.length > 200) return;
      socket.leave(bookRoom(titleKey));
    });
  });

  return io;
};

export const getIO = () => io;

// A realtime failure must NEVER break the HTTP request that triggered it,
// so every emit is wrapped and is a no-op when sockets are not running.
const safeEmit = (fn) => {
  try {
    if (io) fn(io);
  } catch (error) {
    console.error("socket emit failed:", error.message);
  }
};

// action: "created" | "updated" | "deleted"
// review: the full review (only for created/updated), author: { _id, username, profileImage }
export const emitReviewEvent = ({ action, titleKey, review, reviewId, userId }) => {
  safeEmit((server) => {
    const room = `book:${titleKey}`;
    if (action === "created") server.to(room).emit("review:new", review);
    else if (action === "updated") server.to(room).emit("review:updated", review);
    else server.to(room).emit("review:deleted", { id: String(reviewId), titleKey });

    // Tiny payload on purpose: the feed screen just re-fetches page 1.
    server
      .to(FEED_ROOM)
      .emit("feed:changed", { action, titleKey, userId: String(userId) });
  });
};
