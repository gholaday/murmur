"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  apiPaths,
  GRID_PAGE,
  percentDone,
  storageKeys,
  WATCH_SORTS,
  type WatchHomeDto,
  type WatchItem,
  watchItemKey,
  watchItemWatched,
  type WatchSort,
} from "@murmur/shared/client";
import { type Firsts, More, usePaged } from "../paged";
import { CardsSkeleton } from "../skeletons";
import { useAdmin } from "../admin";
import { FilterIcon } from "../icons";
import { ChoiceSheet } from "../sheet";
import { Chip, Chips, EmptyState, ScrollRow, SectionTitle, useSavedChoice } from "../ui";
import { LibraryTitle } from "../library/library-title";
import { PosterCard, StillCard } from "./cards";

type WatchTab = "home" | "movies" | "shows" | "watched";
const TABS: Array<{ id: WatchTab; label: string }> = [
  { id: "home", label: "Home" },
  { id: "movies", label: "Movies" },
  { id: "shows", label: "Shows" },
  { id: "watched", label: "Watched" },
];

type Item = WatchItem;

/** The Movies, Shows and Watched sort, kept in this browser. */
const useWatchSort = () => useSavedChoice<WatchSort>(storageKeys.watchSort, "added", WATCH_SORTS);
const watchedOf = watchItemWatched;

function ItemCard({ item }: { item: Item }) {
  if (item.kind === "show") {
    const s = item.s;
    return <PosterCard kind="show" id={s.id} title={s.title} year={s.year} posterHash={s.posterHash} color={s.color} watched={watchedOf(item)} />;
  }
  const m = item.m;
  const partway = m.progress && !m.progress.finished ? percentDone(m.progress.positionSec, m.durationSec) : 0;
  return (
    <PosterCard kind="movie" id={m.id} title={m.title} year={m.year} posterHash={m.posterHash} color={m.color} watched={watchedOf(item)} percent={partway} />
  );
}

/** One sideways row of posters, like the book shelves. */
function PosterShelf({ items }: { items: Item[] }) {
  return (
    <ScrollRow>
      {items.map((i) => (
        <ItemCard key={watchItemKey(i)} item={i} />
      ))}
    </ScrollRow>
  );
}

/** Home's poster shelves, already matched to their movies and shows by the server. */
interface WatchShelves {
  recent: Item[];
  nextInCollection: Item[];
  moreLike: { title: string; items: Item[] } | null;
  surprise: Item[];
}

/** The Watch tab: Continue watching, Next episodes, and recently added movies and shows, then movies, shows and what you've watched. */
export function WatchView({
  home,
  shelves,
  firsts,
  count,
}: {
  home: WatchHomeDto;
  shelves: WatchShelves;
  /** The first screen of Movies, Shows and Watched (newest added), so each tab opens at once. */
  firsts: Firsts<Item>;
  /** How many movies and shows there are in all. */
  count: number;
}) {
  const { isAdmin } = useAdmin();
  const params = useSearchParams();
  const tab = TABS.find((t) => t.id === params.get("tab"))?.id ?? "home";
  const [sort, setSort] = useWatchSort();
  const [sortOpen, setSortOpen] = useState(false);
  // Same as the library tabs: no server round trip, and Next keeps useSearchParams in step.
  const show = (next: WatchTab) => window.history.pushState(null, "", next === "home" ? "/watch" : `/watch?tab=${next}`);

  // The server sorts and narrows; a tab's grid loads a page at a time once it's opened.
  const list = usePaged<Item>(tab === "home" ? null : apiPaths.watchLibrary(tab, sort), watchItemKey, GRID_PAGE, firsts);
  const { nextInCollection, moreLike, surprise } = shelves;
  const recentMovies = shelves.recent.filter((i) => i.kind === "movie");
  const recentShows = shelves.recent.filter((i) => i.kind === "show");

  // No movies or shows folder set up yet.
  if (!home.enabled) {
    return (
      <>
        <div className="page-head">
          <LibraryTitle current="watch" />
        </div>
        <EmptyState title="Nothing to watch yet">
          {isAdmin ? "Mount your movies at /movies and shows at /shows, and they show up here." : "Movies and shows show up here once they're added."}
        </EmptyState>
      </>
    );
  }

  return (
    <>
      <div className="library-head">
      <div className="page-head">
        <LibraryTitle current="watch" />
        <div className="head-actions">
          {tab !== "home" ? (
            <button type="button" className="icon-btn" aria-label={`Sort, ${WATCH_SORTS.find((s) => s.id === sort)?.label}`} onClick={() => setSortOpen(true)}>
              <FilterIcon />
            </button>
          ) : null}
        </div>
      </div>
      <Chips kind="tabs" label="Watch">
        {TABS.map((t) => (
          <Chip key={t.id} selected={tab === t.id} onClick={() => show(t.id)}>
            {t.label}
          </Chip>
        ))}
      </Chips>
      </div>
      <ChoiceSheet open={sortOpen} onClose={() => setSortOpen(false)} title="Sort" choices={WATCH_SORTS} value={sort} onPick={setSort} />

      <div key={tab} className="view-fade">
      {count === 0 ? (
        <EmptyState title="Nothing to watch yet">Movies and shows show up here once the scan finds them.</EmptyState>
      ) : tab === "home" ? (
        <>
          {!home.continueWatching.length && !home.nextEpisodes.length && !nextInCollection.length && !moreLike?.items.length && !surprise.length && !recentMovies.length && !recentShows.length ? (
            <EmptyState>Nothing here yet.</EmptyState>
          ) : null}
          {home.continueWatching.length ? (
            <section className="section">
              <SectionTitle title="Continue watching" />
              <ScrollRow className="row-scroll">
                {home.continueWatching.map((c) => (
                  <StillCard key={c.id} card={c} />
                ))}
              </ScrollRow>
            </section>
          ) : null}
          {home.nextEpisodes.length ? (
            <section className="section">
              <SectionTitle title="Next episodes" />
              <ScrollRow className="row-scroll">
                {home.nextEpisodes.map((c) => (
                  <StillCard key={c.id} card={c} />
                ))}
              </ScrollRow>
            </section>
          ) : null}
          {nextInCollection.length ? (
            <section className="section">
              <SectionTitle title="Next in the collection" />
              <PosterShelf items={nextInCollection} />
            </section>
          ) : null}
          {moreLike?.items.length ? (
            <section className="section">
              <SectionTitle title={moreLike.title} />
              <PosterShelf items={moreLike.items} />
            </section>
          ) : null}
          {surprise.length ? (
            <section className="section">
              <SectionTitle title="Surprise me" />
              <PosterShelf items={surprise} />
            </section>
          ) : null}
          {recentMovies.length ? (
            <section className="section">
              <SectionTitle title="Recently added movies" />
              <PosterShelf items={recentMovies} />
            </section>
          ) : null}
          {recentShows.length ? (
            <section className="section">
              <SectionTitle title="Recently added shows" />
              <PosterShelf items={recentShows} />
            </section>
          ) : null}
        </>
      ) : list.total !== 0 ? (
        <section className="section">
          <div className="grid">
            {list.items.map((i) => (
              <ItemCard key={watchItemKey(i)} item={i} />
            ))}
            <More grid more={list.more} failed={list.failed} loadMore={list.loadMore} loaded={list.items.length}>
              <CardsSkeleton shape="poster" />
            </More>
          </div>
        </section>
      ) : tab === "watched" ? (
        <EmptyState title="Nothing watched yet">Movies you finish, and shows you've seen every episode of, go here.</EmptyState>
      ) : (
        <EmptyState title={tab === "movies" ? "No movies yet" : "No shows yet"}>They show up here once the scan finds them.</EmptyState>
      )}
      </div>
    </>
  );
}
