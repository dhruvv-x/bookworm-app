import { z } from "zod";
import { makeTitleKey } from "../lib/normalizeTitle.js";
import { requiredString, objectId, paginationQuery } from "./common.js";

export const createBookSchema = {
  body: z.object({
    title: requiredString("Title")
      .max(100, "Title should be at most 100 characters long")
      .refine((t) => makeTitleKey(t) !== "", {
        error: "Title must contain at least one letter or number",
      }),
    caption: requiredString("Caption").max(
      1000,
      "Caption should be at most 1000 characters long",
    ),
    rating: z
      .number({
        error: (issue) =>
          issue.input === undefined
            ? "Rating is required"
            : "Rating must be a number between 1 and 5",
      })
      .int("Rating must be a whole number between 1 and 5")
      .min(1, "Rating must be between 1 and 5")
      .max(5, "Rating must be between 1 and 5"),
    // Temporary: base64 data-URI. Feature #2 replaces this with a Cloudinary URL.
    image: z
      .string({ error: "Cover image is required" })
      .startsWith("data:image/", "Cover image must be an image")
      .max(10_000_000, "Cover image is too large"),
  }),
};

export const listBooksSchema = {
  query: paginationQuery,
};

export const groupedBooksSchema = {
  query: paginationQuery.extend({
    // z.string() guarantees a plain string reaches the regex/Mongo layer
    // (never an array or object), even if the query parser setting changes.
    search: z.string().trim().max(100, "Search is too long").optional(),
  }),
};

export const groupDetailSchema = {
  params: z.object({
    titleKey: z.string().trim().min(1, "Book title is required").max(200),
  }),
};

export const deleteBookSchema = {
  params: z.object({ id: objectId }),
};

// PUT /api/books/:id  (all fields optional, but at least one must be sent)
// title is NOT editable: it would change titleKey and break grouping/uniqueness.
export const updateBookSchema = {
  params: z.object({ id: objectId }),
  body: z
    .object({
      caption: requiredString("Caption")
        .max(1000, "Caption should be at most 1000 characters long")
        .optional(),
      rating: z
        .number({ error: "Rating must be a number between 1 and 5" })
        .int("Rating must be a whole number between 1 and 5")
        .min(1, "Rating must be between 1 and 5")
        .max(5, "Rating must be between 1 and 5")
        .optional(),
      image: z
        .string({ error: "Cover image must be an image" })
        .startsWith("data:image/", "Cover image must be an image")
        .max(10_000_000, "Cover image is too large")
        .optional(),
    })
    .refine(
      (b) =>
        b.caption !== undefined ||
        b.rating !== undefined ||
        b.image !== undefined,
      { error: "Nothing to update" },
    ),
};
