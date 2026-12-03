import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { THEMES, DEFAULT_THEME } from "../constants/colors";

export const useThemeStore = create((set) => ({
  themeName: DEFAULT_THEME,

  loadTheme: async () => {
    try {
      const saved = await AsyncStorage.getItem("theme");
      if (saved && THEMES[saved]) set({ themeName: saved });
    } catch (error) {
      console.log("loadTheme error:", error);
    }
  },

  setTheme: async (name) => {
    if (!THEMES[name]) return;
    set({ themeName: name });
    try {
      await AsyncStorage.setItem("theme", name);
    } catch (error) {
      console.log("setTheme error:", error);
    }
  },
}));

// Har screen mein: const COLORS = useColors();
export const useColors = () => {
  const themeName = useThemeStore((s) => s.themeName);
  return THEMES[themeName] || THEMES[DEFAULT_THEME];
};
