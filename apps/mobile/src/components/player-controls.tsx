import { useEffect } from "react";
import { View } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";
import { CastButton as NativeCastButton } from "react-native-google-cast";
import { pickCastDevice, useCast, useCastScan } from "@/player/cast";
import { fonts, useTheme } from "@/theme";
import { CastIcon } from "./icons";
import { IconButton, PressScale, Text } from "./ui";

// Pieces of the full players, shared by the audio and video ones.

/** The cast button in a full player's top row: only there when a Chromecast is found, accent while casting. */
export function CastButton({ color }: { color: string }) {
  const t = useTheme();
  useCastScan();
  const { available, device } = useCast();
  if (!available) return null;
  return (
    <IconButton label={device ? `Casting to ${device}` : "Cast"} onPress={pickCastDevice}>
      <CastIcon size={22} connected={!!device} color={device ? t.accent : color} />
      {/* Android opens the device picker by clicking the library's own cast button, so one sits unseen behind ours. */}
      <NativeCastButton pointerEvents="none" style={{ position: "absolute", width: 1, height: 1, opacity: 0 }} />
    </IconButton>
  );
}

/** A progress bar's filled part, `fraction` of its parent. A transform, so each tick moves it without any layout. */
const SEEK_THUMB = 16;

/**
 * A seek bar's thumb, over a Slider whose own thumb is see-through: hidden at rest, it scales in
 * while a finger is on the bar and out on release. `fraction` is where the finger is; it holds
 * its last place while it scales out. Inset like the slider's thumb travel, centred on a bar 16
 * down a 32-tall slider.
 */
export function SeekThumb({ fraction, color }: { fraction: number | null; color: string }) {
  const reduced = useReducedMotion();
  const shown = fraction !== null;
  const scale = useSharedValue(shown ? 1 : 0);
  const at = useSharedValue(fraction ?? 0);
  useEffect(() => {
    if (fraction !== null) at.set(fraction);
  }, [fraction, at]);
  useEffect(() => {
    scale.set(reduced ? (shown ? 1 : 0) : withTiming(shown ? 1 : 0, { duration: 120 }));
  }, [shown, reduced, scale]);
  const style = useAnimatedStyle(() => ({ left: `${at.value * 100}%`, transform: [{ scale: scale.value }] }));
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 5, right: 5, top: 16 - SEEK_THUMB / 2, height: SEEK_THUMB }}>
      <Animated.View
        style={[
          {
            position: "absolute",
            marginLeft: -SEEK_THUMB / 2,
            width: SEEK_THUMB,
            height: SEEK_THUMB,
            borderRadius: SEEK_THUMB / 2,
            backgroundColor: color,
          },
          style,
        ]}
      />
    </View>
  );
}

export function BarFill({ fraction, color }: { fraction: number; color: string }) {
  return <View style={{ position: "absolute", inset: 0, backgroundColor: color, transform: [{ scaleX: fraction }], transformOrigin: "left" }} />;
}

/** A skip button with its seconds drawn inside the arrow. */
export function SkipButton({
  seconds,
  label,
  color,
  onPress,
  children,
}: {
  seconds: number;
  label: string;
  /** The number's colour; the theme's text unless the button sits on a picture. */
  color?: string;
  onPress: () => void;
  children: React.ReactNode;
}) {
  const t = useTheme();
  return (
    <PressScale accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ width: 56, height: 56, alignItems: "center", justifyContent: "center" }}>
      {children}
      <View pointerEvents="none" style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ fontFamily: fonts.bold, fontSize: 12, lineHeight: 13, includeFontPadding: false, color: color ?? t.text }}>{seconds}</Text>
      </View>
    </PressScale>
  );
}

/** Under shuffle or repeat while it's on: a small accent dot, centred below the icon. */
export function OnDot({ on }: { on: boolean }) {
  const t = useTheme();
  if (!on) return null;
  return <View pointerEvents="none" style={{ position: "absolute", bottom: 3, left: "50%", marginLeft: -2, width: 4, height: 4, borderRadius: 2, backgroundColor: t.accent }} />;
}

/**
 * A button in the row along the bottom of a full player (Speed, Sleep, Queue): an icon over a
 * small grey word, with no box, spread evenly across the row (space-around). It presses in like
 * the player's other buttons.
 */
export function Tile({
  label,
  onPress,
  active,
  filled,
  disabled,
  children,
}: {
  label: string;
  onPress: () => void;
  active?: boolean;
  /** Something that stays on over the picture, like subtitles: the tile becomes an accent box. Its icon brings its own colour. */
  filled?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const t = useTheme();
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected: active || filled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minWidth: 64,
        minHeight: 48,
        paddingVertical: 6,
        paddingHorizontal: 4,
        borderRadius: 12,
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        backgroundColor: filled ? t.accent : undefined,
        opacity: disabled ? 0.4 : 1,
      }}
    >
      {children}
      <Text numberOfLines={1} style={{ fontFamily: filled ? fonts.bold : fonts.semibold, fontSize: 11, color: filled ? t.onAccent : active ? t.accent : t.isDark ? t.muted : t.text2 }}>
        {label}
      </Text>
    </PressScale>
  );
}

/**
 * A ring turning around a play button while a video waits for its next piece, drawn over the
 * button so its play or pause icon stays.
 */
export function BufferingRing({ size, color, on }: { size: number; color: string; on: boolean }) {
  const turn = useSharedValue(0);
  useEffect(() => {
    if (on) turn.value = withRepeat(withTiming(360, { duration: 1000, easing: Easing.linear }), -1);
    else {
      cancelAnimation(turn);
      turn.value = 0;
    }
  }, [on, turn]);
  const style = useAnimatedStyle(() => ({ opacity: withTiming(on ? 1 : 0, { duration: 150 }), transform: [{ rotate: `${turn.value}deg` }] }));
  const r = size / 2 - 2;
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", width: size, height: size }, style]}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={3} fill="none" strokeLinecap="round" strokeDasharray={`${r * 1.6} ${r * 10}`} />
      </Svg>
    </Animated.View>
  );
}
