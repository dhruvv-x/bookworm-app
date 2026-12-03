import { useState, useCallback, useRef, useMemo } from "react";
import {
  View,
  Text,
  FlatList,
  Image,
  ActivityIndicator,
  RefreshControl,
  TouchableOpacity,
  StyleSheet,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuthStore } from "../../store/authStore";
import { useColors } from "../../store/themeStore";
import { API_URL } from "../../constants/api";

const LIMIT = 5;

// DiceBear ka svg avatar React Native mein nahi dikhta, png bana do
const getAvatarUrl = (url) =>
  url
    ? url.replace("/svg?", "/png?")
    : "https://api.dicebear.com/7.x/avataaars/png?seed=bookworm";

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

function Stars({ rating }) {
  const COLORS = useColors();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);

  return (
    <View style={styles.stars}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Ionicons
          key={i}
          name={i <= rating ? "star" : "star-outline"}
          size={16}
          color={i <= rating ? "#f4b400" : COLORS.textSecondary}
          style={{ marginRight: 2 }}
        />
      ))}
    </View>
  );
}

function BookCard({ item }) {
  const COLORS = useColors();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Image
          source={{ uri: getAvatarUrl(item.user?.profileImage) }}
          style={styles.avatar}
        />
        <Text style={styles.username}>{item.user?.username}</Text>
      </View>

      <Image
        source={{ uri: item.image }}
        style={styles.bookImage}
        resizeMode="cover"
      />

      <View style={styles.cardBody}>
        <Text style={styles.title}>{item.title}</Text>
        <Stars rating={item.rating} />
        <Text style={styles.caption}>{item.caption}</Text>
        <Text style={styles.date}>Shared on {formatDate(item.createdAt)}</Text>
      </View>
    </View>
  );
}

export default function Home() {
  const COLORS = useColors();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);

  const { token, logout } = useAuthStore();
  const insets = useSafeAreaInsets();

  const [books, setBooks] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true); // pehli baar ki loading
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  const busy = useRef(false); // double request rokne ke liye

  const fetchBooks = useCallback(
    async (pageNum = 1, isRefresh = false) => {
      if (busy.current) return;
      busy.current = true;

      try {
        if (isRefresh) setRefreshing(true);
        else if (pageNum === 1) setLoading(true);
        else setLoadingMore(true);
        setError("");

        const response = await fetch(
          `${API_URL}/books?page=${pageNum}&limit=${LIMIT}`,
          {
            headers: { Authorization: `Bearer ${token}` },
          },
        );
        const data = await response.json();

        if (response.status === 401) {
          logout(); // token kharab/expire, login par bhej do
          return;
        }
        if (!response.ok)
          throw new Error(data.message || "Books load nahi hui");

        setBooks((prev) => {
          if (pageNum === 1) return data.books;
          // duplicate hatao (same _id dobara na aaye)
          const ids = new Set(prev.map((b) => b._id));
          return [...prev, ...data.books.filter((b) => !ids.has(b._id))];
        });
        setPage(data.currentPage);
        setTotalPages(data.totalPages);
      } catch (err) {
        console.log("fetchBooks error:", err);
        setError(err.message || "Network error");
      } finally {
        busy.current = false;
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    },
    [token],
  );

  // Home tab par jab bhi aao, list fresh load ho (naya post turant dikhe)
  useFocusEffect(
    useCallback(() => {
      if (token) fetchBooks(1, true);
    }, [token, fetchBooks]),
  );

  const handleLoadMore = () => {
    if (!busy.current && page < totalPages) {
      fetchBooks(page + 1);
    }
  };

  const handleRefresh = () => fetchBooks(1, true);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.hint}>Books load ho rahi hain...</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <FlatList
        data={books}
        keyExtractor={(item) => item._id}
        renderItem={({ item }) => <BookCard item={item} />}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        onEndReached={handleLoadMore}
        onEndReachedThreshold={0.3}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[COLORS.primary]}
            tintColor={COLORS.primary}
          />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.headerTitle}>BookWorm</Text>
            <Text style={styles.headerSub}>
              Discover great reads from the community
            </Text>
          </View>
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
              {error ? error : "Abhi koi book nahi hai"}
            </Text>
            {error ? (
              <TouchableOpacity
                style={styles.retry}
                onPress={() => fetchBooks(1)}
              >
                <Text style={styles.retryText}>Retry</Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.hint}>
                Create tab se pehli book share karo
              </Text>
            )}
          </View>
        }
      />
    </View>
  );
}

const createStyles = (COLORS) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.background },
    center: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      backgroundColor: COLORS.background,
    },
    list: { padding: 16, paddingBottom: 30 },
    header: { marginBottom: 16, alignItems: "center" },
    headerTitle: { fontSize: 28, fontWeight: "700", color: COLORS.primary },
    headerSub: { fontSize: 14, color: COLORS.textSecondary, marginTop: 4 },
    card: {
      backgroundColor: COLORS.cardBackground,
      borderRadius: 16,
      padding: 16,
      marginBottom: 20,
      borderWidth: 1,
      borderColor: COLORS.border,
      elevation: 2,
      shadowColor: "#000",
      shadowOpacity: 0.08,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
    },
    cardHeader: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: 12,
    },
    avatar: {
      width: 36,
      height: 36,
      borderRadius: 18,
      marginRight: 10,
      backgroundColor: COLORS.border,
    },
    username: { fontSize: 15, fontWeight: "600", color: COLORS.textPrimary },
    bookImage: {
      width: "100%",
      height: 220,
      borderRadius: 12,
      backgroundColor: COLORS.border,
    },
    cardBody: { marginTop: 12 },
    title: {
      fontSize: 18,
      fontWeight: "700",
      color: COLORS.textPrimary,
      marginBottom: 6,
    },
    stars: { flexDirection: "row", marginBottom: 8 },
    caption: {
      fontSize: 14,
      color: COLORS.textDark,
      lineHeight: 20,
      marginBottom: 8,
    },
    date: { fontSize: 12, color: COLORS.textSecondary },
    empty: { alignItems: "center", marginTop: 80 },
    emptyText: {
      fontSize: 16,
      fontWeight: "600",
      color: COLORS.textPrimary,
      marginTop: 12,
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
