// Username rules, same as backend/src/lib/username.js (the server has the
// final say; this is for instant feedback while typing).
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;

// What the keyboard may produce: lowercase, no spaces, no "@"
export const cleanTyping = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/[\s@]/g, "");

// -> "" when fine, otherwise a short message
export const usernameProblem = (value) => {
  if (!value) return "";
  if (value.length < USERNAME_MIN) return `At least ${USERNAME_MIN} characters`;
  if (value.length > USERNAME_MAX) return `At most ${USERNAME_MAX} characters`;
  if (!/^[a-z0-9._]+$/.test(value)) return "Only letters, numbers, . and _";
  if (value.startsWith(".") || value.endsWith(".")) return "Cannot start or end with a period";
  if (value.includes("..")) return "No two periods in a row";
  return "";
};
