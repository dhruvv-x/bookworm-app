// Usage (from backend/):
//   node src/scripts/sendTestPush.js user you@email.com   -> push to one user
//   node src/scripts/sendTestPush.js nudge                -> run the weekly nudge now
import "dotenv/config";
import mongoose from "mongoose";
import User from "../models/User.js";
import { sendPushToUsers } from "../lib/push.js";
import { sendInactivityNudge } from "../lib/notifications.js";

const [mode, email] = process.argv.slice(2);

await mongoose.connect(process.env.MONGO_URI);

if (mode === "user" && email) {
  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user) console.log("User not found");
  else {
    console.log(`Tokens saved for user: ${user.pushTokens.length}`);
    await sendPushToUsers([user._id], {
      title: "Bookworm test",
      body: "Push notifications are working 🎉",
      data: { type: "test" },
    });
  }
} else if (mode === "nudge") {
  await sendInactivityNudge();
} else {
  console.log("Usage: node src/scripts/sendTestPush.js user <email> | nudge");
}

await mongoose.disconnect();
