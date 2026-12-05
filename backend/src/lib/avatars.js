import cloudinaryDefault from "./cloudinary.js";

// Profile pictures: either a ready-made avatar (DiceBear) or an uploaded photo.
//
// The app never sends a URL for a ready-made avatar, only { style, seed }.
// The server builds the URL itself, so nobody can store an arbitrary link as
// their profile picture.

export const AVATAR_STYLES = [
  "avataaars",
  "adventurer",
  "big-smile",
  "lorelei",
  "micah",
  "notionists",
  "fun-emoji",
  "bottts-neutral",
  "thumbs",
  "personas",
];

export const SEED_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;

export const avatarUrl = (style, seed) =>
  `https://api.dicebear.com/7.x/${style}/svg?seed=${encodeURIComponent(seed)}`;

// What every new account starts with (same as before: avataaars + username)
export const defaultAvatar = (username) => avatarUrl("avataaars", username);

export const isCloudinaryUrl = (url) =>
  typeof url === "string" && url.includes("res.cloudinary.com");

// "https://res.cloudinary.com/x/image/upload/v123/bookworm/avatars/abc.jpg"
//   -> "bookworm/avatars/abc"   (folders are part of the public id)
export const publicIdFromUrl = (url) => {
  if (!isCloudinaryUrl(url)) return null;
  const afterUpload = url.split("/upload/")[1];
  if (!afterUpload) return null;
  const withoutQuery = afterUpload.split("?")[0];
  const parts = withoutQuery.split("/");
  // skip transformations/version such as "c_fill,w_400" or "v1712345678"
  while (parts.length > 1 && (/^v\d+$/.test(parts[0]) || parts[0].includes(","))) {
    parts.shift();
  }
  const joined = parts.join("/");
  return joined.replace(/\.[A-Za-z0-9]+$/, "") || null;
};

export const destroyAvatar = async (url, cloudinary = cloudinaryDefault) => {
  const publicId = publicIdFromUrl(url);
  if (!publicId) return;
  try {
    await cloudinary.uploader.destroy(publicId);
  } catch (error) {
    console.error("destroyAvatar failed:", error.message);
  }
};
