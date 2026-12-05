import mongoose from "mongoose";

const commentSchema = new mongoose.Schema(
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
    text: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    // People tagged with @username. We keep the user id (so a later username
    // change still points to the right person) and the handle that was typed
    // (so the app knows which "@..." in the text it belongs to).
    mentions: {
      type: [
        {
          user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
          handle: { type: String },
          _id: false,
        },
      ],
      default: [],
    },
    // null = top-level comment, otherwise the comment this one replies to
    parent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Comment",
      default: null,
    },
    // [root, ..., parent]: lets us find a whole sub-thread in ONE query
    // (used when a comment is deleted together with all its replies).
    ancestors: {
      type: [mongoose.Schema.Types.ObjectId],
      default: [],
    },
    depth: { type: Number, default: 0, min: 0 },
    // Direct replies only (drives the "View N replies" button)
    replyCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

// Load one level of a thread, newest/oldest first, paginated
commentSchema.index({ review: 1, parent: 1, createdAt: -1 });
// Find every descendant of a comment
commentSchema.index({ ancestors: 1 });

const Comment = mongoose.model("Comment", commentSchema);

export default Comment;
