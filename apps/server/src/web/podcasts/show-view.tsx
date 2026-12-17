"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  addTo,
  apiPaths,
  type BookmarkDto,
  type EpisodeDto,
  type EpisodeWithShow,
  FALLBACK_TINT,
  type Page,
  plural,
  type PodcastDetail,
  ROW_PAGE,
  shortDate,
  SHOW_TABS,
  type ShowTab,
} from "@murmur/shared/client";
import { More, useDebounced, usePaged } from "../paged";
import { RowsSkeleton } from "../skeletons";
import { BookmarkRows } from "../bookmark-rows";
import { MoreLikeList } from "./browse";
import { usePodcastBookmarks } from "../bookmarks";
import { Cover } from "../cover";
import { CheckIcon, FilterIcon, LockIcon, SearchIcon } from "../icons";
import { usePlayerControls } from "../player/engine";
import { Chip, Chips, Description, EmptyState, HeroBar, IconButton, SearchBox } from "../ui";
import { Sheet, SheetItem } from "../sheet";
import { EpisodeRow } from "./episode-row";
import { MenuSheet } from "../card-menu";
import { MarkAllPlayedSheet, PodcastMenuItems, UnsubscribeSheet } from "./podcast-menu";

/** A quiet check on the cover's top right corner says you're subscribed; it asks before unsubscribing. */
function SubscribedCheck({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="cover-corner" aria-label="Subscribed. Unsubscribe" onClick={onClick}>
      <CheckIcon size={16} />
    </button>
  );
}

const episodeId = (e: EpisodeDto) => e.id;

function byEpisode(bookmarks: BookmarkDto[]) {
  const groups = new Map<string, BookmarkDto[]>();
  for (const b of bookmarks) addTo(groups, b.itemId, b);
  return groups;
}

export function ShowView({
  podcast,
  bookmarks: firstBookmarks,
  firstPage,
  initialTab,
}: {
  podcast: PodcastDetail;
  bookmarks: BookmarkDto[];
  initialTab: ShowTab;
  /** The newest episodes, sent with the page; the rest load as you scroll. */
  firstPage: Page<EpisodeDto>;
}) {
  const router = useRouter();
  const [oldestFirst, setOldestFirst] = useState(false);
  const [sheet, setSheet] = useState<null | "menu" | "unsubscribe" | "played" | "sort">(null);
  const [tabPicked, setTab] = useState<ShowTab>(initialTab);
  const player = usePlayerControls();
  const bookmarks = usePodcastBookmarks(podcast.id, firstBookmarks);
  // Grouped by episode, newest bookmark's episode first. Rows are in order within each.
  const bookmarkGroups = useMemo(
    () => [...byEpisode(bookmarks).values()].sort((a, b) => Math.max(...b.map((m) => m.createdAt)) - Math.max(...a.map((m) => m.createdAt))),
    [bookmarks],
  );
  const firstByEpisode = useMemo(() => byEpisode(firstBookmarks), [firstBookmarks]);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");

  // Bookmarks is only offered while there are some; deleting the last one goes back to Episodes.
  const tab: ShowTab = tabPicked === "bookmarks" && !bookmarks.length ? "episodes" : tabPicked;
  const tabs = SHOW_TABS.filter((t) => t.id !== "bookmarks" || bookmarks.length);

  // The server orders, narrows and searches the list, so each of those is its own paged list.
  const q = useDebounced(query.trim().toLowerCase(), 250);
  const newest = apiPaths.podcastEpisodeList(podcast.id);
  const list = usePaged<EpisodeDto>(
    tab === "episodes" || tab === "unplayed" ? apiPaths.podcastEpisodeList(podcast.id, { oldest: oldestFirst, unplayed: tab === "unplayed", q }) : null,
    episodeId,
    ROW_PAGE,
    { [newest]: firstPage },
  );
  const changed = () => router.refresh();

  const visible: EpisodeWithShow[] = useMemo(
    () =>
      list.items.map((e) => ({
        ...e,
        podcastTitle: podcast.title,
        podcastCoverHash: podcast.coverHash,
        podcastCoverColor: podcast.coverColor,
        speed: podcast.speed,
      })),
    [list.items, podcast],
  );


  return (
    <>
      <div className="hero" style={{ "--tint": podcast.coverColor ?? FALLBACK_TINT.show } as React.CSSProperties}>
        <HeroBar fallback="/podcasts" onMore={() => setSheet("menu")} mini={{ title: podcast.title, art: podcast.coverHash ? apiPaths.podcastCoverUrl(podcast.id, podcast.coverHash, 600) : null }} />
        <div className="book-hero">
          <div className="cover-wrap">
            <Cover
              src={podcast.coverHash ? apiPaths.podcastCoverUrl(podcast.id, podcast.coverHash, 600) : null}
              color={podcast.coverColor}
              title={podcast.title}
              large
            />
            <SubscribedCheck onClick={() => setSheet("unsubscribe")} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
            <h1 className="book-title">{podcast.title}</h1>
            {podcast.author ? <div className="book-narrator">{podcast.author}</div> : null}
            <div className="book-meta">
              <span>{plural(podcast.episodeCount, "episode")}</span>
              {podcast.latestPublishedAt ? <span>Latest {shortDate(podcast.latestPublishedAt)}</span> : null}
              {/* Told by the feed itself (a key in its URL, or itunes:block); never sent for ad detection. */}
              {podcast.privateFeed ? (
                <span className="book-meta-icon" title="A personal feed, so it isn't sent for ad detection">
                  <LockIcon size={12} />
                  Private
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </div>


      {podcast.lastError ? (
        <p className="error small" role="alert">
          Last feed check failed: {podcast.lastError}
        </p>
      ) : null}

      {podcast.description ? <Description text={podcast.description} longerThan={140} lines={2} /> : null}

      <div className="episodes-head">
        <div className="show-tabs">
          <Chips kind="tabs" label="Episodes view">
            {tabs.map((t) => (
              <Chip key={t.id} selected={tab === t.id} onClick={() => setTab(t.id)}>
                {t.label}
              </Chip>
            ))}
          </Chips>
          {tab === "bookmarks" || tab === "morelike" ? null : (
            <div className="show-tabs-actions">
              <IconButton
                label="Search episodes"
                on={searching}
                onClick={() => {
                  setSearching((s) => !s);
                  setQuery("");
                }}
              >
                <SearchIcon />
              </IconButton>
              <IconButton label="Sort episodes" onClick={() => setSheet("sort")}>
                <FilterIcon />
              </IconButton>
            </div>
          )}
        </div>
        {searching && tab !== "bookmarks" && tab !== "morelike" ? (
          <SearchBox value={query} onChange={setQuery} placeholder="Search episodes" label="Search episodes" />
        ) : null}
      </div>

      <div key={tab} className="view-fade">
      {tab === "morelike" ? (
        <MoreLikeList feedUrl={podcast.feedUrl} />
      ) : tab === "bookmarks" ? (
        <div className="pod-bookmarks">
          {bookmarkGroups.map((group) => (
            <section key={group[0]!.itemId} className="bookmark-group">
              <h3 className="list-row-title">{group[0]!.title}</h3>
              <BookmarkRows
                bookmarks={group}
                onJump={(b) => void player.jumpTo({ itemType: "episode", itemId: b.itemId }, b.positionSec)}
              />
            </section>
          ))}
        </div>
      ) : list.total === 0 ? (
        q ? (
          <EmptyState>No episodes match.</EmptyState>
        ) : tab === "unplayed" ? (
          <EmptyState title="No unplayed episodes">You're all caught up.</EmptyState>
        ) : (
          <EmptyState title="No episodes yet">New episodes show up here once the feed has them.</EmptyState>
        )
      ) : (
        <div>
          {visible.map((e) => (
            <EpisodeRow key={e.id} episode={e} firstBookmarks={firstByEpisode.get(e.id)} onChanged={changed} />
          ))}
          <More more={list.more} failed={list.failed} loadMore={list.loadMore} loaded={visible.length}>
            <RowsSkeleton />
          </More>
        </div>
      )}
      </div>

      <Sheet open={sheet === "sort"} onClose={() => setSheet(null)} title="Sort episodes">
        {[false, true].map((oldest) => (
          <SheetItem
            key={String(oldest)}
            active={oldestFirst === oldest}
            onClick={() => {
              setOldestFirst(oldest);
              setSheet(null);
            }}
          >
            {oldest ? "Oldest first" : "Newest first"}
          </SheetItem>
        ))}
      </Sheet>

      <MenuSheet
        open={sheet === "menu"}
        onClose={() => setSheet(null)}
        title={podcast.title}
        items={(choose) => <PodcastMenuItems podcast={podcast} choose={choose} markAll={() => setSheet("played")} unsubscribe={() => setSheet("unsubscribe")} />}
      />
      <MarkAllPlayedSheet podcast={podcast} open={sheet === "played"} onClose={() => setSheet(null)} />
      {/* Replaced, not pushed: Back mustn't return to a show you've left. */}
      <UnsubscribeSheet podcast={podcast} open={sheet === "unsubscribe"} onClose={() => setSheet(null)} after={() => router.replace("/podcasts")} />
    </>
  );
}
