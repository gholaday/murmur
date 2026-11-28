"use client";

import { type AlbumSummary, type BookSummary, bookIssues, GRID_PAGE, LIBRARY_LIST_TEXT, type LibraryList } from "@murmur/shared/client";
import { More, useShown } from "../paged";
import { CardsSkeleton } from "../skeletons";
import { BulkMatch } from "../library/bulk-match";
import { BookCard } from "../library/book-card";
import { BookActions } from "../book/book-actions";
import { AlbumMatchAll } from "../music/match-all";
import { AlbumCard } from "../music/music-view";
import { EmptyState, NestedHead } from "../ui";

/** One of You > Library's lists for admins, opened from its row. */
export function LibraryListView({ list, books, albums }: { list: LibraryList; books: BookSummary[]; albums: AlbumSummary[] }) {
  const { title, sub } = LIBRARY_LIST_TEXT[list];
  // The head is drawn by the list, so Match all can sit among its actions.
  const head = (action: React.ReactNode) => <NestedHead title={title} sub={sub} fallback="/you/library" actions={action} />;
  return list === "albums" ? <AlbumList albums={albums} head={head} /> : <BookList list={list} books={books} head={head} />;
}

type Head = (action: React.ReactNode) => React.ReactNode;

function BookList({ list, books, head }: { list: "attention" | "unmatched"; books: BookSummary[]; head: Head }) {
  const shown = list === "unmatched" ? books.filter((b) => !b.matched) : books.filter((b) => bookIssues(b).length > 0);
  // Match all works on the whole list, so it's all here; a long one draws a page at a time.
  const cards = useShown(shown, GRID_PAGE);
  const grid = (
    <section className="section">
      {shown.length ? (
        <div className="grid">
          {cards.shown.map((b) => (
            // Unmatched books already carry a "Not matched" mark on the cover, so they show their author.
            <BookCard key={b.id} book={b} sub={list === "unmatched" ? undefined : bookIssues(b).join(", ")} />
          ))}
          <More grid more={cards.more} loadMore={cards.loadMore} loaded={cards.shown.length}>
            <CardsSkeleton />
          </More>
        </div>
      ) : (
        <EmptyState>{LIBRARY_LIST_TEXT[list].empty}</EmptyState>
      )}
    </section>
  );
  return (
    <BookActions>
      {list === "unmatched" ? (
        <BulkMatch unmatched={shown.filter((b) => b.missingSince === null).length} head={head}>
          {grid}
        </BulkMatch>
      ) : (
        <>
          {head(null)}
          {grid}
        </>
      )}
    </BookActions>
  );
}

function AlbumList({ albums, head }: { albums: AlbumSummary[]; head: Head }) {
  const shown = albums.filter((a) => !a.matched);
  const cards = useShown(shown, GRID_PAGE);
  return (
    <AlbumMatchAll albums={shown} head={head}>
      <section className="section">
        {shown.length ? (
          <div className="grid">
            {cards.shown.map((a) => (
              <AlbumCard key={a.id} album={a} />
            ))}
            <More grid more={cards.more} loadMore={cards.loadMore} loaded={cards.shown.length}>
              <CardsSkeleton />
            </More>
          </div>
        ) : (
          <EmptyState>{LIBRARY_LIST_TEXT.albums.empty}</EmptyState>
        )}
      </section>
    </AlbumMatchAll>
  );
}
