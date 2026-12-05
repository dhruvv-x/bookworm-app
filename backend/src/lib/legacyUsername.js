import { USERNAME_MAX, USERNAME_MIN, validateUsername } from "./username.js";

// Turn an old free-form username ("John Smith", "Ana!!") into one that follows
// the new rules, and make it unique among `taken` (a Set of lowercase names).
// Pure function: used by scripts/backfillUsernames.js.
export const toValidUsername = (old, taken) => {
  let base = String(old ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9._]+/g, "_")
    .replace(/\.{2,}/g, ".")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, USERNAME_MAX);

  if (base.length < USERNAME_MIN) base = (base + "_reader").slice(0, USERNAME_MAX);

  let candidate = base;
  let n = 1;
  while (taken.has(candidate) || !validateUsername(candidate).ok) {
    const suffix = String(n++);
    candidate = base.slice(0, USERNAME_MAX - suffix.length) + suffix;
    if (n > 10000) throw new Error(`Could not find a free username for "${old}"`);
  }
  return candidate;
};
