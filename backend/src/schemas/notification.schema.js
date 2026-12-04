import { z } from "zod";
import { Expo } from "expo-server-sdk";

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
