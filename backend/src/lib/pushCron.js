import { CronJob } from "cron";
import { checkPushReceipts } from "./push.js";
import { sendInactivityNudge } from "./notifications.js";

// Every 15 minutes: clean up tokens that Expo says are dead
export const receiptsJob = CronJob.from({
  cronTime: "*/15 * * * *",
  onTick: checkPushReceipts,
  start: false,
});

// Every Sunday 6 PM India time: gentle nudge for inactive users
export const weeklyNudgeJob = CronJob.from({
  cronTime: "0 18 * * 0",
  onTick: sendInactivityNudge,
  start: false,
  timeZone: "Asia/Kolkata",
});
