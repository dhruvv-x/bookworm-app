import mongoose from "mongoose";

const bookSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    // title ka normalized form: duplicate check aur grouping ke liye
    titleKey: {
      type: String,
      required: true,
    },
    caption: {
      type: String,
      required: true,
    },
    image: {
      type: String,
      required: true,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    // review edit hua to yahan time set hota hai, nahi to null
    editedAt: {
      type: Date,
      default: null,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    // Counters live on the review, so showing them never needs a COUNT query.
    // They are changed with atomic $inc together with the Like/Comment write.
    likeCount: { type: Number, default: 0, min: 0 },
    commentCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

// Ek user ek book sirf ek baar share kar sakta hai
bookSchema.index({ user: 1, titleKey: 1 }, { unique: true });
// Book-wise grouping aur search ke liye
bookSchema.index({ titleKey: 1 });

const Book = mongoose.model("Book", bookSchema);

export default Book;
