import { useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { BOOK_SECTION_TITLES, type BookSummary, sortBooks } from "@murmur/shared/client";
import { useBooks } from "@/lib/data";
import { useTheme } from "@/theme";
import { BookCard } from "./book-card";
import { BookSortSheet, useBookSort } from "./book-sort";
import { FilterIcon } from "./icons";
import { GAP, gridRows, PAD, useGridWidth } from "./library";
import { BottomMiniPlayer } from "./mini-player";
import { BackRow, Empty, OfflineNote, useBottomPad, useTopInset } from "./page";
import { usePullRefresh } from "./pull-refresh";
import { SelectionProvider } from "./selection";
import { IconButton } from "./ui";

// Defined once: an inline component here would be a new type each render, remounting every gap.
const RowGap = () => <View style={{ height: 18 }} />;

/**
 * A full screen of books that can be picked several at a time: the head row, then a virtualised
 * list of rows of three, so a long one only draws what's near the screen as it scrolls.
 */
export function BookGridScreen({
  title,
  books,
  right,
  sub,
  empty,
  after,
}: {
  title: string;
  /** In the order they show. */
  books: BookSummary[];
  /** The head row's action icons. */
  right?: React.ReactNode;
  /** The line under each card, when it isn't the author. */
  sub?: (book: BookSummary) => string | null | undefined;
  /** Said when there are none. */
  empty: string;
  /** Outside the list, for the screen's sheets. */
  after?: React.ReactNode;
}) {
  const t = useTheme();
  const top = useTopInset();
  const bottomPad = useBottomPad();
  const width = useGridWidth();
  const all = useBooks();
  const refresh = usePullRefresh(all.refetch);
  const rows = useMemo(() => gridRows(books), [books]);

  return (
    <SelectionProvider books={books}>
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <FlatList
          keyboardShouldPersistTaps="handled"
          data={rows}
          keyExtractor={(r) => r[0]!.id}
          contentContainerStyle={{ paddingTop: top, paddingHorizontal: PAD, paddingBottom: bottomPad }}
          refreshControl={refresh}
          ListHeaderComponent={
            <View style={{ marginBottom: 12 }}>
              <BackRow title={title} right={right} />
              <OfflineNote />
            </View>
          }
          ListEmptyComponent={all.isPending ? undefined : <Empty>{empty}</Empty>}
          ItemSeparatorComponent={RowGap}
          // Fewer offscreen rows kept than the default 10 screens each way; covers are cached anyway.
          windowSize={7}
          maxToRenderPerBatch={6}
          renderItem={({ item }) => (
            <View style={{ flexDirection: "row", columnGap: GAP }}>
              {item.map((b) => (
                <BookCard key={b.id} book={b} width={width} sub={sub?.(b)} />
              ))}
            </View>
          )}
        />
        <BottomMiniPlayer />
        {after}
      </View>
    </SelectionProvider>
  );
}

/** Every book in the saved sort, opened from the Books tab's All books heading. */
export function AllBooks() {
  const t = useTheme();
  const books = useBooks();
  const sort = useBookSort();
  const [sortOpen, setSortOpen] = useState(false);
  const sorted = useMemo(() => sortBooks(books.data ?? [], sort), [books.data, sort]);

  return (
    <BookGridScreen
      title={BOOK_SECTION_TITLES.all}
      books={sorted}
      empty="No books yet."
      right={
        <IconButton label="Sort" onPress={() => setSortOpen(true)}>
          <FilterIcon color={t.text} />
        </IconButton>
      }
      after={<BookSortSheet open={sortOpen} onClose={() => setSortOpen(false)} />}
    />
  );
}
