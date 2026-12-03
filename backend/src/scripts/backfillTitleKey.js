import "dotenv/config";
import mongoose from "mongoose";
import Book from "../models/Book.js";
import { makeTitleKey } from "../lib/normalizeTitle.js";

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI);
  console.log("DB connected");

  // 1) Jin books mein titleKey nahi hai, unme bharo (raw collection, taaki validation na ruke)
  const missing = await Book.collection
    .find({
      $or: [
        { titleKey: { $exists: false } },
        { titleKey: null },
        { titleKey: "" },
      ],
    })
    .toArray();

  for (const b of missing) {
    const key =
      makeTitleKey(b.title) ||
      String(b.title || "")
        .trim()
        .toLowerCase();
    await Book.collection.updateOne(
      { _id: b._id },
      { $set: { titleKey: key } },
    );
  }
  console.log(`titleKey set hui: ${missing.length} books`);

  // 2) Duplicates dhundo (same user + same titleKey)
  const dups = await Book.collection
    .aggregate([
      {
        $group: {
          _id: { user: "$user", titleKey: "$titleKey" },
          count: { $sum: 1 },
          ids: { $push: "$_id" },
        },
      },
      { $match: { count: { $gt: 1 } } },
    ])
    .toArray();

  if (dups.length > 0) {
    console.log("\nDUPLICATES MILE (ek user ne same book kai baar daali):");
    dups.forEach((d) =>
      console.log(` - "${d._id.titleKey}" x${d.count} (user: ${d._id.user})`),
    );
    console.log(
      "\nApp ke Profile se extra copies delete karo, phir ye script dobara chalao.",
    );
  } else {
    console.log("Koi duplicate nahi mila.");
    try {
      await Book.createIndexes();
      console.log("Indexes ban gaye.");
    } catch (err) {
      console.log("Index error:", err.message);
    }
  }

  await mongoose.disconnect();
};

run().catch((err) => {
  console.log("Script error:", err);
  process.exit(1);
});
