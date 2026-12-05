import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeUsername,
  validateUsername,
  evaluateChange,
  CHANGE_WINDOW_MS,
} from "../src/lib/username.js";
import { toValidUsername } from "../src/lib/legacyUsername.js";
import { extractHandles, resolveMentions } from "../src/lib/mentions.js";

const DAY = 24 * 60 * 60 * 1000;

test("normalize: trims, drops @, lowercases", () => {
  assert.equal(normalizeUsername("  @Dhruv_X "), "dhruv_x");
});

test("validate: accepts good names, rejects bad ones", () => {
  assert.equal(validateUsername("dhruv.x_1").ok, true);
  for (const bad of ["ab", "a".repeat(31), "has space", ".dot", "dot.", "a..b", "admin", "emoji😀", ""]) {
    assert.equal(validateUsername(bad).ok, false, bad);
  }
});

test("change rule: 2 changes per 14 days", () => {
  const now = new Date("2026-12-20T00:00:00Z");
  assert.deepEqual(
    { a: evaluateChange([], now).allowed, l: evaluateChange([], now).changesLeft },
    { a: true, l: 2 },
  );

  const one = evaluateChange([new Date(now - 3 * DAY)], now);
  assert.equal(one.changesLeft, 1);

  const two = [new Date(now - 10 * DAY), new Date(now - 2 * DAY)];
  const blocked = evaluateChange(two, now);
  assert.equal(blocked.allowed, false);
  // opens again 14 days after the OLDER of the two changes
  assert.equal(blocked.nextChangeAt.getTime(), two[0].getTime() + CHANGE_WINDOW_MS);

  // the older one is now 15 days old -> one change is free again
  const later = new Date(now.getTime() + 5 * DAY);
  assert.equal(evaluateChange(two, later).changesLeft, 1);
});

test("legacy usernames become valid and unique", () => {
  const taken = new Set(["john_smith"]);
  const a = toValidUsername("John Smith", taken);
  assert.equal(a, "john_smith1");
  assert.equal(validateUsername(a).ok, true);
  assert.equal(validateUsername(toValidUsername("A!", new Set())).ok, true);
});

test("mentions: finds handles, ignores emails and trailing dots", () => {
  assert.deepEqual(
    extractHandles("hi @Dhruv.x, mail me@site.com and @dhruv.x. also @ab @sam_1!"),
    ["dhruv.x", "sam_1"],
  );
  assert.equal(extractHandles("a".repeat(5)).length, 0);
});

test("resolveMentions: only real users, never yourself", async () => {
  const users = [
    { _id: "u1", username: "alice" },
    { _id: "u2", username: "bob" },
  ];
  const UserModel = {
    find: (q) => ({
      select: async () => users.filter((u) => q.username.$in.includes(u.username)),
    }),
  };
  const out = await resolveMentions("@alice @bob @ghost", "u2", { UserModel });
  assert.deepEqual(out, [{ user: "u1", handle: "alice" }]);
});
