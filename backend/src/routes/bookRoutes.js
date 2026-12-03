import express from "express";
import cloudinary from "../lib/cloudinary.js";
import Book from "../models/Book.js";
import protectRoute from "../middleware/auth.middleware.js";
import { makeTitleKey } from "../lib/normalizeTitle.js";

const router = express.Router();

const DUPLICATE_MESSAGE =
  "Tumne ye book pehle hi share kar di hai. Profile se purani delete karke dobara share karo.";

const deleteCloudinaryImage = async (url) => {
  if (!url || !url.includes("cloudinary")) return;
  try {
    const publicId = url.split("/").pop().split(".")[0];
    await cloudinary.uploader.destroy(publicId);
  } catch (error) {
    console.log("Error deleting image from cloudinary", error);
  }
};

router.post("/", protectRoute, async (req, res) => {
  try {
    const { title, caption, rating, image } = req.body;

    if (!title || !caption || !rating || !image) {
      return res.status(400).json({ message: "Please provide all fields" });
    }
    if (typeof title !== "string") {
      return res.status(400).json({ message: "Invalid title" });
    }

    const cleanTitle = title.trim();
    const titleKey = makeTitleKey(cleanTitle);
    if (!titleKey) {
      return res.status(400).json({
        message: "Title mein kam se kam ek letter ya number hona chahiye",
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
      caption,
      rating,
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
      throw saveError;
    }

    res.status(201).json(newBook);
  } catch (error) {
    console.log("Error creating book", error);
    res.status(500).json({ message: error.message });
  }
});

router.get("/", protectRoute, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 5;
    const skip = (page - 1) * limit;

    const books = await Book.find()
      .sort({ createdAt: -1 }) // sabse nayi pehle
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
      return res.status(401).json({ message: "Unauthorized" });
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
