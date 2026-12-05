import Notification from "../models/Notification.js";
import Like from "../models/Like.js";
import Book from "../models/Book.js";
import { emitUnread } from "./socket.js";

// The in-app side of notifications (the bell icon). Push notifications live in
// notifications.js; both are triggered from the same routes.
//
// Rules, same as Instagram:
//  - nobody is notified about their own action
//  - nobody is notified twice about the same comment
//  - likes of one review are ONE line ("alice, bob and 3 others liked ...")
// Nothing in here ever throws: a failed notification must not break the like
// or the comment that caused it.

const PREVIEW_LENGTH = 140;
const MAX_NEW_REVIEW_RECIPIENTS = 200;

const snippet = (text = "") =>
  text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH - 1)}…` : text;

// Who should hear about a new comment, and why? (pure, easy to test)
// - top-level comment : the owner of the review          -> "comment"
// - reply             : the author of the comment answered -> "reply"
// - @tagged people    : "mention", unless they already get one of the above
export const planCommentNotifications = ({
  review,
  parentComment,
  actorId,
  mentions = [],
}) => {
  const actor = String(actorId);
  const owner = String(parentComment ? parentComment.user : review.user);
  const plan = [];

  if (owner !== actor) {
    plan.push({ recipient: owner, type: parentComment ? "reply" : "comment" });
  }

  const seen = new Set([actor, owner]);
  for (const mention of mentions) {
    const id = String(mention.user);
    if (seen.has(id)) continue;
    seen.add(id);
    plan.push({ recipient: id, type: "mention" });
  }
  return plan;
};

export const countUnread = (userId) =>
  Notification.countDocuments({ recipient: userId, read: false });

// Tell the phones that are open right now how many unread items they have.
const pushUnreadCounts = async (userIds) => {
  const unique = [...new Set(userIds.map(String))];
  await Promise.all(
    unique.map(async (id) => {
      const unreadCount = await countUnread(id);
      emitUnread(id, unreadCount);
    }),
  );
};

// ---------- likes ----------

// Call after a like (liked = true) or an unlike (liked = false).
// The line is rebuilt from the real Like documents, so it can never drift
// out of sync, however many times people like and unlike.
export const syncLikeActivity = async ({ review, liked }) => {
  try {
    const owner = review.user;
    const filter = { review: review._id, user: { $ne: owner } };

    const [count, latest] = await Promise.all([
      Like.countDocuments(filter),
      Like.find(filter).sort({ createdAt: -1 }).limit(3).select("user"),
    ]);

    const key = {
      recipient: owner,
      type: "like",
      review: review._id,
      comment: null,
    };

    if (count === 0) {
      await Notification.deleteOne(key);
    } else {
      const fields = {
        actors: latest.map((l) => l.user),
        actorCount: count,
        titleKey: review.titleKey,
        bookTitle: review.title,
      };
      if (liked) {
        fields.activityAt = new Date(); // moves back to the top
        fields.read = false;
      }
      try {
        await Notification.updateOne(key, { $set: fields }, { upsert: liked });
      } catch (error) {
        if (error?.code !== 11000) throw error;
        // two likes arrived together: the other request created it, just update
        await Notification.updateOne(key, { $set: fields });
      }
    }
    await pushUnreadCounts([owner]);
  } catch (error) {
    console.error("syncLikeActivity failed:", error.message);
  }
};

// ---------- comments, replies, tags ----------

export const recordCommentActivity = async ({
  review,
  comment,
  parentComment,
  actor,
  mentions = [],
}) => {
  try {
    const plan = planCommentNotifications({
      review,
      parentComment,
      actorId: actor._id,
      mentions,
    });
    if (plan.length === 0) return;

    const text = snippet(comment.text);
    try {
      await Notification.insertMany(
        plan.map(({ recipient, type }) => ({
          recipient,
          type,
          actors: [actor._id],
          actorCount: 1,
          review: review._id,
          comment: comment._id,
          titleKey: review.titleKey,
          bookTitle: review.title,
          text,
        })),
        { ordered: false },
      );
    } catch (error) {
      if (error?.code !== 11000 && !error?.writeErrors) throw error;
    }
    await pushUnreadCounts(plan.map((p) => p.recipient));
  } catch (error) {
    console.error("recordCommentActivity failed:", error.message);
  }
};

// ---------- someone reviewed a book you reviewed too ----------

export const recordNewReviewActivity = async ({ book, author }) => {
  try {
    const recipients = await Book.distinct("user", {
      titleKey: book.titleKey,
      user: { $ne: author._id },
    });
    if (recipients.length === 0) return;

    const ids = recipients.slice(0, MAX_NEW_REVIEW_RECIPIENTS);
    try {
      await Notification.insertMany(
        ids.map((recipient) => ({
          recipient,
          type: "new_review",
          actors: [author._id],
          actorCount: 1,
          review: book._id,
          titleKey: book.titleKey,
          bookTitle: book.title,
        })),
        { ordered: false },
      );
    } catch (error) {
      if (error?.code !== 11000 && !error?.writeErrors) throw error;
    }
    await pushUnreadCounts(ids);
  } catch (error) {
    console.error("recordNewReviewActivity failed:", error.message);
  }
};

// ---------- cleanup ----------

const removeWhere = async (filter) => {
  const recipients = await Notification.distinct("recipient", filter);
  if (recipients.length === 0) return;
  await Notification.deleteMany(filter);
  await pushUnreadCounts(recipients);
};

// A deleted comment (and its replies) must not leave dead links behind
export const removeCommentActivity = async (commentIds) => {
  try {
    await removeWhere({ comment: { $in: commentIds } });
  } catch (error) {
    console.error("removeCommentActivity failed:", error.message);
  }
};

export const removeReviewActivity = async (reviewId) => {
  try {
    await removeWhere({ review: reviewId });
  } catch (error) {
    console.error("removeReviewActivity failed:", error.message);
  }
};
