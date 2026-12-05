// Profile pictures. Same style list as backend/src/lib/avatars.js: the server
// only accepts these styles and builds the final URL itself.

export const AVATAR_STYLES = [
  { id: "avataaars", label: "Classic" },
  { id: "adventurer", label: "Adventurer" },
  { id: "lorelei", label: "Sketch" },
  { id: "micah", label: "Micah" },
  { id: "notionists", label: "Notion" },
  { id: "big-smile", label: "Smile" },
  { id: "personas", label: "Personas" },
  { id: "fun-emoji", label: "Emoji" },
  { id: "thumbs", label: "Thumbs" },
  { id: "bottts-neutral", label: "Robots" },
];

// 12 faces per style
export const AVATAR_SEEDS = [
  "Aarav", "Mia", "Kabir", "Zoe", "Arjun", "Luna",
  "Rohan", "Maya", "Neel", "Ivy", "Sana", "Leo",
];

const FALLBACK = "https://api.dicebear.com/7.x/avataaars/png?seed=bookworm&size=128";

// DiceBear serves svg, but React Native's <Image> cannot draw svg: ask for png.
export const toPng = (url, size = 128) => {
  if (!url) return FALLBACK;
  if (!url.includes("api.dicebear.com")) return url;
  const png = url.replace("/svg?", "/png?");
  return png.includes("size=") ? png : `${png}&size=${size}`;
};

export const presetUrl = (style, seed, size = 128) =>
  `https://api.dicebear.com/7.x/${style}/png?seed=${encodeURIComponent(seed)}&size=${size}`;

// Is this one of the ready-made avatars? -> { style, seed } or null
export const parsePreset = (url) => {
  const m = /api\.dicebear\.com\/7\.x\/([a-z-]+)\/(?:svg|png)\?seed=([^&]+)/.exec(url || "");
  return m ? { style: m[1], seed: decodeURIComponent(m[2]) } : null;
};
