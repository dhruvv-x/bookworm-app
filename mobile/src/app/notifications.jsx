import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  View,
  Text,
  SectionList,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
} from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Avatar from "../components/Avatar";
import { useAuthStore } from "../store/authStore";
import { useColors } from "../store/themeStore";
import { useNotificationStore } from "../store/notificationStore";
import { API_URL } from "../constants/api";
import { authFetch } from "../lib/apiClient";
import { onSocket } from "../lib/socket";
import {
  describeNotification,
  targetOf,
  sectionOf,
  timeAgo,
  SECTION_ORDER,
} from "../lib/notificationText";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "likes", label: "Likes" },
  { id: "comments", label: "Comments" },
  { id: "mentions", label: "Mentions" },
];

const EMPTY = {
  all: ["No notifications yet", "Likes, comments and tags will show up here."],
  likes: ["No likes yet", "When someone likes your review, you’ll see it here."],
  comments: ["No comments yet", "Comments and replies on your reviews appear here."],
  mentions: ["No tags yet", "When someone tags you with @, it lands here."],
};

// small round badge on the corner of the avatar: what kind of activity is this?
const BADGES = {
  like: { icon: "heart", bg: "#e53935" },
  comment: { icon: "chatbubble", bg: "#1e88e5" },
  reply: { icon: "arrow-undo", bg: "#1e88e5" },
  mention: { icon: "at", bg: "#8e44ad" },
  new_review: { icon: "book", bg: "#f4b400" },
};

function Row({ item, isNew, onPress, COLORS, styles }) {
  const { names, message } = describeNotification(item);
  const badge = BADGES[item.type] || BADGES.comment;
  const showPreview = !!item.text && ["comment", "reply", "mention"].includes(item.type);

  return (
    <TouchableOpacity
      activeOpacity={0.7}
      onPress={onPress}
      style={[styles.row, isNew && styles.rowNew]}
    >
      <View>
        <Avatar uri={item.actors[0]?.profileImage} size={46} />
        <View style={[styles.typeBadge, { backgroundColor: badge.bg }]}>
          <Ionicons name={badge.icon} size={11} color="#fff" />
        </View>
      </View>

      <View style={styles.rowBody}>
        <Text style={styles.rowText} numberOfLines={3}>
          <Text style={styles.names}>{names}</Text>
          {message}
          <Text style={styles.time}>{`  ${timeAgo(item.createdAt)}`}</Text>
        </Text>
        {showPreview && (
          <Text style={styles.preview} numberOfLines={2}>
            {item.text}
          </Text>
        )}
      </View>

      {item.image ? (
        <Image source={{ uri: item.image }} style={styles.cover} />
      ) : (
        <Ionicons name="chevron-forward" size={18} color={COLORS.textSecondary} />
      )}
    </TouchableOpacity>
  );
}

export default function Notifications() {
  const COLORS = useColors();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);
  const setUnread = useNotificationStore((s) => s.setUnread);

  const [filter, setFilter] = useState("all");
  const [items, setItems] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  // Rows that were unread when we first saw them. They stay highlighted under
  // "New" for this visit, even though the server marks them read right away.
  const [newIds, setNewIds] = useState(() => new Set());

  const reqId = useRef(0);
  const loadingMoreRef = useRef(false);
  const liveTimer = useRef(null);

  // Everything on screen counts as seen
  const markSeen = useCallback(
    async (rows, currentFilter) => {
      const unread = rows.filter((n) => !n.read).map((n) => n._id);
      if (unread.length === 0) return;
      try {
        const response =
          currentFilter === "all"
            ? await authFetch(`${API_URL}/notifications/read-all`, { method: "POST" })
            : await authFetch(`${API_URL}/notifications/read`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ids: unread.slice(0, 50) }),
              });
        const data = await response.json();
        if (response.ok) setUnread(data.unreadCount);
      } catch (e) {
        console.log("markSeen error:", e);
      }
    },
    [setUnread],
  );

  const load = useCallback(
    async ({ more = false, refresh = false, silent = false } = {}) => {
      const mine = ++reqId.current;
      try {
        if (more) {
          loadingMoreRef.current = true;
          setLoadingMore(true);
        } else if (refresh) setRefreshing(true);
        else if (!silent) setLoading(true);
        setError("");

        const params = new URLSearchParams({ filter, limit: "20" });
        if (more && cursor) params.set("before", String(cursor));

        const response = await authFetch(`${API_URL}/notifications?${params}`);
        const data = await response.json();
        if (mine !== reqId.current) return; // a newer request replaced this one
        if (!response.ok) throw new Error(data.message || "Could not load notifications");

        const rows = data.notifications;
        setNewIds((prev) => {
          const next = new Set(prev);
          rows.forEach((n) => !n.read && next.add(n._id));
          return next;
        });
        setItems((prev) => {
          if (!more) return rows;
          const have = new Set(prev.map((n) => n._id));
          return [...prev, ...rows.filter((n) => !have.has(n._id))];
        });
        setCursor(data.nextCursor);
        setHasMore(data.hasMore);
        setUnread(data.unreadCount);
        markSeen(rows, filter);
      } catch (e) {
        if (mine !== reqId.current) return;
        console.log("notifications load error:", e);
        setError(e.message || "Network error");
      } finally {
        if (mine === reqId.current) {
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
          loadingMoreRef.current = false;
        }
      }
    },
    [filter, cursor, markSeen, setUnread],
  );

  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  // First load, and again whenever the tab changes
  useEffect(() => {
    setItems([]);
    setCursor(null);
    setHasMore(false);
    loadRef.current({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  // Back from a comment or book: pick up anything new quietly
  // (the very first focus is already covered by the load above)
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      if (user) loadRef.current({ silent: true });
    }, [user]),
  );

  // Live: a new notification arrives while the screen is open
  useEffect(() => {
    const refreshSoon = () => {
      clearTimeout(liveTimer.current);
      liveTimer.current = setTimeout(() => loadRef.current({ silent: true }), 600);
    };
    const offNew = onSocket("notification:new", refreshSoon);
    const offResync = onSocket("resync", refreshSoon);
    return () => {
      offNew();
      offResync();
      clearTimeout(liveTimer.current);
    };
  }, []);

  const sections = useMemo(() => {
    const now = Date.now();
    const buckets = {};
    for (const n of items) {
      const name = sectionOf(n, newIds.has(n._id), now);
      (buckets[name] ||= []).push(n);
    }
    return SECTION_ORDER.filter((name) => buckets[name]).map((name) => ({
      title: name,
      data: buckets[name],
    }));
  }, [items, newIds]);

  const open = (n) => router.push(targetOf(n));

  const handleLoadMore = () => {
    if (!hasMore || loading || refreshing || loadingMoreRef.current) return;
    load({ more: true });
  };

  const [emptyTitle, emptyHint] = EMPTY[filter];

  return (
    <View style={[styles.container, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={{ padding: 2 }} hitSlop={8}>
          <Ionicons name="arrow-back" size={22} color={COLORS.primary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notifications</Text>
      </View>

      <View style={styles.chips}>
        {FILTERS.map((f) => {
          const active = f.id === filter;
          return (
            <TouchableOpacity
              key={f.id}
              onPress={() => setFilter(f.id)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{f.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading && items.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(n) => n._id}
          stickySectionHeadersEnabled={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }]}
          renderSectionHeader={({ section }) => (
            <Text style={styles.sectionTitle}>{section.title}</Text>
          )}
          renderItem={({ item }) => (
            <Row
              item={item}
              isNew={newIds.has(item._id)}
              onPress={() => open(item)}
              COLORS={COLORS}
              styles={styles}
            />
          )}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => load({ refresh: true })}
              colors={[COLORS.primary]}
              tintColor={COLORS.primary}
            />
          }
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator style={{ marginVertical: 18 }} color={COLORS.primary} />
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons
                name={error ? "alert-circle-outline" : "notifications-outline"}
                size={52}
                color={COLORS.textSecondary}
              />
              <Text style={styles.emptyTitle}>{error || emptyTitle}</Text>
              {error ? (
                <TouchableOpacity style={styles.retry} onPress={() => load({})}>
                  <Text style={styles.retryText}>Try again</Text>
                </TouchableOpacity>
              ) : (
                <Text style={styles.emptyHint}>{emptyHint}</Text>
              )}
            </View>
          }
        />
      )}
    </View>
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
    },
    headerTitle: { fontSize: 20, fontWeight: "700", color: COLORS.textPrimary },
    chips: { flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
    chip: {
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 18,
      backgroundColor: COLORS.cardBackground,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
    chipText: { color: COLORS.textPrimary, fontWeight: "600", fontSize: 13 },
    chipTextActive: { color: COLORS.white },
    center: { flex: 1, justifyContent: "center", alignItems: "center" },
    list: { flexGrow: 1 },
    sectionTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: COLORS.textPrimary,
      paddingHorizontal: 16,
      paddingTop: 16,
      paddingBottom: 6,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 11,
    },
    rowNew: { backgroundColor: COLORS.primary + "18" },
    typeBadge: {
      position: "absolute",
      right: -3,
      bottom: -3,
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: 2,
      borderColor: COLORS.background,
      alignItems: "center",
      justifyContent: "center",
    },
    rowBody: { flex: 1 },
    rowText: { color: COLORS.textDark, fontSize: 14, lineHeight: 20 },
    names: { fontWeight: "700", color: COLORS.textPrimary },
    time: { color: COLORS.textSecondary, fontSize: 13 },
    preview: {
      marginTop: 4,
      color: COLORS.textSecondary,
      fontSize: 13,
      lineHeight: 18,
    },
    cover: {
      width: 44,
      height: 58,
      borderRadius: 6,
      backgroundColor: COLORS.border,
    },
    empty: { alignItems: "center", paddingTop: 90, paddingHorizontal: 32 },
    emptyTitle: {
      marginTop: 14,
      fontSize: 17,
      fontWeight: "700",
      color: COLORS.textPrimary,
      textAlign: "center",
    },
    emptyHint: {
      marginTop: 6,
      fontSize: 14,
      color: COLORS.textSecondary,
      textAlign: "center",
      lineHeight: 20,
    },
    retry: {
      marginTop: 16,
      backgroundColor: COLORS.primary,
      paddingHorizontal: 22,
      paddingVertical: 10,
      borderRadius: 10,
    },
    retryText: { color: COLORS.white, fontWeight: "600" },
  });
