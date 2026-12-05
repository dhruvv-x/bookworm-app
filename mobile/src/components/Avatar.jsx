import { useMemo } from "react";
import { Image, View, StyleSheet } from "react-native";
import { useColors } from "../store/themeStore";
import { toPng } from "../lib/avatar";

// One avatar for the whole app: circle, placeholder colour while loading, and
// the svg -> png fix for DiceBear. `ring` adds the coloured border.
export default function Avatar({ uri, size = 36, ring = false, style }) {
  const COLORS = useColors();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);

  const image = (
    <Image
      source={{ uri: toPng(uri, Math.min(512, Math.max(64, size * 3))) }}
      style={[
        { width: size, height: size, borderRadius: size / 2 },
        styles.image,
        !ring && style,
      ]}
    />
  );
  if (!ring) return image;

  const outer = size + 8;
  return (
    <View
      style={[
        styles.ring,
        { width: outer, height: outer, borderRadius: outer / 2 },
        style,
      ]}
    >
      {image}
    </View>
  );
}

const createStyles = (COLORS) =>
  StyleSheet.create({
    image: { backgroundColor: COLORS.border },
    ring: {
      borderWidth: 2,
      borderColor: COLORS.primary,
      alignItems: "center",
      justifyContent: "center",
    },
  });
