import { useEffect, useRef } from "react";
import { View, ActivityIndicator, StyleSheet } from "react-native";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import * as Notifications from "expo-notifications";
import { useAuthStore } from "../store/authStore";
import { useThemeStore, useColors } from "../store/themeStore";
import { registerForPushAsync } from "../lib/pushNotifications";
import { connectSocket, disconnectSocket } from "../lib/socket";
import UsernameRulesModal from "../components/UsernameRulesModal";

export default function RootLayout() {
  const router = useRouter();
  const segments = useSegments();
  const { user, checkAuth, isCheckingAuth, refreshUser, markUsernameInfoSeen } =
    useAuthStore();
  const loadTheme = useThemeStore((s) => s.loadTheme);
  const COLORS = useColors();
  const handledNotificationId = useRef(null);

  const isSignedIn = !!user;

  // On app start, load token and theme from storage
  useEffect(() => {
    checkAuth();
    loadTheme();
  }, []);

  // Redirect based on auth state
  useEffect(() => {
    if (isCheckingAuth) return;

    const inAuthGroup = segments[0] === "(auth)";

    if (!isSignedIn && !inAuthGroup) {
      router.replace("/(auth)/login");
    } else if (isSignedIn && inAuthGroup) {
      router.replace("/(tabs)");
    }
  }, [user, segments, isCheckingAuth]);

  // Once signed in: ask for notification permission + save the push token
  useEffect(() => {
    if (isSignedIn) registerForPushAsync();
  }, [isSignedIn]);

  // Pick up username / profile changes made elsewhere
  useEffect(() => {
    if (isSignedIn) refreshUser();
  }, [isSignedIn]);

  // Live updates: open the socket while signed in, close it on logout
  useEffect(() => {
    if (isSignedIn) connectSocket();
    else disconnectSocket();
  }, [isSignedIn]);

  // Tapping a notification (also works when the app was fully closed)
  const lastResponse = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!lastResponse || !isSignedIn) return;

    const id = lastResponse.notification.request.identifier;
    if (handledNotificationId.current === id) return; // don't navigate twice
    handledNotificationId.current = id;

    const data = lastResponse.notification.request.content.data;
    if (data?.type === "comment" && data.reviewId) {
      router.push({
        pathname: "/comments/[reviewId]",
        params: { reviewId: data.reviewId },
      });
    } else if (
      (data?.type === "new_review" || data?.type === "like") &&
      data.titleKey
    ) {
      router.push({
        pathname: "/book/[titleKey]",
        params: { titleKey: data.titleKey },
      });
    }
  }, [lastResponse, isSignedIn]);

  return (
    <SafeAreaProvider>
      <StatusBar style={COLORS.isDark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: COLORS.background },
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="(auth)" />
      </Stack>

      {/* First time in the app: explain how usernames work (shown once per account) */}
      <UsernameRulesModal
        visible={isSignedIn && !isCheckingAuth && user?.usernameInfoSeen !== true}
        username={user?.username}
        onClose={markUsernameInfoSeen}
        onChoose={() => {
          markUsernameInfoSeen();
          router.push("/username");
        }}
      />

      {isCheckingAuth && (
        <View style={[styles.loading, { backgroundColor: COLORS.background }]}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
  },
});
