import { useId } from "react";
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { useTheme } from "@/theme";

// Same drawings as the web player's icons (apps/server/src/web/icons.tsx).

type IconProps = { size?: number; color: string };

function Icon({ size = 24, color, children }: IconProps & { children: React.ReactNode }) {
  return (
    <Svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      color={color}
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </Svg>
  );
}

export const CastIcon = ({ connected, ...p }: IconProps & { connected?: boolean }) => (
  <Icon {...p}>
    <Path d="M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6" />
    <Path d="M2 12a9 9 0 0 1 8 8M2 16a5 5 0 0 1 4 4M2 20h.01" />
    {connected ? <Path d="M6 8h12v8h-4a12 12 0 0 0-8-7z" fill={p.color} stroke="none" /> : null}
  </Icon>
);

export const LibraryIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M12 7v14" />
    <Path d="M3 5.5A1.5 1.5 0 0 1 4.5 4H9a3 3 0 0 1 3 3 3 3 0 0 1 3-3h4.5A1.5 1.5 0 0 1 21 5.5v11a1.5 1.5 0 0 1-1.5 1.5H15a3 3 0 0 0-3 3 3 3 0 0 0-3-3H4.5A1.5 1.5 0 0 1 3 16.5z" />
  </Icon>
);
/** A like; `filled` once liked. */
export const HeartIcon = ({ filled, ...p }: IconProps & { filled?: boolean }) => (
  <Icon {...p}>
    <Path
      d="M12 20s-7.5-4.6-9.3-9.2C1.5 7.6 3.6 4.5 6.9 4.5c2 0 3.6 1.1 5.1 3 1.5-1.9 3.1-3 5.1-3 3.3 0 5.4 3.1 4.2 6.3C19.5 15.4 12 20 12 20z"
      fill={filled ? p.color : "none"}
    />
  </Icon>
);
/** One four-point star: ads checked and, where it had none, chapters made. It fills the box, so it still reads at 14px. */
export const EnhancedIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M12 2c.9 5.6 4.4 9.1 10 10-5.6.9-9.1 4.4-10 10-.9-5.6-4.4-9.1-10-10 5.6-.9 9.1-4.4 10-10z" fill={p.color} stroke="none" />
  </Icon>
);
export const PodcastIcon = (p: IconProps) => (
  <Icon {...p}>
    <Rect x="9" y="3" width="6" height="11" rx="3" />
    <Path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </Icon>
);
export const MusicIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M9 18V5l12-2v13" />
    <Circle cx="6" cy="18" r="3" />
    <Circle cx="18" cy="16" r="3" />
  </Icon>
);
export const AudioTrackIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-9l-4 3v-3H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />
    <Path d="M7 9h10M7 13h6" />
  </Icon>
);
export const SubtitlesIcon = (p: IconProps) => (
  <Icon {...p}>
    <Rect x="3" y="5" width="18" height="14" rx="2" />
    <Path d="M7 15h4M15 15h2M7 11h2M13 11h4" />
  </Icon>
);
export const PipIcon = (p: IconProps) => (
  <Icon {...p}>
    <Rect x="3" y="5" width="18" height="14" rx="2" />
    <Rect x="12" y="12" width="6" height="4" rx="1" />
  </Icon>
);
export const FullscreenIcon = ({ exit, ...p }: IconProps & { exit?: boolean }) => (
  <Icon {...p}>
    {exit ? (
      <Path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3" />
    ) : (
      <Path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" />
    )}
  </Icon>
);
export const ShuffleIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="m18 14 4 4-4 4M18 2l4 4-4 4M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22M2 6h1.9c1.5 0 2.9.9 3.6 2.2M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8" />
  </Icon>
);
export const RepeatIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="m17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3" />
  </Icon>
);
export const RepeatOneIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="m17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3" />
    <Path d="M11 10h1v4" />
  </Icon>
);
export const QueueIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M4 6h16M4 12h16M4 18h10" />
  </Icon>
);
export const LockIcon = (p: IconProps) => (
  <Icon {...p}>
    <Rect x="5" y="11" width="14" height="10" rx="2" />
    <Path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </Icon>
);
/** Filled once this spot is bookmarked. */
export const BookmarkIcon = ({ filled, ...p }: IconProps & { filled?: boolean }) => (
  <Icon {...p}>
    <Path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" fill={filled ? p.color : "none"} />
  </Icon>
);
export const PencilIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M12 20h9" />
    <Path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
  </Icon>
);
export const ProfileIcon = (p: IconProps) => (
  <Icon {...p}>
    <Circle cx="12" cy="8" r="4" />
    <Path d="M4 21a8 8 0 0 1 16 0" />
  </Icon>
);
export const SearchIcon = (p: IconProps) => (
  <Icon {...p}>
    <Circle cx="11" cy="11" r="7" />
    <Path d="M20 20l-3.5-3.5" />
  </Icon>
);
export const FilterIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M4 6h16M7 12h10M10 18h4" />
  </Icon>
);
export const PlusIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M12 5v14M5 12h14" />
  </Icon>
);
export const MinusIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M5 12h14" />
  </Icon>
);
export const BackIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M19 12H5M11 18l-6-6 6-6" />
  </Icon>
);
export const ChevronIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M9 6l6 6-6 6" />
  </Icon>
);
export const DownIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M6 9l6 6 6-6" />
  </Icon>
);
export const MoreIcon = (p: IconProps) => (
  <Icon {...p}>
    <Circle cx="12" cy="5" r="1" />
    <Circle cx="12" cy="12" r="1" />
    <Circle cx="12" cy="19" r="1" />
  </Icon>
);
export const PlayIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M8 5v14l11-7z" fill="currentColor" stroke="none" />
  </Icon>
);
export const PauseIcon = (p: IconProps) => (
  <Icon {...p}>
    <Rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none" />
    <Rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none" />
  </Icon>
);
export const CheckIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M5 12l5 5 9-10" />
  </Icon>
);
export const DownloadIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
  </Icon>
);
/** A screen on a stand: a video's quality, beside Play on a movie or show page. */
export const QualityIcon = (p: IconProps) => (
  <Icon {...p}>
    <Rect x="3" y="4" width="18" height="13" rx="2" />
    <Path d="M8 21h8M12 17v4" />
  </Icon>
);
export const SkipBackIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M4 12a8 8 0 1 0 2.3-5.6" />
    <Path d="M4 4v4h4" />
  </Icon>
);
export const SkipForwardIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M20 12a8 8 0 1 1-2.3-5.6" />
    <Path d="M20 4v4h-4" />
  </Icon>
);
export const PrevChapterIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M6 5v14" />
    <Path d="M18 6l-9 6 9 6z" />
  </Icon>
);
export const NextChapterIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M18 5v14" />
    <Path d="M6 6l9 6-9 6z" />
  </Icon>
);
export const EyeIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <Circle cx={12} cy={12} r={3} />
  </Icon>
);
export const EyeOffIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.6 6.6A17.4 17.4 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
    <Path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" />
  </Icon>
);
export const MoonIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />
  </Icon>
);
export const ListIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />
  </Icon>
);
export const CloseIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M6 6l12 12M18 6L6 18" />
  </Icon>
);
export const CustomizeIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
    <Circle cx="15" cy="7" r="2" />
    <Circle cx="9" cy="17" r="2" />
  </Icon>
);
export const DragIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M5 9h14M5 15h14" />
  </Icon>
);
/**
 * The mark: five audio bars whose tops trace an M, with no tile, in a top-to-bottom gradient for
 * the theme. The launcher and launch screen put the same bars on a graphite tile. Same grid as the
 * web's AppIcon.
 */
export function AppIcon({ size = 28 }: { size?: number }) {
  const id = useId();
  const { isDark } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 28 28">
      <Defs>
        <LinearGradient id={id} x1="0" y1="4" x2="0" y2="24" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={isDark ? "#b9c1ff" : "#7d87e6"} />
          <Stop offset="1" stopColor={isDark ? "#7f8cf6" : "#4f5bd5"} />
        </LinearGradient>
      </Defs>
      <G fill={`url(#${id})`}>
        <Rect x={0} y={4} width={4} height={20} rx={1} />
        <Rect x={6} y={10} width={4} height={14} rx={1} />
        <Rect x={12} y={15} width={4} height={9} rx={1} />
        <Rect x={18} y={10} width={4} height={14} rx={1} />
        <Rect x={24} y={4} width={4} height={20} rx={1} />
      </G>
    </Svg>
  );
}
export const UploadIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M12 16V4M7 9l5-5 5 5M4 20h16" />
  </Icon>
);
export const LinkIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
    <Path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
  </Icon>
);
export const RefreshIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M20 12a8 8 0 1 1-2.3-5.6" />
    <Path d="M20 4v4h-4" />
  </Icon>
);
export const QueueAddIcon = ({ queued, ...p }: IconProps & { queued?: boolean }) => (
  <Icon {...p}>
    <Path d="M4 6h16M4 12h9M4 18h7" />
    {queued ? <Path d="M14.5 17l2.5 2.5 4.5-5" /> : <Path d="M18 13v8M14 17h8" />}
  </Icon>
);
/** A circled plus, or a filled circle with a check once added; `checkColor` draws the check on the fill. */
export const AddCircleIcon = ({ added, checkColor, ...p }: IconProps & { added?: boolean; checkColor: string }) => (
  <Icon {...p}>
    <Circle cx="12" cy="12" r="10" fill={added ? p.color : "none"} />
    {added ? <Path d="M7.5 12.5l3 3 6-6.5" stroke={checkColor} /> : <Path d="M12 8v8M8 12h8" />}
  </Icon>
);
/** A circled check, filled once played; `checkColor` draws the check on the fill. */
export const PlayedIcon = ({ played, checkColor, ...p }: IconProps & { played?: boolean; checkColor: string }) => (
  <Icon {...p}>
    <Circle cx="12" cy="12" r="9" fill={played ? p.color : "none"} />
    <Path d="M8 12.5l2.7 2.7L16 10" stroke={played ? checkColor : p.color} />
  </Icon>
);
