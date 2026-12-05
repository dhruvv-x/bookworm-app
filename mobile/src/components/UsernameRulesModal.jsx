import { useMemo } from "react";
import { Modal, View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Avatar from "./Avatar";
import { useColors } from "../store/themeStore";

// Shown once, the first time someone opens the app. Short on purpose:
// who you are here, why the username matters, and two ways to make it yours.
export default function UsernameRulesModal({
  visible,
  username,
  avatar,
  onClose,
  onChoose,
  onChangePhoto,
}) {
  const COLORS = useColors();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.avatarWrap}>
            <Avatar uri={avatar} size={76} ring />
          </View>

          <Text style={styles.title}>You’re @{username}</Text>
          <Text style={styles.body}>
            That’s how other readers find you and tag you in comments. You can change it
            later, up to twice every 14 days, so it’s worth a quick look now.
          </Text>
          <Text style={styles.note}>Letters, numbers, dots and underscores.</Text>

          <TouchableOpacity style={styles.primaryBtn} onPress={onClose}>
            <Text style={styles.primaryText}>Looks good</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondaryBtn} onPress={onChoose}>
            <Text style={styles.secondaryText}>Change username</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.photoRow} onPress={onChangePhoto}>
            <Ionicons name="camera-outline" size={18} color={COLORS.textSecondary} />
            <Text style={styles.photoText}>Add a profile photo</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (COLORS) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.5)",
      justifyContent: "center",
      padding: 24,
    },
    card: {
      backgroundColor: COLORS.cardBackground,
      borderRadius: 20,
      paddingHorizontal: 22,
      paddingTop: 26,
      paddingBottom: 14,
      borderWidth: 1,
      borderColor: COLORS.border,
      alignItems: "center",
    },
    avatarWrap: { marginBottom: 14 },
    title: { fontSize: 22, fontWeight: "700", color: COLORS.textPrimary, textAlign: "center" },
    body: {
      marginTop: 10,
      color: COLORS.textDark,
      fontSize: 15,
      lineHeight: 22,
      textAlign: "center",
    },
    note: { marginTop: 8, color: COLORS.textSecondary, fontSize: 13, textAlign: "center" },
    primaryBtn: {
      alignSelf: "stretch",
      marginTop: 22,
      backgroundColor: COLORS.primary,
      borderRadius: 12,
      paddingVertical: 13,
      alignItems: "center",
    },
    primaryText: { color: COLORS.white, fontWeight: "700", fontSize: 16 },
    secondaryBtn: { marginTop: 6, paddingVertical: 10, alignItems: "center" },
    secondaryText: { color: COLORS.primary, fontWeight: "600", fontSize: 15 },
    photoRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingVertical: 8,
      marginTop: 2,
    },
    photoText: { color: COLORS.textSecondary, fontSize: 14, fontWeight: "500" },
  });
