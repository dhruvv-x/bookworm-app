import "dotenv/config";
import mongoose from "mongoose";
import Book from "../models/Book.js";
import { makeTitleKey } from "../lib/normalizeTitle.js";

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI);
  console.log("DB connected");

  // 1) Jin books mein titleKey nahi hai, unme bharo (purani pehle)
  const missing = await Book.collection
    .find({
      $or: [
        { titleKey: { $exists: false } },
        { titleKey: null },
        { titleKey: "" },
      ],
    })
    .sort({ createdAt: 1 })
    .toArray();

  let updated = 0;
  const conflicts = [];

  for (const b of missing) {
    const key =
      makeTitleKey(b.title) ||
      String(b.title || "")
        .trim()
        .toLowerCase();
    try {
      await Book.collection.updateOne(
        { _id: b._id },
        { $set: { titleKey: key } },
      );
      updated++;
    } catch (err) {
      if (err.code === 11000)
        conflicts.push({ b, key }); // same user ki same book pehle se hai
      else throw err;
    }
  }
  console.log(`titleKey set hui: ${updated} books`);

  // 2) Duplicates ki list dikhao
  if (conflicts.length > 0) {
    console.log("\nDUPLICATES MILE (ek user ne same book kai baar daali):");

    const show = (x, label) =>
      console.log(
        `   ${label}: rating ${x.rating}, caption "${x.caption}", ${new Date(x.createdAt).toLocaleString()}`,
      );

    for (const { b, key } of conflicts) {
      const user = await mongoose.connection
        .collection("users")
        .findOne({ _id: b.user }, { projection: { username: 1 } });
      const other = await Book.collection.findOne({
        user: b.user,
        titleKey: key,
      });

      console.log(`\n - "${b.title}"  (user: ${user?.username || b.user})`);
      if (other) show(other, "Copy 1 (purani)");
      show(b, "Copy 2 (nayi)  ");
    }

    console.log(
      "\nIn mein se ek copy us user se login karke app ke Profile tab se delete karo, phir ye script dobara chalao.",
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
