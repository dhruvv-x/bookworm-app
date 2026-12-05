import Book from "../models/Book.js";
import User from "../models/User.js";
import { sendPushToUsers } from "./push.js";

const MAX_RECIPIENTS = 200;

// Like -> unlike -> like again must not buzz the author's phone every time:
// one like-push per (person, review) per hour. In memory on purpose (simple).
const LIKE_PUSH_COOLDOWN_MS = 60 * 60 * 1000;
const recentLikePushes = new Map();

const shouldPushLike = (key) => {
  const now = Date.now();
  if (recentLikePushes.size > 5000) {
    for (const [k, at] of recentLikePushes) {
      if (now - at > LIKE_PUSH_COOLDOWN_MS) recentLikePushes.delete(k);
    }
  }
  const last = recentLikePushes.get(key);
  if (last && now - last < LIKE_PUSH_COOLDOWN_MS) return false;
  recentLikePushes.set(key, now);
  return true;
};

const preview = (text, max = 100) =>
  text.length > max ? `${text.slice(0, max - 1)}...` : text;

// Event-driven: someone reviewed a book that other people already reviewed.
export const notifyOtherReviewers = async (book, author) => {
  try {
    const otherUserIds = await Book.distinct("user", {
      titleKey: book.titleKey,
      user: { $ne: author._id },
    });
    if (otherUserIds.length === 0) return;

    await sendPushToUsers(otherUserIds.slice(0, MAX_RECIPIENTS), {
      title: `New review of "${book.title}"`,
      body: `${author.username} rated it ${book.rating}/5`,
      data: {
        type: "new_review",
        titleKey: book.titleKey,
        reviewId: String(book._id),
      },
    });
  } catch (error) {
    console.error("notifyOtherReviewers failed:", error.message);
  }
};

// Someone liked your review (never for your own like)
export const notifyLike = async ({ review, actor }) => {
  try {
    if (String(review.user) === String(actor._id)) return;
    if (!shouldPushLike(`${actor._id}:${review._id}`)) return;

    await sendPushToUsers([review.user], {
      title: `${actor.username} liked your review`,
      body: `of "${review.title}"`,
      data: {
        type: "like",
        titleKey: review.titleKey,
        reviewId: String(review._id),
      },
    });
  } catch (error) {
    console.error("notifyLike failed:", error.message);
  }
};

// New comment: review owner gets it. Reply: the person you replied to gets it.
// Tagged people (@username) get their own "mentioned you" alert.
// Nobody is notified about their own action, and nobody twice: if the person
// you replied to is also tagged (the app starts a reply with their @username),
// they only get the "replied to your comment" one.
export const notifyComment = async ({
  review,
  comment,
  parentComment,
  actor,
  mentions = [],
}) => {
  try {
    const data = {
      type: "comment",
      reviewId: String(review._id),
      commentId: String(comment._id),
      titleKey: review.titleKey,
    };
    const body = preview(comment.text);

    const recipient = String(parentComment ? parentComment.user : review.user);

    const mentionedIds = [
      ...new Set(mentions.map((m) => String(m.user))),
    ].filter((id) => id !== String(actor._id) && id !== recipient);

    if (recipient !== String(actor._id)) {
      await sendPushToUsers([recipient], {
        title: parentComment
          ? `${actor.username} replied to your comment`
          : `${actor.username} commented on your review`,
        body,
        data,
      });
    }

    if (mentionedIds.length > 0) {
      await sendPushToUsers(mentionedIds, {
        title: `${actor.username} mentioned you in a comment`,
        body,
        data,
      });
    }
  } catch (error) {
    console.error("notifyComment failed:", error.message);
  }
};

// Cron-driven: nudge people who have the app but haven't shared in 14 days.
export const sendInactivityNudge = async () => {
  try {
    const cutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
    const activeUserIds = await Book.distinct("user", {
      createdAt: { $gte: cutoff },
    });

    const inactive = await User.find({
      _id: { $nin: activeUserIds },
      "pushTokens.0": { $exists: true },
    }).select("_id");

    await sendPushToUsers(
      inactive.map((u) => u._id),
      {
        title: "Read anything good lately? 📚",
        body: "Share a book you loved with the Bookworm community.",
        data: { type: "nudge" },
      },
    );
    console.log(`Inactivity nudge sent to ${inactive.length} user(s)`);
  } catch (error) {
    console.error("sendInactivityNudge failed:", error.message);
  }
};
