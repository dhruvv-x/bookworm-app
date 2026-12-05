import mongoose from "mongoose";

// In-app activity feed (the bell icon). One document is one line in that list.
//
//   like        : ONE document per review, however many people liked it.
//                 `actors` = the latest 3 people, `actorCount` = how many in total
//                 ("alice, bob and 5 others liked your review").
//   comment     : someone commented on your review
//   reply       : someone replied to your comment
//   mention     : someone tagged you with @username in a comment or reply
//   new_review  : someone reviewed a book you also reviewed
const notificationSchema = new mongoose.Schema({
  recipient: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  type: {
    type: String,
    enum: ["like", "comment", "reply", "mention", "new_review"],
    required: true,
  },
  actors: {
    type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    default: [],
  },
  actorCount: { type: Number, default: 1, min: 1 },

  review: { type: mongoose.Schema.Types.ObjectId, ref: "Book", required: true },
  // The comment this is about (comment / reply / mention). Lets the app open it directly.
  comment: { type: mongoose.Schema.Types.ObjectId, ref: "Comment", default: null },

  // Small snapshots, so the list never needs extra lookups to render.
  titleKey: { type: String, required: true },
  bookTitle: { type: String, required: true },
  text: { type: String, default: "" },

  read: { type: Boolean, default: false },
  // Sort key. A like-group moves back to the top when someone new likes it.
  activityAt: { type: Date, default: Date.now },
});

// The list: newest first, per person
notificationSchema.index({ recipient: 1, activityAt: -1 });
// The unread badge
notificationSchema.index({ recipient: 1, read: 1 });
// One like-group per review, one notification per comment event.
// The database enforces it, so two fast requests can never create doubles.
notificationSchema.index(
  { recipient: 1, type: 1, review: 1, comment: 1 },
  { unique: true },
);
// Cleaning up: find everything about a comment / review
notificationSchema.index({ comment: 1 }, { sparse: true });
notificationSchema.index({ review: 1 });
// Old activity disappears by itself after 60 days
notificationSchema.index(
  { activityAt: 1 },
  { expireAfterSeconds: 60 * 24 * 60 * 60 },
);

const Notification = mongoose.model("Notification", notificationSchema);

export default Notification;
