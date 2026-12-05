import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const userSchema = new mongoose.Schema(
  {
    // Always lowercase (see lib/username.js), so uniqueness ignores case.
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    // When the username was changed (only the last 2 are kept).
    // Used for the "2 changes per 14 days" rule. Signing up does not count.
    usernameChanges: {
      type: [Date],
      default: [],
    },
    // Has this user seen the "how usernames work" info card?
    usernameInfoSeen: {
      type: Boolean,
      default: false,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
      minlength: 6,
    },
    profileImage: {
      type: String,
      default: "",
    },
    // One user can be logged in on several devices (max 5 kept, see notificationRoutes)
    pushTokens: {
      type: [
        {
          token: { type: String, required: true },
          platform: { type: String, enum: ["ios", "android"] },
          updatedAt: { type: Date, default: Date.now },
          _id: false,
        },
      ],
      default: [],
    },
  },
  { timestamps: true },
);

// Find "who owns this token" and "who has any token" quickly
userSchema.index({ "pushTokens.token": 1 });

userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;

  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

userSchema.methods.comparePassword = async function (userPassword) {
  return await bcrypt.compare(userPassword, this.password);
};

const User = mongoose.model("User", userSchema);

export default User;
