import User from "../models/User.js";

// @mentions inside a comment. A mention is "@" + a valid username, and the "@"
// must not touch a letter/number/dot before it (so "me@mail.com" is not a mention).
// The app uses the same rule in mobile/src/lib/mentions.js.

export const MAX_MENTIONS = 10;

// "@john.", "@john!" -> "john" (a username never ends with a period)
const clean = (handle) => handle.replace(/\.+$/, "").toLowerCase();

export const extractHandles = (text) => {
  const found = new Set();
  const re = /(^|[^A-Za-z0-9._])@([A-Za-z0-9._]{3,30})/g;
  let match;
  while ((match = re.exec(text)) !== null) {
    const handle = clean(match[2]);
    if (handle.length >= 3) found.add(handle);
    if (found.size >= MAX_MENTIONS) break;
  }
  return [...found];
};

// Handles that belong to real users -> [{ user, handle }].
// Unknown handles stay plain text. You cannot "mention" yourself.
export const resolveMentions = async (
  text,
  authorId,
  { UserModel = User } = {},
) => {
  const handles = extractHandles(text);
  if (handles.length === 0) return [];

  const users = await UserModel.find({ username: { $in: handles } }).select(
    "_id username",
  );

  return users
    .filter((u) => String(u._id) !== String(authorId))
    .map((u) => ({ user: u._id, handle: u.username }));
};
