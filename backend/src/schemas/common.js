import { z } from "zod";

// A string field with friendly messages for "missing" vs "wrong type".
// Missing and empty both read as "<Label> is required".
export const requiredString = (label) =>
  z
    .string({
      error: (issue) =>
        issue.input === undefined
          ? `${label} is required`
          : `${label} must be text`,
    })
    .trim()
    .min(1, `${label} is required`);

// Mongo ObjectId = 24 hex characters.
export const objectId = z
  .string({ error: "Invalid id" })
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid id");

// ?page=2&limit=5  (query values always arrive as strings, hence coerce)
export const paginationQuery = z.object({
  page: z.coerce
    .number({ error: "page must be a positive whole number" })
    .int("page must be a positive whole number")
    .min(1, "page must be a positive whole number")
    .default(1),
  limit: z.coerce
    .number({ error: "limit must be a whole number between 1 and 20" })
    .int("limit must be a whole number between 1 and 20")
    .min(1, "limit must be a whole number between 1 and 20")
    .max(20, "limit must be a whole number between 1 and 20")
    .default(5),
});
