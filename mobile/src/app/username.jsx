import { useState, useEffect, useMemo, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuthStore } from "../store/authStore";
import { useColors } from "../store/themeStore";
import { API_URL } from "../constants/api";
import { authFetch } from "../lib/apiClient";
import { cleanTyping, usernameProblem } from "../lib/username";

const formatDate = (iso) =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export default function ChangeUsername() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const COLORS = useColors();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);

  const [value, setValue] = useState(user?.username || "");
  const [info, setInfo] = useState(null); // { limit, windowDays, changesLeft, nextChangeAt }
  const [check, setCheck] = useState({ state: "idle", message: "" }); // idle | checking | ok | bad
  const [saving, setSaving] = useState(false);
  const requestId = useRef(0);

  // How many changes are left?
  useEffect(() => {
    (async () => {
      try {
        const response = await authFetch(`${API_URL}/users/me`);
        const data = await response.json();
        if (response.ok) setInfo(data.usernameChange);
      } catch (e) {
        console.log("load username info error:", e);
      }
    })();
  }, []);

  // Live availability check (waits until typing pauses)
  useEffect(() => {
    if (!value || value === user?.username) {
      setCheck({ state: "idle", message: "" });
      return;
    }
    const problem = usernameProblem(value);
    if (problem) {
      setCheck({ state: "bad", message: problem });
      return;
    }

    setCheck({ state: "checking", message: "" });
    const mine = ++requestId.current;
    const timer = setTimeout(async () => {
      try {
        const response = await authFetch(
          `${API_URL}/users/username-available?username=${encodeURIComponent(value)}`,
        );
        const data = await response.json();
        if (mine !== requestId.current) return; // an older answer, ignore
        if (!response.ok) throw new Error(data.message || "Could not check");
        setCheck({ state: data.available ? "ok" : "bad", message: data.message });
      } catch (e) {
        if (mine === requestId.current) setCheck({ state: "bad", message: e.message });
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [value, user?.username]);

  const blocked = info && info.changesLeft === 0;
  const canSave = check.state === "ok" && !saving && !blocked;

  const doSave = async () => {
    setSaving(true);
    try {
      const response = await authFetch(`${API_URL}/users/me/username`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: value }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (data.nextChangeAt) setInfo((i) => i && { ...i, changesLeft: 0, nextChangeAt: data.nextChangeAt });
        throw new Error(data.message || "Could not change username");
      }
      await updateUser(data.user);
      Alert.alert("All set", `You’re now @${data.user.username}.`, [
        { text: "OK", onPress: () => router.back() },
      ]);
    } catch (e) {
      Alert.alert("Error", e.message);
    } finally {
      setSaving(false);
    }
  };

  const confirmSave = () => {
    const left = info ? info.changesLeft - 1 : null;
    const remaining =
      left === null
        ? "This will use one of your username changes."
        : left === 0
          ? "This is your last change for the next 14 days."
          : `You’ll still have ${left} change left for the next 14 days.`;
    Alert.alert(
      `Switch to @${value}?`,
      `@${user?.username} will be free for someone else to take. ${remaining}`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Confirm", onPress: doSave },
      ],
    );
  };

  const statusColor =
    check.state === "ok" ? COLORS.primary : check.state === "bad" ? "#d32f2f" : COLORS.textSecondary;

  return (
    <KeyboardAvoidingView
      style={[styles.container, { paddingTop: insets.top + 8 }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={{ padding: 2 }}>
          <Ionicons name="arrow-back" size={22} color={COLORS.primary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Username</Text>
      </View>

      <View style={styles.body}>
        <Text style={styles.label}>Username</Text>
        <View style={styles.inputRow}>
          <Text style={styles.at}>@</Text>
          <TextInput
            style={styles.input}
            value={value}
            onChangeText={(v) => setValue(cleanTyping(v))}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={30}
            editable={!blocked}
            placeholder="username"
            placeholderTextColor={COLORS.placeholderText}
          />
          {check.state === "checking" && <ActivityIndicator size="small" color={COLORS.primary} />}
          {check.state === "ok" && <Ionicons name="checkmark-circle" size={20} color={COLORS.primary} />}
          {check.state === "bad" && <Ionicons name="close-circle" size={20} color="#d32f2f" />}
        </View>
        {!!check.message && <Text style={[styles.status, { color: statusColor }]}>{check.message}</Text>}

        <View style={styles.infoBox}>
          <Ionicons name="information-circle-outline" size={20} color={COLORS.primary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.infoText}>
              People tag you as @{user?.username}. If you change it, tags on your older
              comments update on their own, but anyone who wants to mention you will need
              the new name.
            </Text>
            {info && (
              <Text style={[styles.infoText, styles.infoStrong]}>
                {blocked
                  ? `You’ve used all ${info.limit} changes. You can edit it again on ${formatDate(info.nextChangeAt)}.`
                  : info.changesLeft === info.limit
                    ? `You can change it ${info.limit} times every ${info.windowDays} days.`
                    : `You have ${info.changesLeft} change left for now.`}
              </Text>
            )}
          </View>
        </View>

        <TouchableOpacity
          style={[styles.button, !canSave && { opacity: 0.5 }]}
          onPress={confirmSave}
          disabled={!canSave}
        >
          {saving ? <ActivityIndicator color={COLORS.white} /> : <Text style={styles.buttonText}>Save</Text>}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const createStyles = (COLORS) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.background },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 16,
      paddingBottom: 10,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.border,
    },
    headerTitle: { fontSize: 18, fontWeight: "700", color: COLORS.textPrimary },
    body: { padding: 20 },
    label: { fontSize: 14, fontWeight: "600", color: COLORS.textPrimary, marginBottom: 8 },
    inputRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      backgroundColor: COLORS.inputBackground,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 12,
      paddingHorizontal: 12,
    },
    at: { fontSize: 16, color: COLORS.textSecondary, fontWeight: "600" },
    input: { flex: 1, height: 46, color: COLORS.textDark, fontSize: 16 },
    status: { marginTop: 6, fontSize: 13 },
    infoBox: {
      flexDirection: "row",
      gap: 10,
      marginTop: 20,
      padding: 14,
      borderRadius: 12,
      backgroundColor: COLORS.cardBackground,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    infoText: { color: COLORS.textDark, fontSize: 13, lineHeight: 19 },
    infoStrong: { marginTop: 6, fontWeight: "700", color: COLORS.textPrimary },
    button: {
      marginTop: 24,
      backgroundColor: COLORS.primary,
      borderRadius: 12,
      paddingVertical: 14,
      alignItems: "center",
    },
    buttonText: { color: COLORS.white, fontWeight: "700", fontSize: 16 },
  });
