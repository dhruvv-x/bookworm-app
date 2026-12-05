import http from "http";
import express from "express";
import cors from "cors";
import "dotenv/config";

import authRoutes from "./routes/authRoutes.js";
import bookRoutes from "./routes/bookRoutes.js";
import engagementRoutes from "./routes/engagementRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import { connectDB } from "./lib/db.js";
import { initSocket } from "./lib/socket.js";
import job from "./lib/cron.js";
import { receiptsJob, weeklyNudgeJob } from "./lib/pushCron.js";
import { notFound, errorHandler } from "./middleware/error.middleware.js";

const app = express();
const PORT = process.env.PORT || 3000;

// Only run on the live server (when API_URL is set)
if (process.env.API_URL) {
  job.start();
  receiptsJob.start();
  weeklyNudgeJob.start();
}

app.use(express.json({ limit: "10mb" }));
app.use(cors());

app.get("/", (req, res) => {
  res.send("Bookworm API is running");
});

app.use("/api/auth", authRoutes);
app.use("/api/books", bookRoutes);
app.use("/api/books", engagementRoutes); // likes + comments
app.use("/api/users", userRoutes); // username, profile, @mention search
app.use("/api/notifications", notificationRoutes);

// Must stay AFTER all routes
app.use(notFound);
app.use(errorHandler);

// Socket.io needs the raw http server, not just the Express app.
const server = http.createServer(app);
initSocket(server);

server.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
  connectDB();
});
