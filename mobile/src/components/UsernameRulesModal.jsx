import { useMemo } from "react";
import { Modal, View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useColors } from "../store/themeStore";

const RULES = [
  { icon: "at-outline", text: "Your username is how people find and tag you, like @yourname." },
  { icon: "shield-checkmark-outline", text: "It is unique. Nobody else can have the same one." },
  { icon: "text-outline", text: "3 to 30 characters: letters, numbers, periods and underscores." },
  {
    icon: "time-outline",
    text: "You can change it only 2 times every 14 days, so choose carefully.",
  },
];

// Shown once, the first time someone opens the app.
export default function UsernameRulesModal({ visible, username, onClose, onChoose }) {
  const COLORS = useColors();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>Your username</Text>
          {!!username && <Text style={styles.current}>You are @{username}</Text>}

          {RULES.map((rule) => (
            <View key={rule.icon} style={styles.ruleRow}>
              <Ionicons name={rule.icon} size={20} color={COLORS.primary} />
              <Text style={styles.ruleText}>{rule.text}</Text>
            </View>
          ))}

          <TouchableOpacity style={styles.primaryBtn} onPress={onClose}>
            <Text style={styles.primaryText}>Got it</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondaryBtn} onPress={onChoose}>
            <Text style={styles.secondaryText}>Choose a different username</Text>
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
      borderRadius: 18,
      padding: 22,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    title: { fontSize: 22, fontWeight: "700", color: COLORS.textPrimary },
    current: { color: COLORS.textSecondary, marginTop: 4, marginBottom: 14, fontSize: 15 },
    ruleRow: { flexDirection: "row", gap: 12, alignItems: "flex-start", marginTop: 12 },
    ruleText: { flex: 1, color: COLORS.textDark, fontSize: 14, lineHeight: 20 },
    primaryBtn: {
      marginTop: 22,
      backgroundColor: COLORS.primary,
      borderRadius: 12,
      paddingVertical: 13,
      alignItems: "center",
    },
    primaryText: { color: COLORS.white, fontWeight: "700", fontSize: 16 },
    secondaryBtn: { marginTop: 10, paddingVertical: 8, alignItems: "center" },
    secondaryText: { color: COLORS.primary, fontWeight: "600", fontSize: 14 },
  });
