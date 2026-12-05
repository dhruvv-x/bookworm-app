import { useState, useMemo } from "react";
import {
  View,
  Text,
  Image,
  Pressable,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  StyleSheet,
} from "react-native";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Avatar from "../components/Avatar";
import { useAuthStore } from "../store/authStore";
import { useColors } from "../store/themeStore";
import { API_URL } from "../constants/api";
import { authFetch } from "../lib/apiClient";
import { getErrorMessage } from "../lib/apiError";
import { AVATAR_STYLES, AVATAR_SEEDS, presetUrl, parsePreset } from "../lib/avatar";

// Bottom sheet opened from the profile (and from the welcome card).
// Browse, preview at the top, then Save. Nothing changes until Save.
export default function AvatarSheet() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const COLORS = useColors();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);

  const current = parsePreset(user?.profileImage);
  const [styleId, setStyleId] = useState(current?.style || AVATAR_STYLES[0].id);
  // null = nothing changed yet
  // { kind: "preset", style, seed } | { kind: "photo", uri, base64, mime } | { kind: "default" }
  const [choice, setChoice] = useState(null);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);

  const isDefault = !!current && current.style === "avataaars" && current.seed === user?.username;

  const previewUri =
    choice?.kind === "photo"
      ? choice.uri
      : choice?.kind === "preset"
        ? presetUrl(choice.style, choice.seed, 256)
        : choice?.kind === "default"
          ? presetUrl("avataaars", user?.username || "bookworm", 256)
          : user?.profileImage;

  const pickPhoto = async () => {
    if (picking) return;
    try {
      setPicking(true);
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true, // lets the person crop the square themselves
        aspect: [1, 1],
        quality: 0.6,
        base64: true,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      setChoice({
        kind: "photo",
        uri: asset.uri,
        base64: asset.base64,
        mime: asset.mimeType || "image/jpeg",
      });
    } catch (e) {
      console.log("pick avatar error:", e);
      Alert.alert("Couldn’t open your photos", "Please check the permission and try again.");
    } finally {
      setPicking(false);
    }
  };

  const save = async () => {
    if (!choice || saving) return;
    setSaving(true);
    try {
      let response;
      if (choice.kind === "default") {
        response = await authFetch(`${API_URL}/users/me/avatar`, { method: "DELETE" });
      } else {
        const body =
          choice.kind === "photo"
            ? { image: `data:${choice.mime};base64,${choice.base64}` }
            : { style: choice.style, seed: choice.seed };
        response = await authFetch(`${API_URL}/users/me/avatar`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      }
      const data = await response.json();
      if (!response.ok) throw new Error(getErrorMessage(data, "Couldn’t update your photo"));

      await updateUser(data.user);
      router.back();
    } catch (e) {
      Alert.alert("Couldn’t save", e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.root}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => router.back()} />

      <View style={[styles.sheet, { paddingBottom: insets.bottom + 14 }]}>
        <View style={styles.handle} />

        <View style={styles.titleRow}>
          <Text style={styles.title}>Profile photo</Text>
          <TouchableOpacity onPress={() => router.back()} hitSlop={10}>
            <Ionicons name="close" size={24} color={COLORS.textSecondary} />
          </TouchableOpacity>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
          <View style={styles.previewWrap}>
            <Avatar uri={previewUri} size={104} ring />
          </View>

          <View style={styles.actions}>
            <TouchableOpacity style={styles.action} onPress={pickPhoto} disabled={picking}>
              {picking ? (
                <ActivityIndicator size="small" color={COLORS.primary} />
              ) : (
                <Ionicons name="image-outline" size={20} color={COLORS.primary} />
              )}
              <Text style={styles.actionText}>Upload a photo</Text>
            </TouchableOpacity>

            {!isDefault && choice?.kind !== "default" && (
              <TouchableOpacity
                style={styles.action}
                onPress={() => setChoice({ kind: "default" })}
              >
                <Ionicons name="refresh-outline" size={20} color={COLORS.textSecondary} />
                <Text style={[styles.actionText, { color: COLORS.textSecondary }]}>
                  Use default
                </Text>
              </TouchableOpacity>
            )}
          </View>

          <Text style={styles.sectionLabel}>Or pick an avatar</Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.styleRow}
          >
            {AVATAR_STYLES.map((st) => {
              const active = st.id === styleId;
              return (
                <TouchableOpacity
                  key={st.id}
                  onPress={() => setStyleId(st.id)}
                  style={[styles.styleChip, active && styles.styleChipActive]}
                >
                  <Text style={[styles.styleText, active && styles.styleTextActive]}>
                    {st.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={styles.grid}>
            {AVATAR_SEEDS.map((seed) => {
              const picked = choice?.kind === "preset" && choice.style === styleId && choice.seed === seed;
              const isCurrent = !choice && current?.style === styleId && current?.seed === seed;
              const selected = picked || isCurrent;
              return (
                <TouchableOpacity
                  key={`${styleId}:${seed}`}
                  style={styles.cell}
                  activeOpacity={0.8}
                  onPress={() => setChoice({ kind: "preset", style: styleId, seed })}
                >
                  <View style={[styles.cellRing, selected && styles.cellRingOn]}>
                    <Image source={{ uri: presetUrl(styleId, seed, 160) }} style={styles.cellImage} />
                  </View>
                  {selected && (
                    <View style={styles.check}>
                      <Ionicons name="checkmark" size={12} color={COLORS.white} />
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>

        <TouchableOpacity
          style={[styles.save, (!choice || saving) && { opacity: 0.45 }]}
          onPress={save}
          disabled={!choice || saving}
        >
          {saving ? (
            <ActivityIndicator color={COLORS.white} />
          ) : (
            <Text style={styles.saveText}>Save</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const createStyles = (COLORS) =>
  StyleSheet.create({
    root: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
    sheet: {
      maxHeight: "88%",
      backgroundColor: COLORS.background,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingHorizontal: 18,
      paddingTop: 8,
    },
    handle: {
      alignSelf: "center",
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: COLORS.border,
      marginBottom: 10,
    },
    titleRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    title: { fontSize: 19, fontWeight: "700", color: COLORS.textPrimary },
    previewWrap: { alignItems: "center", marginVertical: 16 },
    actions: { flexDirection: "row", gap: 10 },
    action: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      paddingVertical: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.cardBackground,
    },
    actionText: { color: COLORS.primary, fontWeight: "600", fontSize: 14 },
    sectionLabel: {
      marginTop: 20,
      marginBottom: 10,
      fontSize: 14,
      fontWeight: "700",
      color: COLORS.textPrimary,
    },
    styleRow: { gap: 8, paddingBottom: 12 },
    styleChip: {
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 18,
      backgroundColor: COLORS.cardBackground,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    styleChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
    styleText: { color: COLORS.textPrimary, fontWeight: "600", fontSize: 13 },
    styleTextActive: { color: COLORS.white },
    grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 },
    cell: { width: "25%", padding: 4, alignItems: "center" },
    cellRing: {
      width: "100%",
      aspectRatio: 1,
      borderRadius: 999,
      padding: 3,
      borderWidth: 2,
      borderColor: "transparent",
    },
    cellRingOn: { borderColor: COLORS.primary },
    cellImage: { flex: 1, borderRadius: 999, backgroundColor: COLORS.border },
    check: {
      position: "absolute",
      right: 8,
      bottom: 8,
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: COLORS.primary,
      borderWidth: 2,
      borderColor: COLORS.background,
      alignItems: "center",
      justifyContent: "center",
    },
    save: {
      marginTop: 12,
      backgroundColor: COLORS.primary,
      borderRadius: 12,
      paddingVertical: 14,
      alignItems: "center",
    },
    saveText: { color: COLORS.white, fontWeight: "700", fontSize: 16 },
  });
