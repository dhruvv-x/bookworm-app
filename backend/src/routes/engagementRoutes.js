import express from "express";
import Book from "../models/Book.js";
import Comment from "../models/Comment.js";
import protectRoute from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  likeSchema,
  listCommentsSchema,
  createCommentSchema,
  deleteCommentSchema,
  focusCommentSchema,
} from "../schemas/engagement.schema.js";
import {
  EngagementError,
  likeReview,
  unlikeReview,
  createComment,
  deleteComment,
} from "../lib/engagement.js";
import {
  emitCounts,
  emitCommentCreated,
  emitCommentsDeleted,
} from "../lib/socket.js";
import { notifyLike, notifyComment } from "../lib/notifications.js";
import {
  syncLikeActivity,
  recordCommentActivity,
  removeCommentActivity,
} from "../lib/activity.js";

// Mounted at /api/books, next to bookRoutes
const router = express.Router();

const authorOf = (user) => ({
  _id: user._id,
  username: user.username,
  profileImage: user.profileImage,
});

// Comments go to the app with their tagged people as
// [{ _id, username, handle }]. `handle` is what was typed in the text,
// `username` is the person's CURRENT username (they may have renamed since).
const shapeMentions = (mentions) =>
  (mentions || [])
    .filter((m) => m.user && m.user.username)
    .map((m) => ({
      _id: m.user._id,
      username: m.user.username,
      handle: m.handle,
    }));

const shapeComment = (doc) => {
  const plain = doc.toObject();
  return { ...plain, mentions: shapeMentions(plain.mentions) };
};

const fail = (error, res, next) => {
  if (error instanceof EngagementError) {
    return res.status(error.status).json({ message: error.message });
  }
  next(error);
};

// ---------- likes (PUT/DELETE = safe to repeat, no toggle races) ----------

router.put("/:id/like", protectRoute, validate(likeSchema), async (req, res, next) => {
  try {
    const { review, created, likeCount, commentCount } = await likeReview(
      req.validated.params.id,
      req.user._id,
    );

    if (created) {
      emitCounts({ titleKey: review.titleKey, reviewId: review._id, likeCount, commentCount });
      notifyLike({ review, actor: req.user });
      syncLikeActivity({ review, liked: true });
    }
    res.json({ liked: true, likeCount });
  } catch (error) {
    fail(error, res, next);
  }
});

router.delete("/:id/like", protectRoute, validate(likeSchema), async (req, res, next) => {
  try {
    const { review, removed, likeCount, commentCount } = await unlikeReview(
      req.validated.params.id,
      req.user._id,
    );

    if (removed) {
      emitCounts({ titleKey: review.titleKey, reviewId: review._id, likeCount, commentCount });
      syncLikeActivity({ review, liked: false });
    }
    res.json({ liked: false, likeCount });
  } catch (error) {
    fail(error, res, next);
  }
});

// ---------- comments ----------

// ?parent=<commentId> loads the replies of that comment, no parent = top level.
// Top level: newest first. Replies: oldest first (reads like a conversation).
router.get(
  "/:id/comments",
  protectRoute,
  validate(listCommentsSchema),
  async (req, res, next) => {
    try {
      const { id } = req.validated.params;
      const { parent, page, limit } = req.validated.query;

      const review = await Book.findById(id);
      if (!review) return res.status(404).json({ message: "Review not found" });

      const filter = { review: id, parent: parent || null };
      const order = parent ? 1 : -1;

      const [total, comments] = await Promise.all([
        Comment.countDocuments(filter),
        Comment.find(filter)
          .sort({ createdAt: order, _id: order })
          .skip((page - 1) * limit)
          .limit(limit)
          .populate("user", "username profileImage")
          .populate("mentions.user", "username"),
      ]);

      res.json({
        comments: comments.map(shapeComment),
        page,
        total,
        hasMore: page * limit < total,
        // the app uses this to show the delete button on every comment
        reviewOwnerId: review.user,
        commentCount: review.commentCount,
      });
    } catch (error) {
      next(error);
    }
  },
);

// Open ONE comment from a notification: the comment itself plus every comment
// above it (root first), so the app can show the whole path even when none of
// those pages were loaded yet.
router.get(
  "/:id/comments/:commentId/focus",
  protectRoute,
  validate(focusCommentSchema),
  async (req, res, next) => {
    try {
      const { id, commentId } = req.validated.params;

      const review = await Book.findById(id).select("user");
      if (!review) return res.status(404).json({ message: "Review not found" });

      const target = await Comment.findOne({ _id: commentId, review: id });
      if (!target) {
        return res
          .status(404)
          .json({ message: "This comment is no longer available" });
      }

      const ancestors = target.ancestors.length
        ? await Comment.find({ _id: { $in: target.ancestors }, review: id })
        : [];
      ancestors.sort((a, b) => a.depth - b.depth);

      const populate = (docs) =>
        Comment.populate(docs, [
          { path: "user", select: "username profileImage" },
          { path: "mentions.user", select: "username" },
        ]);

      const path = await populate([...ancestors, target]);

      res.json({
        comments: path.map(shapeComment),
        commentId: String(target._id),
        reviewOwnerId: review.user,
      });
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  "/:id/comments",
  protectRoute,
  validate(createCommentSchema),
  async (req, res, next) => {
    try {
      const { text, parentId } = req.validated.body;

      const { review, comment, parentComment, commentCount } =
        await createComment({
          reviewId: req.validated.params.id,
          userId: req.user._id,
          text,
          parentId,
        });

      // Just created: the typed handle is the current username
      const payload = {
        ...comment.toObject(),
        user: authorOf(req.user),
        mentions: comment.mentions.map((m) => ({
          _id: m.user,
          username: m.handle,
          handle: m.handle,
        })),
      };

      emitCommentCreated({ reviewId: review._id, comment: payload, commentCount });
      emitCounts({
        titleKey: review.titleKey,
        reviewId: review._id,
        likeCount: review.likeCount,
        commentCount,
      });
      const activity = {
        review,
        comment,
        parentComment,
        actor: req.user,
        mentions: comment.mentions,
      };
      notifyComment(activity); // push
      recordCommentActivity(activity); // the bell icon

      res.status(201).json({ comment: payload, commentCount });
    } catch (error) {
      fail(error, res, next);
    }
  },
);

router.delete(
  "/:id/comments/:commentId",
  protectRoute,
  validate(deleteCommentSchema),
  async (req, res, next) => {
    try {
      const { id, commentId } = req.validated.params;

      const { review, deletedIds, commentCount } = await deleteComment({
        reviewId: id,
        commentId,
        userId: req.user._id,
      });

      const ids = deletedIds.map(String);
      emitCommentsDeleted({ reviewId: review._id, ids, commentCount });
      emitCounts({
        titleKey: review.titleKey,
        reviewId: review._id,
        likeCount: review.likeCount,
        commentCount,
      });

      removeCommentActivity(deletedIds);

      res.json({ deletedIds: ids, commentCount });
    } catch (error) {
      fail(error, res, next);
    }
  },
);

export default router;
