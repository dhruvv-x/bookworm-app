// "  Atomic   Habits! " -> "atomic habits"
// Hindi/unicode letters bhi chalenge (\p{L}, \p{N})
export const makeTitleKey = (title = "") =>
  String(title)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
