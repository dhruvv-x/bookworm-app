// @mention helpers (same rule as backend/src/lib/mentions.js):
// "@" + 3-30 letters/numbers/./_ , and the "@" must not touch a letter,
// number or dot before it (so "me@mail.com" is not a mention).

const RE_SOURCE = "(^|[^A-Za-z0-9._])@([A-Za-z0-9._]{3,30})";

// Cut the text into pieces so tagged people can be shown highlighted.
// mentions = [{ _id, username, handle }]  (handle = what was typed back then,
// username = their name NOW, so a rename still shows correctly)
// -> [{ text }, { text: "@alice", mention }, ...]
export const splitMentions = (text, mentions = []) => {
  if (!text) return [];
  const byHandle = new Map(mentions.map((m) => [m.handle, m]));
  const parts = [];
  const re = new RegExp(RE_SOURCE, "g");
  let last = 0;
  let match;

  while ((match = re.exec(text)) !== null) {
    const handle = match[2].replace(/\.+$/, "").toLowerCase();
    const mention = byHandle.get(handle);
    if (!mention) continue;

    const start = match.index + match[1].length;
    const end = start + 1 + handle.length;
    if (start > last) parts.push({ text: text.slice(last, start) });
    parts.push({ text: `@${mention.username}`, mention });
    last = end;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
};

// While typing: is the cursor right after "@something"? -> { start, query } or null
export const getActiveMention = (text, cursor) => {
  const before = text.slice(0, Math.min(cursor, text.length));
  const match = /(^|[^A-Za-z0-9._])@([A-Za-z0-9._]{0,30})$/.exec(before);
  if (!match) return null;
  return { start: match.index + match[1].length, query: match[2].toLowerCase() };
};

// Put the chosen username in place of what was typed -> { text, cursor }
export const applyMention = (text, cursor, active, username) => {
  const before = text.slice(0, active.start);
  const after = text.slice(Math.min(cursor, text.length));
  const inserted = `@${username} `;
  return {
    text: `${before}${inserted}${after.replace(/^ /, "")}`,
    cursor: before.length + inserted.length,
  };
};
