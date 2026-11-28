"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "../toast";
import {
  apiPaths,
  BOOK_SECTION_TITLES,
  type BookGroup,
  type BookHome,
  type BookSection,
  type BookSectionId,
  type BookSummary,
  bySeriesOrder,
  GRID_PAGE,
  GROUP_PAGE,
  groupBy,
  MAX_PAGE,
  seriesLabel,
  SHELF_SIZE,
  SHELF_TITLES,
  type ShelfId,
  sortBooks,
  BOOK_SORTS,
  type BookSort as Sort,
  storageKeys,
  shelfSub,
} from "@murmur/shared/client";
import { api } from "../api";
import { type Firsts, More, usePaged } from "../paged";
import { CardsSkeleton, GroupsSkeleton } from "../skeletons";
import { CustomizeIcon, FilterIcon } from "../icons";
import { BookActions } from "../book/book-actions";
import { ChoiceSheet } from "../sheet";
import { DragHandle, reorder, useSortable } from "../sortable";
import { Chip, Chips, EmptyState, NestedHead, ScrollRow, SectionTitle, useSavedChoice } from "../ui";
import { BookCard, ContinueCard } from "./book-card";
import { LibraryTitle } from "./library-title";
import { PlayNextList } from "./play-next-list";
import { SelectionProvider } from "./selection";

type Tab = "books" | "authors" | "series" | "finished";

/** Customize (reordering and hiding Home's shelves) is hidden for now; the mode stays for when it's back. */
const SHOW_CUSTOMIZE = false;

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "books", label: "Home" },
  { id: "authors", label: "Authors" },
  { id: "series", label: "Series" },
  { id: "finished", label: "Finished" },
];

/** A titled row of cards, like an author on Books or an artist on Music: the heading opens it. */
export function GroupGrid({
  title,
  noun = "book",
  count,
  sub,
  side,
  onOpen,
  children,
}: {
  title: string;
  /** What the count counts. */
  noun?: string;
  count: number;
  sub?: string | null;
  side?: string | null;
  onOpen: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="section">
      <div className="section-head">
        <div className="group-head">
          <SectionTitle title={title} count={count} noun={noun} onOpen={onOpen} />
          {/* The author at the left, a note like "1 finished" at the right of the same line. */}
          {sub || side ? (
            <div className="group-sub muted small">
              <span className="group-sub-text">{sub}</span>
              {side ? <span className="group-side">{side}</span> : null}
            </div>
          ) : null}
        </div>
      </div>
      <ScrollRow>{children}</ScrollRow>
    </section>
  );
}

interface LibraryProps {
  /** Home's shelves and counts, worked out by the server. Every full list loads a page at a time. */
  home: BookHome;
  /** The first screen of All books, Finished and each shelf, and of Authors and Series, so they open at once. */
  firsts: Firsts<BookSummary>;
  groupFirsts: Firsts<BookGroup>;
  emptyReason: string;
  /** The server's date (YYYY-MM-DD), which seeds the daily Not started shuffle. */
  today: string;
  /** Your Books tab layout: section order and which are hidden. */
  sections: BookSection[];
}

export function Library(props: LibraryProps) {
  return (
    <BookActions>
      <LibraryView {...props} />
    </BookActions>
  );
}

const bookId = (b: BookSummary) => b.id;
const groupName = (g: BookGroup) => g.name;

function LibraryView({ home, firsts, groupFirsts, emptyReason, today, sections: savedSections }: LibraryProps) {
  const pathname = usePathname();
  const params = useSearchParams();
  const tab = (params.get("tab") as Tab | null) ?? "books";
  const author = params.get("author");
  const series = params.get("series");
  const shelfParam = params.get("shelf");
  const shelf = shelfParam && shelfParam in SHELF_TITLES ? (shelfParam as ShelfId) : null;
  const allBooks = shelfParam === "all";
  const [sort, setSort] = useSavedChoice<Sort>(storageKeys.librarySort, "added", BOOK_SORTS);
  const [sortOpen, setSortOpen] = useState(false);
  const [sections, setSections] = useState(savedSections);
  const [customizing, setCustomizing] = useState(false);

  // Shown at once; put back if the server doesn't take it.
  const saveSections = (next: BookSection[]) => {
    const previous = sections;
    setSections(next);
    api(apiPaths.prefs, { method: "PUT", body: { bookSections: next } }).catch((err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Couldn't save the layout.");
      setSections(previous);
    });
  };

  const go =(next: Record<string, string | null>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v);
    const qs = p.toString();
    // Every view loads its own list, so the page itself isn't fetched again; Next keeps
    // useSearchParams in step with pushState.
    window.history.pushState(null, "", qs ? `${pathname}?${qs}` : pathname);
    // A shelf, author or series opens like a new page, at the top. Tab switches stay put.
    if (next.shelf || next.author || next.series) window.scrollTo(0, 0);
  };

  const { shelves, counts } = home;
  const titleOf = (id: BookSectionId) => (id === "like" ? home.likeTitle : BOOK_SECTION_TITLES[id]);

  // The one full list on screen, if any: all books, a shelf, Finished, or one author's or series' books.
  const drill = allBooks || !!shelf || !!author || !!series;
  const gridPath = allBooks
    ? apiPaths.bookList({ sort })
    : shelf
      ? apiPaths.bookList({ shelf, day: today })
      : author
        ? apiPaths.bookList({ author })
        : series
          ? apiPaths.bookList({ series })
          : tab === "finished"
            ? apiPaths.bookList({ finished: true })
            : null;
  // An author's page groups their books by series, and Play next is dragged into order: both need the whole list.
  const grid = usePaged<BookSummary>(gridPath, bookId, author || shelf === "playnext" ? MAX_PAGE : GRID_PAGE, firsts);
  // The Authors and Series tabs: each author or series with its books, a page of them at a time.
  const groups = usePaged<BookGroup>(!drill && (tab === "authors" || tab === "series") ? apiPaths.bookGroups(tab === "authors" ? "author" : "series") : null, groupName, GROUP_PAGE, groupFirsts);
  // Home's All books shelf follows the sort; the server sent it newest first.
  const sortedTop = usePaged<BookSummary>(!drill && tab === "books" && sort !== "added" ? apiPaths.bookList({ sort }) : null, bookId, SHELF_SIZE);
  const topBooks = sort !== "added" && sortedTop.items.length ? sortedTop.items : home.all;
  const gridTail = (
    <More grid more={grid.more} failed={grid.failed} loadMore={grid.loadMore} loaded={grid.items.length}>
      <CardsSkeleton />
    </More>
  );

  const sortSheet = <ChoiceSheet open={sortOpen} onClose={() => setSortOpen(false)} title="Sort books" choices={BOOK_SORTS} value={sort} onPick={setSort} />;

  // The Library title and tabs, drawn even with no books so Music and Watch stay a tap away.
  const libraryHead = (
    <div className="library-head">
      <div className="page-head">
        <LibraryTitle current="books" />
        <div className="head-actions">
          {/* While Customize is hidden, its Done still shows once the empty state's Customize opens it. */}
          {(SHOW_CUSTOMIZE || customizing) && tab === "books" && home.total > 0 ? (
            <button
              type="button"
              className={`icon-btn ${customizing ? "accent" : ""}`}
              aria-label={customizing ? "Done customizing" : "Customize"}
              aria-pressed={customizing}
              onClick={() => setCustomizing((c) => !c)}
            >
              <CustomizeIcon />
            </button>
          ) : null}
        </div>
      </div>
      <Chips kind="tabs" label="Library view">
        {TABS.map((t) => (
          <Chip
            key={t.id}
            selected={tab === t.id}
            onClick={() => {
              setCustomizing(false);
              go({ tab: t.id === "books" ? null : t.id });
            }}
          >
            {t.label}
          </Chip>
        ))}
      </Chips>
    </div>
  );

  if (home.total === 0) {
    return (
      <>
        {libraryHead}
        <EmptyState title="No books yet">{emptyReason}</EmptyState>
      </>
    );
  }

  // Every book, opened from the All books heading, in the chosen sort. Sort lives only here: the
  // other tabs group books their own way, and the All books shelf on Home follows it.
  if (allBooks) {
    return (
      <SelectionProvider key="all" books={grid.items} more={grid.more} loadAll={grid.loadAll}>
        <NestedHead
          title={BOOK_SECTION_TITLES.all}
          actions={
            <button type="button" className="icon-btn" aria-label="Sort" onClick={() => setSortOpen(true)}>
              <FilterIcon />
            </button>
          }
        />
        <div className="grid">
          {grid.items.map((b) => (
            <BookCard key={b.id} book={b} />
          ))}
          {gridTail}
        </div>
        {sortSheet}
      </SelectionProvider>
    );
  }

  // A shelf's full list, opened from its heading.
  if (shelf === "playnext") return <PlayNextList books={grid.total === null ? null : grid.items} />;
  if (shelf) {
    return (
      <SelectionProvider key={shelf} books={grid.items} more={grid.more} loadAll={grid.loadAll}>
        <NestedHead title={titleOf(shelf)} />
        {grid.total === 0 ? (
          <EmptyState>Nothing here right now.</EmptyState>
        ) : (
          <div className="grid">
            {grid.items.map((b) => (
              <BookCard key={b.id} book={b} sub={shelfSub(shelf, b)} />
            ))}
            {gridTail}
          </div>
        )}
      </SelectionProvider>
    );
  }

  // Drill-down views: one author or one series.
  if (author || series) {
    const list = grid.items;
    const groups = author ? groupBy(list, (b) => b.series ?? "") : [];
    const standalone = author ? list.filter((b) => !b.series) : [];
    // In the order they show, for shift-click runs. A series comes in its order from the server.
    const shown = series ? list : [...groups.flatMap(([, items]) => [...items].sort(bySeriesOrder)), ...sortBooks(standalone, "title")];
    return (
      <SelectionProvider key={`${author}:${series}`} books={shown} more={grid.more} loadAll={grid.loadAll}>
        <NestedHead title={author ?? series ?? ""} sub={series ? list[0]?.author : null} />
        {series ? (
          <div className="grid">
            {shown.map((b) => (
              <BookCard key={b.id} book={b} sub={b.seriesPosition !== null ? `Book ${b.seriesPosition}` : b.author} />
            ))}
            {gridTail}
          </div>
        ) : grid.total === null ? (
          <More more failed={grid.failed} loadMore={grid.loadMore} loaded={0}>
            <GroupsSkeleton />
          </More>
        ) : (
          <>
            {groups.map(([name, items]) => (
              <section key={name} className="section">
                <div className="section-head">
                  <SectionTitle title={name} count={items.length} noun="book" onOpen={() => go({ series: name })} />
                </div>
                <ScrollRow>
                  {[...items].sort(bySeriesOrder).map((b) => (
                    <BookCard key={b.id} book={b} sub={b.seriesPosition !== null ? `Book ${b.seriesPosition}` : null} />
                  ))}
                </ScrollRow>
              </section>
            ))}
            {standalone.length ? (
              <section className="section">
                {groups.length ? <SectionTitle title="Standalone" count={standalone.length} noun="book" /> : null}
                <ScrollRow>
                  {sortBooks(standalone, "title").map((b) => (
                    <BookCard key={b.id} book={b} sub={null} />
                  ))}
                </ScrollRow>
              </section>
            ) : null}
          </>
        )}
      </SelectionProvider>
    );
  }

  /** A Books tab section's cards, or null when it has none. */
  const sectionBody = (id: BookSectionId): React.ReactNode => {
    if (id === "continue") {
      return shelves.continue.length ? (
        <ScrollRow className="row-scroll">
          {shelves.continue.map((b) => (
            <ContinueCard key={b.id} book={b} />
          ))}
        </ScrollRow>
      ) : null;
    }
    const list = id === "all" ? topBooks : shelves[id];
    return list.length ? (
      <ScrollRow>
        {list.map((b) => (
          <BookCard key={b.id} book={b} sub={id === "all" ? undefined : shelfSub(id, b)} />
        ))}
      </ScrollRow>
    ) : null;
  };

  // The books this tab shows as cards, top to bottom and each once, for selecting several.
  const shown: BookSummary[] = (() => {
    const lists =
      tab === "books"
        ? sections.filter((s) => !s.hidden && s.id !== "continue").map((s) => (s.id === "all" ? topBooks : shelves[s.id]))
        : tab === "finished"
          ? [grid.items]
          : groups.items.map((g) => g.books);
    const seen = new Set<string>();
    return lists.flat().filter((b) => !seen.has(b.id) && !!seen.add(b.id));
  })();
  // Select all covers the rest of the list too, loaded first.
  const rest = tab === "finished" ? grid : tab === "books" ? null : groups;
  const loadAll = rest && (async () => (tab === "finished" ? await grid.loadAll() : (await groups.loadAll()).flatMap((g) => g.books)));

  return (
    <SelectionProvider books={shown} view={tab} more={!!rest?.more} loadAll={loadAll ?? undefined}>
      {libraryHead}

      <div key={tab} className="view-fade">
          {tab === "books" ? (
            <>
              <BookSections
                sections={sections}
                counts={counts}
                customizing={customizing}
                onChange={saveSections}
                onOpen={(id) => go({ shelf: id })}
                body={sectionBody}
                titleOf={titleOf}
              />
              {!customizing && sections.every((s) => s.hidden) ? (
                <EmptyState title="Everything here is hidden">
                  <button type="button" className="btn" onClick={() => setCustomizing(true)}>
                    Customize
                  </button>
                </EmptyState>
              ) : null}
            </>
          ) : null}

          {tab === "authors"
            ? groups.items.map(({ name, books: items }) => (
                <GroupGrid key={name} title={name} count={items.length} onOpen={() => go({ author: name })}>
                  {items.map((b) => (
                    <BookCard key={b.id} book={b} sub={seriesLabel(b.series, b.seriesPosition)} />
                  ))}
                </GroupGrid>
              ))
            : null}

          {tab === "series" ? (
            home.hasSeries ? (
              groups.items.map(({ name, books: ordered }) => {
                const done = ordered.filter((b) => b.progress?.finished).length;
                return (
                  <GroupGrid
                    key={name}
                    title={name}
                    count={ordered.length}
                    sub={ordered[0]?.author}
                    side={done ? `${done} finished` : null}
                    onOpen={() => go({ series: name })}>
                    {ordered.map((b) => (
                      <BookCard key={b.id} book={b} sub={b.seriesPosition !== null ? `Book ${b.seriesPosition}` : b.author} />
                    ))}
                  </GroupGrid>
                );
              })
            ) : (
              <EmptyState>No series yet.</EmptyState>
            )
          ) : null}

          {tab === "authors" || (tab === "series" && home.hasSeries) ? (
            <More more={groups.more} failed={groups.failed} loadMore={groups.loadMore} loaded={groups.items.length}>
              <GroupsSkeleton />
            </More>
          ) : null}

          {tab === "finished" ? (
            grid.total === 0 ? (
              <EmptyState>No finished books yet.</EmptyState>
            ) : (
              <div className="grid section">
                {grid.items.map((b) => (
                  <BookCard key={b.id} book={b} />
                ))}
                {gridTail}
              </div>
            )
          ) : null}
      </div>
    </SelectionProvider>
  );
}

/**
 * The Books tab's sections in your order. Customizing doesn't swap in another view: the
 * same sections stay put, hidden and empty ones slide open, and each heading fades in a hide
 * button and a handle to drag it into order.
 */
function BookSections({
  sections,
  counts,
  customizing,
  onChange,
  onOpen,
  body,
  titleOf,
}: {
  sections: BookSection[];
  counts: Record<BookSectionId, number>;
  customizing: boolean;
  onChange: (next: BookSection[]) => void;
  onOpen: (id: BookSectionId) => void;
  body: (id: BookSectionId) => React.ReactNode;
  /** More like names its book. */
  titleOf: (id: BookSectionId) => string;
}) {
  const sortable = useSortable((from, to) => onChange(reorder(sections, from, to)));

  return (
    <div ref={sortable.listRef} className={sortable.sorting ? "sorting" : undefined}>
      {sections.map((s, i) => {
        const title = titleOf(s.id);
        const row = sortable.rowProps(i);
        // A hidden section's cards are only needed while customizing, where they slide open on Show.
        const cards = s.hidden && !customizing ? null : body(s.id);
        const shown = customizing || (!s.hidden && cards !== null);
        return (
          <section
            key={s.id}
            data-row
            className={`book-section ${shown ? "" : "collapsed"} ${s.hidden ? "is-hidden" : ""} ${row.className}`}
            style={row.style}
            inert={!shown}
          >
            <div className="book-section-inner">
              <div className="section-head">
                <SectionTitle
                  title={title}
                  count={counts[s.id]}
                  noun="book"
                  onOpen={() => {
                    if (!customizing) onOpen(s.id);
                  }}
                />
                <div className={`customize-actions ${customizing ? "" : "off"}`} inert={!customizing}>
                  <button
                    type="button"
                    className="btn btn-small"
                    aria-label={`${s.hidden ? "Show" : "Hide"} ${title}`}
                    onClick={() => onChange(sections.map((o) => (o.id === s.id ? { ...o, hidden: !o.hidden } : o)))}
                  >
                    {s.hidden ? "Show" : "Hide"}
                  </button>
                  <DragHandle label={title} {...sortable.handleProps(i)} />
                </div>
              </div>
              <div className={`section-body ${s.hidden ? "collapsed" : ""}`}>
                <div className="section-body-inner">{cards ?? <div className="muted small">Nothing here right now.</div>}</div>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}

