import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  View,
  Text,
  FlatList,
  Animated,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Alert,
  StyleSheet,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Avatar from "../../components/Avatar";
import SwipeToReply from "../../components/SwipeToReply";
import { useAuthStore } from "../../store/authStore";
import { useColors } from "../../store/themeStore";
import { API_URL } from "../../constants/api";
import { authFetch } from "../../lib/apiClient";
import { joinReview, leaveReview, onSocket } from "../../lib/socket";
import { splitMentions, getActiveMention, applyMention } from "../../lib/mentions";
import {
  ROOT,
  emptyTree,
  mergePage,
  setLoading,
  insertComment,
  insertPath,
  removeComments,
  flatten,
} from "../../lib/commentTree";

const HINT_KEY = "swipeReplyHintSeen";

// The comment opened from a notification glows for a moment, then fades
function Flash({ active, color }) {
  const [opacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!active) return;
    opacity.setValue(1);
    const animation = Animated.timing(opacity, {
      toValue: 0,
      duration: 2200,
      delay: 900,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [active, opacity]);

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        ...StyleSheet.absoluteFillObject,
        marginHorizontal: -8,
        marginVertical: -4,
        borderRadius: 10,
        backgroundColor: color,
        opacity: opacity.interpolate({ inputRange: [0, 1], outputRange: [0, 0.18] }),
      }}
    />
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const timeAgo = (iso) => {
  const d = new Date(iso);
  const s = Math.floor((Date.now() - d.getTime()) / 1000);
  if (s < 60) return "now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const days = Math.floor(h / 24);
  if (days < 7) return `${days}d`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};

const PAGE_SIZE = 10;
// Replies are indented only up to this level, deeper ones stay readable
const MAX_INDENT_LEVEL = 3;

export default function CommentsScreen() {
  const { reviewId, commentId } = useLocalSearchParams();
  const id = String(reviewId);
  const focusId = commentId ? String(commentId) : null; // set when opened from a notification

  const router = useRouter();
  const insets = useSafeAreaInsets();
  const COLORS = useColors();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);
  const user = useAuthStore((s) => s.user);
  const myId = user ? String(user.id) : "";

  const [tree, setTree] = useState(emptyTree);
  const [expanded, setExpanded] = useState(() => new Set());
  const [ownerId, setOwnerId] = useState("");
  const [commentCount, setCommentCount] = useState(0);
  const [initialLoading, setInitialLoading] = useState(true);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState(null); // { id, username }
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [remoteUsers, setRemoteUsers] = useState([]); // server search results
  const [highlightId, setHighlightId] = useState(null);
  const [scrollTarget, setScrollTarget] = useState(null);
  const [showHint, setShowHint] = useState(false);

  const inFlight = useRef(new Set());
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const focusedRef = useRef(null); // the notification comment we already opened

  // key = "root" (top-level) or a comment id (its replies)
  const loadPage = useCallback(
    async (key, page) => {
      const flag = `${key}:${page}`;
      if (inFlight.current.has(flag)) return;
      inFlight.current.add(flag);
      setTree((t) => setLoading(t, key, true));

      try {
        const parentPart = key === ROOT ? "" : `&parent=${key}`;
        const response = await authFetch(
          `${API_URL}/books/${id}/comments?page=${page}&limit=${PAGE_SIZE}${parentPart}`,
        );
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Could not load comments");

        setTree((t) =>
          mergePage(t, key, data.comments, { page: data.page, hasMore: data.hasMore }),
        );
        if (key === ROOT) {
          setOwnerId(String(data.reviewOwnerId));
          setCommentCount(data.commentCount);
        }
        setError("");
      } catch (e) {
        setTree((t) => setLoading(t, key, false));
        if (key === ROOT && page === 1) setError(e.message);
        else Alert.alert("Error", e.message);
      } finally {
        inFlight.current.delete(flag);
        if (key === ROOT) setInitialLoading(false);
      }
    },
    [id],
  );

  useEffect(() => {
    loadPage(ROOT, 1);
  }, [loadPage]);

  // Opened from a notification: load that exact comment (with the chain above
  // it), open the replies leading to it, scroll there and make it glow.
  useEffect(() => {
    if (!focusId || focusedRef.current === focusId) return;
    focusedRef.current = focusId;

    (async () => {
      try {
        const response = await authFetch(
          `${API_URL}/books/${id}/comments/${focusId}/focus`,
        );
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Could not open that comment");

        const parents = data.comments.filter((c) => c.parent).map((c) => c.parent);
        setTree((t) => insertPath(t, data.comments).tree);
        setExpanded((prev) => new Set([...prev, ...parents]));
        setHighlightId(focusId);
        setScrollTarget(focusId);
        setTimeout(() => setHighlightId(null), 4500);
      } catch (e) {
        Alert.alert("Comment unavailable", e.message);
      }
    })();
  }, [focusId, id]);

  // Live thread: join this review's room while the screen is open
  useEffect(() => {
    joinReview(id);

    const offNew = onSocket("comment:new", (e) => {
      if (e.reviewId !== id) return;
      setTree((t) => insertComment(t, e.comment)); // duplicates are ignored
      setCommentCount(e.commentCount);
    });
    const offDeleted = onSocket("comment:deleted", (e) => {
      if (e.reviewId !== id) return;
      setTree((t) => removeComments(t, e.ids));
      setCommentCount(e.commentCount);
      setReplyTo((r) => (r && e.ids.includes(r.id) ? null : r));
    });
    // Connection came back after a drop: events may have been missed
    const offResync = onSocket("resync", () => {
      inFlight.current.clear();
      setTree(emptyTree());
      setExpanded(new Set());
      setReplyTo(null);
      loadPage(ROOT, 1);
    });

    return () => {
      leaveReview(id);
      offNew();
      offDeleted();
      offResync();
    };
  }, [id, loadPage]);

  const rows = useMemo(() => flatten(tree, expanded), [tree, expanded]);

  // Wait until the normal first page is in (it shifts the rows), then scroll
  useEffect(() => {
    if (!scrollTarget || initialLoading) return;
    const index = rows.findIndex((r) => r.key === `c:${scrollTarget}`);
    if (index < 0) return;
    const timer = setTimeout(() => {
      listRef.current?.scrollToIndex({ index, viewPosition: 0.35, animated: true });
      setScrollTarget(null);
    }, 250);
    return () => clearTimeout(timer);
  }, [rows, scrollTarget, initialLoading]);

  // One-time tip about swiping, shown the first time there is something to swipe
  useEffect(() => {
    AsyncStorage.getItem(HINT_KEY)
      .then((seen) => setShowHint(seen !== "1"))
      .catch(() => {});
  }, []);

  const dismissHint = () => {
    setShowHint(false);
    AsyncStorage.setItem(HINT_KEY, "1").catch(() => {});
  };
  const rootBucket = tree.children[ROOT];

  // ----- @mention suggestions -----
  const activeMention = useMemo(
    () =>
      selection.start === selection.end ? getActiveMention(text, selection.start) : null,
    [text, selection],
  );
  const query = activeMention?.query ?? null;

  // People already in this thread come first (like Instagram)
  const participants = useMemo(() => {
    const seen = new Map();
    for (const node of Object.values(tree.nodes)) {
      const u = node.user;
      if (u?._id && String(u._id) !== myId && !seen.has(u._id)) seen.set(u._id, u);
    }
    return [...seen.values()];
  }, [tree.nodes, myId]);

  useEffect(() => {
    if (!query) {
      setRemoteUsers([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const response = await authFetch(
          `${API_URL}/users/search?q=${encodeURIComponent(query)}`,
        );
        const data = await response.json();
        if (response.ok) setRemoteUsers(data.users);
      } catch (e) {
        console.log("mention search error:", e);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [query]);

  const suggestions = useMemo(() => {
    if (query === null) return [];
    const local = participants.filter((u) => u.username.startsWith(query));
    const ids = new Set(local.map((u) => String(u._id)));
    const remote = query ? remoteUsers.filter((u) => !ids.has(String(u._id))) : [];
    return [...local, ...remote].slice(0, 6);
  }, [query, participants, remoteUsers]);

  const pickMention = (u) => {
    const result = applyMention(text, selection.start, activeMention, u.username);
    setText(result.text);
    setSelection({ start: result.cursor, end: result.cursor });
    setRemoteUsers([]);
    inputRef.current?.focus();
  };

  const onChangeText = (value) => {
    // typing at the end: move our idea of the cursor along right away
    if (selection.start >= text.length) {
      setSelection({ start: value.length, end: value.length });
    }
    setText(value);
  };

  const toggleReplies = (node) => {
    const isOpen = expanded.has(node._id);
    setExpanded((prev) => {
      const next = new Set(prev);
      if (isOpen) next.delete(node._id);
      else next.add(node._id);
      return next;
    });
    const bucket = tree.children[node._id];
    if (!isOpen && (!bucket || bucket.page === 0)) loadPage(node._id, 1);
  };

  const startReply = (node) => {
    if (showHint) dismissHint();
    const username = node.user?.username || "user";
    setReplyTo({ id: node._id, username });
    // Like Instagram: a reply starts by tagging the person you answer (they can remove it).
    // Own comments are not tagged.
    const prefill = String(node.user?._id) === myId ? "" : `@${username} `;
    setText(prefill);
    setSelection({ start: prefill.length, end: prefill.length });
    inputRef.current?.focus();
  };

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const response = await authFetch(`${API_URL}/books/${id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: body, ...(replyTo && { parentId: replyTo.id }) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not post comment");

      const comment = data.comment;
      setTree((t) => insertComment(t, comment, { force: true }));
      setCommentCount(data.commentCount);

      if (comment.parent) {
        // open the thread the reply lives in and load older replies if needed
        setExpanded((prev) => new Set(prev).add(comment.parent));
        const bucket = tree.children[comment.parent];
        if (!bucket || bucket.page === 0) loadPage(comment.parent, 1);
      } else {
        listRef.current?.scrollToOffset({ offset: 0, animated: true });
      }

      setText("");
      setSelection({ start: 0, end: 0 });
      setReplyTo(null);
    } catch (e) {
      Alert.alert("Error", e.message);
    } finally {
      setSending(false);
    }
  };

  const doDelete = async (node) => {
    setDeletingId(node._id);
    try {
      const response = await authFetch(
        `${API_URL}/books/${id}/comments/${node._id}`,
        { method: "DELETE" },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not delete comment");

      setTree((t) => removeComments(t, data.deletedIds));
      setCommentCount(data.commentCount);
      setReplyTo((r) => (r && data.deletedIds.includes(r.id) ? null : r));
    } catch (e) {
      Alert.alert("Error", e.message);
    } finally {
      setDeletingId(null);
    }
  };

  const confirmDelete = (node) => {
    Alert.alert(
      "Delete comment",
      node.replyCount > 0
        ? "This also deletes all replies to it."
        : "Are you sure you want to delete this comment?",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: () => doDelete(node) },
      ],
    );
  };

  const renderRow = ({ item }) => {
    const indent = Math.min(item.depth || 0, MAX_INDENT_LEVEL) * 18;

    if (item.type === "loading") {
      return (
        <View style={[styles.moreRow, { marginLeft: indent + 40 }]}>
          <ActivityIndicator size="small" color={COLORS.primary} />
        </View>
      );
    }

    if (item.type === "more") {
      const nextPage = (tree.children[item.parentId]?.page || 0) + 1;
      return (
        <TouchableOpacity
          style={[styles.moreRow, { marginLeft: indent + 40 }]}
          onPress={() => loadPage(item.parentId, nextPage)}
        >
          <Text style={styles.linkText}>View more replies</Text>
        </TouchableOpacity>
      );
    }

    const node = tree.nodes[item.id];
    if (!node) return null;

    const isOpen = expanded.has(node._id);
    const canDelete =
      !!myId && (String(node.user?._id) === myId || ownerId === myId);

    return (
      <SwipeToReply style={styles.swipeWrap} onReply={() => startReply(node)}>
        <Flash active={highlightId === node._id} color={COLORS.primary} />
        <View style={[styles.commentRow, { marginLeft: indent }]}>
        <Avatar uri={node.user?.profileImage} size={30} />
        <View style={{ flex: 1 }}>
          <View style={styles.nameRow}>
            <Text style={styles.username} numberOfLines={1}>
              {node.user?.username || "Deleted user"}
            </Text>
            <Text style={styles.time}>{timeAgo(node.createdAt)}</Text>
          </View>

          <Text style={styles.commentText}>
            {splitMentions(node.text, node.mentions).map((part, i) =>
              part.mention ? (
                <Text key={i} style={styles.mention}>
                  {part.text}
                </Text>
              ) : (
                part.text
              ),
            )}
          </Text>

          <View style={styles.actionsRow}>
            <TouchableOpacity onPress={() => startReply(node)} hitSlop={8}>
              <Text style={styles.actionText}>Reply</Text>
            </TouchableOpacity>

            {node.replyCount > 0 && (
              <TouchableOpacity onPress={() => toggleReplies(node)} hitSlop={8}>
                <Text style={styles.linkText}>
                  {isOpen
                    ? "Hide replies"
                    : `View ${node.replyCount} ${node.replyCount === 1 ? "reply" : "replies"}`}
                </Text>
              </TouchableOpacity>
            )}

            {canDelete &&
              (deletingId === node._id ? (
                <ActivityIndicator size="small" color={COLORS.primary} />
              ) : (
                <TouchableOpacity onPress={() => confirmDelete(node)} hitSlop={8}>
                  <Ionicons name="trash-outline" size={16} color="#d32f2f" />
                </TouchableOpacity>
              ))}
          </View>
        </View>
        </View>
      </SwipeToReply>
    );
  };

  const showEmpty = !initialLoading && !error && rows.length === 0;

  return (
    <KeyboardAvoidingView
      style={[styles.container, { paddingTop: insets.top + 8 }]}
      behavior="padding"
    >
      <View style={styles.header}>
        <TouchableOpacity style={styles.back} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={COLORS.primary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>
          Comments{commentCount > 0 ? ` (${commentCount})` : ""}
        </Text>
      </View>

      {initialLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : error && rows.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={50} color={COLORS.textSecondary} />
          <Text style={styles.emptyText}>{error}</Text>
          <TouchableOpacity
            style={styles.retry}
            onPress={() => {
              setInitialLoading(true);
              loadPage(ROOT, 1);
            }}
          >
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={rows}
          keyExtractor={(row) => row.key}
          renderItem={renderRow}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          onScrollToIndexFailed={(info) => {
            // row not measured yet: jump near it, then try again
            listRef.current?.scrollToOffset({
              offset: info.averageItemLength * info.index,
              animated: false,
            });
            setTimeout(() => setScrollTarget(focusId), 200);
          }}
          ListHeaderComponent={
            showHint && rows.length > 0 ? (
              <View style={styles.hint}>
                <Ionicons name="arrow-undo" size={16} color={COLORS.primary} />
                <Text style={styles.hintText}>
                  Tip: swipe a comment sideways to reply and tag that person.
                </Text>
                <TouchableOpacity onPress={dismissHint} hitSlop={10}>
                  <Ionicons name="close" size={18} color={COLORS.textSecondary} />
                </TouchableOpacity>
              </View>
            ) : null
          }
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (rootBucket?.hasMore && !rootBucket.loading && rootBucket.page >= 1) {
              loadPage(ROOT, rootBucket.page + 1);
            }
          }}
          ListEmptyComponent={
            showEmpty ? (
              <View style={styles.center}>
                <Ionicons name="chatbubbles-outline" size={50} color={COLORS.textSecondary} />
                <Text style={styles.emptyText}>No comments yet. Start the conversation.</Text>
              </View>
            ) : null
          }
          ListFooterComponent={
            rootBucket?.loading && rootBucket.page >= 1 ? (
              <ActivityIndicator style={{ marginVertical: 16 }} color={COLORS.primary} />
            ) : null
          }
        />
      )}

      <View style={[styles.inputWrap, { paddingBottom: insets.bottom + 8 }]}>
        {suggestions.length > 0 && (
          <View style={styles.suggestBox}>
            {suggestions.map((u) => (
              <TouchableOpacity
                key={u._id}
                style={styles.suggestRow}
                onPress={() => pickMention(u)}
              >
                <Avatar uri={u.profileImage} size={28} />
                <Text style={styles.suggestName}>@{u.username}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        {replyTo && (
          <View style={styles.replyChip}>
            <Text style={styles.replyChipText} numberOfLines={1}>
              Replying to @{replyTo.username}
            </Text>
            <TouchableOpacity
              onPress={() => {
                setReplyTo(null);
                setText("");
                setSelection({ start: 0, end: 0 });
              }}
              hitSlop={8}
            >
              <Ionicons name="close" size={18} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>
        )}
        <View style={styles.inputRow}>
          <TextInput
            ref={inputRef}
            style={styles.input}
            placeholder={replyTo ? "Write a reply..." : "Add a comment... use @ to tag"}
            placeholderTextColor={COLORS.placeholderText}
            value={text}
            onChangeText={onChangeText}
            onSelectionChange={(e) => setSelection(e.nativeEvent.selection)}
            multiline
            maxLength={1000}
          />
          <TouchableOpacity
            style={[styles.sendBtn, (!text.trim() || sending) && { opacity: 0.5 }]}
            onPress={send}
            disabled={!text.trim() || sending}
          >
            {sending ? (
              <ActivityIndicator size="small" color={COLORS.white} />
            ) : (
              <Ionicons name="send" size={18} color={COLORS.white} />
            )}
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const createStyles = (COLORS) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.background },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 16,
      paddingBottom: 10,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.border,
    },
    back: { padding: 2 },
    headerTitle: { fontSize: 18, fontWeight: "700", color: COLORS.textPrimary },
    center: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24 },
    emptyText: {
      marginTop: 12,
      color: COLORS.textSecondary,
      fontSize: 15,
      textAlign: "center",
    },
    retry: {
      marginTop: 16,
      backgroundColor: COLORS.primary,
      paddingHorizontal: 20,
      paddingVertical: 10,
      borderRadius: 10,
    },
    retryText: { color: COLORS.white, fontWeight: "600" },
    list: { padding: 16, paddingBottom: 24, flexGrow: 1 },
    swipeWrap: { marginBottom: 16 },
    commentRow: { flexDirection: "row", gap: 10 },
    hint: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      padding: 10,
      marginBottom: 14,
      borderRadius: 10,
      backgroundColor: COLORS.cardBackground,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    hintText: { flex: 1, color: COLORS.textDark, fontSize: 13, lineHeight: 18 },
    nameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    username: { fontWeight: "700", color: COLORS.textPrimary, fontSize: 14, flexShrink: 1 },
    time: { color: COLORS.textSecondary, fontSize: 12 },
    commentText: { color: COLORS.textDark, fontSize: 14, lineHeight: 20, marginTop: 2 },
    actionsRow: { flexDirection: "row", alignItems: "center", gap: 16, marginTop: 6 },
    actionText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: "600" },
    linkText: { color: COLORS.primary, fontSize: 13, fontWeight: "600" },
    mention: { color: COLORS.primary, fontWeight: "600" },
    suggestBox: {
      marginBottom: 8,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.background,
      overflow: "hidden",
    },
    suggestRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    suggestName: { color: COLORS.textPrimary, fontWeight: "600", fontSize: 14 },
    moreRow: { marginBottom: 16 },
    inputWrap: {
      borderTopWidth: 1,
      borderTopColor: COLORS.border,
      backgroundColor: COLORS.cardBackground,
      paddingHorizontal: 12,
      paddingTop: 8,
    },
    replyChip: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 6,
      paddingHorizontal: 4,
    },
    replyChipText: { color: COLORS.textSecondary, fontSize: 13, flex: 1 },
    inputRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
    input: {
      flex: 1,
      maxHeight: 110,
      minHeight: 42,
      backgroundColor: COLORS.inputBackground,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 20,
      paddingHorizontal: 14,
      paddingVertical: 10,
      color: COLORS.textDark,
      fontSize: 15,
    },
    sendBtn: {
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: COLORS.primary,
      justifyContent: "center",
      alignItems: "center",
    },
  });
