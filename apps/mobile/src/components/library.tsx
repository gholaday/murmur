import { Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import { type BookSummary, SHELF_TITLES, shelfBooks, type ShelfId, shelfTitle } from "@murmur/shared/client";
import { useTheme } from "@/theme";
import { CountPill, Text } from "./ui";

export const PAD = 20;
export const GAP = 14;

/**
 * Every grid of covers (books, albums, podcasts, playlists) is this many across, and every
 * sideways shelf shows two and a half (useShelfWidth), so books and albums are always one size.
 */
const GRID_COLUMNS = 3;

/** Width of one cover in a grid. */
export function useGridWidth() {
  const { width } = useWindowDimensions();
  return Math.floor((width - PAD * 2 - GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS);
}

/** Splits a list into grid rows, for lists that render a row at a time. */
export function gridRows<T>(list: T[]): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < list.length; i += GRID_COLUMNS) rows.push(list.slice(i, i + GRID_COLUMNS));
  return rows;
}

/**
 * Width of one cover in a sideways shelf: two and a half fit on screen, so titles have room and
 * the cut-off third shows there's more.
 */
export function useShelfWidth() {
  const { width } = useWindowDimensions();
  return Math.floor((width - PAD - GAP * 2) / 2.5);
}

export function Grid({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: GAP, rowGap: 18 }}>{children}</View>;
}

/** One row of covers that scrolls freely sideways, bleeding to the screen edge. */
export function Shelf({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      // A card's menu, and the edit sheet it opens, sit inside the shelf as far as touches go: without
      // this, the first tap in that sheet with the keyboard up only closes the keyboard.
      keyboardShouldPersistTaps="handled"
      style={{ marginHorizontal: -PAD }}
      contentContainerStyle={{ paddingHorizontal: PAD, columnGap: GAP }}
    >
      {children}
    </ScrollView>
  );
}

/** Continue listening has no full list. */
export function openShelf(id: Exclude<ShelfId, "continue">) {
  router.push({ pathname: "/shelf", params: { id } });
}

export function openAllBooks() {
  router.push({ pathname: "/shelf", params: { id: "all" } });
}

/** Today's date as YYYY-MM-DD, the seed that keeps Not started in the same order all day. */
export function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** A shelf's books; one whose rule fails comes back empty and hides, so the rest of the tab still shows. */
export function safeShelf(id: ShelfId, books: BookSummary[], day: string): BookSummary[] {
  try {
    return shelfBooks(id, books, day);
  } catch (err) {
    console.warn(`The ${id} shelf couldn't be built`, err);
    return [];
  }
}

/** A shelf's heading, falling back to its plain title if More like can't name its book. */
export function safeShelfTitle(id: ShelfId, books: BookSummary[]): string {
  try {
    return shelfTitle(id, books);
  } catch (err) {
    console.warn(`The ${id} shelf's title couldn't be built`, err);
    return SHELF_TITLES[id];
  }
}

export function openGroup(params: { author: string } | { series: string }) {
  router.push({ pathname: "/group", params });
}

/** A titled shelf of books; the heading opens that author or series. */
export function Group({
  title,
  sub,
  side,
  onOpen,
  children,
}: {
  title: string;
  sub?: string | null;
  side?: string | null;
  onOpen: () => void;
  children: React.ReactNode;
}) {
  return (
    <View style={{ marginTop: 24 }}>
      <SectionHead title={title} sub={sub} side={side} onOpen={onOpen} />
      <Shelf>{children}</Shelf>
    </View>
  );
}

/**
 * A section heading that opens the section's full list; without `onOpen` (a Continue shelf) it's
 * plain text. The name ends in "…" before its count is cut; the sub line (an author) and the note
 * ("1 finished") share the line under it, the note keeping its width.
 */
export function SectionHead({
  title,
  count,
  sub,
  side,
  onOpen,
}: {
  title: string;
  count?: number;
  sub?: string | null;
  side?: string | null;
  onOpen?: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole={onOpen ? "link" : "header"} disabled={!onOpen} onPress={onOpen} style={{ gap: 2, marginBottom: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 7 }}>
        <Text variant="heading" numberOfLines={1} style={{ flexShrink: 1 }}>
          {title}
        </Text>
        {count !== undefined ? <CountPill count={count} /> : null}
      </View>
      {sub || side ? (
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 12 }}>
          <Text variant="small" numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>
            {sub ?? ""}
          </Text>
          {side ? (
            <Text variant="small" numberOfLines={1} style={{ flexShrink: 0, color: t.muted }}>
              {side}
            </Text>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
}
