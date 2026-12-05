import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  Image,
  ActivityIndicator,
  RefreshControl,
  TouchableOpacity,
  StyleSheet,
} from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuthStore } from "../../store/authStore";
import { useColors } from "../../store/themeStore";
import { API_URL } from "../../constants/api";
import { authFetch } from "../../lib/apiClient";
import { onSocket } from "../../lib/socket";
import { useNotificationStore } from "../../store/notificationStore";

const LIMIT = 5;

function Stars({ rating }) {
  const COLORS = useColors();
  return (
    <View style={{ flexDirection: "row" }}>
      {[1, 2, 3, 4, 5].map((i) => {
        const name =
          rating >= i
            ? "star"
            : rating >= i - 0.5
              ? "star-half"
              : "star-outline";
        return (
          <Ionicons
            key={i}
            name={name}
            size={16}
            color={name === "star-outline" ? COLORS.textSecondary : "#f4b400"}
            style={{ marginRight: 2 }}
          />
        );
      })}
    </View>
  );
}

function BookGroupCard({ item, onPress }) {
  const COLORS = useColors();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);

  return (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.85}
      onPress={onPress}
    >
      <Image
        source={{ uri: item.image }}
        style={styles.bookImage}
        resizeMode="cover"
      />

      <View style={styles.cardBody}>
        <Text style={styles.title} numberOfLines={2}>
          {item.title}
        </Text>

        <View style={styles.ratingRow}>
          <Stars rating={item.avgRating} />
          <Text style={styles.ratingText}>{item.avgRating.toFixed(1)}</Text>
        </View>

        <View style={styles.metaRow}>
          <Ionicons
            name="chatbubble-ellipses-outline"
            size={15}
            color={COLORS.textSecondary}
          />
          <Text style={styles.metaText}>
            {item.reviewCount} {item.reviewCount === 1 ? "review" : "reviews"}
          </Text>
          {item.reviewedByMe && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>You reviewed</Text>
            </View>
          )}
        </View>
      </View>

      <Ionicons name="chevron-forward" size={20} color={COLORS.textSecondary} />
    </TouchableOpacity>
  );
}

export default function Home() {
  const COLORS = useColors();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);

  const { user, logout } = useAuthStore();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const [books, setBooks] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  const [searchText, setSearchText] = useState("");
  const [query, setQuery] = useState(""); // debounce ke baad wali value

  const reqId = useRef(0); // purani request ka jawab ignore karne ke liye
  const loadingMoreRef = useRef(false);
  const listRef = useRef(null);
  const atTop = useRef(true); // is the list scrolled to the top?
  const fetchBooksRef = useRef(null);
  const liveTimer = useRef(null);
  const [hasNew, setHasNew] = useState(false); // "new activity" pill
  const unreadCount = useNotificationStore((s) => s.unreadCount);

  // Typing rukne ke 400ms baad hi search chalao
  useEffect(() => {
    const t = setTimeout(() => setQuery(searchText.trim()), 400);
    return () => clearTimeout(t);
  }, [searchText]);

  const fetchBooks = useCallback(
    async (pageNum = 1, isRefresh = false) => {
      const myId = ++reqId.current;

      try {
        if (pageNum === 1) {
          if (isRefresh) setRefreshing(true);
          else setLoading(true);
        } else {
          loadingMoreRef.current = true;
          setLoadingMore(true);
        }
        setError("");

        let url = `${API_URL}/books/grouped?page=${pageNum}&limit=${LIMIT}`;
        if (query) url += `&search=${encodeURIComponent(query)}`;

        const response = await authFetch(url);
        const data = await response.json();

        if (myId !== reqId.current) return; // naya search aa chuka hai, ye jawab purana hai

        if (response.status === 401) {
          logout(); // token expire, login par bhej do
          return;
        }
        if (!response.ok)
          throw new Error(
            data.message || "Books aren't loading. Network error",
          );

        setBooks((prev) => {
          if (pageNum === 1) return data.books;
          const keys = new Set(prev.map((b) => b.titleKey));
          return [...prev, ...data.books.filter((b) => !keys.has(b.titleKey))];
        });
        setPage(data.currentPage);
        setTotalPages(data.totalPages);
        if (pageNum === 1) setHasNew(false);
      } catch (err) {
        if (myId !== reqId.current) return;
        console.log("fetchBooks error:", err);
        setError(err.message || "Network error");
      } finally {
        if (myId === reqId.current) {
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
          loadingMoreRef.current = false;
        }
      }
    },
    [query],
  );

  // Home par aate hi aur search badalte hi list fresh load ho
  useFocusEffect(
    useCallback(() => {
      if (user) fetchBooks(1);
    }, [user, fetchBooks]),
  );

  useEffect(() => {
    fetchBooksRef.current = fetchBooks;
  }, [fetchBooks]);

  // Live feed: when someone else posts / edits / deletes a review.
  // At the top of the list we refresh quietly; further down we only show a pill,
  // because swapping the list under the user's thumb is worse than waiting.
  useEffect(() => {
    if (!user) return;
    const myId = String(user.id);

    const onActivity = () => {
      if (atTop.current) {
        clearTimeout(liveTimer.current); // bursts of events = one refresh
        liveTimer.current = setTimeout(() => fetchBooksRef.current?.(1), 800);
      } else {
        setHasNew(true);
      }
    };

    const offChanged = onSocket("feed:changed", (e) => {
      if (e?.userId === myId) return; // my own action: focus refresh covers it
      onActivity();
    });
    const offResync = onSocket("resync", onActivity); // missed events while offline

    return () => {
      offChanged();
      offResync();
      clearTimeout(liveTimer.current);
    };
  }, [user]);

  const showNewActivity = () => {
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
    fetchBooks(1);
    setHasNew(false);
  };

  const handleLoadMore = () => {
    if (books.length === 0 || loading || refreshing || loadingMoreRef.current)
      return;
    if (page >= totalPages) return;
    fetchBooks(page + 1);
  };

  const openBook = (item) =>
    router.push(`/book/${encodeURIComponent(item.titleKey)}`);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Fixed header + search */}
      <View style={styles.header}>
        <View style={styles.topRow}>
          <View style={styles.topSide} />
          <Text style={styles.headerTitle}>BookWorm</Text>
          <View style={[styles.topSide, styles.topSideRight]}>
            <TouchableOpacity
              onPress={() => router.push("/notifications")}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={
                unreadCount > 0
                  ? `Notifications, ${unreadCount} new`
                  : "Notifications"
              }
            >
              <Ionicons
                name={unreadCount > 0 ? "notifications" : "notifications-outline"}
                size={26}
                color={COLORS.textPrimary}
              />
              {unreadCount > 0 && (
                <View style={styles.bellBadge}>
                  <Text style={styles.bellBadgeText}>
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>
        <Text style={styles.headerSub}>
          Discover great reads from the community
        </Text>

        <View style={styles.searchBox}>
          <Ionicons
            name="search-outline"
            size={20}
            color={COLORS.textSecondary}
          />
          <TextInput
            style={styles.searchInput}
            placeholder="Search books by title"
            placeholderTextColor={COLORS.placeholderText}
            value={searchText}
            onChangeText={setSearchText}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
          />
          {loading && books.length > 0 ? (
            <ActivityIndicator size="small" color={COLORS.primary} />
          ) : searchText.length > 0 ? (
            <TouchableOpacity onPress={() => setSearchText("")} hitSlop={10}>
              <Ionicons
                name="close-circle"
                size={20}
                color={COLORS.textSecondary}
              />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {loading && books.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.hint}>Books are loading...</Text>
        </View>
      ) : (
        <FlatList
          ref={listRef}
          onScroll={(e) => {
            atTop.current = e.nativeEvent.contentOffset.y < 80;
          }}
          scrollEventThrottle={100}
          data={books}
          keyExtractor={(item) => item.titleKey}
          renderItem={({ item }) => (
            <BookGroupCard item={item} onPress={() => openBook(item)} />
          )}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.3}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchBooks(1, true)}
              colors={[COLORS.primary]}
              tintColor={COLORS.primary}
            />
          }
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator
                style={{ marginVertical: 20 }}
                color={COLORS.primary}
              />
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons
                name="book-outline"
                size={50}
                color={COLORS.textSecondary}
              />
              <Text style={styles.emptyText}>
                {error
                  ? error
                  : query
                    ? `"${query}" - no book found`
                    : "Abhi koi book nahi hai"}
              </Text>
              {error ? (
                <TouchableOpacity
                  style={styles.retry}
                  onPress={() => fetchBooks(1)}
                >
                  <Text style={styles.retryText}>Retry</Text>
                </TouchableOpacity>
              ) : !query ? (
                <Text style={styles.hint}>
                  share your favorite reads with the community!
                </Text>
              ) : null}
            </View>
          }
        />
      )}

      {hasNew && (
        <TouchableOpacity
          style={styles.newPill}
          activeOpacity={0.85}
          onPress={showNewActivity}
        >
          <Ionicons name="arrow-up" size={16} color={COLORS.white} />
          <Text style={styles.newPillText}>New activity - tap to refresh</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const createStyles = (COLORS) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.background },
    newPill: {
      position: "absolute",
      bottom: 20,
      alignSelf: "center",
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      backgroundColor: COLORS.primary,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 20,
      elevation: 4,
    },
    newPillText: { color: COLORS.white, fontWeight: "600", fontSize: 14 },
    center: { flex: 1, justifyContent: "center", alignItems: "center" },
    header: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
    topRow: { flexDirection: "row", alignItems: "center" },
    topSide: { width: 44 },
    topSideRight: { alignItems: "flex-end" },
    headerTitle: {
      flex: 1,
      fontSize: 28,
      fontWeight: "700",
      color: COLORS.primary,
      textAlign: "center",
    },
    bellBadge: {
      position: "absolute",
      top: -5,
      right: -7,
      minWidth: 20,
      height: 20,
      paddingHorizontal: 4,
      borderRadius: 10,
      backgroundColor: "#e53935",
      borderWidth: 2,
      borderColor: COLORS.background,
      alignItems: "center",
      justifyContent: "center",
    },
    bellBadgeText: { color: "#fff", fontSize: 10, fontWeight: "800" },
    headerSub: {
      fontSize: 14,
      color: COLORS.textSecondary,
      marginTop: 4,
      textAlign: "center",
      marginBottom: 12,
    },
    searchBox: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: COLORS.inputBackground,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      gap: 8,
    },
    searchInput: { flex: 1, height: 46, color: COLORS.textDark },
    list: { padding: 16, paddingBottom: 30 },
    card: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: COLORS.cardBackground,
      borderRadius: 16,
      padding: 12,
      marginBottom: 14,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    bookImage: {
      width: 80,
      height: 110,
      borderRadius: 10,
      backgroundColor: COLORS.border,
    },
    cardBody: { flex: 1, marginHorizontal: 12 },
    title: {
      fontSize: 17,
      fontWeight: "700",
      color: COLORS.textPrimary,
      marginBottom: 6,
    },
    ratingRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginBottom: 6,
    },
    ratingText: { fontSize: 14, fontWeight: "600", color: COLORS.textPrimary },
    metaRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      flexWrap: "wrap",
    },
    metaText: { fontSize: 13, color: COLORS.textSecondary },
    badge: {
      backgroundColor: COLORS.primary,
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 2,
      marginLeft: 4,
    },
    badgeText: { color: COLORS.white, fontSize: 11, fontWeight: "600" },
    empty: { alignItems: "center", marginTop: 80, paddingHorizontal: 20 },
    emptyText: {
      fontSize: 16,
      fontWeight: "600",
      color: COLORS.textPrimary,
      marginTop: 12,
      textAlign: "center",
    },
    hint: { fontSize: 13, color: COLORS.textSecondary, marginTop: 6 },
    retry: {
      marginTop: 14,
      backgroundColor: COLORS.primary,
      paddingHorizontal: 24,
      paddingVertical: 10,
      borderRadius: 10,
    },
    retryText: { color: COLORS.white, fontWeight: "600" },
  });
