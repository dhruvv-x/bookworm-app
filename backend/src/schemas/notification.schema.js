import { z } from "zod";
import { Expo } from "expo-server-sdk";
import { objectId } from "./common.js";

const pushToken = z
  .string({ error: "Push token is required" })
  .trim()
  .refine((t) => Expo.isExpoPushToken(t), {
    error: "Invalid Expo push token",
  });

export const registerPushTokenSchema = {
  body: z.object({
    token: pushToken,
    platform: z
      .enum(["ios", "android"], { error: "Platform must be ios or android" })
      .optional(),
  }),
};

export const removePushTokenSchema = {
  body: z.object({ token: pushToken }),
};

// GET /api/notifications?filter=comments&before=<ISO date>&limit=20
// `before` is a cursor (the activityAt of the last item you have), so new
// activity arriving while you scroll never shifts or repeats rows.
export const listNotificationsSchema = {
  query: z.object({
    filter: z.enum(["all", "likes", "comments", "mentions"]).default("all"),
    before: z.coerce
      .date({ error: "before must be a valid date" })
      .optional(),
    limit: z.coerce
      .number({ error: "limit must be a whole number between 1 and 30" })
      .int("limit must be a whole number between 1 and 30")
      .min(1, "limit must be a whole number between 1 and 30")
      .max(30, "limit must be a whole number between 1 and 30")
      .default(20),
  }),
};

// POST /api/notifications/read   { ids: [...] }  (the rows currently on screen)
export const markReadSchema = {
  body: z.object({
    ids: z
      .array(objectId, { error: "ids must be a list" })
      .min(1, "Nothing to mark")
      .max(50, "Too many at once"),
  }),
};
