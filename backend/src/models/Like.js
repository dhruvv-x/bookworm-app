import mongoose from "mongoose";

const likeSchema = new mongoose.Schema(
  {
    review: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Book",
      required: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// One like per user per review. The database enforces it, so two fast taps
// (or two devices) can never create a double like.
likeSchema.index({ review: 1, user: 1 }, { unique: true });
// "Which of these reviews did I like?" (one query for a whole book screen)
likeSchema.index({ user: 1, review: 1 });

const Like = mongoose.model("Like", likeSchema);

export default Like;
