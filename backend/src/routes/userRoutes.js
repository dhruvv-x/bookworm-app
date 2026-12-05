import express from "express";
import User from "../models/User.js";
import protectRoute from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  checkUsernameSchema,
  changeUsernameSchema,
  searchUsersSchema,
  setAvatarSchema,
} from "../schemas/user.schema.js";
import cloudinary from "../lib/cloudinary.js";
import {
  avatarUrl,
  defaultAvatar,
  destroyAvatar,
  isCloudinaryUrl,
} from "../lib/avatars.js";
import { publicUser } from "../lib/publicUser.js";
import {
  CHANGE_LIMIT,
  CHANGE_WINDOW_DAYS,
  CHANGE_WINDOW_MS,
  evaluateChange,
  validateUsername,
} from "../lib/username.js";

const router = express.Router();

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// What the "change username" screen needs to show
const changeInfo = (user) => {
  const { changesLeft, nextChangeAt } = evaluateChange(user.usernameChanges);
  return {
    limit: CHANGE_LIMIT,
    windowDays: CHANGE_WINDOW_DAYS,
    changesLeft,
    nextChangeAt,
  };
};

const limitMessage = (nextChangeAt) =>
  `You’ve already changed your username ${CHANGE_LIMIT} times in the last ${CHANGE_WINDOW_DAYS} days. ` +
  `You can change it again on ${nextChangeAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}.`;

// The signed-in user, fresh from the server (the app's saved copy can be old)
router.get("/me", protectRoute, (req, res) => {
  res.json({ user: publicUser(req.user), usernameChange: changeInfo(req.user) });
});

// Live "is this name free?" while typing. Does NOT use up a change.
router.get(
  "/username-available",
  protectRoute,
  validate(checkUsernameSchema),
  async (req, res, next) => {
    try {
      const result = validateUsername(req.validated.query.username);
      if (!result.ok) {
        return res.json({ valid: false, available: false, message: result.message });
      }

      if (result.username === req.user.username) {
        return res.json({
          valid: true,
          available: false,
          message: "That is already your username",
        });
      }

      const taken = await User.exists({ username: result.username });
      res.json({
        valid: true,
        available: !taken,
        username: result.username,
        message: taken ? "This username is already taken" : "Username is available",
      });
    } catch (error) {
      next(error);
    }
  },
);

router.patch(
  "/me/username",
  protectRoute,
  validate(changeUsernameSchema),
  async (req, res, next) => {
    try {
      const { username } = req.validated.body; // already normalized + validated
      const now = new Date();

      if (username === req.user.username) {
        return res.status(400).json({ message: "That is already your username" });
      }

      // Friendly early answer. The database update below is what really enforces it.
      const status = evaluateChange(req.user.usernameChanges, now);
      if (!status.allowed) {
        return res.status(429).json({
          message: limitMessage(status.nextChangeAt),
          code: "USERNAME_CHANGE_LIMIT",
          nextChangeAt: status.nextChangeAt,
        });
      }

      if (await User.exists({ username })) {
        return res.status(409).json({ message: "This username is already taken" });
      }

      // ONE atomic step: "is a change still allowed?" + "rename" + "record it".
      // Two phones sending at the same time cannot both get through.
      // usernameChanges keeps only the last CHANGE_LIMIT dates, so
      // "the older of the two is still inside the window" means no more changes.
      const cutoff = new Date(now.getTime() - CHANGE_WINDOW_MS);
      let updated;
      try {
        updated = await User.findOneAndUpdate(
          {
            _id: req.user._id,
            $or: [
              { [`usernameChanges.${CHANGE_LIMIT - 1}`]: { $exists: false } },
              { "usernameChanges.0": { $lte: cutoff } },
            ],
          },
          [
            {
              $set: {
                username,
                usernameChanges: {
                  $slice: [
                    { $concatArrays: [{ $ifNull: ["$usernameChanges", []] }, [now]] },
                    -CHANGE_LIMIT,
                  ],
                },
              },
            },
          ],
          { new: true },
        ).select("-password");
      } catch (error) {
        // Someone took the name between our check and the update
        if (error?.code === 11000) {
          return res.status(409).json({ message: "This username is already taken" });
        }
        throw error;
      }

      if (!updated) {
        // Lost a race with another request of the same user: re-read and explain
        const fresh = await User.findById(req.user._id).select("usernameChanges");
        const again = evaluateChange(fresh?.usernameChanges, new Date());
        return res.status(429).json({
          message: again.nextChangeAt
            ? limitMessage(again.nextChangeAt)
            : "Could not change the username, please try again",
          code: "USERNAME_CHANGE_LIMIT",
          nextChangeAt: again.nextChangeAt,
        });
      }

      res.json({
        user: publicUser(updated),
        usernameChange: changeInfo(updated),
      });
    } catch (error) {
      next(error);
    }
  },
);

// ---------- profile picture ----------

// Pick a ready-made avatar ({ style, seed }) or upload your own photo ({ image }).
router.put(
  "/me/avatar",
  protectRoute,
  validate(setAvatarSchema),
  async (req, res, next) => {
    let uploadedUrl = null;
    try {
      const { style, seed, image } = req.validated.body;
      const previous = req.user.profileImage;

      let next_url;
      if (image) {
        // Square, face-centred, small: every avatar in the app is a tiny circle
        const upload = await cloudinary.uploader.upload(image, {
          folder: "bookworm/avatars",
          transformation: [
            { width: 400, height: 400, crop: "fill", gravity: "face" },
            { quality: "auto" },
          ],
        });
        uploadedUrl = upload.secure_url;
        next_url = uploadedUrl;
      } else {
        next_url = avatarUrl(style, seed);
      }

      const updated = await User.findByIdAndUpdate(
        req.user._id,
        { $set: { profileImage: next_url } },
        { new: true },
      ).select("-password");

      // Delete the old uploaded photo only AFTER the new one is saved
      if (isCloudinaryUrl(previous) && previous !== next_url) {
        destroyAvatar(previous);
      }

      res.json({ user: publicUser(updated) });
    } catch (error) {
      // Saving failed after the upload: do not leave an orphan photo behind
      if (uploadedUrl) await destroyAvatar(uploadedUrl);
      next(error);
    }
  },
);

// Back to the default avatar
router.delete("/me/avatar", protectRoute, async (req, res, next) => {
  try {
    const previous = req.user.profileImage;
    const updated = await User.findByIdAndUpdate(
      req.user._id,
      { $set: { profileImage: defaultAvatar(req.user.username) } },
      { new: true },
    ).select("-password");

    if (isCloudinaryUrl(previous)) destroyAvatar(previous);

    res.json({ user: publicUser(updated) });
  } catch (error) {
    next(error);
  }
});

// The "how usernames work" card was shown: do not show it again
router.post("/me/username-info-seen", protectRoute, async (req, res, next) => {
  try {
    await User.updateOne({ _id: req.user._id }, { $set: { usernameInfoSeen: true } });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

// @mention autocomplete: usernames that START with what was typed
router.get(
  "/search",
  protectRoute,
  validate(searchUsersSchema),
  async (req, res, next) => {
    try {
      const q = req.validated.query.q.replace(/^@/, "").toLowerCase();
      if (!/^[a-z0-9._]+$/.test(q)) return res.json({ users: [] });

      const users = await User.find({
        username: { $regex: `^${escapeRegex(q)}` },
        _id: { $ne: req.user._id },
      })
        .sort({ username: 1 })
        .limit(8)
        .select("username profileImage");

      res.json({
        users: users.map((u) => ({
          _id: u._id,
          username: u.username,
          profileImage: u.profileImage,
        })),
      });
    } catch (error) {
      next(error);
    }
  },
);

export default router;
