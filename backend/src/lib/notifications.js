import Book from "../models/Book.js";
import User from "../models/User.js";
import { sendPushToUsers } from "./push.js";

const MAX_RECIPIENTS = 200;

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
      data: { type: "new_review", titleKey: book.titleKey },
    });
  } catch (error) {
    console.error("notifyOtherReviewers failed:", error.message);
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
