import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "http";
import jwt from "jsonwebtoken";
import { io as connect } from "socket.io-client";
import User from "../src/models/User.js";
import { initSocket, emitReviewEvent } from "../src/lib/socket.js";

process.env.JWT_SECRET = "test-secret";

// No database: pretend only user "u1" and "u2" exist.
User.exists = async ({ _id }) => (["u1", "u2"].includes(_id) ? { _id } : null);

let server, url, io;
const clients = [];

before(async () => {
  server = http.createServer();
  io = initSocket(server);
  await new Promise((r) => server.listen(0, r));
  url = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  clients.forEach((c) => c.close());
  io.close();
  await new Promise((r) => server.close(r));
});

const token = (userId, opts = {}) =>
  jwt.sign({ userId }, "test-secret", { algorithm: "HS256", expiresIn: "15m", ...opts });

const open = (auth) => {
  const c = connect(url, { transports: ["websocket"], reconnection: false, auth });
  clients.push(c);
  return c;
};
const connected = (c) =>
  new Promise((res, rej) => {
    c.on("connect", () => res(c));
    c.on("connect_error", rej);
  });
const once = (c, event, ms = 500) =>
  new Promise((res) => {
    const t = setTimeout(() => res(null), ms);
    c.once(event, (payload) => {
      clearTimeout(t);
      res(payload);
    });
  });
const settle = () => new Promise((r) => setTimeout(r, 80));

test("no token -> rejected with TOKEN_INVALID", async () => {
  await assert.rejects(connected(open({})), (e) => e.data?.code === "TOKEN_INVALID");
});

test("expired token -> rejected with TOKEN_EXPIRED", async () => {
  await assert.rejects(
    connected(open({ token: token("u1", { expiresIn: "-10s" }) })),
    (e) => e.data?.code === "TOKEN_EXPIRED",
  );
});

test("token signed with another secret / algorithm -> TOKEN_INVALID", async () => {
  const forged = jwt.sign({ userId: "u1" }, "wrong-secret", { algorithm: "HS256" });
  await assert.rejects(connected(open({ token: forged })), (e) => e.data?.code === "TOKEN_INVALID");
  const none = jwt.sign({ userId: "u1" }, "", { algorithm: "none" });
  await assert.rejects(connected(open({ token: none })), (e) => e.data?.code === "TOKEN_INVALID");
});

test("token of a deleted user -> TOKEN_INVALID", async () => {
  await assert.rejects(connected(open({ token: token("ghost") })), (e) => e.data?.code === "TOKEN_INVALID");
});

test("valid token connects and receives feed:changed", async () => {
  const c = await connected(open({ token: token("u1") }));
  const got = once(c, "feed:changed");
  emitReviewEvent({ action: "created", titleKey: "dune", review: {}, userId: "u2" });
  assert.deepEqual(await got, { action: "created", titleKey: "dune", userId: "u2" });
});

test("book room: only joined sockets get review events", async () => {
  const a = await connected(open({ token: token("u1") }));
  const b = await connected(open({ token: token("u2") }));
  a.emit("book:join", "Dune!"); // normalized to "dune"
  await settle();

  const gotA = once(a, "review:new");
  const gotB = once(b, "review:new");
  emitReviewEvent({ action: "created", titleKey: "dune", review: { _id: "r1" }, userId: "u2" });
  assert.deepEqual(await gotA, { _id: "r1" });
  assert.equal(await gotB, null);

  a.emit("book:leave", "dune");
  await settle();
  const after = once(a, "review:new");
  emitReviewEvent({ action: "created", titleKey: "dune", review: { _id: "r2" }, userId: "u2" });
  assert.equal(await after, null);
});

test("updated and deleted events carry the right payload", async () => {
  const a = await connected(open({ token: token("u1") }));
  a.emit("book:join", "dune");
  await settle();

  const upd = once(a, "review:updated");
  emitReviewEvent({ action: "updated", titleKey: "dune", review: { _id: "r1", rating: 4 }, userId: "u2" });
  assert.equal((await upd).rating, 4);

  const del = once(a, "review:deleted");
  emitReviewEvent({ action: "deleted", titleKey: "dune", reviewId: "r1", userId: "u2" });
  assert.deepEqual(await del, { id: "r1", titleKey: "dune" });
});

test("a socket cannot join more than 5 book rooms; junk payloads are ignored", async () => {
  const a = await connected(open({ token: token("u1") }));
  for (const k of ["b1", "b2", "b3", "b4", "b5", "b6"]) a.emit("book:join", k);
  a.emit("book:join", { evil: true });
  a.emit("book:join", "x".repeat(500));
  a.emit("book:join", "!!!"); // normalizes to empty
  await settle();

  const rooms = [...io.sockets.sockets.get(a.id).rooms].filter((r) => r.startsWith("book:"));
  assert.equal(rooms.length, 5);
  assert.ok(!rooms.includes("book:b6"));
});

test("emitReviewEvent swallows internal errors (HTTP request must not fail)", () => {
  io.to = () => {
    throw new Error("boom");
  };
  assert.doesNotThrow(() =>
    emitReviewEvent({ action: "created", titleKey: "x", review: {}, userId: "u1" }),
  );
});
