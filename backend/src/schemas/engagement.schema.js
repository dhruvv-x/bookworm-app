import { z } from "zod";
import { requiredString, objectId } from "./common.js";

export const likeSchema = {
  params: z.object({ id: objectId }),
};

export const listCommentsSchema = {
  params: z.object({ id: objectId }),
  query: z.object({
    // missing = top-level comments, set = replies of that comment
    parent: objectId.optional(),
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
      .default(10),
  }),
};

export const createCommentSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    text: requiredString("Comment").max(
      1000,
      "Comment should be at most 1000 characters long",
    ),
    parentId: objectId.optional(),
  }),
};

export const deleteCommentSchema = {
  params: z.object({ id: objectId, commentId: objectId }),
};

// One comment plus the chain of comments above it (used by notifications)
export const focusCommentSchema = {
  params: z.object({ id: objectId, commentId: objectId }),
};
