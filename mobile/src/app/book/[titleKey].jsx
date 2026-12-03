import { useMemo } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "../../store/themeStore";

export default function BookDetail() {
  const COLORS = useColors();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);
  const { titleKey } = useLocalSearchParams();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { paddingTop: insets.top + 12 }]}>
      <TouchableOpacity style={styles.back} onPress={() => router.back()}>
        <Ionicons name="arrow-back" size={22} color={COLORS.primary} />
        <Text style={styles.backText}>Back</Text>
      </TouchableOpacity>

      <View style={styles.center}>
        <Text style={styles.title}>{String(titleKey)}</Text>
        <Text style={styles.hint}>
          Saare reviews wali screen agle step (Step 38) mein banegi.
        </Text>
      </View>
    </View>
  );
}

const createStyles = (COLORS) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: COLORS.background,
      paddingHorizontal: 16,
    },
    back: { flexDirection: "row", alignItems: "center", gap: 6 },
    backText: { color: COLORS.primary, fontSize: 16, fontWeight: "600" },
    center: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      padding: 20,
    },
    title: {
      fontSize: 22,
      fontWeight: "700",
      color: COLORS.textPrimary,
      textAlign: "center",
    },
    hint: {
      fontSize: 14,
      color: COLORS.textSecondary,
      marginTop: 10,
      textAlign: "center",
    },
  });
