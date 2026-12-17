"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLeave } from "../hidden";
import { useCallback, useState } from "react";
import { apiPaths, type BookDetail, type BookmarkDto, chapterAt, duration, FALLBACK_TINT, pastStart, plural, timeLeft } from "@murmur/shared/client";
import { useAdmin } from "../admin";
import { BookmarkRows } from "../bookmark-rows";
import { useBookmarks } from "../bookmarks";
import { MenuSheet } from "../card-menu";
import { ChapterList } from "../chapter-list";
import { Cover } from "../cover";
import { PlayedIcon, QueueAddIcon } from "../icons";
import { bookToPlayable, usePlayerControls, usePlayerSelect, usePosition } from "../player/engine";
import { Description, HeroActions, HeroBar, IconButton, RoundPlay, SectionTitle } from "../ui";
import { RemoveBooksSheet } from "../library/selection";
import { BookMenuItems, useBookActions, useRemoveBook } from "./book-actions";
import { EditBookDialog, type EditTab } from "./edit-dialog";

export function BookView({ book, bookmarks: firstBookmarks }: { book: BookDetail; bookmarks: BookmarkDto[] }) {
  const router = useRouter();
  const leave = useLeave();
  const player = usePlayerControls();
  const { isAdmin } = useAdmin();
  const bookmarks = useBookmarks("book", book.id, firstBookmarks);
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState<EditTab | null>(null);
  const [removing, setRemoving] = useState(false);
  const remover = useRemoveBook(() => router.replace("/"));
  const { current, playing, finished, canPlayNext, onPlayNext, markFinished, togglePlayNext } = useBookActions(book);
  const loading = usePlayerSelect((p) => current && p.loading);

  // Only follow the playhead while this book is the one playing.
  const livePosition = usePosition(current);
  const position = current ? livePosition : book.progress && !book.progress.finished ? book.progress.positionSec : 0;
  const started = pastStart(position);
  const pct = book.durationSec ? Math.min(100, (position / book.durationSec) * 100) : 0;
  const currentChapter = started || current ? chapterAt(book.chapters, position) : -1;
  const playChapter = useCallback((startSec: number) => player.play(bookToPlayable(book), startSec), [player, book]);

  // Starting the book opens the full player; pausing and resuming leave it as it is.
  const onPlay = () => {
    if (current) return player.toggle();
    player.play(bookToPlayable(book), finished ? 0 : undefined);
    player.openPlayer();
  };

  const left = timeLeft(book.durationSec, position);
  // Partway through: the ring around Play shows how far, and the facts say how long is left.
  const inProgress = (started || current) && !finished;
  const [playLabel, playSub] = current
    ? [playing ? "Pause" : "Continue", left]
    : finished
      ? ["Play", duration(book.durationSec)]
      : started
        ? ["Continue", left]
        : ["Play", duration(book.durationSec)];

  const coverSrc = book.coverHash ? apiPaths.coverUrl(book.id, book.coverHash, 600) : null;

  return (
    <>
      <div
        className="hero"
        style={
          {
            "--tint": book.coverColor ?? FALLBACK_TINT.page,
            "--art": coverSrc ? `url("${coverSrc}")` : "none",
          } as React.CSSProperties
        }
      >
        <HeroBar onMore={() => setMenu(true)} moreInRow mini={{ title: book.title, art: coverSrc }} />
        <div className="book-hero">
          <Cover
            src={coverSrc}
            color={book.coverColor}
            title={book.title}
            subtitle={book.author}
            large
          />
          <div className="book-hero-text">
            {book.series ? (
              <div className="book-series">
                <Link href={`/?series=${encodeURIComponent(book.series)}`}>{book.series}</Link>
                {book.seriesPosition !== null ? <span className="muted">Book {book.seriesPosition}</span> : null}
              </div>
            ) : null}
            <h1 className="book-title">{book.title}</h1>
            <div className="book-by">
              {book.author ? (
                <Link className="book-author" href={`/?author=${encodeURIComponent(book.author)}`}>
                  {book.author}
                </Link>
              ) : (
                "Unknown author"
              )}
            </div>
            {book.narrator ? <div className="book-narrator">Narrated by {book.narrator}</div> : null}
            <div className="book-meta">
              {inProgress ? <span className="book-meta-left">{left}</span> : null}
              <span>{duration(book.durationSec)}</span>
              {book.year ? <span>{book.year}</span> : null}
              {book.chapters.length > 1 ? <span className="book-meta-chapters">{plural(book.chapters.length, "chapter")}</span> : null}
              {book.missingSince ? <span className="error">Files missing</span> : null}
            </div>
            <HeroActions
              play={<RoundPlay playing={current && playing} label={`${playLabel}, ${playSub}`} onClick={onPlay} loading={loading} progress={inProgress ? pct : null} />}
              start={
                canPlayNext ? (
                  <IconButton
                    label={onPlayNext ? "Remove from Play next" : "Add to Play next"}
                    on={onPlayNext}
                    onClick={togglePlayNext}
                  >
                    <QueueAddIcon queued={onPlayNext} />
                  </IconButton>
                ) : null
              }
              end={
                <IconButton
                  label={finished ? "Mark as not finished" : "Mark as finished"}
                  on={finished}
                  onClick={() => void markFinished(!finished)}
                >
                  <PlayedIcon played={finished} />
                </IconButton>
              }
              onMore={() => setMenu(true)}
            />
          </div>
        </div>
      </div>

      {book.description ? (
        <Description text={book.description} longerThan={280} />
      ) : null}

      {bookmarks.length ? (
        <section className="section">
          <div className="section-head">
            <SectionTitle title="Bookmarks" />
          </div>
          <BookmarkRows bookmarks={bookmarks} onJump={(b) => void player.jumpTo({ itemType: "book", itemId: book.id }, b.positionSec)} />
        </section>
      ) : null}

      {book.chapters.length > 1 ? (
        <section className="section">
          <div className="section-head">
            <SectionTitle title="Chapters" />
          </div>
          <ChapterList chapters={book.chapters} current={currentChapter} onPick={playChapter} />
        </section>
      ) : null}

      <MenuSheet
        open={menu}
        onClose={() => setMenu(false)}
        title={book.title}
        items={(choose) => (
          <BookMenuItems book={book} edit={(_, tab) => setEditing(tab)} remove={() => setRemoving(true)} choose={choose} after={leave("/")} />
        )}
      />

      {isAdmin ? (
        <RemoveBooksSheet open={removing} books={[book]} busy={remover.busy} onConfirm={() => void remover.remove(book)} onClose={() => setRemoving(false)} />
      ) : null}

      {isAdmin && editing ? (
        <EditBookDialog
          key={editing}
          bookId={book.id}
          open
          tab={editing}
          onClose={() => setEditing(null)}
          onChanged={() => router.refresh()}
          onRemoved={() => router.replace("/")}
        />
      ) : null}
    </>
  );
}
