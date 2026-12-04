import mongoose from "mongoose";

// One row = one refresh token that was issued to one device.
// We store only the SHA-256 HASH of the token, never the token itself,
// so a database leak does not hand anyone a working session.
const refreshTokenSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    tokenHash: { type: String, required: true, unique: true },
    // Every login starts a new "family". Each refresh replaces the token but
    // keeps the family, so if an old token is ever replayed we can kill the
    // whole chain (= the whole session of that one device).
    family: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
    // Set when this token has been used (rotated) or revoked. null = still usable.
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// MongoDB deletes the row by itself once expiresAt has passed.
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const RefreshToken = mongoose.model("RefreshToken", refreshTokenSchema);

export default RefreshToken;
