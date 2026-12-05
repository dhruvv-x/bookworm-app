// Username rules (Instagram style). Pure functions, no database in here,
// so every rule can be unit-tested.
//
// Format : 3-30 characters, lowercase letters, numbers, "." and "_"
//          (cannot start or end with ".", no ".." in a row)
// Unique : usernames are always stored lowercase, so "Dhruv" and "dhruv"
//          are the same name and the unique index catches both.
// Changes: at most 2 changes in any rolling 14 days.

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;
export const CHANGE_LIMIT = 2;
export const CHANGE_WINDOW_DAYS = 14;
export const CHANGE_WINDOW_MS = CHANGE_WINDOW_DAYS * 24 * 60 * 60 * 1000;

// Names that look official or would break routes. Kept short on purpose.
const RESERVED = new Set([
  "admin",
  "administrator",
  "bookworm",
  "support",
  "help",
  "staff",
  "moderator",
  "official",
  "system",
  "root",
  "null",
  "undefined",
  "everyone",
  "api",
]);

// "  @Dhruv " -> "dhruv"
export const normalizeUsername = (raw) =>
  String(raw ?? "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();

// -> { ok: true, username } or { ok: false, message }
export const validateUsername = (raw) => {
  const username = normalizeUsername(raw);

  if (!username) return { ok: false, message: "Username is required" };
  if (username.length < USERNAME_MIN) {
    return {
      ok: false,
      message: `Username should be at least ${USERNAME_MIN} characters long`,
    };
  }
  if (username.length > USERNAME_MAX) {
    return {
      ok: false,
      message: `Username should be at most ${USERNAME_MAX} characters long`,
    };
  }
  if (!/^[a-z0-9._]+$/.test(username)) {
    return {
      ok: false,
      message: "Use only letters, numbers, periods and underscores",
    };
  }
  if (username.startsWith(".") || username.endsWith(".")) {
    return { ok: false, message: "Username cannot start or end with a period" };
  }
  if (username.includes("..")) {
    return { ok: false, message: "Username cannot have two periods in a row" };
  }
  if (RESERVED.has(username)) {
    return { ok: false, message: "This username is not available" };
  }
  return { ok: true, username };
};

// How many changes are left, and if none, when the next one opens up.
// `changes` = dates of earlier changes (extra old ones are fine, they are ignored).
export const evaluateChange = (changes = [], now = new Date()) => {
  const cutoff = now.getTime() - CHANGE_WINDOW_MS;
  const recent = changes
    .map((d) => new Date(d).getTime())
    .filter((t) => t > cutoff)
    .sort((a, b) => a - b);

  const changesLeft = Math.max(0, CHANGE_LIMIT - recent.length);
  const nextChangeAt =
    changesLeft === 0
      ? new Date(recent[recent.length - CHANGE_LIMIT] + CHANGE_WINDOW_MS)
      : null;

  return { allowed: changesLeft > 0, changesLeft, nextChangeAt };
};
