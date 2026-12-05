import express from "express";
import cloudinary from "../lib/cloudinary.js";
import Book from "../models/Book.js";
import Like from "../models/Like.js";
import Comment from "../models/Comment.js";
import protectRoute from "../middleware/auth.middleware.js";
import { makeTitleKey } from "../lib/normalizeTitle.js";
import { notifyOtherReviewers } from "../lib/notifications.js";
import { recordNewReviewActivity, removeReviewActivity } from "../lib/activity.js";
import { emitReviewEvent } from "../lib/socket.js";
import { validate } from "../middleware/validate.middleware.js";
import {
  createBookSchema,
  listBooksSchema,
  groupedBooksSchema,
  groupDetailSchema,
  deleteBookSchema,
  updateBookSchema,
} from "../schemas/book.schema.js";

const router = express.Router();

const DUPLICATE_MESSAGE =
  "You have already shared this book. Delete it from your profile to share it again.";

const deleteCloudinaryImage = async (url) => {
  if (!url || !url.includes("cloudinary")) return;
  try {
    const publicId = url.split("/").pop().split(".")[0];
    await cloudinary.uploader.destroy(publicId);
  } catch (error) {
    console.log("Error deleting image from cloudinary", error);
  }
};

// Review as the app expects it inside a book's review list (user populated).
// Built from req.user, so no extra database query is needed.
const withAuthor = (book, user) => ({
  ...book.toObject(),
  user: {
    _id: user._id,
    username: user.username,
    profileImage: user.profileImage,
  },
});

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const round1 = (n) => Math.round(n * 10) / 10;

router.post(
  "/",
  protectRoute,
  validate(createBookSchema),
  async (req, res, next) => {
    try {
      const { title, caption, rating, image } = req.validated.body;

      const titleKey = makeTitleKey(title);

      // Check for duplicates BEFORE uploading so we never orphan an image on Cloudinary
      const alreadyShared = await Book.exists({ user: req.user._id, titleKey });
      if (alreadyShared) {
        return res.status(409).json({ message: DUPLICATE_MESSAGE });
      }

      const uploadResponse = await cloudinary.uploader.upload(image);
      const imageUrl = uploadResponse.secure_url;

      const newBook = new Book({
        title,
        titleKey,
        caption,
        rating,
        image: imageUrl,
        user: req.user._id,
      });

      try {
        await newBook.save();
      } catch (saveError) {
        // Double-tap / race condition: the unique index stopped it
        if (saveError.code === 11000) {
          await deleteCloudinaryImage(imageUrl);
          return res.status(409).json({ message: DUPLICATE_MESSAGE });
        }
        throw saveError;
      }

      // Fire-and-forget: do NOT await, so the user gets their response instantly
      notifyOtherReviewers(newBook, req.user);
      recordNewReviewActivity({ book: newBook, author: req.user });

      emitReviewEvent({
        action: "created",
        titleKey,
        review: withAuthor(newBook, req.user),
        userId: req.user._id,
      });

      res.status(201).json(newBook);
    } catch (error) {
      next(error);
    }
  },
);

// Old flat feed (the mobile app no longer uses it, kept for now)
router.get(
  "/",
  protectRoute,
  validate(listBooksSchema),
  async (req, res, next) => {
    try {
      const { page, limit } = req.validated.query;
      const skip = (page - 1) * limit;

      const books = await Book.find()
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate("user", "username profileImage");

      const totalBooks = await Book.countDocuments();

      res.send({
        books,
        currentPage: page,
        totalBooks,
        totalPages: Math.ceil(totalBooks / limit),
      });
    } catch (error) {
      next(error);
    }
  },
);

// Book-wise grouped feed + search
// GET /api/books/grouped?page=1&limit=5&search=harry
router.get(
  "/grouped",
  protectRoute,
  validate(groupedBooksSchema),
  async (req, res, next) => {
    try {
      const { page, limit, search } = req.validated.query;
      const skip = (page - 1) * limit;

      const pipeline = [];

      // Search: har word titleKey mein kahin bhi mile ("potter harry" bhi "harry potter 1" dhoondh lega)
      const searchKey = makeTitleKey(search || "");
      if (searchKey) {
        pipeline.push({
          $match: {
            $and: searchKey
              .split(" ")
              .map((word) => ({ titleKey: { $regex: escapeRegex(word) } })),
          },
        });
      }

      pipeline.push(
        { $sort: { createdAt: 1 } }, // $first ab sabse nayi post dega
        {
          $group: {
            _id: "$titleKey",
            title: { $first: "$title" },
            image: { $first: "$image" }, // sabse naye review ki cover image
            avgRating: { $avg: "$rating" },
            reviewCount: { $sum: 1 },
            latestAt: { $max: "$createdAt" },
            reviewedByMe: {
              $max: { $cond: [{ $eq: ["$user", req.user._id] }, 1, 0] },
            },
          },
        },
        { $sort: { latestAt: -1 } },
        {
          $facet: {
            data: [{ $skip: skip }, { $limit: limit }],
            total: [{ $count: "count" }],
          },
        },
      );

      const [result] = await Book.aggregate(pipeline);
      const totalBooks = result.total[0]?.count || 0;

      const books = result.data.map((g) => ({
        titleKey: g._id,
        title: g.title,
        image: g.image,
        avgRating: round1(g.avgRating),
        reviewCount: g.reviewCount,
        latestAt: g.latestAt,
        reviewedByMe: g.reviewedByMe === 1,
      }));

      res.json({
        books,
        currentPage: page,
        totalBooks,
        totalPages: Math.ceil(totalBooks / limit),
      });
    } catch (error) {
      next(error);
    }
  },
);

// All reviews of one book
// GET /api/books/group/harry%20potter%201
router.get(
  "/group/:titleKey",
  protectRoute,
  validate(groupDetailSchema),
  async (req, res, next) => {
    try {
      const titleKey = makeTitleKey(req.validated.params.titleKey);

      const reviews = await Book.find({ titleKey })
        .sort({ createdAt: -1 })
        .populate("user", "username profileImage");

      if (reviews.length === 0) {
        return res.status(404).json({ message: "Book not found" });
      }

      const avg =
        reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;

      // Which of these reviews did I like? One query for the whole screen.
      const likedIds = new Set(
        (
          await Like.distinct("review", {
            user: req.user._id,
            review: { $in: reviews.map((r) => r._id) },
          })
        ).map(String),
      );

      res.json({
        titleKey,
        title: reviews[reviews.length - 1].title,
        image: reviews[reviews.length - 1].image,
        avgRating: round1(avg),
        reviewCount: reviews.length,
        reviewedByMe: reviews.some(
          (r) => r.user && r.user._id.toString() === req.user._id.toString(),
        ),
        reviews: reviews.map((r) => ({
          ...r.toObject(),
          likedByMe: likedIds.has(String(r._id)),
        })),
      });
    } catch (error) {
      next(error);
    }
  },
);

// Only the logged-in user's own books (profile screen)
router.get("/user", protectRoute, async (req, res, next) => {
  try {
    const books = await Book.find({ user: req.user._id }).sort({
      createdAt: -1,
    });
    res.json(books);
  } catch (error) {
    next(error);
  }
});

// Edit your own review (caption, rating, optional new cover)
router.put(
  "/:id",
  protectRoute,
  validate(updateBookSchema),
  async (req, res, next) => {
    let newImageUrl = null;
    try {
      const book = await Book.findById(req.validated.params.id);
      if (!book) {
        return res.status(404).json({ message: "Book not found" });
      }
      if (book.user.toString() !== req.user._id.toString()) {
        return res
          .status(403)
          .json({ message: "You can only edit your own reviews" });
      }

      const { caption, rating, image } = req.validated.body;
      const newCaption = caption ?? book.caption;
      const newRating = rating ?? book.rating;

      if (image) {
        const uploadResponse = await cloudinary.uploader.upload(image);
        newImageUrl = uploadResponse.secure_url;
      }

      const changed =
        newCaption !== book.caption ||
        newRating !== book.rating ||
        Boolean(newImageUrl);

      // Nothing really changed: no "Edited" label, no write
      if (!changed) return res.json(book);

      const oldImage = book.image;
      book.caption = newCaption;
      book.rating = newRating;
      if (newImageUrl) book.image = newImageUrl;
      book.editedAt = new Date();

      await book.save();

      // Delete the old cover only AFTER the save succeeded
      if (newImageUrl) await deleteCloudinaryImage(oldImage);

      emitReviewEvent({
        action: "updated",
        titleKey: book.titleKey,
        review: withAuthor(book, req.user),
        userId: req.user._id,
      });

      res.json(book);
    } catch (error) {
      // Save failed after upload: do not orphan the new image
      if (newImageUrl) await deleteCloudinaryImage(newImageUrl);
      next(error);
    }
  },
);

router.delete(
  "/:id",
  protectRoute,
  validate(deleteBookSchema),
  async (req, res, next) => {
    try {
      const book = await Book.findById(req.validated.params.id);
      if (!book) {
        return res.status(404).json({ message: "Book not found" });
      }

      if (book.user.toString() !== req.user._id.toString()) {
        return res
          .status(403)
          .json({ message: "You can only delete your own books" });
      }

      await deleteCloudinaryImage(book.image);
      await book.deleteOne();

      // Likes and comments of a deleted review must not stay behind
      try {
        await Promise.all([
          Like.deleteMany({ review: book._id }),
          Comment.deleteMany({ review: book._id }),
        ]);
        await removeReviewActivity(book._id);
      } catch (error) {
        console.error("cleanup of likes/comments failed:", error.message);
      }

      emitReviewEvent({
        action: "deleted",
        titleKey: book.titleKey,
        reviewId: book._id,
        userId: req.user._id,
      });

      res.json({ message: "Book deleted successfully" });
    } catch (error) {
      next(error);
    }
  },
);

export default router;
