import { createContext, useContext, useState, type ComponentRef, type Ref } from "react";
import {
  ActivityIndicator,
  Pressable,
  Text as RNText,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { saveLabel } from "@murmur/shared/client";
import { selectHaptic } from "@/lib/haptics";
import { fonts, useTheme, type Theme } from "@/theme";
import { ChevronIcon, SearchIcon } from "./icons";

type Variant = "title" | "heading" | "body" | "bodyStrong" | "small" | "caption";

const variants: Record<Variant, (t: Theme) => TextStyle> = {
  title: (t) => ({ fontFamily: fonts.extrabold, fontSize: 30, letterSpacing: -0.5, color: t.text }),
  heading: (t) => ({ fontFamily: fonts.bold, fontSize: 17, color: t.text }),
  body: (t) => ({ fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: t.text2 }),
  bodyStrong: (t) => ({ fontFamily: fonts.bold, fontSize: 15, color: t.text }),
  small: (t) => ({ fontFamily: fonts.medium, fontSize: 13, color: t.muted }),
  caption: (t) => ({ fontFamily: fonts.semibold, fontSize: 11, color: t.muted }),
};

/** Text in the app font, styled by role so screens don't repeat font settings. */
export function Text({ variant = "body", style, ...rest }: TextProps & { variant?: Variant }) {
  const t = useTheme();
  return <RNText {...rest} style={[variants[variant](t), style]} />;
}

export function Button({
  label,
  onPress,
  busy,
  disabled,
  kind = "primary",
  style,
  icon,
  trail,
  small,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
  /** "danger" is for confirming something that deletes: the danger colour in place of the accent. */
  kind?: "primary" | "secondary" | "danger";
  style?: StyleProp<ViewStyle>;
  /** Shown before the label, e.g. a check. */
  icon?: React.ReactNode;
  /** Shown after the label, e.g. a count. */
  trail?: React.ReactNode;
  /** The compact size for a page header's actions, like the web's show-actions buttons. */
  small?: boolean;
}) {
  const t = useTheme();
  const primary = kind !== "secondary";
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        {
          height: small ? 36 : 52,
          borderRadius: small ? 18 : 26,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: small ? 6 : 8,
          paddingHorizontal: small ? 16 : 24,
          backgroundColor: kind === "danger" ? t.danger : primary ? t.accent : t.surface2,
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={primary ? t.onAccent : t.text} />
      ) : (
        <>
          {icon}
          {/* Without Android's font padding the label centres on the icon beside it. */}
          <RNText style={{ fontFamily: fonts.bold, fontSize: small ? 13 : 16, lineHeight: small ? 17 : 21, includeFontPadding: false, color: kind === "danger" ? t.bg : primary ? t.onAccent : t.text }}>
            {label}
          </RNText>
          {trail}
        </>
      )}
    </Pressable>
  );
}

/** An edit sheet's text box: a filled field that, until you tap in, shows the start of long text. */
export function Input({ style, onFocus, onBlur, ...rest }: TextInputProps) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      placeholderTextColor={t.faint}
      selectionColor={t.accent}
      // Android shows the end of long text; until you tap in, show its start.
      selection={focused ? undefined : { start: 0 }}
      onFocus={(e) => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        onBlur?.(e);
      }}
      {...rest}
      style={[{ minHeight: 48, borderRadius: 14, paddingHorizontal: 14, backgroundColor: t.surface2, color: t.text, fontFamily: fonts.medium, fontSize: 15 }, style]}
    />
  );
}

/** A small accent text button beside a field's label, such as Undo or Reset. */
export function LinkButton({ label, onPress, disabled, danger }: { label: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" hitSlop={8} disabled={disabled} onPress={onPress} style={({ pressed }) => ({ opacity: disabled ? 0.45 : pressed ? 0.6 : 1 })}>
      <RNText style={{ fontFamily: fonts.bold, fontSize: 13, color: danger ? t.danger : t.accent }}>{label}</RNText>
    </Pressable>
  );
}

/**
 * An edit sheet's footer, like the web's: one full-width Save, greyed out until something changes,
 * then saying how many. Dragging the sheet or tapping behind it closes it.
 */
export function EditFoot({ changes, busy, disabled, onSave }: { changes: number; busy: boolean; disabled?: boolean; onSave: () => void }) {
  return <Button label={busy ? "Saving…" : saveLabel(changes)} disabled={!changes || disabled || busy} onPress={onSave} />;
}

/** A round icon button with a 48dp touch target. */
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * A player button's press: it shrinks to 0.88 while held and eases back, about 120ms each way,
 * and nothing more. Still under reduced motion.
 */
export function PressScale({ style, onPressIn, onPressOut, ...rest }: Omit<PressableProps, "style"> & { style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const pressed = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        if (!reduced) scale.set(withTiming(0.88, { duration: 120, easing: Easing.out(Easing.quad) }));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.set(reduced ? 1 : withTiming(1, { duration: 120, easing: Easing.out(Easing.quad) }));
        onPressOut?.(e);
      }}
      style={[style, pressed]}
    />
  );
}

/**
 * Every icon-only button, as the web's IconButton: 44 across, or 36 with `small` in dense rows like
 * an episode's. Never a circle or background behind it, pressed or not: pressing dims it, or with
 * `scale` (the player) presses it in. Pass the icon as a function to get its colour: text, text-2
 * with `tone="dim"`, accent with `tone="accent"`, and accent while a toggle is `on`.
 */
export function IconButton({
  label,
  children,
  style,
  scale,
  small,
  on,
  tone,
  accessibilityState,
  ...rest
}: Omit<PressableProps, "style" | "children"> & {
  label: string;
  children: React.ReactNode | ((color: string) => React.ReactNode);
  style?: StyleProp<ViewStyle>;
  /** A player button: it presses in (PressScale) rather than dimming. */
  scale?: boolean;
  small?: boolean;
  /** A toggle that's on: accent, and read out as selected. */
  on?: boolean;
  tone?: "dim" | "accent";
}) {
  const t = useTheme();
  const color = on || tone === "accent" ? t.accent : tone === "dim" ? t.text2 : t.text;
  const icon = typeof children === "function" ? children(color) : children;
  const size = small ? 36 : 44;
  const box: ViewStyle = { width: size, height: size, alignItems: "center", justifyContent: "center", opacity: rest.disabled ? 0.4 : 1 };
  const state = on === undefined ? accessibilityState : { ...accessibilityState, selected: on };
  if (scale) {
    return (
      <PressScale accessibilityRole="button" accessibilityLabel={label} accessibilityState={state} hitSlop={4} {...rest} style={[box, style]}>
        {icon}
      </PressScale>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={state}
      hitSlop={4}
      {...rest}
      style={({ pressed }) => [box, pressed ? { opacity: 0.6 } : null, style]}
    >
      {icon}
    </Pressable>
  );
}

export type TextInputRef = ComponentRef<typeof TextInput>;

/** True inside a bottom sheet, whose background matches a field's; fields there use a lighter fill. */
export const InSheet = createContext(false);

export function Field({
  label,
  style,
  ref,
  right,
  ...rest
}: TextInputProps & { label: string; ref?: Ref<TextInputRef>; /** A button inside the field's right edge. */ right?: React.ReactNode }) {
  const t = useTheme();
  const inSheet = useContext(InSheet);
  return (
    <View style={{ gap: 6 }}>
      <Caption style={{ letterSpacing: 0.6 }}>{label}</Caption>
      <View>
        <TextInput
          ref={ref}
          placeholderTextColor={t.faint}
          selectionColor={t.accent}
          {...rest}
          style={[
            {
              height: 52,
              borderRadius: 14,
              paddingHorizontal: 16,
              paddingRight: right ? 52 : 16,
              backgroundColor: inSheet ? t.surface2 : t.surface,
              color: t.text,
              fontFamily: fonts.medium,
              fontSize: 16,
            },
            style,
          ]}
        />
        {right ? <View style={{ position: "absolute", right: 4, top: 4, bottom: 4, justifyContent: "center" }}>{right}</View> : null}
      </View>
    </View>
  );
}

/**
 * The solid accent badge for something new or waiting (unplayed on covers, "N new"), like the
 * web's. Counts in a list are a CountPill.
 */
export function NumberBadge({ value, style }: { value: number | string; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    // Sized by its text rather than a fixed height, and without Android's font padding, so the
    // number stays centred at any system text size.
    <View
      style={[
        {
          minWidth: 20,
          minHeight: 20,
          paddingHorizontal: 7,
          // Plus Jakarta's digits sit a touch low in their line box; half a point up centres them.
          paddingTop: 2.5,
          paddingBottom: 3.5,
          // Stays a pill when a larger system text size makes it taller than 20.
          borderRadius: 999,
          backgroundColor: t.accent,
          alignItems: "center",
          justifyContent: "center",
        },
        style,
      ]}
    >
      <RNText
        style={{
          fontFamily: fonts.extrabold,
          fontSize: 11,
          lineHeight: 14,
          includeFontPadding: false,
          fontVariant: ["tabular-nums"],
          color: t.onAccent,
          textAlign: "center",
        }}
      >
        {value}
      </RNText>
    </View>
  );
}

/**
 * A small grey number beside a heading, on its baseline (put it in a row with alignItems
 * "baseline"). Only where the number is worth acting on (new, waiting, to fix), never on a plain
 * list; never inside a chip or next to a page title. `size` defaults to a heading's count.
 */
export function CountPill({ count, size = 13 }: { count: number; size?: number }) {
  const t = useTheme();
  return (
    <RNText style={{ fontFamily: fonts.semibold, fontSize: size, color: t.muted, fontVariant: ["tabular-nums"], includeFontPadding: false }}>
      {count}
    </RNText>
  );
}

/**
 * A pill chip, only for turning things on and off or picking one value inside a sheet. Switching
 * between views of one screen is always TextTabs, never pills. See Text tabs and Chip in
 * docs/DESIGN.md.
 */
export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={() => {
        if (!selected) selectHaptic();
        onPress();
      }}
      style={{
        height: 36,
        paddingHorizontal: 16,
        borderRadius: 18,
        justifyContent: "center",
        backgroundColor: selected ? t.accent : t.chip,
      }}
    >
      <RNText style={{ fontFamily: fonts.semibold, fontSize: 14, color: selected ? t.onAccent : t.text2 }}>{label}</RNText>
    </Pressable>
  );
}

/**
 * A row of chips where one is picked: picking one value inside a sheet (`radio`, read out as a
 * radio group) or turning a thing on and off (`toggle`). Switching between views of one screen
 * (To review / Applied, Home / Authors) is always TextTabs, never pills. See Text tabs and Chip in
 * docs/DESIGN.md. `onPick` runs even for the chip already picked, as a lone Chip's onPress does.
 */
export function Chips<T extends string | number | boolean | null>({
  options,
  value,
  onPick,
  kind = "radio",
  label,
  gap = 6,
  wrap,
  style,
}: {
  options: readonly { id: T; label: string }[];
  value: T;
  onPick: (id: T) => void;
  kind?: "toggle" | "radio";
  /** Read out for the group, e.g. "Ads for this podcast". */
  label?: string;
  gap?: number;
  wrap?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      accessibilityRole={kind === "radio" ? "radiogroup" : undefined}
      accessibilityLabel={label}
      style={[{ flexDirection: "row", gap }, wrap ? { flexWrap: "wrap" } : null, style]}
    >
      {options.map((o) => (
        <Chip key={String(o.id)} label={o.label} selected={o.id === value} onPress={() => onPick(o.id)} />
      ))}
    </View>
  );
}

/**
 * A page's description (a book, movie, TV show or podcast), cut to `lines`. One longer than
 * `longerThan` characters shows More; tapping the text or More opens it, and Less closes it.
 * A short one doesn't respond to taps.
 */
export function Description({ text, lines, longerThan }: { text: string; lines: number; longerThan: number }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const long = text.length > longerThan;
  return (
    <Pressable
      accessibilityRole={long ? "button" : undefined}
      accessibilityState={long ? { expanded: open } : undefined}
      disabled={!long}
      onPress={() => setOpen((o) => !o)}
      style={{ marginTop: 18, gap: 4 }}
    >
      <Text numberOfLines={open ? undefined : lines}>{text}</Text>
      {long ? (
        <Text variant="small" style={{ color: t.accent, fontFamily: fonts.bold }}>
          {open ? "Less" : "More"}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** Small uppercase label: a field's name, "Playlist" over a title, "Playing from…". */
export function Caption({ children, style, numberOfLines }: { children: React.ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  return (
    <Text variant="caption" numberOfLines={numberOfLines} style={[{ fontSize: 12, textTransform: "uppercase", letterSpacing: 0.8 }, style]}>
      {children}
    </Text>
  );
}

/** A search box: a magnifier and the text, on a surface. */
export function SearchBox({ value, onChange, placeholder, autoFocus }: { value: string; onChange: (text: string) => void; placeholder: string; autoFocus?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 48, paddingHorizontal: 14, borderRadius: 14, backgroundColor: t.surface }}>
      <SearchIcon size={20} color={t.muted} />
      <TextInput
        autoFocus={autoFocus}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={t.faint}
        selectionColor={t.accent}
        accessibilityLabel={placeholder}
        style={{ flex: 1, color: t.text, fontFamily: fonts.medium, fontSize: 15 }}
      />
    </View>
  );
}

/** A card that opens a screen: an icon tile, a title over a sub line, an optional badge and a chevron. */
export function CardLink({
  icon,
  title,
  sub,
  label,
  badge,
  onPress,
}: {
  icon: React.ReactNode;
  title: string;
  sub: string;
  label?: string;
  badge?: React.ReactNode;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
        padding: 14,
        borderRadius: 14,
        backgroundColor: t.surface,
        // White on the light page needs an edge to read as a card.
        borderWidth: t.isDark ? 0 : 1,
        borderColor: t.line,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <View style={{ width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: t.surface2 }}>{icon}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="small" numberOfLines={1}>
          {sub}
        </Text>
      </View>
      {badge}
      <ChevronIcon size={20} color={t.faint} />
    </Pressable>
  );
}

/** A round 56pt button beside a page's Play button: Mark finished, Download, Play next. */
/**
 * How tall a page's main actions are: Play and the round buttons beside it, on book, album,
 * playlist, movie and show pages alike (the web's 50).
 */
export const ACTION_HEIGHT = 50;

export function RoundButton({
  label,
  active,
  filled,
  disabled,
  onPress,
  children,
}: {
  label: string;
  active?: boolean;
  /** Solid accent background, for an "on" state. */
  filled?: boolean;
  disabled?: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: ACTION_HEIGHT,
        height: ACTION_HEIGHT,
        borderRadius: ACTION_HEIGHT / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: filled ? t.accent : pressed ? t.surface2 : t.chip,
        opacity: disabled ? 0.4 : pressed && filled ? 0.85 : 1,
      })}
    >
      {children}
    </Pressable>
  );
}

/** A wrapping row of Pills, under a title. */
export function Pills({ labels }: { labels: string[] }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {labels.map((label) => (
        <Pill key={label} label={label} />
      ))}
    </View>
  );
}

/** A small grey label, for an album's year, song count and length. */
export function Pill({ label, icon }: { label: string; /** Drawn before the label, like the Private pill's lock. */ icon?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ height: 24, maxWidth: "100%", paddingHorizontal: 9, borderRadius: 12, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: t.chip }}>
      {icon}
      <RNText numberOfLines={1} style={{ flexShrink: 1, fontFamily: fonts.semibold, fontSize: 12, color: t.text2 }}>
        {label}
      </RNText>
    </View>
  );
}

/** Thin progress bar. */
export function Bar({ pct, height = 3, color }: { pct: number; height?: number; color?: string }) {
  const t = useTheme();
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: t.track, overflow: "hidden" }}>
      <View style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height: "100%", backgroundColor: color ?? t.accent }} />
    </View>
  );
}
