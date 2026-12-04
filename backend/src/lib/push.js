import { Expo } from "expo-server-sdk";
import User from "../models/User.js";

// Optional: set EXPO_ACCESS_TOKEN in .env if you turn on "enhanced security"
// for push in the Expo dashboard.
const expo = new Expo({ accessToken: process.env.EXPO_ACCESS_TOKEN });

// ticketId -> { token, at }. Receipts are checked later by the cron job.
// In memory on purpose (simple); a Render restart just skips some cleanup.
const pendingReceipts = new Map();
const RECEIPT_MIN_AGE_MS = 15 * 60 * 1000; // Expo recommends waiting ~15 min
const RECEIPT_MAX_AGE_MS = 24 * 60 * 60 * 1000; // Expo keeps receipts 24h
const MAX_PENDING = 5000;

const removeTokens = async (tokens) => {
  if (tokens.length === 0) return;
  await User.updateMany(
    { "pushTokens.token": { $in: tokens } },
    { $pull: { pushTokens: { token: { $in: tokens } } } },
  );
  console.log(`Removed ${tokens.length} dead push token(s)`);
};

/**
 * Send one notification to every device of the given users.
 * Never throws: a push failure must not break the request that triggered it.
 */
export const sendPushToUsers = async (userIds, { title, body, data = {} }) => {
  try {
    if (!userIds || userIds.length === 0) return;

    const users = await User.find({
      _id: { $in: userIds },
      "pushTokens.0": { $exists: true },
    }).select("pushTokens");

    const tokens = users
      .flatMap((u) => u.pushTokens.map((t) => t.token))
      .filter((t) => Expo.isExpoPushToken(t));

    if (tokens.length === 0) return;

    const messages = [...new Set(tokens)].map((to) => ({
      to,
      sound: "default",
      channelId: "default", // must match the channel created in the app
      title,
      body,
      data,
    }));

    const deadTokens = [];

    // Expo accepts max 100 messages per request -> chunk them
    for (const chunk of expo.chunkPushNotifications(messages)) {
      try {
        const tickets = await expo.sendPushNotificationsAsync(chunk);

        // tickets come back in the SAME order as the messages we sent
        tickets.forEach((ticket, i) => {
          const token = chunk[i].to;
          if (ticket.status === "ok") {
            if (pendingReceipts.size < MAX_PENDING) {
              pendingReceipts.set(ticket.id, { token, at: Date.now() });
            }
          } else if (ticket.details?.error === "DeviceNotRegistered") {
            deadTokens.push(token);
          } else {
            console.log("Push ticket error:", ticket.message);
          }
        });
      } catch (error) {
        console.error("Error sending push chunk:", error.message);
      }
    }

    await removeTokens(deadTokens);
  } catch (error) {
    console.error("sendPushToUsers failed:", error.message);
  }
};

/**
 * Cron job: ask Expo what actually happened to earlier notifications.
 * This is how you find out about tokens that died AFTER Expo accepted them.
 */
export const checkPushReceipts = async () => {
  try {
    const now = Date.now();
    const ready = [];

    for (const [id, info] of pendingReceipts) {
      const age = now - info.at;
      if (age > RECEIPT_MAX_AGE_MS) pendingReceipts.delete(id);
      else if (age >= RECEIPT_MIN_AGE_MS) ready.push(id);
    }
    if (ready.length === 0) return;

    const deadTokens = [];

    for (const chunk of expo.chunkPushNotificationReceiptIds(ready)) {
      try {
        const receipts = await expo.getPushNotificationReceiptsAsync(chunk);
        for (const [id, receipt] of Object.entries(receipts)) {
          const info = pendingReceipts.get(id);
          pendingReceipts.delete(id);
          if (
            receipt.status === "error" &&
            receipt.details?.error === "DeviceNotRegistered" &&
            info
          ) {
            deadTokens.push(info.token);
          } else if (receipt.status === "error") {
            console.log("Push receipt error:", receipt.message);
          }
        }
      } catch (error) {
        console.error("Error fetching receipts:", error.message);
      }
    }

    await removeTokens(deadTokens);
  } catch (error) {
    console.error("checkPushReceipts failed:", error.message);
  }
};
