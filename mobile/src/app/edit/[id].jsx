import { useState, useMemo } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Image,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  Keyboard,
  StyleSheet,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuthStore } from "../../store/authStore";
import { useColors } from "../../store/themeStore";
import { API_URL } from "../../constants/api";

export default function EditReview() {
  const COLORS = useColors();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);

  const params = useLocalSearchParams();
  const id = String(params.id);
  const bookTitle = String(params.title || "");

  const [caption, setCaption] = useState(String(params.caption || ""));
  const [rating, setRating] = useState(Number(params.rating) || 0);
  // purani image tab tak dikhegi jab tak user cross na dabaye
  const [oldImage, setOldImage] = useState(String(params.image || ""));
  const [imageUri, setImageUri] = useState(null);
  const [imageBase64, setImageBase64] = useState(null);
  const [mimeType, setMimeType] = useState("image/jpeg");
  const [loading, setLoading] = useState(false);
  const [picking, setPicking] = useState(false);

  const { token, logout } = useAuthStore();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const shownImage = imageUri || oldImage;

  const removeImage = () => {
    setOldImage("");
    setImageUri(null);
    setImageBase64(null);
  };

  // Dobara tap ignore jab tak picker khul raha ho, keyboard pehle band
  const pickImage = async () => {
    if (picking) return;
    Keyboard.dismiss();
    try {
      setPicking(true);
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.5,
        base64: true,
      });

      if (result.canceled) return;

      const asset = result.assets[0];
      setImageUri(asset.uri);
      setImageBase64(asset.base64);
      setMimeType(asset.mimeType || "image/jpeg");
    } catch (error) {
      console.log("pickImage error:", error);
      Alert.alert("Error", "Image choose nahi ho payi");
    } finally {
      setPicking(false);
    }
  };

  const handleSave = async () => {
    if (!caption.trim() || !rating || !shownImage) {
      Alert.alert(
        "Form adhura hai",
        "Caption, rating aur cover image, sab zaroori hain.",
      );
      return;
    }

    try {
      setLoading(true);

      const body = { caption: caption.trim(), rating };
      // Image sirf tab bhejo jab nayi chuni ho
      if (imageBase64) body.image = `data:${mimeType};base64,${imageBase64}`;

      const response = await fetch(`${API_URL}/books/${id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });

      const data = await response.json();
      if (response.status === 401) {
        logout();
        return;
      }
      if (!response.ok) throw new Error(data.message || "Edit nahi hui");

      Alert.alert("Success", "Review update ho gaya!");
      router.back();
    } catch (error) {
      console.log("edit book error:", error);
      Alert.alert("Error", error.message || "Kuch gadbad ho gayi");
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: COLORS.background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingTop: insets.top + 8 },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <TouchableOpacity style={styles.back} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={COLORS.primary} />
          <Text style={styles.backText}>Cancel</Text>
        </TouchableOpacity>

        <View style={styles.card}>
          <Text style={styles.heading}>Edit Review</Text>
          <Text style={styles.sub}>{bookTitle}</Text>

          <Text style={styles.label}>Your Rating</Text>
          <View style={styles.ratingRow}>
            {[1, 2, 3, 4, 5].map((i) => (
              <TouchableOpacity
                key={i}
                onPress={() => setRating(i)}
                style={{ padding: 4 }}
              >
                <Ionicons
                  name={i <= rating ? "star" : "star-outline"}
                  size={32}
                  color={i <= rating ? "#f4b400" : COLORS.textSecondary}
                />
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Book Image</Text>
          <View style={styles.imagePicker}>
            <TouchableOpacity
              style={{ flex: 1 }}
              onPress={pickImage}
              activeOpacity={0.8}
            >
              {shownImage ? (
                <Image source={{ uri: shownImage }} style={styles.preview} />
              ) : (
                <View style={styles.placeholder}>
                  <Ionicons
                    name="image-outline"
                    size={40}
                    color={COLORS.textSecondary}
                  />
                  <Text style={styles.placeholderText}>
                    Tap to select image
                  </Text>
                </View>
              )}
            </TouchableOpacity>

            {shownImage ? (
              <TouchableOpacity
                style={styles.removeBtn}
                onPress={removeImage}
                hitSlop={8}
              >
                <Ionicons name="close" size={18} color="#fff" />
              </TouchableOpacity>
            ) : null}

            {picking && (
              <View style={styles.pickingOverlay}>
                <ActivityIndicator color={COLORS.primary} />
              </View>
            )}
          </View>

          <Text style={styles.label}>Caption</Text>
          <TextInput
            style={styles.textArea}
            placeholder="Write your review or thoughts about this book..."
            placeholderTextColor={COLORS.placeholderText}
            value={caption}
            onChangeText={setCaption}
            multiline
          />

          <TouchableOpacity
            style={[styles.button, loading && { opacity: 0.7 }]}
            onPress={handleSave}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color={COLORS.white} />
            ) : (
              <>
                <Ionicons
                  name="checkmark-circle-outline"
                  size={20}
                  color={COLORS.white}
                />
                <Text style={styles.buttonText}>Save Changes</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const createStyles = (COLORS) =>
  StyleSheet.create({
    container: { padding: 16, paddingBottom: 40 },
    back: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginBottom: 12,
    },
    backText: { color: COLORS.primary, fontSize: 16, fontWeight: "600" },
    card: {
      backgroundColor: COLORS.cardBackground,
      borderRadius: 16,
      padding: 20,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    heading: { fontSize: 22, fontWeight: "700", color: COLORS.textPrimary },
    sub: {
      fontSize: 14,
      color: COLORS.textSecondary,
      marginBottom: 16,
      marginTop: 4,
    },
    label: {
      fontSize: 14,
      fontWeight: "600",
      color: COLORS.textPrimary,
      marginBottom: 8,
      marginTop: 8,
    },
    ratingRow: { flexDirection: "row", marginBottom: 4 },
    imagePicker: {
      width: "100%",
      height: 200,
      borderRadius: 12,
      overflow: "hidden",
      backgroundColor: COLORS.inputBackground,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    preview: { width: "100%", height: "100%" },
    placeholder: { flex: 1, justifyContent: "center", alignItems: "center" },
    placeholderText: { color: COLORS.textSecondary, marginTop: 8 },
    pickingOverlay: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: "rgba(0,0,0,0.25)",
      justifyContent: "center",
      alignItems: "center",
    },
    removeBtn: {
      position: "absolute",
      top: 8,
      right: 8,
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: "rgba(0,0,0,0.65)",
      justifyContent: "center",
      alignItems: "center",
    },
    textArea: {
      backgroundColor: COLORS.inputBackground,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 12,
      padding: 12,
      height: 100,
      textAlignVertical: "top",
      color: COLORS.textDark,
    },
    button: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: COLORS.primary,
      borderRadius: 12,
      height: 50,
      marginTop: 20,
      gap: 8,
    },
    buttonText: { color: COLORS.white, fontSize: 16, fontWeight: "600" },
  });
