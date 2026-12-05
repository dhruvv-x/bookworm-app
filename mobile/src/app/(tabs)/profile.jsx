import { useState, useCallback, useMemo } from "react";
import {
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert,
  StyleSheet,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Avatar from "../../components/Avatar";
import { useAuthStore } from "../../store/authStore";
import { useThemeStore, useColors } from "../../store/themeStore";
import { THEMES } from "../../constants/colors";
import { API_URL } from "../../constants/api";
import { authFetch } from "../../lib/apiClient";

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
  return (
    <View style={{ flexDirection: "row", marginVertical: 4 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Ionicons
          key={i}
          name={i <= rating ? "star" : "star-outline"}
          size={14}
          color={i <= rating ? "#f4b400" : COLORS.textSecondary}
          style={{ marginRight: 2 }}
        />
      ))}
    </View>
  );
}

export default function Profile() {
  const COLORS = useColors();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);

  const { user, logout } = useAuthStore();
  const { themeName, setTheme } = useThemeStore();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState("");

  const fetchMyBooks = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError("");

      const response = await authFetch(`${API_URL}/books/user`);
      const data = await response.json();

      if (response.status === 401) {
        logout();
        return;
      }
      if (!response.ok) throw new Error(data.message || "Books load nahi hui");

      setBooks(data);
    } catch (err) {
      console.log("fetchMyBooks error:", err);
      setError(err.message || "Network error");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Profile tab par aate hi list fresh load ho
  useFocusEffect(
    useCallback(() => {
      if (user) fetchMyBooks();
    }, [user, fetchMyBooks]),
  );

  const deleteBook = async (id) => {
    try {
      setDeletingId(id);
      const response = await authFetch(`${API_URL}/books/${id}`, {
        method: "DELETE",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Delete Failed");

      setBooks((prev) => prev.filter((b) => b._id !== id));
    } catch (err) {
      console.log("deleteBook error:", err);
      Alert.alert("Error", err.message || "Delete Failed");
    } finally {
      setDeletingId(null);
    }
  };

  const confirmDelete = (id) => {
    Alert.alert("Delete Book", "Are you sure you want to delete this book?", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => deleteBook(id) },
    ]);
  };

  const confirmLogout = () => {
    Alert.alert("Logout", "Are you sure you want to logout?", [
      { text: "Cancel", style: "cancel" },
      { text: "Logout", style: "destructive", onPress: () => logout() },
    ]);
  };

  const openEdit = (item) =>
    router.push({
      pathname: "/edit/[id]",
      params: {
        id: item._id,
        title: item.title,
        caption: item.caption,
        rating: String(item.rating),
        image: item.image,
      },
    });

  const renderBook = ({ item }) => (
    <View style={styles.bookItem}>
      <Image source={{ uri: item.image }} style={styles.bookImage} />
      <View style={styles.bookInfo}>
        <Text style={styles.bookTitle} numberOfLines={1}>
          {item.title}
        </Text>
        <Stars rating={item.rating} />
        <Text style={styles.bookCaption} numberOfLines={2}>
          {item.caption}
        </Text>
        <Text style={styles.bookDate}>
          {formatDate(item.createdAt)}
          {item.editedAt ? " (Edited)" : ""}
        </Text>
      </View>

      <View style={styles.actions}>
        <TouchableOpacity
          style={styles.deleteButton}
          onPress={() => openEdit(item)}
        >
          <Ionicons name="create-outline" size={20} color={COLORS.primary} />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.deleteButton}
          onPress={() => confirmDelete(item._id)}
          disabled={deletingId === item._id}
        >
          {deletingId === item._id ? (
            <ActivityIndicator size="small" color={COLORS.primary} />
          ) : (
            <Ionicons name="trash-outline" size={20} color="#d32f2f" />
          )}
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <FlatList
        data={books}
        keyExtractor={(item) => item._id}
        renderItem={renderBook}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => fetchMyBooks(true)}
            colors={[COLORS.primary]}
            tintColor={COLORS.primary}
          />
        }
        ListHeaderComponent={
          <View>
            {/* User info */}
            <View style={styles.profileCard}>
              <TouchableOpacity
                style={styles.avatarWrap}
                activeOpacity={0.85}
                onPress={() => router.push("/avatar")}
                accessibilityRole="button"
                accessibilityLabel="Change profile photo"
              >
                <Avatar uri={user?.profileImage} size={70} />
                <View style={styles.cameraBadge}>
                  <Ionicons name="camera" size={13} color={COLORS.white} />
                </View>
              </TouchableOpacity>
              <View style={{ flex: 1 }}>
                <TouchableOpacity
                  style={styles.usernameRow}
                  onPress={() => router.push("/username")}
                  hitSlop={8}
                >
                  <Text style={styles.username}>@{user?.username}</Text>
                  <Ionicons name="create-outline" size={18} color={COLORS.primary} />
                </TouchableOpacity>
                <Text style={styles.email}>{user?.email}</Text>
              </View>
            </View>

            {/* Theme picker */}
            <Text style={styles.sectionTitle}>Theme</Text>
            <View style={styles.themeRow}>
              {Object.entries(THEMES).map(([key, theme]) => {
                const selected = key === themeName;
                return (
                  <TouchableOpacity
                    key={key}
                    style={[
                      styles.themeChip,
                      selected && styles.themeChipSelected,
                    ]}
                    onPress={() => setTheme(key)}
                  >
                    <View
                      style={[
                        styles.swatch,
                        { backgroundColor: theme.primary },
                      ]}
                    />
                    <Text style={styles.themeName}>{theme.name}</Text>
                    {selected && (
                      <Ionicons
                        name="checkmark-circle"
                        size={18}
                        color={COLORS.primary}
                      />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Logout */}
            <TouchableOpacity
              style={styles.logoutButton}
              onPress={confirmLogout}
            >
              <Ionicons name="log-out-outline" size={20} color={COLORS.white} />
              <Text style={styles.logoutText}>Logout</Text>
            </TouchableOpacity>

            {/* Section title */}
            <View style={styles.sectionRow}>
              <Text style={styles.sectionTitle}>Your Recommendations</Text>
              <Text style={styles.sectionCount}>{books.length} books</Text>
            </View>

            {loading && (
              <ActivityIndicator
                style={{ marginTop: 30 }}
                size="large"
                color={COLORS.primary}
              />
            )}
          </View>
        }
        ListEmptyComponent={
          loading ? null : (
            <View style={styles.empty}>
              <Ionicons
                name="book-outline"
                size={50}
                color={COLORS.textSecondary}
              />
              <Text style={styles.emptyText}>
                {error ? error : "You haven't shared any books yet."}
              </Text>
              {error ? (
                <TouchableOpacity
                  style={styles.retry}
                  onPress={() => fetchMyBooks()}
                >
                  <Text style={styles.retryText}>Retry</Text>
                </TouchableOpacity>
              ) : (
                <Text style={styles.hint}>
                  Share your favorite books and let others know what you think!
                </Text>
              )}
            </View>
          )
        }
      />
    </View>
  );
}

const createStyles = (COLORS) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.background },
    list: { padding: 16, paddingBottom: 30 },
    profileCard: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: COLORS.cardBackground,
      borderRadius: 16,
      padding: 16,
      borderWidth: 1,
      borderColor: COLORS.border,
      marginBottom: 18,
    },
    avatarWrap: { marginRight: 16 },
    cameraBadge: {
      position: "absolute",
      right: -2,
      bottom: -2,
      width: 26,
      height: 26,
      borderRadius: 13,
      backgroundColor: COLORS.primary,
      borderWidth: 2,
      borderColor: COLORS.cardBackground,
      alignItems: "center",
      justifyContent: "center",
    },
    usernameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    username: { fontSize: 20, fontWeight: "700", color: COLORS.textPrimary },
    email: { fontSize: 14, color: COLORS.textSecondary, marginTop: 2 },
    themeRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
      marginTop: 10,
      marginBottom: 6,
    },
    themeChip: {
      width: "48%",
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: COLORS.cardBackground,
      borderRadius: 12,
      borderWidth: 2,
      borderColor: COLORS.border,
      paddingVertical: 10,
      paddingHorizontal: 12,
      marginBottom: 10,
    },
    themeChipSelected: { borderColor: COLORS.primary },
    swatch: { width: 22, height: 22, borderRadius: 11, marginRight: 8 },
    themeName: { flex: 1, color: COLORS.textPrimary, fontWeight: "600" },
    logoutButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: COLORS.primary,
      borderRadius: 12,
      paddingVertical: 12,
      gap: 8,
      marginTop: 6,
      marginBottom: 20,
    },
    logoutText: { color: COLORS.white, fontSize: 16, fontWeight: "600" },
    sectionRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: 12,
    },
    sectionTitle: {
      fontSize: 18,
      fontWeight: "700",
      color: COLORS.textPrimary,
    },
    sectionCount: { fontSize: 14, color: COLORS.textSecondary },
    bookItem: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: COLORS.cardBackground,
      borderRadius: 12,
      padding: 12,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    bookImage: {
      width: 70,
      height: 100,
      borderRadius: 8,
      marginRight: 12,
      backgroundColor: COLORS.border,
    },
    bookInfo: { flex: 1 },
    bookTitle: { fontSize: 16, fontWeight: "700", color: COLORS.textPrimary },
    bookCaption: { fontSize: 13, color: COLORS.textDark, marginBottom: 4 },
    bookDate: { fontSize: 12, color: COLORS.textSecondary },
    deleteButton: { padding: 8 },
    actions: { alignItems: "center", marginLeft: 4 },
    empty: { alignItems: "center", marginTop: 40 },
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
