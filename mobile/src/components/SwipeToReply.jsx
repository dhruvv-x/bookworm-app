import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Dimensions, PanResponder, StyleSheet, Vibration, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useColors } from "../store/themeStore";

const TRIGGER = 56; // how far to pull before it counts as "reply"
const MAX_PULL = 84;
const DAMPING = 0.8; // the row follows the finger a little slower, so it feels weighty
const EDGE = 24; // swipes that start at the screen edge belong to Android's back gesture

// Swipe a row sideways (either direction) and let go: onReply() fires.
// Like Instagram / WhatsApp. Plain React Native (PanResponder), so it does not
// depend on any gesture library version. Vertical scrolling is untouched: the
// row only takes over when the finger moves clearly more sideways than up/down.
export default function SwipeToReply({ onReply, disabled = false, style, children }) {
  const COLORS = useColors();
  const styles = useMemo(() => createStyles(COLORS), [COLORS]);

  const [x] = useState(() => new Animated.Value(0));
  const armed = useRef(false);
  const replyRef = useRef(onReply);
  const disabledRef = useRef(disabled);

  useEffect(() => {
    replyRef.current = onReply;
    disabledRef.current = disabled;
  }, [onReply, disabled]);

  const responder = useMemo(() => {
    const springBack = () =>
      Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 7, speed: 16 }).start();

    return PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => {
        if (disabledRef.current) return false;
        const width = Dimensions.get("window").width;
        const fromEdge = g.x0 < EDGE || g.x0 > width - EDGE;
        return !fromEdge && Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 2;
      },
      // once we own the gesture, the list must not take it back
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, g) => {
        const pull = Math.sign(g.dx) * Math.min(MAX_PULL, Math.abs(g.dx) * DAMPING);
        x.setValue(pull);

        const past = Math.abs(pull) >= TRIGGER;
        if (past && !armed.current) {
          armed.current = true;
          try {
            Vibration.vibrate(12); // a tiny tick: "that's enough, let go"
          } catch {
            // no vibration on this device: fine
          }
        } else if (!past && armed.current) {
          armed.current = false;
        }
      },
      onPanResponderRelease: () => {
        const fire = armed.current;
        armed.current = false;
        springBack();
        if (fire) replyRef.current?.();
      },
      onPanResponderTerminate: () => {
        armed.current = false;
        springBack();
      },
    });
  }, [x]);

  const iconStyle = (side) => {
    const sign = side === "left" ? 1 : -1;
    return {
      opacity: x.interpolate({
        inputRange: sign === 1 ? [0, TRIGGER * 0.5, TRIGGER] : [-TRIGGER, -TRIGGER * 0.5, 0],
        outputRange: sign === 1 ? [0, 0.4, 1] : [1, 0.4, 0],
        extrapolate: "clamp",
      }),
      transform: [
        {
          scale: x.interpolate({
            inputRange: sign === 1 ? [0, TRIGGER, MAX_PULL] : [-MAX_PULL, -TRIGGER, 0],
            outputRange: sign === 1 ? [0.5, 1, 1.15] : [1.15, 1, 0.5],
            extrapolate: "clamp",
          }),
        },
      ],
    };
  };

  return (
    <View style={style}>
      <Animated.View pointerEvents="none" style={[styles.icon, styles.left, iconStyle("left")]}>
        <Ionicons name="arrow-undo" size={16} color={COLORS.primary} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[styles.icon, styles.right, iconStyle("right")]}>
        <Ionicons name="arrow-undo" size={16} color={COLORS.primary} style={styles.flip} />
      </Animated.View>

      <Animated.View style={{ transform: [{ translateX: x }] }} {...responder.panHandlers}>
        {children}
      </Animated.View>
    </View>
  );
}

const createStyles = (COLORS) =>
  StyleSheet.create({
    icon: {
      position: "absolute",
      top: "50%",
      marginTop: -16,
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: COLORS.cardBackground,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    left: { left: 4 },
    right: { right: 4 },
    flip: { transform: [{ scaleX: -1 }] },
  });
