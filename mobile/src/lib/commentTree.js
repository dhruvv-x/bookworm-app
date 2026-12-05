// Pure helpers for the comment thread (no React in here, so they are easy to test).
//
// tree = {
//   nodes:    { [commentId]: comment },
//   children: { [parentKey]: { ids: [], page, hasMore, loading } }
// }
// parentKey is "root" for top-level comments, otherwise the parent comment id.
// Replies of a comment are only fetched when the user opens them.

// Must match MAX_DEPTH in backend/src/lib/engagement.js
export const MAX_DEPTH = 4;
export const ROOT = "root";

const newBucket = () => ({ ids: [], page: 0, hasMore: true, loading: false });

export const emptyTree = () => ({
  nodes: {},
  children: { [ROOT]: newBucket() },
});

// Top level: newest first. Replies: oldest first (reads like a conversation).
const sortIds = (ids, nodes, key) =>
  [...ids].sort((a, b) => {
    const x = nodes[a].createdAt;
    const y = nodes[b].createdAt;
    if (x === y) return 0;
    return key === ROOT ? (x < y ? 1 : -1) : x < y ? -1 : 1;
  });

export const setLoading = (tree, key, loading) => ({
  ...tree,
  children: {
    ...tree.children,
    [key]: { ...(tree.children[key] || newBucket()), loading },
  },
});

// A fetched page arrived. Safe to call with items we already have.
export const mergePage = (tree, key, comments, { page, hasMore }) => {
  const nodes = { ...tree.nodes };
  const bucket = tree.children[key] || newBucket();
  const ids = [...bucket.ids];

  for (const c of comments) {
    // keep a replyCount we bumped locally if the server copy is older
    const prev = nodes[c._id];
    nodes[c._id] = prev
      ? { ...c, replyCount: Math.max(c.replyCount || 0, prev.replyCount || 0) }
      : c;
    if (!ids.includes(c._id)) ids.push(c._id);
  }

  return {
    nodes,
    children: {
      ...tree.children,
      [key]: {
        ids: sortIds(ids, nodes, key),
        page: Math.max(bucket.page, page),
        hasMore,
        loading: false,
      },
    },
  };
};

// A new comment (my own, or live from the socket). Already known = ignored,
// so the HTTP response and the socket event can both arrive without doubles.
// force: put it in a reply bucket even if more pages are still to load (my own reply).
export const insertComment = (tree, comment, { force = false } = {}) => {
  if (tree.nodes[comment._id]) return tree;

  const key = comment.parent || ROOT;
  const nodes = { ...tree.nodes };
  const children = { ...tree.children };

  // the parent now has one more direct reply
  if (comment.parent && nodes[comment.parent]) {
    const p = nodes[comment.parent];
    nodes[comment.parent] = { ...p, replyCount: (p.replyCount || 0) + 1 };
  }

  const bucket = children[key];
  const isLoaded = bucket && bucket.page >= 1;

  if (key === ROOT) {
    if (!isLoaded && !force) return { nodes, children };
    nodes[comment._id] = comment;
    children[ROOT] = { ...bucket, ids: [comment._id, ...bucket.ids] };
  } else if (force || (isLoaded && !bucket.hasMore)) {
    // Replies not opened yet: the server list will contain it when they are,
    // unless it is my own comment, which must show up right now.
    nodes[comment._id] = comment;
    const b = bucket || newBucket();
    children[key] = { ...b, ids: [...b.ids, comment._id] };
  }
  return { nodes, children };
};

// Open ONE comment straight from a notification. `path` is [root, ..., comment]
// (the server sends it in that order). Every comment goes into the list of its
// own parent, so the whole chain becomes visible even though none of those
// pages were loaded. Returns the tree and the ids to expand.
// Safe to run next to a normal page load: known ids are never doubled.
export const insertPath = (tree, path) => {
  const nodes = { ...tree.nodes };
  const children = { ...tree.children };
  const expand = [];

  for (const c of path) {
    const prev = nodes[c._id];
    nodes[c._id] = prev
      ? { ...c, replyCount: Math.max(c.replyCount || 0, prev.replyCount || 0) }
      : c;

    const key = c.parent || ROOT;
    const bucket = children[key] || newBucket();
    if (!bucket.ids.includes(c._id)) {
      const ids = sortIds([...bucket.ids, c._id], nodes, key);
      children[key] = { ...bucket, ids };
    } else if (!children[key]) {
      children[key] = bucket;
    }
    if (c.parent) expand.push(c.parent);
  }
  return { tree: { nodes, children }, expand: [...new Set(expand)] };
};

// ids[0] = the deleted comment, the rest = its replies (deleted with it).
export const removeComments = (tree, ids) => {
  const target = tree.nodes[ids[0]];
  if (!target) return tree; // already removed locally (own delete + live event)

  const gone = new Set(ids);
  const nodes = {};
  for (const [id, c] of Object.entries(tree.nodes)) if (!gone.has(id)) nodes[id] = c;

  const children = {};
  for (const [key, b] of Object.entries(tree.children)) {
    if (gone.has(key)) continue; // bucket of a removed comment
    children[key] = { ...b, ids: b.ids.filter((id) => !gone.has(id)) };
  }

  if (target.parent && nodes[target.parent]) {
    const p = nodes[target.parent];
    nodes[target.parent] = { ...p, replyCount: Math.max(0, (p.replyCount || 0) - 1) };
  }
  return { nodes, children };
};

// Tree -> flat list of rows for FlatList (only opened threads are expanded)
export const flatten = (tree, expanded) => {
  const rows = [];

  const walk = (key) => {
    const bucket = tree.children[key];
    if (!bucket) return;
    for (const id of bucket.ids) {
      const node = tree.nodes[id];
      if (!node) continue;
      rows.push({ type: "comment", key: `c:${id}`, id, depth: node.depth });
      if (expanded.has(id)) {
        walk(id);
        const b = tree.children[id];
        if (b?.loading) rows.push({ type: "loading", key: `l:${id}`, depth: node.depth + 1 });
        else if (b?.hasMore) rows.push({ type: "more", key: `m:${id}`, parentId: id, depth: node.depth + 1 });
      }
    }
  };

  walk(ROOT);
  return rows;
};
