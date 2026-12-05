import { z } from "zod";
import { requiredString } from "./common.js";
import { normalizeUsername, validateUsername } from "../lib/username.js";
import { AVATAR_STYLES, SEED_PATTERN } from "../lib/avatars.js";

// "  @Dhruv " -> "dhruv", then the format rules. Used at sign-up and on rename.
export const usernameField = requiredString("Username")
  .transform(normalizeUsername)
  .superRefine((value, ctx) => {
    const result = validateUsername(value);
    if (!result.ok) ctx.addIssue({ code: "custom", message: result.message });
  });

export const checkUsernameSchema = {
  query: z.object({ username: requiredString("Username").max(60) }),
};

export const changeUsernameSchema = {
  body: z.object({ username: usernameField }),
};

export const searchUsersSchema = {
  query: z.object({ q: requiredString("Search").max(30) }),
};

// Profile picture: EITHER a ready-made avatar ({ style, seed }) OR an uploaded
// photo ({ image }). Never both, never neither.
export const setAvatarSchema = {
  body: z
    .object({
      style: z
        .enum(AVATAR_STYLES, { error: "Unknown avatar style" })
        .optional(),
      seed: z
        .string({ error: "Avatar seed must be text" })
        .regex(SEED_PATTERN, "Invalid avatar")
        .optional(),
      image: z
        .string({ error: "Photo must be an image" })
        .regex(
          /^data:image\/(png|jpe?g|webp|heic|heif);base64,/i,
          "Photo must be a JPG, PNG or WebP image",
        )
        .max(8_000_000, "Photo is too large")
        .optional(),
    })
    .refine(
      (b) => (b.image !== undefined) !== (b.style !== undefined && b.seed !== undefined),
      { error: "Send either an avatar or a photo" },
    ),
};
