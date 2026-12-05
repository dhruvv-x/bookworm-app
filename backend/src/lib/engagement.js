import Book from "../models/Book.js";
import Like from "../models/Like.js";
import Comment from "../models/Comment.js";
import { extractHandles, resolveMentions } from "./mentions.js";

// A thread can go this deep (0 = top-level). Deeper replies are attached at the
// same level as the comment they answer, so trees stay readable and queries bounded.
// The app mirrors this number in mobile/src/lib/commentTree.js
export const MAX_DEPTH = 4;

export class EngagementError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "EngagementError";
    this.status = status;
  }
}

const findReview = async (reviewId, BookModel) => {
  const review = await BookModel.findById(reviewId);
  if (!review) throw new EngagementError("Review not found", 404);
  return review;
};

// ---------- likes ----------

export const likeReview = async (
  reviewId,
  userId,
  { BookModel = Book, LikeModel = Like } = {},
) => {
  const review = await findReview(reviewId, BookModel);

  // The unique index decides: only the request that really inserts gets to +1.
  let created = false;
  try {
    await LikeModel.create({ review: reviewId, user: userId });
    created = true;
  } catch (error) {
    if (error?.code !== 11000) throw error; // already liked: that's fine
  }

  let { likeCount, commentCount } = review;
  if (created) {
    const updated = await BookModel.findByIdAndUpdate(
      reviewId,
      { $inc: { likeCount: 1 } },
      { new: true },
    );
    likeCount = updated.likeCount;
    commentCount = updated.commentCount;
  }
  return { review, created, likeCount, commentCount };
};

export const unlikeReview = async (
  reviewId,
  userId,
  { BookModel = Book, LikeModel = Like } = {},
) => {
  const review = await findReview(reviewId, BookModel);

  const result = await LikeModel.deleteOne({ review: reviewId, user: userId });
  const removed = result.deletedCount > 0;

  let { likeCount, commentCount } = review;
  if (removed) {
    const updated = await BookModel.findByIdAndUpdate(
      reviewId,
      { $inc: { likeCount: -1 } },
      { new: true },
    );
    likeCount = updated.likeCount;
    commentCount = updated.commentCount;
  }
  return { review, removed, likeCount, commentCount };
};

// ---------- comments ----------

// Where does a reply go? (pure function, easy to test)
export const buildCommentFields = (parent) => {
  if (!parent) return { parent: null, ancestors: [], depth: 0 };

  if (parent.depth >= MAX_DEPTH) {
    // Too deep: becomes a sibling of the comment it answers (app adds @username)
    return {
      parent: parent.parent,
      ancestors: parent.ancestors,
      depth: parent.depth,
    };
  }
  return {
    parent: parent._id,
    ancestors: [...parent.ancestors, parent._id],
    depth: parent.depth + 1,
  };
};

export const createComment = async (
  { reviewId, userId, text, parentId },
  { BookModel = Book, CommentModel = Comment, UserModel } = {},
) => {
  const review = await findReview(reviewId, BookModel);

  let parentComment = null;
  if (parentId) {
    // Must belong to THIS review: stops replies being planted in other threads
    parentComment = await CommentModel.findOne({
      _id: parentId,
      review: reviewId,
    });
    if (!parentComment) throw new EngagementError("Comment not found", 404);
  }

  // Tagged people (only real users, never yourself). No "@" = no lookup at all.
  const mentions =
    extractHandles(text).length > 0
      ? await resolveMentions(text, userId, UserModel ? { UserModel } : {})
      : [];

  const comment = await CommentModel.create({
    review: reviewId,
    user: userId,
    text,
    mentions,
    ...buildCommentFields(parentComment),
  });

  if (comment.parent) {
    await CommentModel.updateOne(
      { _id: comment.parent },
      { $inc: { replyCount: 1 } },
    );
  }

  const updated = await BookModel.findByIdAndUpdate(
    reviewId,
    { $inc: { commentCount: 1 } },
    { new: true },
  );

  return {
    review,
    comment,
    parentComment,
    commentCount: updated.commentCount,
  };
};

// Author of the comment OR owner of the review may delete.
// Deleting a comment deletes its whole sub-thread.
export const deleteComment = async (
  { reviewId, commentId, userId },
  { BookModel = Book, CommentModel = Comment } = {},
) => {
  const review = await findReview(reviewId, BookModel);

  const comment = await CommentModel.findOne({
    _id: commentId,
    review: reviewId,
  });
  if (!comment) throw new EngagementError("Comment not found", 404);

  const isAuthor = String(comment.user) === String(userId);
  const isReviewOwner = String(review.user) === String(userId);
  if (!isAuthor && !isReviewOwner) {
    throw new EngagementError("You cannot delete this comment", 403);
  }

  const descendantIds = await CommentModel.distinct("_id", {
    ancestors: comment._id,
  });
  // Target FIRST: the app relies on this order
  const deletedIds = [comment._id, ...descendantIds];

  await CommentModel.deleteMany({ _id: { $in: deletedIds } });

  if (comment.parent) {
    await CommentModel.updateOne(
      { _id: comment.parent },
      { $inc: { replyCount: -1 } },
    );
  }

  const updated = await BookModel.findByIdAndUpdate(
    reviewId,
    { $inc: { commentCount: -deletedIds.length } },
    { new: true },
  );

  return {
    review,
    deletedIds,
    commentCount: updated.commentCount,
  };
};
