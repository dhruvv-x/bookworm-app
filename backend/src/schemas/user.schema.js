import { z } from "zod";
import { requiredString } from "./common.js";
import { normalizeUsername, validateUsername } from "../lib/username.js";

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
