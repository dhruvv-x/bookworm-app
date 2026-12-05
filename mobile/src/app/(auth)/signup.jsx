import { useState, useMemo } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuthStore } from "../../store/authStore";
import { useColors } from "../../store/themeStore";
import { cleanTyping, usernameProblem } from "../../lib/username";

export default function Signup() {
  const COLORS = useColors();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const { register, isLoading } = useAuthStore();
  const router = useRouter();

  const handleSignup = async () => {
    if (!username.trim() || !email.trim() || !password) {
      Alert.alert("Error", "Please fill all fields");
      return;
    }

    const problem = usernameProblem(username);
    if (problem) {
      Alert.alert("Username", problem);
      return;
    }

    const result = await register(username, email.trim(), password);
    if (!result.success) {
      Alert.alert("Error", result.error);
      return;
    }
    router.replace("/(tabs)");
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: COLORS.background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.card}>
          <Text style={styles.title}>BookWorm 🐛</Text>
          <Text style={styles.subtitle}>Share your favorite reads</Text>

          <Text style={styles.label}>Username</Text>
          <View style={styles.inputContainer}>
            <Ionicons name="person-outline" size={20} color={COLORS.primary} />
            <TextInput
              style={styles.input}
              placeholder="Choose a username"
              placeholderTextColor={COLORS.placeholderText}
              value={username}
              onChangeText={(v) => setUsername(cleanTyping(v))}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={30}
            />
          </View>
          <Text style={styles.hint}>
            Letters, numbers, . and _ . Unique, and you can change it only 2 times every 14 days.
          </Text>

          <Text style={styles.label}>Email</Text>
          <View style={styles.inputContainer}>
            <Ionicons name="mail-outline" size={20} color={COLORS.primary} />
            <TextInput
              style={styles.input}
              placeholder="Enter your email"
              placeholderTextColor={COLORS.placeholderText}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
            />
          </View>

          <Text style={styles.label}>Password</Text>
          <View style={styles.inputContainer}>
            <Ionicons
              name="lock-closed-outline"
              size={20}
              color={COLORS.primary}
            />
            <TextInput
              style={styles.input}
              placeholder="Minimum 6 characters"
              placeholderTextColor={COLORS.placeholderText}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
            />
            <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
              <Ionicons
                name={showPassword ? "eye-outline" : "eye-off-outline"}
                size={20}
                color={COLORS.primary}
              />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.button}
            onPress={handleSignup}
            disabled={isLoading}
          >
            {isLoading ? (
              <ActivityIndicator color={COLORS.white} />
            ) : (
              <Text style={styles.buttonText}>Sign Up</Text>
            )}
          </TouchableOpacity>

          <View style={styles.footer}>
            <Text style={styles.footerText}>Already have an account? </Text>
            <TouchableOpacity onPress={() => router.back()}>
              <Text style={styles.link}>Login</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const createStyles = (COLORS) =>
  StyleSheet.create({
    container: {
      flexGrow: 1,
      justifyContent: "center",
      padding: 20,
      backgroundColor: COLORS.background,
    },
    card: {
      backgroundColor: COLORS.cardBackground,
      borderRadius: 16,
      padding: 24,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    title: {
      fontSize: 32,
      fontWeight: "700",
      color: COLORS.primary,
      textAlign: "center",
    },
    subtitle: {
      fontSize: 16,
      color: COLORS.textSecondary,
      textAlign: "center",
      marginBottom: 24,
    },
    hint: { color: COLORS.textSecondary, fontSize: 12, marginTop: -8, marginBottom: 14 },
    label: {
      fontSize: 14,
      fontWeight: "500",
      color: COLORS.textPrimary,
      marginBottom: 8,
    },
    inputContainer: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: COLORS.inputBackground,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: COLORS.border,
      paddingHorizontal: 12,
      marginBottom: 16,
    },
    input: {
      flex: 1,
      height: 48,
      paddingHorizontal: 8,
      color: COLORS.textDark,
    },
    button: {
      backgroundColor: COLORS.primary,
      borderRadius: 12,
      height: 50,
      justifyContent: "center",
      alignItems: "center",
      marginTop: 8,
    },
    buttonText: { color: COLORS.white, fontSize: 16, fontWeight: "600" },
    footer: { flexDirection: "row", justifyContent: "center", marginTop: 20 },
    footerText: { color: COLORS.textSecondary },
    link: { color: COLORS.primary, fontWeight: "600" },
  });