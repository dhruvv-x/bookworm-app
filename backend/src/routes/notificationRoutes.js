import express from "express";
import User from "../models/User.js";
import protectRoute from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import Notification from "../models/Notification.js";
import { countUnread } from "../lib/activity.js";
import {
  registerPushTokenSchema,
  removePushTokenSchema,
  listNotificationsSchema,
  markReadSchema,
} from "../schemas/notification.schema.js";

const router = express.Router();

const MAX_TOKENS_PER_USER = 5;

// Which notification types belong to which tab of the screen
const FILTER_TYPES = {
  likes: ["like"],
  comments: ["comment", "reply"],
  mentions: ["mention"],
};

const shapeActor = (u) => ({
  _id: u._id,
  username: u.username,
  profileImage: u.profileImage,
});

// What the app needs to draw one row, nothing more
const shapeNotification = (n) => ({
  _id: n._id,
  type: n.type,
  actors: (n.actors || []).filter(Boolean).map(shapeActor),
  actorCount: n.actorCount,
  reviewId: n.review?._id || n.review,
  // the cover shown on the right of the row
  image: n.review?.image || null,
  commentId: n.comment || null,
  titleKey: n.titleKey,
  bookTitle: n.bookTitle,
  text: n.text,
  read: n.read,
  createdAt: n.activityAt,
});

// The bell badge: how many things are new
router.get("/unread-count", protectRoute, async (req, res, next) => {
  try {
    res.json({ count: await countUnread(req.user._id) });
  } catch (error) {
    next(error);
  }
});

// The notification screen. Newest activity first, loaded in pages.
router.get(
  "/",
  protectRoute,
  validate(listNotificationsSchema),
  async (req, res, next) => {
    try {
      const { filter, before, limit } = req.validated.query;

      const query = { recipient: req.user._id };
      if (FILTER_TYPES[filter]) query.type = { $in: FILTER_TYPES[filter] };
      if (before) query.activityAt = { $lt: before };

      const [rows, unreadCount] = await Promise.all([
        Notification.find(query)
          .sort({ activityAt: -1, _id: -1 })
          .limit(limit + 1) // one extra row = "is there more?"
          .populate("actors", "username profileImage")
          .populate("review", "image"),
        countUnread(req.user._id),
      ]);

      const hasMore = rows.length > limit;
      const page = rows.slice(0, limit);

      res.json({
        notifications: page.map((n) => shapeNotification(n.toObject())),
        hasMore,
        nextCursor: hasMore ? page[page.length - 1].activityAt : null,
        unreadCount,
      });
    } catch (error) {
      next(error);
    }
  },
);

// Opening the screen marks everything as seen
router.post("/read-all", protectRoute, async (req, res, next) => {
  try {
    await Notification.updateMany(
      { recipient: req.user._id, read: false },
      { $set: { read: true } },
    );
    res.json({ unreadCount: 0 });
  } catch (error) {
    next(error);
  }
});

// Mark the rows the person is looking at (used while a filter tab is open)
router.post(
  "/read",
  protectRoute,
  validate(markReadSchema),
  async (req, res, next) => {
    try {
      await Notification.updateMany(
        { _id: { $in: req.validated.body.ids }, recipient: req.user._id },
        { $set: { read: true } },
      );
      res.json({ unreadCount: await countUnread(req.user._id) });
    } catch (error) {
      next(error);
    }
  },
);

// Called by the app after login (and whenever the token changes)
router.post(
  "/token",
  protectRoute,
  validate(registerPushTokenSchema),
  async (req, res, next) => {
    try {
      const { token, platform } = req.validated.body;

      // A physical device belongs to ONE account. If someone else logged in
      // on this phone earlier, take the token away from them.
      await User.updateMany(
        { _id: { $ne: req.user._id }, "pushTokens.token": token },
        { $pull: { pushTokens: { token } } },
      );

      // Already saved for this user? Just refresh it.
      const updated = await User.updateOne(
        { _id: req.user._id, "pushTokens.token": token },
        {
          $set: {
            "pushTokens.$.updatedAt": new Date(),
            ...(platform && { "pushTokens.$.platform": platform }),
          },
        },
      );

      // New token: add it, keep only the newest MAX_TOKENS_PER_USER
      if (updated.matchedCount === 0) {
        await User.updateOne(
          { _id: req.user._id },
          {
            $push: {
              pushTokens: {
                $each: [{ token, platform, updatedAt: new Date() }],
                $slice: -MAX_TOKENS_PER_USER,
              },
            },
          },
        );
      }

      res.status(200).json({ message: "Push token saved" });
    } catch (error) {
      next(error);
    }
  },
);

// Called by the app on logout, so a logged-out phone stops getting alerts
router.delete(
  "/token",
  protectRoute,
  validate(removePushTokenSchema),
  async (req, res, next) => {
    try {
      const { token } = req.validated.body;
      await User.updateOne(
        { _id: req.user._id },
        { $pull: { pushTokens: { token } } },
      );
      res.status(200).json({ message: "Push token removed" });
    } catch (error) {
      next(error);
    }
  },
);

export default router;
