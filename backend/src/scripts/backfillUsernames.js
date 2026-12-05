// One-time migration for users created BEFORE the new username rules.
//
//   node src/scripts/backfillUsernames.js          -> dry run (prints, changes nothing)
//   node src/scripts/backfillUsernames.js --apply  -> really updates the database
//
// Why: usernames must now be lowercase (letters, numbers, . and _) so that
// @mentions work and "Dhruv" / "dhruv" cannot both exist. Names that already
// follow the rules are left untouched. This does NOT count as a username change.
import "dotenv/config";
import mongoose from "mongoose";
import User from "../models/User.js";
import { validateUsername } from "../lib/username.js";
import { toValidUsername } from "../lib/legacyUsername.js";

const apply = process.argv.includes("--apply");

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI);
  console.log(`DB connected (${apply ? "APPLY" : "dry run"})`);

  // Oldest accounts keep their name when two collide after lowercasing
  const users = await User.collection
    .find({}, { projection: { username: 1 } })
    .sort({ createdAt: 1 })
    .toArray();

  const taken = new Set();
  const changes = [];

  for (const u of users) {
    const check = validateUsername(u.username);
    if (check.ok && check.username === u.username && !taken.has(u.username)) {
      taken.add(u.username);
      continue;
    }
    changes.push(u);
  }

  // Second pass: names that need fixing are given free names
  for (const u of changes) {
    const next = toValidUsername(u.username, taken);
    taken.add(next);
    console.log(`${JSON.stringify(u.username)} -> ${next}`);
    if (apply) {
      await User.collection.updateOne({ _id: u._id }, { $set: { username: next } });
    }
  }

  console.log(
    `${changes.length} of ${users.length} username(s) ${apply ? "updated" : "would be updated"}`,
  );
  await mongoose.disconnect();
};

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
