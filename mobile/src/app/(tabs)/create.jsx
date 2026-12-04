import { useState, useMemo, useRef } from "react";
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
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuthStore } from "../../store/authStore";
import { useColors } from "../../store/themeStore";
import { API_URL } from "../../constants/api";

export default function Create() {
  const COLORS = useColors();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);

  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [rating, setRating] = useState(0);
  const [imageUri, setImageUri] = useState(null);
  const [imageBase64, setImageBase64] = useState(null);
  const [mimeType, setMimeType] = useState("image/jpeg");
  const [loading, setLoading] = useState(false);
  const [picking, setPicking] = useState(false);

  const { token } = useAuthStore();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef(null);

  // Galat image chun li to cross se hata do, phir dobara choose karo
  const removeImage = () => {
    setImageUri(null);
    setImageBase64(null);
    setMimeType("image/jpeg");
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
        quality: 0.5, // chhota size, upload fast
        base64: true,
      });

      if (result.canceled) return;

      const asset = result.assets[0];
      setImageUri(asset.uri);
      setImageBase64(asset.base64);
      setMimeType(asset.mimeType || "image/jpeg");
    } catch (error) {
      console.log("pickImage error:", error);
      Alert.alert("Error", "Image is not selected");
    } finally {
      setPicking(false);
    }
  };

  const handleSubmit = async () => {
    if (!title.trim() || !caption.trim() || !imageBase64 || !rating) {
      Alert.alert(
        "Incomplete Form",
        "Please fill in all fields and select a book cover.",
      );
      return;
    }

    try {
      setLoading(true);

      const response = await fetch(`${API_URL}/books`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: title.trim(),
          caption: caption.trim(),
          rating,
          image: `data:${mimeType};base64,${imageBase64}`,
        }),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Book is not shared");

      // form reset
      setTitle("");
      setCaption("");
      setRating(0);
      removeImage();

      Alert.alert("Success", "Book shared successfully!");
      router.replace("/(tabs)");
    } catch (error) {
      console.log("create book error:", error);
      Alert.alert(
        "Error",
        error.message || "Something went wrong while sharing the book",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: COLORS.background }}
      behavior="padding"
    >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.container,
          { paddingTop: insets.top + 16 },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <View style={styles.card}>
          <Text style={styles.heading}>Add Book Recommendation</Text>
          <Text style={styles.sub}>Share your favorite reads with others</Text>

          {/* Title */}
          <Text style={styles.label}>Book Title</Text>
          <View style={styles.inputBox}>
            <Ionicons
              name="book-outline"
              size={20}
              color={COLORS.textSecondary}
              style={styles.inputIcon}
            />
            <TextInput
              style={styles.input}
              placeholder="Enter book title"
              placeholderTextColor={COLORS.placeholderText}
              value={title}
              onChangeText={setTitle}
            />
          </View>

          {/* Rating */}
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

          {/* Image */}
          <Text style={styles.label}>Book Image</Text>
          <View style={styles.imagePicker}>
            <TouchableOpacity
              style={{ flex: 1 }}
              onPress={pickImage}
              activeOpacity={0.8}
            >
              {imageUri ? (
                <Image source={{ uri: imageUri }} style={styles.preview} />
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

            {imageUri ? (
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

          {/* Caption */}
          <Text style={styles.label}>Caption</Text>
          <TextInput
            style={styles.textArea}
            placeholder="Write your review or thoughts about this book..."
            placeholderTextColor={COLORS.placeholderText}
            value={caption}
            onChangeText={setCaption}
            multiline
            onFocus={() =>
              setTimeout(
                () => scrollRef.current?.scrollToEnd({ animated: true }),
                250,
              )
            }
          />

          <TouchableOpacity
            style={[styles.button, loading && { opacity: 0.7 }]}
            onPress={handleSubmit}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color={COLORS.white} />
            ) : (
              <>
                <Ionicons
                  name="cloud-upload-outline"
                  size={20}
                  color={COLORS.white}
                />
                <Text style={styles.buttonText}>Share</Text>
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
    inputBox: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: COLORS.inputBackground,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 12,
      paddingHorizontal: 12,
    },
    inputIcon: { marginRight: 8 },
    input: { flex: 1, height: 48, color: COLORS.textDark },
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
