import { useMemo, useState } from "react";
import { FlatList, PixelRatio, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { router } from "expo-router";
import {
  apiPaths,
  BOOK_SECTION_TITLES,
  type BookSection,
  type BookSectionId,
  type BookSummary,
  bySeriesOrder,
  continueListening,
  emptyLibraryReason,
  groupBy,
  nextInSeriesSub,
  progressPct,
  SHELF_SIZE,
  type ShelfId,
  shelfBooks,
  shelfSub,
  seriesLabel,
  sortBooks,
  timeLeft,
} from "@murmur/shared/client";
import { BookActions, BookCard } from "@/components/book-card";
import { Cover } from "@/components/cover";
import { Mixer, useNowPlaying } from "@/components/mixer";
import { Empty, LibraryTitle, OfflineNote, useTopInset } from "@/components/page";
import { useHealth } from "@/components/settings";
import { useBookSort } from "@/components/book-sort";
import { usePullRefresh } from "@/components/pull-refresh";
import { FadeIn, ShelfBones, Skeleton, useJustLoaded } from "@/components/skeleton";
import { useCardMenu } from "@/components/sheet";
import { SelectionProvider, useSelection } from "@/components/selection";
import { GAP, gridRows, Group, openAllBooks, openGroup, openShelf, PAD, safeShelf, safeShelfTitle, SectionHead, Shelf, todayKey, useGridWidth, useShelfWidth } from "@/components/library";
import { TextTabs, useTabFade } from "@/components/text-tabs";
import { Bar, Text } from "@/components/ui";
import { useBookSections, useBooks } from "@/lib/data";
import { librarySection, useSectionJumps } from "@/lib/library";
import { withLongPressHaptic } from "@/lib/haptics";
import { isCurrent } from "@/player/engine";
import { useTheme } from "@/theme";

type Tab = "books" | "authors" | "series" | "finished";

const TABS: { id: Tab; label: string }[] = [
  { id: "books", label: "Home" },
  { id: "authors", label: "Authors" },
  { id: "series", label: "Series" },
  { id: "finished", label: "Finished" },
];

/** Library's Books section: Home's shelves, Authors, Series and Finished. */
export function BooksSection() {
  const t = useTheme();
  const top = useTopInset();
  const cardWidth = useGridWidth();
  const shelfWidth = useShelfWidth();
  const books = useBooks();
  const [tab, setTab] = useState<Tab>("books");
  // Music or Watch in the title row leaves select mode, like another tab.
  const open = librarySection.useValue() === "books";
  // The All books shelf follows the sort picked on the All books page.
  const sort = useBookSort();
  const refresh = usePullRefresh(books.refetch);
  const fade = useJustLoaded(!books.isPending);
  // A new tab, or a tap on Books in the title row, fades the content in.
  const jumps = useSectionJumps("books");
  const tabFade = useTabFade(`${tab}:${jumps}`, jumps > 0);

  const list = useMemo(() => books.data ?? [], [books.data]);
  // Why the library is empty, such as the first scan still running.
  const health = useHealth(books.isSuccess && list.length === 0).data;
  const sorted = useMemo(() => sortBooks(list, sort), [list, sort]);

  const groups = useMemo((): BookGroup[] => {
    if (tab === "authors") {
      return groupBy(list, (b) => b.author).map(([name, items]) => ({
        name,
        books: sortBooks(items, "author"),
        open: () => openGroup({ author: name }),
        cardSub: (b) => seriesLabel(b.series, b.seriesPosition) ?? null,
      }));
    }
    if (tab === "series") {
      return groupBy(list, (b) => b.series).map(([name, items]) => {
        const ordered = [...items].sort(bySeriesOrder);
        const done = items.filter((b) => b.progress?.finished).length;
        return {
          name,
          books: ordered,
          sub: ordered[0]?.author,
          side: done ? `${done} finished` : null,
          open: () => openGroup({ series: name }),
          cardSub: nextInSeriesSub,
        };
      });
    }
    return [];
  }, [list, tab]);

  const finished = useMemo(
    () => (tab === "finished" ? list.filter((b) => b.progress?.finished).sort((a, b) => b.progress!.updatedAt - a.progress!.updatedAt) : []),
    [list, tab],
  );
  const finishedRows = useMemo(() => gridRows(finished), [finished]);

  const sections = useBookSections();
  const day = todayKey();
  const shelves = useMemo(
    () => ({
      playnext: shelfBooks("playnext", list, day),
      next: shelfBooks("next", list, day),
      like: safeShelf("like", list, day),
      short: safeShelf("short", list, day),
      added: shelfBooks("added", list, day),
      unstarted: shelfBooks("unstarted", list, day),
    }),
    [list, day],
  );

  // The books this tab shows as cards, top to bottom and each once, for selecting several.
  // Continue listening's cards can't be picked.
  const shown = useMemo(() => {
    const lists =
      tab === "books"
        ? sections.map((s) => (s.id === "all" ? sorted : s.id === "continue" ? [] : shelves[s.id]).slice(0, SHELF_SIZE))
        : tab === "finished"
          ? [finished]
          : groups.map((g) => g.books);
    const seen = new Set<string>();
    return lists.flat().filter((b) => !seen.has(b.id) && !!seen.add(b.id));
  }, [tab, sections, sorted, shelves, finished, groups]);

  // The title row and tabs stay put above whatever scrolls.
  const header = (
    <View style={{ paddingTop: top, paddingHorizontal: PAD }}>
      <LibraryTitle current="books" />
      <TextTabs memoryKey="books" options={TABS} value={tab} onPick={setTab} />
      <OfflineNote />
    </View>
  );

  const plain = (body: React.ReactNode) => (
    <ScrollView contentContainerStyle={{ paddingHorizontal: PAD, paddingBottom: 24 }} refreshControl={refresh} keyboardShouldPersistTaps="handled">
      <FadeIn when={fade} style={tabFade}>{body}</FadeIn>
    </ScrollView>
  );

  let content: React.ReactNode;
  if (books.isPending) {
    content = (
      <View style={{ flex: 1, paddingHorizontal: PAD }}>
        <Skeleton style={{ marginTop: -4 }}>
          <ShelfBones titleWidth={150} />
          <ShelfBones titleWidth={110} />
        </Skeleton>
      </View>
    );
  } else if (books.isError && list.length === 0) {
    content = plain(<Empty title="Couldn't load your library">{books.error.message}</Empty>);
  } else if (list.length === 0) {
    content = plain(<Empty title="No books yet">{health ? emptyLibraryReason(health.scan) : null}</Empty>);
  } else if (tab === "books") {
    content = (
      <BooksTab
        books={list}
        sorted={sorted}
        sections={sections}
        shelves={shelves}
        fade={fade}
        tabFade={tabFade}
        refresh={refresh}
      />
    );
  } else if ((tab === "authors" || tab === "series") && groups.length) {
    // One item per author or series: its heading and its sideways shelf.
    content = (
      <VirtualList
        data={groups}
        keyOf={(g) => g.name}
        fade={fade}
        tabFade={tabFade}
        refresh={refresh}
        render={(g) => (
          <Group title={g.name} sub={g.sub} side={g.side} onOpen={g.open}>
            {g.books.map((b) => (
              <BookCard key={b.id} book={b} width={shelfWidth} sub={g.cardSub(b)} />
            ))}
          </Group>
        )}
      />
    );
  } else if (tab === "finished" && finishedRows.length) {
    content = (
      <VirtualList
        header={<View style={{ height: 20 }} />}
        data={finishedRows}
        keyOf={(r) => r[0]!.id}
        fade={fade}
        tabFade={tabFade}
        refresh={refresh}
        separator={RowGap}
        render={(r) => (
          <View style={{ flexDirection: "row", columnGap: GAP }}>
            {r.map((b) => (
              <BookCard key={b.id} book={b} width={cardWidth} />
            ))}
          </View>
        )}
      />
    );
  } else {
    content = plain(
      tab === "authors" ? (
        <Empty title="No authors yet">Books with an author show up here.</Empty>
      ) : tab === "finished" ? (
        <Empty title="No finished books yet">Books you finish show up here.</Empty>
      ) : (
        <Empty title="No series yet">Books in a series show up here.</Empty>
      ),
    );
  }

  return (
    <SelectionProvider books={shown} view={open ? tab : "closed"}>
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        {header}
        {content}
      </View>
    </SelectionProvider>
  );
}

type Shelves = Record<Exclude<BookSectionId, "continue" | "all">, BookSummary[]>;

type TabFade = ReturnType<typeof useTabFade>;

// Defined once: an inline component here would be a new type each render, remounting every gap.
const RowGap = () => <View style={{ height: 18 }} />;

/** An author's or series' books, shown as a heading over a sideways shelf. */
type BookGroup = {
  name: string;
  books: BookSummary[];
  sub?: string | null;
  side?: string | null;
  open: () => void;
  cardSub: (b: BookSummary) => string | null;
};

/**
 * A virtualised list, so long libraries only mount the rows near the screen. Used by the Authors, Series and Finished views.
 */
function VirtualList<T>({
  header,
  data,
  keyOf,
  render,
  fade,
  tabFade,
  refresh,
  separator,
}: {
  header?: React.ReactElement;
  data: T[];
  keyOf: (item: T) => string;
  render: (item: T) => React.ReactNode;
  fade: boolean;
  tabFade: TabFade;
  refresh: React.ReactElement<React.ComponentProps<typeof RefreshControl>>;
  separator?: React.ComponentType;
}) {
  return (
    <FlatList
      data={data}
      keyExtractor={keyOf}
      contentContainerStyle={{ paddingHorizontal: PAD, paddingBottom: 24 }}
      refreshControl={refresh}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={header}
      ItemSeparatorComponent={separator}
      windowSize={7}
      maxToRenderPerBatch={6}
      renderItem={({ item }) => (
        <FadeIn when={fade} style={tabFade}>
          {render(item)}
        </FadeIn>
      )}
    />
  );
}

/**
 * The Books tab: its shelves in your saved order, All books among them showing its first few;
 * empty shelves aren't shown. Every section shows, whatever an old Customize saved as hidden.
 */
function BooksTab({
  books,
  sorted,
  sections,
  shelves,
  fade,
  tabFade,
  refresh,
}: {
  books: BookSummary[];
  sorted: BookSummary[];
  sections: BookSection[];
  shelves: Shelves;
  fade: boolean;
  tabFade: TabFade;
  refresh: React.ReactElement<React.ComponentProps<typeof RefreshControl>>;
}) {
  const cardWidth = useShelfWidth();
  const continuing = useMemo(() => continueListening(books), [books]);
  const likeTitle = useMemo(() => safeShelfTitle("like", books), [books]);

  /** A section's cards, or null when it has none. All books shows its first few; the heading opens the rest. */
  const cards = (id: BookSectionId): React.ReactNode => {
    if (id === "all") {
      return sorted.length ? (
        <Shelf>
          {sorted.slice(0, SHELF_SIZE).map((b) => (
            <BookCard key={b.id} book={b} width={cardWidth} />
          ))}
        </Shelf>
      ) : null;
    }
    if (id === "continue") {
      return continuing.length ? (
        <Shelf>
          {continuing.slice(0, SHELF_SIZE).map((b) => (
            <ContinueCard key={b.id} book={b} width={Math.round(cardWidth * 1.15)} />
          ))}
        </Shelf>
      ) : null;
    }
    const list = shelves[id];
    return list.length ? (
      <Shelf>
        {list.slice(0, SHELF_SIZE).map((b) => (
          <BookCard key={b.id} book={b} width={cardWidth} sub={shelfSub(id, b)} />
        ))}
      </Shelf>
    ) : null;
  };

  // Which sections have anything, without building their cards just to find out.
  const hasCards = (id: BookSectionId) => (id === "all" ? sorted.length : id === "continue" ? continuing.length : shelves[id].length) > 0;
  const shown = sections.filter((s) => hasCards(s.id));

  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: PAD, paddingBottom: 24 }} refreshControl={refresh} keyboardShouldPersistTaps="handled">
      <FadeIn when={fade} style={tabFade}>
        {shown.map((s) => (
          <View key={s.id} style={{ paddingTop: 24 }}>
            <SectionHead
              title={s.id === "like" ? likeTitle : BOOK_SECTION_TITLES[s.id]}
              onOpen={s.id === "all" ? openAllBooks : s.id === "continue" ? undefined : () => openShelf(s.id as Exclude<ShelfId, "continue">)}
            />
            {cards(s.id)}
          </View>
        ))}
      </FadeIn>
    </ScrollView>
  );
}

/** A book in progress: a little bigger than the shelf covers, so it stands out at the top. */
function ContinueCard({ book, width }: { book: BookSummary; width: number }) {
  const t = useTheme();
  const now = useNowPlaying((s) => isCurrent(s, "book", book.id));
  const menu = useCardMenu();
  // Can't be picked: while selecting, a tap does nothing.
  const selecting = !!useSelection()?.selecting;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={book.title}
      accessibilityActions={[{ name: "longpress", label: "Options" }]}
      onAccessibilityAction={menu.show}
      onPress={selecting ? undefined : () => router.push(`/book/${book.id}`)}
      onLongPress={selecting ? undefined : withLongPressHaptic(menu.show)}
      style={({ pressed }) => ({ width, gap: 8, opacity: pressed ? 0.75 : 1 })}
    >
      {menu.shown ? <BookActions book={book} open={menu.open} onClose={menu.close} onIdle={menu.idle} selectable={false} /> : null}
      <View>
        <Cover path={book.coverHash ? apiPaths.coverUrl(book.id, book.coverHash, PixelRatio.getPixelSizeForLayoutSize(width) > 300 ? 600 : 200) : null} title={book.title} color={book.coverColor} radius={12} />
        {now ? <Mixer playing={now === "playing"} /> : null}
      </View>
      <Bar pct={progressPct(book)} height={4} />
      <View>
        <Text variant="bodyStrong" numberOfLines={1} style={{ fontSize: 14, color: now ? t.accent : t.text }}>
          {book.title}
        </Text>
        {book.author ? (
          <Text variant="small" numberOfLines={1}>
            {book.author}
          </Text>
        ) : null}
        <Text variant="small">{timeLeft(book.durationSec, book.progress!.positionSec)}</Text>
      </View>
    </Pressable>
  );
}
