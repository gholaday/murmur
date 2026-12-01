import { useCallback, useRef, useState } from "react";
import { type NativeScrollEvent, type NativeSyntheticEvent, StyleSheet, View, type ViewInstance } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts, useTheme } from "@/theme";
import { Cover } from "./cover";
import { BackIcon } from "./icons";
import { PAD } from "./library";
import { goBack } from "./page";
import { IconButton, Text } from "./ui";

/** Under the status bar: the same 8px and 52px row as a page's BackRow, so back and ⋮ stay put. */
const ROW_TOP = 8;
const ROW = 52;

/** How far down the slim bar reaches, status bar included; sticky headings further down stop there. */
export function useMiniHeadHeight() {
  return useSafeAreaInsets().top + ROW_TOP + ROW;
}

/**
 * Tracks whether a detail page's head (cover, title and facts; an artist's photo and name) has
 * scrolled up under the slim bar. Pass `onScroll` (or call `onY`) from the page's scroll view, wrap
 * the head in `MiniHeadSource`, and give `MiniHeadBar` the result.
 */
export function useMiniHead() {
  const height = useMiniHeadHeight();
  const [shown, setShown] = useState(false);
  const y = useRef(0);
  // Where the head ends, in the scroll's content.
  const end = useRef<number | null>(null);
  const check = useCallback(() => setShown(end.current !== null && end.current - y.current <= height), [height]);
  const onY = useCallback(
    (offset: number) => {
      y.current = offset;
      check();
    },
    [check],
  );
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => onY(e.nativeEvent.contentOffset.y), [onY]);
  const mark = useCallback(
    (windowY: number) => {
      end.current = windowY + y.current;
      check();
    },
    [check],
  );
  return { shown, onScroll, onY, mark };
}

type MiniHead = ReturnType<typeof useMiniHead>;

/** Wraps the head the bar stands in for, and measures where it ends whenever it's laid out. */
export function MiniHeadSource({ head, children }: { head: MiniHead; children: React.ReactNode }) {
  const ref = useRef<ViewInstance>(null);
  return (
    <View ref={ref} onLayout={() => ref.current?.measureInWindow((_x, y, _w, h) => head.mark(y + h))}>
      {children}
    </View>
  );
}

/**
 * The slim bar a detail page gets once its head has scrolled away: back, small art, the title on
 * one line and the page's own actions (`right`, the same ⋮ the head has). It fades in and out in
 * place over the top of the page; hidden, it takes no taps. No art, none shown.
 */
export function MiniHeadBar({
  head,
  title,
  art,
  shape = "square",
  right,
}: {
  head: MiniHead;
  title: string;
  art?: string | null;
  /** Round for an artist, poster (2:3) for a movie or TV show. */
  shape?: "square" | "round" | "poster";
  right?: React.ReactNode;
}) {
  const t = useTheme();
  const top = useSafeAreaInsets().top;
  const reduced = useReducedMotion();
  const { shown } = head;
  const fade = useAnimatedStyle(() => ({ opacity: withTiming(shown ? 1 : 0, { duration: reduced ? 0 : 160 }) }));
  return (
    <Animated.View
      pointerEvents={shown ? "box-none" : "none"}
      importantForAccessibility={shown ? "auto" : "no-hide-descendants"}
      accessibilityElementsHidden={!shown}
      style={[
        {
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          paddingTop: top + ROW_TOP,
          paddingHorizontal: PAD,
          backgroundColor: t.bg,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: t.line,
        },
        fade,
      ]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginLeft: -10, height: ROW }}>
        <IconButton label="Back" onPress={goBack}>
          <BackIcon size={24} color={t.text} />
        </IconButton>
        {art ? (
          <Cover
            path={art}
            title={title}
            size={shape === "poster" ? 24 : 32}
            radius={shape === "round" ? 16 : shape === "poster" ? 4 : 6}
            aspectRatio={shape === "poster" ? 2 / 3 : 1}
            style={{ marginRight: 6 }}
          />
        ) : null}
        <Text numberOfLines={1} style={{ flex: 1, fontFamily: fonts.extrabold, fontSize: 16, letterSpacing: -0.2, color: t.text }}>
          {title}
        </Text>
        {right ? <View style={{ flexDirection: "row", alignItems: "center" }}>{right}</View> : null}
      </View>
    </Animated.View>
  );
}
