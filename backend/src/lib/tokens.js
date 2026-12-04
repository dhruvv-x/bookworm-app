import crypto from "crypto";
import jwt from "jsonwebtoken";
import RefreshToken from "../models/RefreshToken.js";

// Short life on purpose: a stolen access token stops working in minutes.
// Override in .env (e.g. ACCESS_TOKEN_TTL=30s) to test refreshing quickly.
const ACCESS_TTL = process.env.ACCESS_TOKEN_TTL || "15m";
const REFRESH_TTL_DAYS = Number(process.env.REFRESH_TOKEN_TTL_DAYS) || 30;
// If the response of a refresh gets lost (bad network), the app retries with
// the SAME old token. Inside this window we allow that instead of treating it
// as theft.
const REUSE_GRACE_MS =
  (Number(process.env.REFRESH_REUSE_GRACE_SECONDS) || 20) * 1000;

export const hashToken = (raw) =>
  crypto.createHash("sha256").update(raw).digest("hex");

export const signAccessToken = (userId) =>
  jwt.sign({ userId }, process.env.JWT_SECRET, {
    expiresIn: ACCESS_TTL,
    algorithm: "HS256",
  });

// 48 random bytes -> 64 URL-safe characters. Opaque on purpose (not a JWT):
// because we keep it in the database we can revoke it any time.
const generateRefreshToken = () => crypto.randomBytes(48).toString("base64url");

/**
 * Create a new access + refresh token pair.
 * `family` is passed in when rotating, so the chain stays linked.
 */
export const issueTokenPair = async (
  userId,
  family = crypto.randomUUID(),
  Model = RefreshToken,
) => {
  const refreshToken = generateRefreshToken();

  await Model.create({
    user: userId,
    tokenHash: hashToken(refreshToken),
    family,
    expiresAt: new Date(Date.now() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000),
  });

  return { accessToken: signAccessToken(userId), refreshToken };
};

/**
 * Use up a refresh token. Returns:
 *   { ok: true, userId, family }   -> caller must now issueTokenPair(userId, family)
 *   { ok: false }                  -> unknown / expired / replayed token
 */
export const rotateRefreshToken = async (rawToken, Model = RefreshToken) => {
  const tokenHash = hashToken(rawToken);
  const now = new Date();

  // ONE atomic step: only a single concurrent request can flip revokedAt
  // from null to a date. (find-then-update would let two requests both win.)
  const current = await Model.findOneAndUpdate(
    { tokenHash, revokedAt: null, expiresAt: { $gt: now } },
    { $set: { revokedAt: now } },
  );
  if (current) {
    return { ok: true, userId: current.user, family: current.family };
  }

  const existing = await Model.findOne({ tokenHash });
  if (!existing || existing.expiresAt <= now) return { ok: false };

  // The token exists but was already used.
  if (now.getTime() - existing.revokedAt.getTime() <= REUSE_GRACE_MS) {
    // Probably a retry after a lost response: let it through.
    return { ok: true, userId: existing.user, family: existing.family };
  }

  // Used long ago and shown again: someone else may hold a copy.
  // Kill the whole family so both the thief and the real device must log in.
  await Model.deleteMany({ family: existing.family });
  return { ok: false };
};

/** Log out one device: delete its whole family. Returns the userId or null. */
export const revokeFamilyByToken = async (rawToken, Model = RefreshToken) => {
  const existing = await Model.findOne({ tokenHash: hashToken(rawToken) });
  if (!existing) return null;
  await Model.deleteMany({ family: existing.family });
  return existing.user;
};

export const revokeFamily = (family, Model = RefreshToken) =>
  Model.deleteMany({ family });
