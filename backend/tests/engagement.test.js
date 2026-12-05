import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_DEPTH,
  EngagementError,
  buildCommentFields,
  likeReview,
  unlikeReview,
  createComment,
  deleteComment,
} from "../src/lib/engagement.js";

// ---------- tiny in-memory stand-ins for the three models ----------
const makeDb = () => {
  const books = new Map([
    ["r1", { _id: "r1", user: "owner", titleKey: "dune", title: "Dune", likeCount: 0, commentCount: 0 }],
  ]);
  const comments = [];
  const likes = [];
  let seq = 0;
  const same = (a, b) => String(a) === String(b);

  const BookModel = {
    findById: async (id) => books.get(String(id)) || null,
    findByIdAndUpdate: async (id, upd) => {
      const b = books.get(String(id));
      if (!b) return null;
      for (const [k, v] of Object.entries(upd.$inc || {})) b[k] = (b[k] || 0) + v;
      return b;
    },
  };
  const LikeModel = {
    create: async (d) => {
      if (likes.some((l) => same(l.review, d.review) && same(l.user, d.user))) {
        throw Object.assign(new Error("dup"), { code: 11000 });
      }
      likes.push(d);
      return d;
    },
    deleteOne: async (q) => {
      const i = likes.findIndex((l) => same(l.review, q.review) && same(l.user, q.user));
      if (i < 0) return { deletedCount: 0 };
      likes.splice(i, 1);
      return { deletedCount: 1 };
    },
  };
  const CommentModel = {
    findOne: async (q) =>
      comments.find((c) => same(c._id, q._id) && (!q.review || same(c.review, q.review))) || null,
    create: async (d) => {
      const c = { _id: `c${++seq}`, replyCount: 0, ...d };
      comments.push(c);
      return c;
    },
    updateOne: async (q, upd) => {
      const c = comments.find((x) => same(x._id, q._id));
      if (c) for (const [k, v] of Object.entries(upd.$inc || {})) c[k] += v;
    },
    distinct: async (_field, q) =>
      comments.filter((c) => c.ancestors.some((a) => same(a, q.ancestors))).map((c) => c._id),
    deleteMany: async (q) => {
      const ids = q._id.$in.map(String);
      for (let i = comments.length - 1; i >= 0; i--) {
        if (ids.includes(String(comments[i]._id))) comments.splice(i, 1);
      }
    },
  };
  return { books, comments, likes, deps: { BookModel, LikeModel, CommentModel } };
};

const add = (db, userId, text, parentId) =>
  createComment({ reviewId: "r1", userId, text, parentId }, db.deps);

// ---------- likes ----------
test("like: first like counts, repeat like does not", async () => {
  const db = makeDb();
  const a = await likeReview("r1", "u1", db.deps);
  assert.equal(a.created, true);
  assert.equal(a.likeCount, 1);
  const b = await likeReview("r1", "u1", db.deps); // double tap
  assert.equal(b.created, false);
  assert.equal(b.likeCount, 1);
  const c = await likeReview("r1", "u2", db.deps);
  assert.equal(c.likeCount, 2);
});

test("unlike: removes once, repeat unlike is a no-op, never below zero", async () => {
  const db = makeDb();
  await likeReview("r1", "u1", db.deps);
  const a = await unlikeReview("r1", "u1", db.deps);
  assert.equal(a.removed, true);
  assert.equal(a.likeCount, 0);
  const b = await unlikeReview("r1", "u1", db.deps);
  assert.equal(b.removed, false);
  assert.equal(b.likeCount, 0);
});

test("like / comment on a missing review -> 404", async () => {
  const db = makeDb();
  await assert.rejects(likeReview("nope", "u1", db.deps), (e) => e instanceof EngagementError && e.status === 404);
  await assert.rejects(
    createComment({ reviewId: "nope", userId: "u1", text: "x" }, db.deps),
    (e) => e.status === 404,
  );
});

// ---------- comment tree rules ----------
test("buildCommentFields: top level, reply, and the depth cap", () => {
  assert.deepEqual(buildCommentFields(null), { parent: null, ancestors: [], depth: 0 });
  assert.deepEqual(buildCommentFields({ _id: "a", ancestors: [], depth: 0, parent: null }), {
    parent: "a",
    ancestors: ["a"],
    depth: 1,
  });
  const deepest = { _id: "e", parent: "d", ancestors: ["a", "b", "c", "d"], depth: MAX_DEPTH };
  assert.deepEqual(buildCommentFields(deepest), {
    parent: "d",
    ancestors: ["a", "b", "c", "d"],
    depth: MAX_DEPTH,
  });
});

test("comments: counters and replyCount follow create", async () => {
  const db = makeDb();
  const top = await add(db, "u1", "first");
  assert.equal(top.commentCount, 1);
  assert.equal(top.comment.depth, 0);

  const reply = await add(db, "u2", "reply", top.comment._id);
  assert.equal(reply.comment.parent, top.comment._id);
  assert.equal(reply.comment.depth, 1);
  assert.equal(reply.parentComment._id, top.comment._id);
  assert.equal(reply.commentCount, 2);
  assert.equal(db.comments.find((c) => c._id === top.comment._id).replyCount, 1);
});

test("comments: replies go many levels deep, then flatten at MAX_DEPTH", async () => {
  const db = makeDb();
  let last = (await add(db, "u1", "L0")).comment;
  const chain = [last];
  for (let i = 1; i <= MAX_DEPTH + 2; i++) {
    last = (await add(db, "u1", `L${i}`, last._id)).comment;
    chain.push(last);
  }
  assert.deepEqual(chain.map((c) => c.depth), [0, 1, 2, 3, 4, 4, 4]);
  // the flattened ones hang under the same parent as the first depth-4 comment
  assert.equal(chain[5].parent, chain[3]._id);
  assert.equal(chain[6].parent, chain[3]._id);
  assert.equal(db.books.get("r1").commentCount, 7);
});

test("comments: parent from ANOTHER review is rejected", async () => {
  const db = makeDb();
  db.books.set("r2", { _id: "r2", user: "x", titleKey: "k", title: "K", likeCount: 0, commentCount: 0 });
  const other = await createComment({ reviewId: "r2", userId: "u1", text: "hi" }, db.deps);
  await assert.rejects(add(db, "u2", "sneaky", other.comment._id), (e) => e.status === 404);
});

// ---------- delete ----------
test("delete: author removes comment AND its whole sub-thread, counters fixed", async () => {
  const db = makeDb();
  const a = (await add(db, "u1", "A")).comment;
  const b = (await add(db, "u2", "B", a._id)).comment;
  const c = (await add(db, "u3", "C", b._id)).comment;
  const sibling = (await add(db, "u4", "sibling")).comment;

  const res = await deleteComment({ reviewId: "r1", commentId: a._id, userId: "u1" }, db.deps);
  assert.deepEqual(res.deletedIds.map(String), [a._id, b._id, c._id]); // target first
  assert.equal(res.commentCount, 1);
  assert.deepEqual(db.comments.map((x) => x._id), [sibling._id]);
});

test("delete a middle reply: parent replyCount goes down", async () => {
  const db = makeDb();
  const a = (await add(db, "u1", "A")).comment;
  const b = (await add(db, "u2", "B", a._id)).comment;
  await add(db, "u3", "B2", a._id);
  assert.equal(db.comments.find((x) => x._id === a._id).replyCount, 2);

  await deleteComment({ reviewId: "r1", commentId: b._id, userId: "u2" }, db.deps);
  assert.equal(db.comments.find((x) => x._id === a._id).replyCount, 1);
});

test("delete: review owner can remove anyone's comment, strangers get 403", async () => {
  const db = makeDb();
  const a = (await add(db, "u1", "A")).comment;

  await assert.rejects(
    deleteComment({ reviewId: "r1", commentId: a._id, userId: "stranger" }, db.deps),
    (e) => e.status === 403,
  );
  assert.equal(db.comments.length, 1);

  const res = await deleteComment({ reviewId: "r1", commentId: a._id, userId: "owner" }, db.deps);
  assert.equal(res.deletedIds.length, 1);
  assert.equal(db.comments.length, 0);
});

test("delete: comment id from another review -> 404", async () => {
  const db = makeDb();
  const a = (await add(db, "u1", "A")).comment;
  db.books.set("r2", { _id: "r2", user: "owner", titleKey: "k", title: "K", likeCount: 0, commentCount: 0 });
  await assert.rejects(
    deleteComment({ reviewId: "r2", commentId: a._id, userId: "owner" }, db.deps),
    (e) => e.status === 404,
  );
});
