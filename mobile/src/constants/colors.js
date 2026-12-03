export const THEMES = {
  forest: {
    name: "Forest",
    isDark: false,
    primary: "#4CAF50",
    textPrimary: "#2e5a2e",
    textSecondary: "#688f68",
    textDark: "#1b361b",
    placeholderText: "#767676",
    background: "#e8f5e9",
    cardBackground: "#f1f8f2",
    inputBackground: "#f4faf4",
    border: "#c8e6c9",
    white: "#ffffff",
  },
  ocean: {
    name: "Ocean",
    isDark: false,
    primary: "#1e88e5",
    textPrimary: "#0d3b66",
    textSecondary: "#5f87a8",
    textDark: "#0a2540",
    placeholderText: "#767676",
    background: "#e3f2fd",
    cardBackground: "#f1f8fe",
    inputBackground: "#f4faff",
    border: "#bbdefb",
    white: "#ffffff",
  },
  sunset: {
    name: "Sunset",
    isDark: false,
    primary: "#f57c00",
    textPrimary: "#7a3e00",
    textSecondary: "#a8743f",
    textDark: "#4a2500",
    placeholderText: "#767676",
    background: "#fff3e0",
    cardBackground: "#fff8ee",
    inputBackground: "#fffaf2",
    border: "#ffe0b2",
    white: "#ffffff",
  },
  midnight: {
    name: "Midnight",
    isDark: true,
    primary: "#5c7cfa",
    textPrimary: "#e6e9ee",
    textSecondary: "#98a2b3",
    textDark: "#f2f4f7",
    placeholderText: "#8a94a6",
    background: "#121417",
    cardBackground: "#1c1f24",
    inputBackground: "#262a31",
    border: "#343a43",
    white: "#ffffff",
  },
};

export const DEFAULT_THEME = "forest";

// Purane imports (import COLORS from ...) ke liye default Forest rakha hai
const COLORS = THEMES[DEFAULT_THEME];
export default COLORS;
