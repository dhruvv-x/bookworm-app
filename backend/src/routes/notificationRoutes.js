import express from "express";
import User from "../models/User.js";
import protectRoute from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  registerPushTokenSchema,
  removePushTokenSchema,
} from "../schemas/notification.schema.js";

const router = express.Router();

const MAX_TOKENS_PER_USER = 5;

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
