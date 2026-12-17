import { useCallback, useMemo } from "react";
import { Pressable, View } from "react-native";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { apiPaths, type BookSummary, duration, errorText, SHELF_IDS, SHELF_TITLES, shelfBooks, type ShelfId, shelfSub } from "@murmur/shared/client";
import { AllBooks, BookGridScreen } from "@/components/all-books";
import { Cover } from "@/components/cover";
import { CloseIcon, DragIcon } from "@/components/icons";
import { PAD, safeShelf, safeShelfTitle, todayKey } from "@/components/library";
import { BottomMiniPlayer } from "@/components/mini-player";
import { BackRow, Empty, OfflineNote, useBottomPad, useTopInset } from "@/components/page";
import { usePullRefresh } from "@/components/pull-refresh";
import { toast } from "@/components/toast";
import { DragHandle, SortableList, SortableScrollView } from "@/components/sortable-list";
import { IconButton, Text } from "@/components/ui";
import { orderPlayNext, setPlayNext, useBooks } from "@/lib/data";
import { useTheme } from "@/theme";

/** Everything on one of the Books tab's shelves, opened from its heading. All books has its own screen. */
export default function ShelfScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  if (params.id === "all") return <AllBooks />;
  if (params.id === "playnext") return <PlayNextList />;
  // Continue listening has no full list; it, or an unknown shelf, goes back Home.
  const id = SHELF_IDS.find((s): s is Exclude<ShelfId, "continue"> => s !== "continue" && s === params.id);
  return id ? <ShelfList id={id} /> : <Redirect href="/" />;
}

function ShelfList({ id }: { id: Exclude<ShelfId, "continue"> }) {
  const books = useBooks();
  const list = useMemo(() => safeShelf(id, books.data ?? [], todayKey()), [id, books.data]);
  const sub = useCallback((b: BookSummary) => shelfSub(id, b), [id]);
  return <BookGridScreen title={safeShelfTitle(id, books.data ?? [])} books={list} sub={sub} empty="Nothing here right now." />;
}

/** Play next as a list in your order: drag a row to move it, or take it off with its X. */
function PlayNextList() {
  const t = useTheme();
  const top = useTopInset();
  const bottom = useBottomPad();
  const books = useBooks();
  const list = shelfBooks("playnext", books.data ?? [], todayKey());
  const refresh = usePullRefresh(books.refetch);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SortableScrollView contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: top, paddingBottom: bottom }} refreshControl={refresh}>
        <BackRow title={SHELF_TITLES.playnext} />
        <OfflineNote />
        {list.length === 0 ? (
          books.isPending ? null : <Empty title="Nothing lined up">Add books from their menu, with Add to Play next.</Empty>
        ) : (
          <View style={{ marginTop: 8 }}>
            <SortableList
              items={list}
              keyOf={(b) => b.id}
              liftInset={8}
              onReorder={(ids) => void orderPlayNext(ids).catch((err: unknown) => toast.error(errorText(err)))}
              renderRow={(b) => <PlayNextRow book={b} />}
            />
          </View>
        )}
      </SortableScrollView>
      <BottomMiniPlayer />
    </View>
  );
}

function PlayNextRow({ book }: { book: BookSummary }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 72, borderBottomWidth: 1, borderBottomColor: t.line }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={book.title}
        onPress={() => router.push(`/book/${book.id}`)}
        style={({ pressed }) => ({ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12, opacity: pressed ? 0.75 : 1 })}
      >
        <Cover
          path={book.coverHash ? apiPaths.coverUrl(book.id, book.coverHash, 200) : null}
          title={book.title}
          color={book.coverColor}
          size={52}
          radius={8}
        />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {book.title}
          </Text>
          <Text variant="small" numberOfLines={1}>
            {book.author ?? "Unknown author"}
          </Text>
          <Text variant="small">{duration(book.durationSec)}</Text>
        </View>
      </Pressable>
      <IconButton label={`Remove ${book.title} from Play next`} onPress={() => void setPlayNext(book.id, false)}>
        <CloseIcon size={20} color={t.muted} />
      </IconButton>
      <View style={{ marginRight: -8 }}>
        <DragHandle label={`Reorder ${book.title}`}>
          <DragIcon size={20} color={t.faint} />
        </DragHandle>
      </View>
    </View>
  );
}
