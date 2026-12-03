import express from "express";
import cloudinary from "../lib/cloudinary.js";
import Book from "../models/Book.js";
import protectRoute from "../middleware/auth.middleware.js";
import { makeTitleKey } from "../lib/normalizeTitle.js";

const router = express.Router();

const DUPLICATE_MESSAGE =
  "You have already shared this book. Please delete the existing one and share again.";

const deleteCloudinaryImage = async (url) => {
  if (!url || !url.includes("cloudinary")) return;
  try {
    const publicId = url.split("/").pop().split(".")[0];
    await cloudinary.uploader.destroy(publicId);
  } catch (error) {
    console.log("Error deleting image from cloudinary", error);
  }
};

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const round1 = (n) => Math.round(n * 10) / 10;

// Sirf base64 image data allow, kisi bhi URL ko Cloudinary fetch na kare
const isImageData = (s) => typeof s === "string" && s.startsWith("data:image/");
const isValidRating = (n) => Number.isInteger(n) && n >= 1 && n <= 5;

router.post("/", protectRoute, async (req, res) => {
  try {
    const { title, caption, rating, image } = req.body;

    if (!title || !caption || !rating || !image) {
      return res.status(400).json({ message: "Please provide all fields" });
    }
    if (typeof title !== "string" || typeof caption !== "string") {
      return res.status(400).json({ message: "Invalid title or caption" });
    }
    if (!isImageData(image)) {
      return res.status(400).json({ message: "Invalid image" });
    }
    const numRating = Number(rating);
    if (!isValidRating(numRating)) {
      return res
        .status(400)
        .json({ message: "Rating must be between 1 and 5" });
    }

    const cleanTitle = title.trim();
    const cleanCaption = caption.trim();
    const titleKey = makeTitleKey(cleanTitle);
    if (!titleKey || !cleanCaption) {
      return res.status(400).json({
        message: "Title must contain at least one letter or number",
      });
    }

    // Upload se PEHLE duplicate check, taaki Cloudinary par bekar image na jaye
    const alreadyShared = await Book.exists({ user: req.user._id, titleKey });
    if (alreadyShared) {
      return res.status(409).json({ message: DUPLICATE_MESSAGE });
    }

    const uploadResponse = await cloudinary.uploader.upload(image);
    const imageUrl = uploadResponse.secure_url;

    const newBook = new Book({
      title: cleanTitle,
      titleKey,
      caption: cleanCaption,
      rating: numRating,
      image: imageUrl,
      user: req.user._id,
    });

    try {
      await newBook.save();
    } catch (saveError) {
      // Double-tap / race condition: unique index ne rok diya
      if (saveError.code === 11000) {
        await deleteCloudinaryImage(imageUrl);
        return res.status(409).json({ message: DUPLICATE_MESSAGE });
      }
      await deleteCloudinaryImage(imageUrl);
      throw saveError;
    }

    res.status(201).json(newBook);
  } catch (error) {
    console.log("Error creating book", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

// Review edit: caption, rating, aur optional nayi image. Title nahi badalta.
router.put("/:id", protectRoute, async (req, res) => {
  let newImageUrl = null;
  try {
    const book = await Book.findById(req.params.id);
    if (!book) {
      return res.status(404).json({ message: "Book not found" });
    }
    if (book.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "Unauthorized" });
    }

    const { caption, rating, image } = req.body;

    const newCaption =
      typeof caption === "string" ? caption.trim() : book.caption;
    if (!newCaption) {
      return res.status(400).json({ message: "Caption cannot be empty" });
    }

    const newRating = rating === undefined ? book.rating : Number(rating);
    if (!isValidRating(newRating)) {
      return res
        .status(400)
        .json({ message: "Rating must be between 1 and 5" });
    }

    if (image) {
      if (!isImageData(image)) {
        return res.status(400).json({ message: "Invalid image" });
      }
      const uploadResponse = await cloudinary.uploader.upload(image);
      newImageUrl = uploadResponse.secure_url;
    }

    const changed =
      newCaption !== book.caption ||
      newRating !== book.rating ||
      Boolean(newImageUrl);

    // Kuch nahi badla to "Edited" mat lagao
    if (!changed) return res.json(book);

    const oldImage = book.image;
    book.caption = newCaption;
    book.rating = newRating;
    if (newImageUrl) book.image = newImageUrl;
    book.editedAt = new Date();

    await book.save();

    if (newImageUrl) await deleteCloudinaryImage(oldImage);

    res.json(book);
  } catch (error) {
    if (newImageUrl) await deleteCloudinaryImage(newImageUrl);
    console.log("Error editing book", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

// Purana flat feed (ab mobile isko use nahi karega, par rehne do)
router.get("/", protectRoute, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 5;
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
    console.log("Error in get all books route", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

// Book-wise grouped feed + search
// GET /api/books/grouped?page=1&limit=5&search=harry
router.get("/grouped", protectRoute, async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 5, 1), 20);
    const skip = (page - 1) * limit;

    const pipeline = [];

    // Search: har word titleKey mein kahin bhi mile ("potter harry" bhi "harry potter 1" dhoondh lega)
    const searchKey = makeTitleKey(req.query.search || "");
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
      { $sort: { createdAt: -1 } }, // $first ab sabse nayi post dega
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
    console.log("Error in grouped books route", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

// Ek book ke saare reviews
// GET /api/books/group/harry%20potter%201
router.get("/group/:titleKey", protectRoute, async (req, res) => {
  try {
    const titleKey = makeTitleKey(req.params.titleKey);

    const reviews = await Book.find({ titleKey })
      .sort({ createdAt: -1 })
      .populate("user", "username profileImage");

    if (reviews.length === 0) {
      return res.status(404).json({ message: "Book not found" });
    }

    const avg = reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;

    res.json({
      titleKey,
      title: reviews[0].title,
      image: reviews[0].image, // sabse nayi review ki cover
      avgRating: round1(avg),
      reviewCount: reviews.length,
      reviewedByMe: reviews.some(
        (r) => r.user && r.user._id.toString() === req.user._id.toString(),
      ),
      reviews,
    });
  } catch (error) {
    console.log("Error in group detail route", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

// Sirf logged-in user ki apni books (profile screen ke liye)
router.get("/user", protectRoute, async (req, res) => {
  try {
    const books = await Book.find({ user: req.user._id }).sort({
      createdAt: -1,
    });
    res.json(books);
  } catch (error) {
    console.log("Get user books error", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

router.delete("/:id", protectRoute, async (req, res) => {
  try {
    const book = await Book.findById(req.params.id);
    if (!book) {
      return res.status(404).json({ message: "Book not found" });
    }

    if (book.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "Unauthorized" });
    }

    await deleteCloudinaryImage(book.image);
    await book.deleteOne();

    res.json({ message: "Book deleted successfully" });
  } catch (error) {
    console.log("Error deleting book", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

export default router;
