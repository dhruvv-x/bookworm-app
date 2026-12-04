import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { API_URL } from "../constants/api";
import { authFetch } from "./apiClient";

const PUSH_TOKEN_KEY = "pushToken";

// What to do when a notification arrives while the app is OPEN
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

// Ask permission, get the Expo push token, send it to our backend.
// Safe to call on every login/app start: it never throws.
export const registerForPushAsync = async () => {
  try {
    // Simulators/emulators without Google Play can't receive push
    if (!Device.isDevice) return null;

    // Android 8+: a channel must exist BEFORE the permission prompt (Android 13+)
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Default",
        importance: Notifications.AndroidImportance.MAX,
      });
    }

    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") {
      ({ status } = await Notifications.requestPermissionsAsync());
    }
    if (status !== "granted") return null; // user said no - respect it

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId;
    if (!projectId) {
      console.log("Push: EAS projectId missing in app.json");
      return null;
    }

    const { data: pushToken } = await Notifications.getExpoPushTokenAsync({
      projectId,
    });

    // authFetch refreshes the login silently if the access token has expired
    const response = await authFetch(`${API_URL}/notifications/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: pushToken, platform: Platform.OS }),
    });

    if (response.ok) await AsyncStorage.setItem(PUSH_TOKEN_KEY, pushToken);
    return pushToken;
  } catch (error) {
    console.log("registerForPushAsync error:", error);
    return null;
  }
};

// Used by logout: returns this phone's saved push token and forgets it locally.
// The server removes it from the account as part of POST /auth/logout.
export const takeStoredPushToken = async () => {
  try {
    const pushToken = await AsyncStorage.getItem(PUSH_TOKEN_KEY);
    await AsyncStorage.removeItem(PUSH_TOKEN_KEY);
    return pushToken;
  } catch (error) {
    console.log("takeStoredPushToken error:", error);
    return null;
  }
};
