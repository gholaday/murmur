import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle } from "react-native-svg";
import { type Download, downloadingText } from "@/lib/downloads";
import { fonts, useTheme } from "@/theme";
import { Cover, imageSource, useRetryOnFail } from "./cover";
import { DownloadIcon, PauseIcon, PlayIcon } from "./icons";
import { Bone } from "./skeleton";
import { IconButton, Text } from "./ui";

/** How far below the status bar a book's, album's or playlist's HeroBackdrop runs. */
export const HERO_BLEED = 460;

/** How wide the cover is at the top of a book's, album's or show's page. */
export const HERO_COVER = 210;
/** A movie's or TV show's poster there: 2:3, so it stands about as tall as a cover. */
export const HERO_POSTER = 150;

/**
 * The top of a book's, album's, playlist's, show's or movie's page, centred: the cover (or a 2:3
 * poster) with its shadow and `corner` on its top right, then `above` (a book's series, else a
 * little space), the title, and `children` (author lines and the facts line).
 */
export function ItemHero({
  cover,
  color,
  title,
  poster,
  art,
  corner,
  above,
  children,
}: {
  cover: string | null;
  color: string | null;
  title: string;
  poster?: boolean;
  /** Drawn in place of the cover, e.g. a playlist's mosaic. */
  art?: React.ReactNode;
  /** On the cover's top right, e.g. a show's subscribe button. */
  corner?: React.ReactNode;
  above?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <View style={{ alignItems: "center", gap: 6, marginTop: 4 }}>
      <View
        style={{
          width: poster ? HERO_POSTER : HERO_COVER,
          borderRadius: 12,
          elevation: 12,
          shadowColor: "#000",
          shadowOpacity: 0.4,
          shadowRadius: 20,
          shadowOffset: { width: 0, height: 12 },
        }}
      >
        {art ?? <Cover path={cover} title={title} color={color} radius={12} aspectRatio={poster ? 2 / 3 : 1} />}
        {corner ? <View style={{ position: "absolute", top: 8, right: 8 }}>{corner}</View> : null}
      </View>
      {above ?? <View style={{ height: 14 }} />}
      <Text variant="title" style={{ fontSize: 24, textAlign: "center" }}>
        {title}
      </Text>
      {children}
    </View>
  );
}

/**
 * An item page's actions, under the facts: a round Play (RoundPlay) dead centre, with plain icons
 * (HeroIcon) to its left (`start`: play next, then download right beside Play) and right (`end`:
 * marking finished or watched, and adding). More stays in the top row; a movie's or show's quality
 * is a row in the card below. Without Play (nothing to play, e.g. a show offline with nothing
 * downloaded) the icons centre, and the row keeps its height so nothing below moves.
 */
export function HeroActions({ play, start, end }: { play: React.ReactNode; start?: React.ReactNode; end?: React.ReactNode }) {
  if (!play) {
    return (
      <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8, marginTop: 12, height: ROUND_PLAY.large.ring }}>
        {start}
        {end}
      </View>
    );
  }
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12, alignSelf: "stretch" }}>
      <View style={{ flex: 1, flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 8 }}>{start}</View>
      {play}
      <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }}>{end}</View>
    </View>
  );
}

const PLAY = 60;

/** RoundPlay's sizes: the dot, its box (room for the ring, so nothing moves when it appears), the ring's stroke, the icon. */
const ROUND_PLAY = {
  large: { dot: PLAY, ring: 74, stroke: 3, icon: 24 },
  small: { dot: 34, ring: 42, stroke: 2.5, icon: 16 },
} as const;

/**
 * The round accent Play, play or pause: HeroActions', or `small` on an episode. With `progress`
 * (0 to 100), a thin ring around it fills as you listen, for something you're partway through.
 */
export function RoundPlay({
  playing,
  loading,
  label,
  onPress,
  progress,
  small,
}: {
  playing: boolean;
  loading?: boolean;
  label: string;
  onPress: () => void;
  progress?: number | null;
  small?: boolean;
}) {
  const t = useTheme();
  const s = ROUND_PLAY[small ? "small" : "large"];
  const ringed = progress != null;
  const r = (s.ring - s.stroke) / 2;
  const around = 2 * Math.PI * r;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({ width: s.ring, height: s.ring, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}
    >
      {ringed ? (
        <Svg width={s.ring} height={s.ring} style={StyleSheet.absoluteFill}>
          <Circle cx={s.ring / 2} cy={s.ring / 2} r={r} stroke={`${t.text}29`} strokeWidth={s.stroke} fill="none" />
          <Circle
            cx={s.ring / 2}
            cy={s.ring / 2}
            r={r}
            stroke={t.accent}
            strokeWidth={s.stroke}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${(around * Math.min(100, Math.max(0, progress))) / 100} ${around}`}
            transform={`rotate(-90 ${s.ring / 2} ${s.ring / 2})`}
          />
        </Svg>
      ) : null}
      <View
        style={{
          width: s.dot,
          height: s.dot,
          borderRadius: s.dot / 2,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: t.accent,
          boxShadow: small ? undefined : `0 6px 18px ${t.accent}4d`,
        }}
      >
        {loading ? (
          <ActivityIndicator size={small ? "small" : undefined} color={t.onAccent} style={small ? { width: s.icon, height: s.icon } : undefined} />
        ) : playing ? (
          <PauseIcon size={s.icon} color={t.onAccent} />
        ) : (
          <PlayIcon size={s.icon} color={t.onAccent} />
        )}
      </View>
    </Pressable>
  );
}

/** An IconButton beside RoundPlay, as the web's hero has them: 48 across, text-2, accent while `on`. */
export function HeroIcon({ label, on, onPress, children }: { label: string; on?: boolean; onPress: () => void; children: (color: string) => React.ReactNode }) {
  return (
    <IconButton label={label} tone="dim" on={on} onPress={onPress} style={{ width: 48, height: 48 }}>
      {children}
    </IconButton>
  );
}

/**
 * Download as a HeroIcon: download, its progress (tap to cancel), or downloaded in accent (tap to
 * remove). `done` overrides when a download counts as whole, e.g. a playlist that gained songs.
 */
export function HeroDownload({
  download: d,
  done = d?.status === "done",
  label,
  onDownload,
  onCancel,
  onRemove,
}: {
  download: Download | undefined;
  done?: boolean;
  label: string;
  onDownload: () => void;
  onCancel: () => void;
  onRemove: () => void;
}) {
  const t = useTheme();
  if (d?.status === "downloading") {
    return (
      <HeroIcon label={`${downloadingText(d)}, tap to cancel`} onPress={onCancel}>
        {() => <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: d.waiting ? t.muted : t.accent }}>{`${Math.round(d.progress * 100)}%`}</Text>}
      </HeroIcon>
    );
  }
  return (
    <HeroIcon label={done ? "Remove download" : d?.status === "error" ? "Download failed, try again" : label} on={done} onPress={done ? onRemove : onDownload}>
      {(c) => <DownloadIcon size={24} color={d?.status === "error" && !done ? t.danger : c} />}
    </HeroIcon>
  );
}

/**
 * A facts line's text height, set when a bold accent lead (time left) can come and go, as bold
 * stands a little taller and would nudge everything below.
 */
export const FACT_LINE = 18;

/** A page header's line of facts (length, year, episodes), spaced apart rather than dotted. */
export function MetaLine({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", columnGap: 14 }}>{children}</View>;
}

/** A facts line from plain words, e.g. albumFacts. */
export function Facts({ items }: { items: string[] }) {
  return (
    <MetaLine>
      {items.map((s) => (
        <Text key={s} variant="small">
          {s}
        </Text>
      ))}
    </MetaLine>
  );
}

/** ItemHero's shape while the page loads: cover (or poster), title and two lines, and with `play` a round Play (HeroActions). */
export function HeroBones({ poster, play }: { poster?: boolean; play?: boolean }) {
  return (
    <View style={{ alignItems: "center", gap: 6, marginTop: 4 }}>
      <Bone width={poster ? HERO_POSTER : HERO_COVER} height={poster ? HERO_POSTER * 1.5 : HERO_COVER} radius={12} />
      <Bone width="60%" height={26} style={{ marginTop: 14 }} />
      <Bone width="40%" height={14} />
      <Bone width="50%" height={14} />
      {play ? (
        <View style={{ height: ROUND_PLAY.large.ring, justifyContent: "center", marginTop: 12 }}>
          <Bone width={PLAY} height={PLAY} radius={PLAY / 2} />
        </View>
      ) : null}
    </View>
  );
}

/**
 * Header backdrop for book and show pages and the player: a blurred copy of the artwork, so its
 * colours bleed out around the cover, fading into the page (or into `fade`, on a tinted page).
 * `strength` scales the image's opacity. With `top`, it starts that far down (below a bar it
 * shouldn't sit behind) and fades in from `fadeFrom`, the page's colour there.
 */
export function HeroBackdrop({
  path,
  color,
  height,
  fade,
  strength = 1,
  top = 0,
  fadeFrom,
}: {
  path: string | null;
  color: string | null;
  height: number;
  fade?: string;
  strength?: number;
  top?: number;
  fadeFrom?: string;
}) {
  const t = useTheme();
  const attempt = useRetryOnFail(path);
  return (
    <View pointerEvents="none" style={{ position: "absolute", top, left: 0, right: 0, height, overflow: "hidden" }}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: color ?? t.surface2, opacity: 0.18 }]} />
      {path ? (
        <Image
          key={attempt.count}
          onError={attempt.failed}
          // A feed's own artwork (a full URL) loads directly, without our sign-in.
          source={imageSource(path)}
          cachePolicy="disk"
          blurRadius={90}
          contentFit="cover"
          // Larger than the box on every side: Android caps the blur, so the image's own edges must stay hidden.
          style={{ position: "absolute", top: -80, left: -120, right: -120, height: height + 160, opacity: Math.min(1, (t.isDark ? 0.55 : 0.4) * strength) }}
        />
      ) : null}
      <LinearGradient colors={[fade ? `${fade}00` : "transparent", fade ?? t.bg]} locations={[0.45, 1]} style={StyleSheet.absoluteFill} />
      {fadeFrom ? <LinearGradient colors={[fadeFrom, `${fadeFrom}00`]} locations={[0, 0.22]} style={StyleSheet.absoluteFill} /> : null}
    </View>
  );
}
