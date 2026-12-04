import express from "express";
import User from "../models/User.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  registerSchema,
  loginSchema,
  refreshSchema,
  logoutSchema,
} from "../schemas/auth.schema.js";
import {
  issueTokenPair,
  rotateRefreshToken,
  revokeFamily,
  revokeFamilyByToken,
} from "../lib/tokens.js";

const router = express.Router();

const publicUser = (user) => ({
  id: user._id,
  username: user.username,
  email: user.email,
  profileImage: user.profileImage,
});

const SESSION_EXPIRED = {
  message: "Session expired. Please log in again.",
  code: "REFRESH_INVALID",
};

router.post("/register", validate(registerSchema), async (req, res, next) => {
  try {
    const { email, username, password } = req.validated.body;

    const existingEmail = await User.findOne({ email });
    if (existingEmail) {
      return res.status(409).json({ message: "Email already exists" });
    }

    const existingUsername = await User.findOne({ username });
    if (existingUsername) {
      return res.status(409).json({ message: "Username already exists" });
    }

    const profileImage = `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(username)}`;

    const user = new User({ email, username, password, profileImage });
    await user.save();

    const { accessToken, refreshToken } = await issueTokenPair(user._id);

    res.status(201).json({
      accessToken,
      refreshToken,
      user: publicUser(user),
    });
  } catch (error) {
    next(error);
  }
});

router.post("/login", validate(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.validated.body;

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const isPasswordCorrect = await user.comparePassword(password);
    if (!isPasswordCorrect) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const { accessToken, refreshToken } = await issueTokenPair(user._id);

    res.status(200).json({
      accessToken,
      refreshToken,
      user: publicUser(user),
    });
  } catch (error) {
    next(error);
  }
});

// The app calls this (silently) when the access token has expired.
// No Authorization header needed: the refresh token itself is the proof.
router.post("/refresh", validate(refreshSchema), async (req, res, next) => {
  try {
    const result = await rotateRefreshToken(req.validated.body.refreshToken);
    if (!result.ok) {
      return res.status(401).json(SESSION_EXPIRED);
    }

    // Account deleted since the token was issued? End the session.
    const userStillExists = await User.exists({ _id: result.userId });
    if (!userStillExists) {
      await revokeFamily(result.family);
      return res.status(401).json(SESSION_EXPIRED);
    }

    const { accessToken, refreshToken } = await issueTokenPair(
      result.userId,
      result.family,
    );

    res.status(200).json({ accessToken, refreshToken });
  } catch (error) {
    next(error);
  }
});

// Real logout: the session is killed on the SERVER, not just forgotten by the app.
// Works even when the access token has already expired.
router.post("/logout", validate(logoutSchema), async (req, res, next) => {
  try {
    const { refreshToken, pushToken } = req.validated.body;

    const userId = await revokeFamilyByToken(refreshToken);

    // Stop alerts for this phone after logout
    if (userId && pushToken) {
      await User.updateOne(
        { _id: userId },
        { $pull: { pushTokens: { token: pushToken } } },
      );
    }

    // Always 200: logging out twice, or with an unknown token, is not an error.
    res.status(200).json({ message: "Logged out" });
  } catch (error) {
    next(error);
  }
});

export default router;
