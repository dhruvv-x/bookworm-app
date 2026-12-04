import { z } from "zod";
import { requiredString } from "./common.js";

const email = z
  .string({
    error: (issue) =>
      issue.input === undefined ? "Email is required" : "Email must be text",
  })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Please enter a valid email" }));

export const registerSchema = {
  body: z.object({
    username: requiredString("Username")
      .min(3, "Username should be at least 3 characters long")
      .max(30, "Username should be at most 30 characters long"),
    email,
    password: z
      .string({
        error: (issue) =>
          issue.input === undefined
            ? "Password is required"
            : "Password must be text",
      })
      .min(6, "Password should be at least 6 characters long")
      // bcrypt silently ignores everything after 72 bytes, so cap it.
      .max(72, "Password should be at most 72 characters long"),
  }),
};

// On login we do NOT enforce length/format rules: a wrong password is just
// "Invalid credentials", and policy changes must never lock out old users.
export const loginSchema = {
  body: z.object({
    email: requiredString("Email").toLowerCase(),
    password: z
      .string({
        error: (issue) =>
          issue.input === undefined
            ? "Password is required"
            : "Password must be text",
      })
      .min(1, "Password is required"),
  }),
};

// Refresh tokens are 64 URL-safe characters; the bounds just stop junk early.
const refreshToken = z
  .string({ error: "Refresh token is required" })
  .min(20, "Invalid refresh token")
  .max(200, "Invalid refresh token");

export const refreshSchema = {
  body: z.object({ refreshToken }),
};

export const logoutSchema = {
  body: z.object({
    refreshToken,
    // Lets the server also forget this phone's push token in the same call.
    pushToken: z.string().trim().max(200).optional(),
  }),
};
