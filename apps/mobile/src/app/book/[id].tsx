import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { apiPaths, type BookDetail, chapterAt, type ChapterDto, duration, HttpError, pastStart, plural, timeLeft } from "@murmur/shared/client";
import { BookmarkRows, openBookmark } from "@/components/bookmarks";
import { ChapterList } from "@/components/chapters";
import { MiniHeadBar, MiniHeadSource, useMiniHead } from "@/components/mini-head";
import { BottomMiniPlayer } from "@/components/mini-player";
import { HeroBackdrop, ItemHero, MetaLine } from "@/components/hero";
import { CheckIcon, DownloadIcon, MoreIcon, PauseIcon, PlayIcon, QueueAddIcon } from "@/components/icons";
import { openGroup, PAD } from "@/components/library";
import { BackRow, Empty, NestedFallback, toLibrary, useBackIfFocused, useBottomPad, SectionTitle, useTopInset } from "@/components/page";
import { BookActions, useBookActions } from "@/components/book-card";
import { RemoveDownloadSheet } from "@/components/sheet";
import { FadeIn } from "@/components/skeleton";
import { ACTION_HEIGHT, Bar, IconButton, RoundButton, Text } from "@/components/ui";
import { useBookmarks } from "@/lib/bookmarks";
import { useBook } from "@/lib/data";
import { downloadBook, downloadingText, getDownload, removeDownload, useDownload, type Download } from "@/lib/downloads";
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
      <BookView book={book} download={dl} />
    </FadeIn>
  );
}

function BookView({ book, download }: { book: BookDetail; download: Download | undefined }) {
  const t = useTheme();
  const top = useTopInset();
  const bottomPad = useBottomPad();
  const { current, finished, onPlayNext, canPlayNext, markFinished, togglePlayNext } = useBookActions(book);
  const playing = usePlayerSelect((s) => s.playing);
  const loading = usePlayerSelect((s) => s.loading);
  const live = useItemPosition("book", book.id) ?? 0;
  const bookmarks = useBookmarks("book", book.id);
  const [menu, setMenu] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const backIfHere = useBackIfFocused();
  const mini = useMiniHead();
  // Stable, so the chapter list only redraws when the chapter changes.
  const playChapter = useCallback((c: ChapterDto) => play(bookToPlayable(book), c.startSec), [book]);

  const position = current ? live : book.progress && !book.progress.finished ? book.progress.positionSec : 0;
  const started = pastStart(position);
  const pct = book.durationSec ? Math.min(100, (position / book.durationSec) * 100) : 0;
  const currentChapter = started || current ? chapterAt(book.chapters, position) : -1;
  const left = timeLeft(book.durationSec, position);
  const [playLabel, playSub] = current
    ? playing
      ? ["Pause", left]
      : ["Resume", left]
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

  const toggleDownload = () => {
    setMenu(false);
    const existing = getDownload("book", book.id);
    // A finished download is asked about first; cancelling one in progress isn't.
    if (existing?.status === "done") setConfirmRemove(true);
    else if (existing?.status === "downloading") removeDownload("book", book.id);
    else downloadBook(book);
  };

  const cover600 = book.coverHash ? apiPaths.coverUrl(book.id, book.coverHash, 600) : null;
  const downloadLabel =
    download?.status === "done"
      ? "Remove download"
      : download?.status === "downloading"
        ? `${downloadingText(download)}, tap to cancel`
        : download?.status === "error"
          ? "Download failed, try again"
          : "Download";

  const moreButton = (
    <IconButton label="More options" onPress={() => setMenu(true)} style={{ marginRight: -10 }}>
      <MoreIcon color={t.text} />
    </IconButton>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: bottomPad }} keyboardShouldPersistTaps="handled" onScroll={mini.onScroll} scrollEventThrottle={16}>
        <View style={{ paddingTop: top, paddingHorizontal: PAD }}>
          <HeroBackdrop path={cover600} color={book.coverColor} height={top + 460} />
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
                <Text variant="small">{duration(book.durationSec)}</Text>
                {book.year ? <Text variant="small">{book.year}</Text> : null}
                {book.chapters.length > 1 ? <Text variant="small">{plural(book.chapters.length, "chapter")}</Text> : null}
                {book.missingSince ? <Text variant="small" style={{ color: t.danger }}>Files missing</Text> : null}
              </MetaLine>
            </ItemHero>
          </MiniHeadSource>

          <View style={{ flexDirection: "row", gap: 10, marginTop: 22 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${playLabel}, ${playSub}`}
              onPress={onPlay}
              style={({ pressed }) => ({
                flex: 1,
                height: ACTION_HEIGHT,
                borderRadius: ACTION_HEIGHT / 2,
                backgroundColor: t.accent,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                paddingHorizontal: 16,
                opacity: pressed ? 0.85 : 1,
              })}
            >
              {current && loading ? (
                <ActivityIndicator color={t.onAccent} />
              ) : current && playing ? (
                <PauseIcon size={22} color={t.onAccent} />
              ) : (
                <PlayIcon size={22} color={t.onAccent} />
              )}
              {/* The action stays in the accessibility label; the icon says it on screen. */}
              <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: fonts.bold, fontSize: 15, color: t.onAccent }}>
                {playSub}
              </Text>
            </Pressable>
            {canPlayNext ? (
              <RoundButton
                label={onPlayNext ? "Remove from Play next" : "Add to Play next"}
                active={onPlayNext}
                filled={onPlayNext}
                onPress={togglePlayNext}
              >
                <QueueAddIcon size={22} queued={onPlayNext} color={onPlayNext ? t.onAccent : t.text} />
              </RoundButton>
            ) : null}
            <RoundButton label={downloadLabel} active={download?.status === "done"} onPress={toggleDownload}>
              {download?.status === "downloading" ? (
                <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: download.waiting ? t.muted : t.accent }}>{Math.round(download.progress * 100)}%</Text>
              ) : (
                <DownloadIcon size={22} color={download?.status === "done" ? t.accent : download?.status === "error" ? t.danger : t.text} />
              )}
            </RoundButton>
            <RoundButton
              label={finished ? "Mark as not finished" : "Mark as finished"}
              active={finished}
              onPress={() => void markFinished(!finished)}
            >
              <CheckIcon size={22} color={finished ? t.accent : t.text} />
            </RoundButton>
          </View>
          {started || current ? (
            <View style={{ marginTop: 14 }}>
              <Bar pct={pct} height={4} />
            </View>
          ) : null}

          {book.description ? (
            <Pressable onPress={() => setExpanded((e) => !e)} style={{ marginTop: 18, gap: 4 }}>
              <Text numberOfLines={expanded ? undefined : 4}>{book.description}</Text>
              {book.description.length > 220 ? (
                <Text variant="small" style={{ color: t.accent, fontFamily: fonts.bold }}>
                  {expanded ? "Less" : "More"}
                </Text>
              ) : null}
            </Pressable>
          ) : null}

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
