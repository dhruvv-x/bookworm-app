import { test } from "node:test";
import assert from "node:assert/strict";
import { planCommentNotifications } from "../src/lib/activity.js";
import {
  avatarUrl,
  defaultAvatar,
  publicIdFromUrl,
  isCloudinaryUrl,
  AVATAR_STYLES,
} from "../src/lib/avatars.js";
import { setAvatarSchema } from "../src/schemas/user.schema.js";
import {
  listNotificationsSchema,
} from "../src/schemas/notification.schema.js";

const review = { _id: "r1", user: "owner" };

// ---------- who gets a notification ----------

test("top-level comment: the review owner is notified", () => {
  const plan = planCommentNotifications({ review, actorId: "alice" });
  assert.deepEqual(plan, [{ recipient: "owner", type: "comment" }]);
});

test("commenting on your own review notifies nobody", () => {
  const plan = planCommentNotifications({ review, actorId: "owner" });
  assert.deepEqual(plan, []);
});

test("reply: the author of the comment you answered is notified", () => {
  const plan = planCommentNotifications({
    review,
    parentComment: { user: "bob" },
    actorId: "alice",
  });
  assert.deepEqual(plan, [{ recipient: "bob", type: "reply" }]);
});

test("replying to yourself notifies nobody", () => {
  const plan = planCommentNotifications({
    review,
    parentComment: { user: "alice" },
    actorId: "alice",
  });
  assert.deepEqual(plan, []);
});

test("tagged people get a mention, in any comment of any book", () => {
  const plan = planCommentNotifications({
    review,
    actorId: "alice",
    mentions: [{ user: "carol" }, { user: "dave" }],
  });
  assert.deepEqual(plan, [
    { recipient: "owner", type: "comment" },
    { recipient: "carol", type: "mention" },
    { recipient: "dave", type: "mention" },
  ]);
});

test("a person who is replied to AND tagged gets only the reply", () => {
  const plan = planCommentNotifications({
    review,
    parentComment: { user: "bob" },
    actorId: "alice",
    mentions: [{ user: "bob" }, { user: "carol" }],
  });
  assert.deepEqual(plan, [
    { recipient: "bob", type: "reply" },
    { recipient: "carol", type: "mention" },
  ]);
});

test("the review owner who is also tagged gets only the comment alert", () => {
  const plan = planCommentNotifications({
    review,
    actorId: "alice",
    mentions: [{ user: "owner" }],
  });
  assert.deepEqual(plan, [{ recipient: "owner", type: "comment" }]);
});

test("tagging yourself or the same person twice never doubles up", () => {
  const plan = planCommentNotifications({
    review: { _id: "r1", user: "alice" },
    actorId: "alice",
    mentions: [{ user: "alice" }, { user: "carol" }, { user: "carol" }],
  });
  assert.deepEqual(plan, [{ recipient: "carol", type: "mention" }]);
});

// ---------- avatars ----------

test("ready-made avatar URL is built by the server", () => {
  assert.equal(
    avatarUrl("lorelei", "Mia"),
    "https://api.dicebear.com/7.x/lorelei/svg?seed=Mia",
  );
  assert.equal(
    defaultAvatar("dhruv"),
    "https://api.dicebear.com/7.x/avataaars/svg?seed=dhruv",
  );
});

test("publicIdFromUrl keeps folders and drops version + extension", () => {
  assert.equal(
    publicIdFromUrl(
      "https://res.cloudinary.com/demo/image/upload/v1712345678/bookworm/avatars/abc123.jpg",
    ),
    "bookworm/avatars/abc123",
  );
  assert.equal(
    publicIdFromUrl("https://res.cloudinary.com/demo/image/upload/xyz.png"),
    "xyz",
  );
  assert.equal(publicIdFromUrl("https://api.dicebear.com/7.x/a/svg?seed=x"), null);
  assert.equal(isCloudinaryUrl(""), false);
});

const parseAvatar = (body) => setAvatarSchema.body.safeParse(body);

test("avatar request: a style + seed is accepted", () => {
  assert.equal(parseAvatar({ style: AVATAR_STYLES[0], seed: "Mia" }).success, true);
});

test("avatar request: unknown style, odd seed or empty body are rejected", () => {
  assert.equal(parseAvatar({ style: "evil", seed: "Mia" }).success, false);
  assert.equal(parseAvatar({ style: "lorelei", seed: "../../x" }).success, false);
  assert.equal(parseAvatar({ style: "lorelei" }).success, false);
  assert.equal(parseAvatar({}).success, false);
});

test("avatar request: only real raster images are accepted as photos", () => {
  assert.equal(parseAvatar({ image: "data:image/jpeg;base64,AAAA" }).success, true);
  assert.equal(parseAvatar({ image: "data:image/svg+xml;base64,AAAA" }).success, false);
  assert.equal(parseAvatar({ image: "https://evil.example/a.png" }).success, false);
});

test("avatar request: photo and avatar together are rejected", () => {
  assert.equal(
    parseAvatar({ image: "data:image/png;base64,AAAA", style: "lorelei", seed: "Mia" })
      .success,
    false,
  );
});

// ---------- notification list query ----------

test("notification list: defaults and bad input", () => {
  const ok = listNotificationsSchema.query.safeParse({});
  assert.equal(ok.success, true);
  assert.equal(ok.data.filter, "all");
  assert.equal(ok.data.limit, 20);

  assert.equal(listNotificationsSchema.query.safeParse({ filter: "x" }).success, false);
  assert.equal(listNotificationsSchema.query.safeParse({ limit: "500" }).success, false);
  assert.equal(listNotificationsSchema.query.safeParse({ before: "nope" }).success, false);
});
