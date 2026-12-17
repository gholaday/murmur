import { useCallback, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { apiPaths, type BookDetail, chapterAt, type ChapterDto, duration, HttpError, pastStart, plural, timeLeft } from "@murmur/shared/client";
import { BookmarkRows, openBookmark } from "@/components/bookmarks";
import { ChapterList } from "@/components/chapters";
import { MiniHeadBar, MiniHeadSource, useMiniHead } from "@/components/mini-head";
import { BottomMiniPlayer } from "@/components/mini-player";
import { usePullRefresh } from "@/components/pull-refresh";
import { FACT_LINE, HERO_BLEED, HeroActions, HeroBackdrop, HeroDownload, HeroIcon, ItemHero, MetaLine, RoundPlay } from "@/components/hero";
import { MoreIcon, PlayedIcon, QueueAddIcon } from "@/components/icons";
import { openGroup, PAD } from "@/components/library";
import { BackRow, Empty, NestedFallback, toLibrary, useBackIfFocused, useBottomPad, SectionTitle, useTopInset } from "@/components/page";
import { BookActions, useBookActions } from "@/components/book-card";
import { RemoveDownloadSheet } from "@/components/sheet";
import { FadeIn } from "@/components/skeleton";
import { Description, IconButton, Text } from "@/components/ui";
import { useBookmarks } from "@/lib/bookmarks";
import { useBook } from "@/lib/data";
import { downloadBook, removeDownload, useDownload, type Download } from "@/lib/downloads";
import {
  bookToPlayable,
  play,
  resumeFrom,
  toggle,
  useItemPosition,
  usePlayerSelect,
} from "@/player/engine";
import { fonts, useTheme } from "@/theme";

export default function BookScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useBook(id);
  const dl = useDownload("book", id);
  // Offline and never opened before: the download keeps its own copy of the details.
  const saved = dl?.type === "book" ? dl.book : undefined;
  const book = query.data ?? saved;
  // Only a page that had to wait fades in; one already cached shows at once.
  const [waited] = useState(!book);
  // Removed from the library: back to it, once this page is the one showing.
  const gone = query.error instanceof HttpError && query.error.status === 404;
  useFocusEffect(
    useCallback(() => {
      if (gone) toLibrary();
    }, [gone]),
  );

  if (!book) {
    return (
      <NestedFallback>{query.isError ? <Empty title="Couldn't load this book">{query.error.message}</Empty> : null}</NestedFallback>
    );
  }
  return (
    <FadeIn when={waited} style={{ flex: 1 }}>
      <BookView book={book} download={dl} refetch={query.refetch} />
    </FadeIn>
  );
}

function BookView({ book, download, refetch }: { book: BookDetail; download: Download | undefined; refetch: () => Promise<unknown> }) {
  const t = useTheme();
  const refresh = usePullRefresh(refetch);
  const top = useTopInset();
  const bottomPad = useBottomPad();
  const { current, finished, onPlayNext, canPlayNext, markFinished, togglePlayNext } = useBookActions(book);
  const playing = usePlayerSelect((s) => s.playing);
  const loading = usePlayerSelect((s) => s.loading);
  const live = useItemPosition("book", book.id) ?? 0;
  const bookmarks = useBookmarks("book", book.id);
  const [menu, setMenu] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const backIfHere = useBackIfFocused();
  const mini = useMiniHead();
  // Stable, so the chapter list only redraws when the chapter changes.
  const playChapter = useCallback((c: ChapterDto) => play(bookToPlayable(book), c.startSec), [book]);

  const position = current ? live : book.progress && !book.progress.finished ? book.progress.positionSec : 0;
  const started = pastStart(position);
  const pct = book.durationSec ? Math.min(100, (position / book.durationSec) * 100) : 0;
  const currentChapter = started || current ? chapterAt(book.chapters, position) : -1;
  const left = timeLeft(book.durationSec, position);
  // Partway through: the ring around Play shows how far, and the facts say how long is left.
  const inProgress = (started || current) && !finished;
  const [playLabel, playSub] = current
    ? playing
      ? ["Pause", left]
      : ["Continue", left]
    : finished
      ? ["Play", duration(book.durationSec)]
      : started
        ? ["Continue", left]
        : ["Play", duration(book.durationSec)];

  // Starting the book opens the full player; pausing and resuming stay here.
  const onPlay = () => {
    if (current) return toggle();
    // The page may show the download's saved copy (offline); where it was last left here is newer.
    play(resumeFrom(bookToPlayable(book)), finished ? 0 : undefined);
    router.push("/player");
  };

  const cover600 = book.coverHash ? apiPaths.coverUrl(book.id, book.coverHash, 600) : null;

  const moreButton = (
    <IconButton label="More options" onPress={() => setMenu(true)} style={{ marginRight: -10 }}>
      <MoreIcon color={t.text} />
    </IconButton>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: bottomPad }}
        keyboardShouldPersistTaps="handled"
        onScroll={mini.onScroll}
        scrollEventThrottle={16}
        refreshControl={refresh}
      >
        <View style={{ paddingTop: top, paddingHorizontal: PAD }}>
          <HeroBackdrop path={cover600} color={book.coverColor} height={top + HERO_BLEED} />
          <BackRow right={moreButton} />
          <MiniHeadSource head={mini}>
            <ItemHero
              cover={cover600}
              color={book.coverColor}
              title={book.title}
              above={
                book.series ? (
                  <View style={{ flexDirection: "row", gap: 8, marginTop: 14 }}>
                    <Pressable accessibilityRole="link" onPress={() => openGroup({ series: book.series! })} hitSlop={6}>
                      <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: t.accent }}>{book.series}</Text>
                    </Pressable>
                    {book.seriesPosition !== null ? <Text variant="small" style={{ fontFamily: fonts.semibold }}>Book {book.seriesPosition}</Text> : null}
                  </View>
                ) : undefined
              }
            >
              {book.author ? (
                <Pressable accessibilityRole="link" onPress={() => openGroup({ author: book.author! })} hitSlop={6}>
                  <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: t.accent }}>{book.author}</Text>
                </Pressable>
              ) : (
                <Text variant="small">Unknown author</Text>
              )}
              {book.narrator ? <Text variant="small" style={{ color: t.text2 }}>Narrated by {book.narrator}</Text> : null}
              <MetaLine>
                {/* Partway through: how long is left leads, in place of the chapter count. */}
                {inProgress ? <Text variant="small" style={{ color: t.accent, fontFamily: fonts.bold, lineHeight: FACT_LINE }}>{left}</Text> : null}
                <Text variant="small" style={{ lineHeight: FACT_LINE }}>{duration(book.durationSec)}</Text>
                {book.year ? <Text variant="small" style={{ lineHeight: FACT_LINE }}>{book.year}</Text> : null}
                {book.chapters.length > 1 && !inProgress ? <Text variant="small" style={{ lineHeight: FACT_LINE }}>{plural(book.chapters.length, "chapter")}</Text> : null}
                {book.missingSince ? <Text variant="small" style={{ color: t.danger, lineHeight: FACT_LINE }}>Files missing</Text> : null}
              </MetaLine>
              <HeroActions
                play={
                  <RoundPlay
                    playing={current && playing}
                    loading={current && loading}
                    label={`${playLabel}, ${playSub}`}
                    onPress={onPlay}
                    progress={inProgress ? pct : null}
                  />
                }
                start={
                  <>
                    {canPlayNext ? (
                      <HeroIcon label={onPlayNext ? "Remove from Play next" : "Add to Play next"} on={onPlayNext} onPress={togglePlayNext}>
                        {(c) => <QueueAddIcon size={24} queued={onPlayNext} color={c} />}
                      </HeroIcon>
                    ) : null}
                    <HeroDownload
                      download={download}
                      label="Download"
                      onDownload={() => downloadBook(book)}
                      onCancel={() => removeDownload("book", book.id)}
                      onRemove={() => setConfirmRemove(true)}
                    />
                  </>
                }
                end={
                  <HeroIcon label={finished ? "Mark as not finished" : "Mark as finished"} on={finished} onPress={() => void markFinished(!finished)}>
                    {(c) => <PlayedIcon size={24} played={finished} color={c} checkColor={t.onAccent} />}
                  </HeroIcon>
                }
              />
            </ItemHero>
          </MiniHeadSource>

          {book.description ? <Description text={book.description} lines={4} longerThan={220} /> : null}

          {bookmarks.length ? (
            <>
              <SectionTitle title="Bookmarks" />
              <BookmarkRows bookmarks={bookmarks} onJump={openBookmark} />
            </>
          ) : null}

          {book.chapters.length > 1 ? (
            <>
              <SectionTitle title="Chapters" />
              <ChapterList chapters={book.chapters} current={currentChapter} onPick={playChapter} />
            </>
          ) : null}
        </View>
      </ScrollView>
      <MiniHeadBar head={mini} title={book.title} art={cover600} right={moreButton} />

      <BottomMiniPlayer />
      <BookActions book={book} open={menu} onClose={() => setMenu(false)} onHidden={backIfHere} onRemoved={toLibrary} />
      <RemoveDownloadSheet
        open={confirmRemove}
        title={book.title}
        onConfirm={() => removeDownload("book", book.id)}
        onClose={() => setConfirmRemove(false)}
      />
    </View>
  );
}
