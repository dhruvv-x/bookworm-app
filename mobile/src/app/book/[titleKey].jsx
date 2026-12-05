import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  View,
  Text,
  FlatList,
  Image,
  ActivityIndicator,
  RefreshControl,
  TouchableOpacity,
  Alert,
  StyleSheet,
} from "react-native";
import { useLocalSearchParams, useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Avatar from "../../components/Avatar";
import { useAuthStore } from "../../store/authStore";
import { useColors } from "../../store/themeStore";
import { API_URL } from "../../constants/api";
import { authFetch } from "../../lib/apiClient";
import { joinBook, leaveBook, onSocket } from "../../lib/socket";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const formatDate = (iso) => {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

function Stars({ rating, size = 16 }) {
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
            size={size}
            color={name === "star-outline" ? COLORS.textSecondary : "#f4b400"}
            style={{ marginRight: 2 }}
          />
        );
      })}
    </View>
  );
}

const round1 = (n) => Math.round(n * 10) / 10;

// Rebuild the summary numbers from the review list, so live events
// (new / edited / deleted review) keep count and average correct.
const rebuild = (prev, reviews, myId) => {
  const oldest = reviews[reviews.length - 1]; // list is newest-first
  return {
    ...prev,
    reviews,
    reviewCount: reviews.length,
    avgRating: reviews.length
      ? round1(reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length)
      : 0,
    reviewedByMe: reviews.some(
      (r) => r.user && String(r.user._id) === myId,
    ),
    // Same rule as the server: the group cover/title come from the oldest review
    ...(oldest ? { title: oldest.title, image: oldest.image } : {}),
  };
};

export default function BookDetail() {
  const COLORS = useColors();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);

  // reviewId is set when opened from a notification (someone liked that review)
  const { titleKey, reviewId } = useLocalSearchParams();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, logout } = useAuthStore();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const [highlightId, setHighlightId] = useState(null);
  const listRef = useRef(null);
  const scrolledFor = useRef(null);

  const fetchDetail = useCallback(
    async (isRefresh = false) => {
      try {
        if (isRefresh) setRefreshing(true);
        else setLoading(true);
        setError("");

        const response = await authFetch(
          `${API_URL}/books/group/${encodeURIComponent(String(titleKey))}`,
        );
        const json = await response.json();

        if (response.status === 401) {
          logout();
          return;
        }
        if (!response.ok) throw new Error(json.message || "Book load nahi hui");

        setData(json);
      } catch (err) {
        console.log("fetchDetail error:", err);
        setError(err.message || "Network error");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [titleKey],
  );

  // Edit se wapas aate hi list fresh load ho
  useFocusEffect(
    useCallback(() => {
      if (user) fetchDetail();
    }, [fetchDetail, user]),
  );

  // Live reviews: sit in this book's room while the screen is focused
  useFocusEffect(
    useCallback(() => {
      const key = String(titleKey);
      joinBook(key);
      return () => leaveBook(key);
    }, [titleKey]),
  );

  useEffect(() => {
    if (!user) return;
    const myId = String(user.id);

    // Every handler is safe to run twice (my own action also comes back as an event)
    const offNew = onSocket("review:new", (review) =>
      setData((prev) => {
        if (!prev || prev.reviews.some((r) => r._id === review._id)) return prev;
        return rebuild(prev, [review, ...prev.reviews], myId);
      }),
    );
    const offUpdated = onSocket("review:updated", (review) =>
      setData((prev) =>
        prev
          ? rebuild(
              prev,
              prev.reviews.map((r) =>
                r._id === review._id
                  ? { ...review, likedByMe: r.likedByMe }
                  : r,
              ),
              myId,
            )
          : prev,
      ),
    );
    const offDeleted = onSocket("review:deleted", ({ id }) =>
      setData((prev) => {
        if (!prev) return prev;
        const reviews = prev.reviews.filter((r) => r._id !== id);
        if (reviews.length === prev.reviews.length) return prev;
        return rebuild(prev, reviews, myId);
      }),
    );
    // Like / comment counters changed (never touches my own likedByMe)
    const offCounts = onSocket("review:counts", (e) =>
      setData((prev) =>
        prev
          ? {
              ...prev,
              reviews: prev.reviews.map((r) =>
                r._id === e.reviewId
                  ? { ...r, likeCount: e.likeCount, commentCount: e.commentCount }
                  : r,
              ),
            }
          : prev,
      ),
    );
    const offResync = onSocket("resync", () => fetchDetail(true)); // missed events

    return () => {
      offNew();
      offUpdated();
      offDeleted();
      offCounts();
      offResync();
    };
  }, [user, fetchDetail]);

  // Opened from a notification: scroll to that review and outline it for a moment
  useEffect(() => {
    const wanted = reviewId ? String(reviewId) : null;
    if (!wanted || !data || scrolledFor.current === wanted) return;
    const index = data.reviews.findIndex((r) => r._id === wanted);
    if (index < 0) return;

    scrolledFor.current = wanted;
    setHighlightId(wanted);
    setTimeout(() => {
      listRef.current?.scrollToIndex({ index, viewPosition: 0.2, animated: true });
    }, 350);
    setTimeout(() => setHighlightId(null), 4500);
  }, [data, reviewId]);

  // The last review of this book was deleted by someone else: nothing left to show
  useEffect(() => {
    if (data && data.reviews.length === 0 && router.canGoBack()) router.back();
  }, [data]);

  const openEdit = (item) =>
    router.push({
      pathname: "/edit/[id]",
      params: {
        id: item._id,
        title: data.title,
        caption: item.caption,
        rating: String(item.rating),
        image: item.image,
      },
    });

  const deleteReview = async (id) => {
    try {
      setDeletingId(id);
      const response = await authFetch(`${API_URL}/books/${id}`, {
        method: "DELETE",
      });
      const json = await response.json();
      if (response.status === 401) {
        logout();
        return;
      }
      if (!response.ok) throw new Error(json.message || "Delete Failed");

      // Last review thi to book hi gayab, wapas Home par
      if ((data?.reviews?.length || 0) <= 1) {
        router.back();
        return;
      }
      fetchDetail();
    } catch (err) {
      console.log("deleteReview error:", err);
      Alert.alert("Error", err.message || "Delete nahi ho payi");
    } finally {
      setDeletingId(null);
    }
  };

  const confirmDelete = (id) => {
    Alert.alert(
      "Delete Review",
      "Are you sure you want to delete this review?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => deleteReview(id),
        },
      ],
    );
  };

  const likingRef = useRef(new Set()); // reviews with a like request in flight

  // Optimistic: the heart changes at once, the server answer corrects it.
  // PUT/DELETE are safe to repeat, so a retry can never double-count.
  const toggleLike = async (item) => {
    if (likingRef.current.has(item._id)) return; // ignore taps while in flight
    likingRef.current.add(item._id);

    const willLike = !item.likedByMe;
    const patchReview = (changes) =>
      setData((prev) =>
        prev
          ? {
              ...prev,
              reviews: prev.reviews.map((r) =>
                r._id === item._id ? { ...r, ...changes } : r,
              ),
            }
          : prev,
      );

    patchReview({
      likedByMe: willLike,
      likeCount: Math.max(0, (item.likeCount || 0) + (willLike ? 1 : -1)),
    });

    try {
      const response = await authFetch(`${API_URL}/books/${item._id}/like`, {
        method: willLike ? "PUT" : "DELETE",
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || "Could not update like");
      patchReview({ likedByMe: body.liked, likeCount: body.likeCount });
    } catch (error) {
      // roll back to what it was before the tap
      patchReview({
        likedByMe: item.likedByMe,
        likeCount: item.likeCount || 0,
      });
      Alert.alert("Error", error.message);
    } finally {
      likingRef.current.delete(item._id);
    }
  };

  const openComments = (reviewId) =>
    router.push({
      pathname: "/comments/[reviewId]",
      params: { reviewId },
    });

  const renderReview = ({ item }) => {
    const isMine =
      user && item.user && String(item.user._id) === String(user.id);
    return (
      <View
        style={[
          styles.reviewCard,
          highlightId === item._id && styles.reviewHighlight,
        ]}
      >
        <View style={styles.reviewHeader}>
          <Avatar uri={item.user?.profileImage} size={40} />
          <View style={{ flex: 1 }}>
            <View style={styles.nameRow}>
              <Text style={styles.username} numberOfLines={1}>
                {item.user?.username || "Deleted user"}
              </Text>
              {isMine && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>You</Text>
                </View>
              )}
            </View>
            <Text style={styles.date}>
              {formatDate(item.createdAt)}
              {item.editedAt ? ` (Edited ${formatDate(item.editedAt)})` : ""}
            </Text>
          </View>
          <Stars rating={item.rating} size={14} />
          {isMine && (
            <>
              <TouchableOpacity
                style={styles.editBtn}
                onPress={() => openEdit(item)}
                hitSlop={8}
              >
                <Ionicons
                  name="create-outline"
                  size={20}
                  color={COLORS.primary}
                />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.editBtn}
                onPress={() => confirmDelete(item._id)}
                disabled={deletingId === item._id}
                hitSlop={8}
              >
                {deletingId === item._id ? (
                  <ActivityIndicator size="small" color={COLORS.primary} />
                ) : (
                  <Ionicons name="trash-outline" size={20} color="#d32f2f" />
                )}
              </TouchableOpacity>
            </>
          )}
        </View>
        <Text style={styles.caption}>{item.caption}</Text>
        <View style={styles.engageRow}>
          <TouchableOpacity
            style={styles.engageBtn}
            onPress={() => toggleLike(item)}
            hitSlop={8}
          >
            <Ionicons
              name={item.likedByMe ? "heart" : "heart-outline"}
              size={22}
              color={item.likedByMe ? "#e53935" : COLORS.textSecondary}
            />
            <Text style={styles.engageText}>{item.likeCount || 0}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.engageBtn}
            onPress={() => openComments(item._id)}
            hitSlop={8}
          >
            <Ionicons
              name="chatbubble-outline"
              size={20}
              color={COLORS.textSecondary}
            />
            <Text style={styles.engageText}>{item.commentCount || 0}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const header = data ? (
    <View style={styles.headerCard}>
      <Image
        source={{ uri: data.image }}
        style={styles.cover}
        resizeMode="cover"
      />
      <Text style={styles.title}>{data.title}</Text>

      <View style={styles.avgRow}>
        <Stars rating={data.avgRating} size={20} />
        <Text style={styles.avgText}>{data.avgRating.toFixed(1)}</Text>
      </View>

      <View style={styles.avgRow}>
        <Text style={styles.count}>
          {data.reviewCount} {data.reviewCount === 1 ? "review" : "reviews"}
        </Text>
        {data.reviewedByMe && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>You reviewed</Text>
          </View>
        )}
      </View>

      <Text style={styles.sectionTitle}>All Reviews</Text>
    </View>
  ) : null;

  return (
    <View style={[styles.container, { paddingTop: insets.top + 8 }]}>
      <TouchableOpacity style={styles.back} onPress={() => router.back()}>
        <Ionicons name="arrow-back" size={22} color={COLORS.primary} />
        <Text style={styles.backText}>Back</Text>
      </TouchableOpacity>

      {loading && !data ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : error && !data ? (
        <View style={styles.center}>
          <Ionicons
            name="alert-circle-outline"
            size={50}
            color={COLORS.textSecondary}
          />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retry} onPress={() => fetchDetail()}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          ref={listRef}
          onScrollToIndexFailed={(info) =>
            listRef.current?.scrollToOffset({
              offset: info.averageItemLength * info.index,
              animated: true,
            })
          }
          data={data?.reviews || []}
          keyExtractor={(item) => item._id}
          renderItem={renderReview}
          ListHeaderComponent={header}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchDetail(true)}
              colors={[COLORS.primary]}
              tintColor={COLORS.primary}
            />
          }
        />
      )}
    </View>
  );
}

const createStyles = (COLORS) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.background },
    back: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 16,
      paddingBottom: 8,
    },
    backText: { color: COLORS.primary, fontSize: 16, fontWeight: "600" },
    center: { flex: 1, justifyContent: "center", alignItems: "center" },
    list: { padding: 16, paddingBottom: 40 },
    headerCard: { alignItems: "center", marginBottom: 8 },
    cover: {
      width: "100%",
      height: 220,
      borderRadius: 16,
      backgroundColor: COLORS.border,
    },
    title: {
      fontSize: 24,
      fontWeight: "700",
      color: COLORS.textPrimary,
      textAlign: "center",
      marginTop: 14,
      marginBottom: 8,
    },
    avgRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginBottom: 6,
    },
    avgText: { fontSize: 18, fontWeight: "700", color: COLORS.textPrimary },
    count: { fontSize: 14, color: COLORS.textSecondary },
    sectionTitle: {
      alignSelf: "flex-start",
      fontSize: 18,
      fontWeight: "700",
      color: COLORS.textPrimary,
      marginTop: 18,
      marginBottom: 4,
    },
    reviewCard: {
      backgroundColor: COLORS.cardBackground,
      borderRadius: 14,
      padding: 14,
      marginTop: 10,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    reviewHighlight: { borderColor: COLORS.primary, borderWidth: 2 },
    reviewHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
    nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    username: {
      fontSize: 15,
      fontWeight: "700",
      color: COLORS.textPrimary,
      flexShrink: 1,
    },
    date: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
    editBtn: { padding: 4 },
    caption: {
      fontSize: 14,
      color: COLORS.textDark,
      marginTop: 10,
      lineHeight: 20,
    },
    engageRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 20,
      marginTop: 12,
    },
    engageBtn: { flexDirection: "row", alignItems: "center", gap: 6 },
    engageText: {
      color: COLORS.textSecondary,
      fontSize: 14,
      fontWeight: "600",
    },
    badge: {
      backgroundColor: COLORS.primary,
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    badgeText: { color: COLORS.white, fontSize: 11, fontWeight: "600" },
    errorText: {
      fontSize: 16,
      fontWeight: "600",
      color: COLORS.textPrimary,
      marginTop: 12,
      textAlign: "center",
      paddingHorizontal: 20,
    },
    retry: {
      marginTop: 14,
      backgroundColor: COLORS.primary,
      paddingHorizontal: 24,
      paddingVertical: 10,
      borderRadius: 10,
    },
    retryText: { color: COLORS.white, fontWeight: "600" },
  });
