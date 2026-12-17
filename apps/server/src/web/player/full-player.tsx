"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "../toast";
import { Cover } from "../cover";
import { Marquee } from "../marquee";
import { ChapterList } from "../chapter-list";
import {
  bookFinished,
  type BookmarkDto,
  bookmarkNear,
  bookmarkSpot,
  chapterAt,
  clock,
  duration,
  type EpisodeDto,
  ROW_PAGE,
  showMarkPlayed,
  sleepLabel,
  speedText,
  thirdTile,
  FALLBACK_TINT,
  apiPaths,
  storageKeys,
  type TrackDto,
} from "@murmur/shared/client";
import { api } from "../api";
import { BookmarkNoteSheet, BookmarkRows } from "../bookmark-rows";
import { newBookmark, useBookmarks } from "../bookmarks";
import {
  BookmarkIcon,
  CheckIcon,
  CloseIcon,
  ChevronIcon,
  DownIcon,
  ListIcon,
  MoonIcon,
  MoreIcon,
  NextChapterIcon,
  PauseIcon,
  PlayIcon,
  PrevChapterIcon,
  QueueIcon,
  RepeatIcon,
  RepeatOneIcon,
  ShuffleIcon,
  SkipBackIcon,
  SkipForwardIcon,
} from "../icons";
import { Sheet, SheetItem } from "../sheet";
import { Chip, Chips, EmptyState, IconButton } from "../ui";
import { ClearQueueButton, UpNextList, UpNextSheet } from "../up-next";
import { Credit } from "../music/credit";
import { AD_MODES, adBreak, adModeFor, adPrefsStore, setShowMode, useAdPrefs } from "./ad-prefs";
import { CastButton } from "../cast/cast-button";
import { cssMs, isNarrow, useDocked } from "../css-vars";
import { readPanel, savePanel } from "./panel-state";
import { SleepSheet } from "./sleep-sheet";
import { useCast } from "../cast/cast";
import { playableHref, usePlayer, usePlayerControls, usePlayerSelect, usePosition, useTint } from "./engine";
import { VolumeRow } from "./volume-control";
import { PlayerScrub, useAdMarks } from "./scrub";
import { SpeedSheet } from "./speed-sheet";
import { MixerBars } from "../mixer";
import { SongLists } from "./panel-music";
import { EpisodeToggleButtons, useEpisodeToggles } from "../podcasts/episode-row";
import { More, usePaged } from "../paged";
import { RowsSkeleton } from "../skeletons";
import { AddButton } from "../music/add-button";
import { likeTaps, noteFetchedLike } from "../music/likes";

/**
 * On a phone, pulling the player's top bar or cover down drags the whole player with your finger;
 * let go far enough or fast enough and it slides away and minimises, otherwise it springs back.
 */
export function usePullToClose(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const [pulled, setPulled] = useState(false);
  const drag = useRef<{ y: number; t: number; dy: number; v: number } | null>(null);
  const settle = (el: HTMLElement, transform: string, easing: string) => {
    el.style.transition = `transform ${cssMs("--player-close")}ms ${easing}`;
    el.style.transform = transform;
  };
  const end = (e: React.PointerEvent, cancelled: boolean) => {
    const d = drag.current;
    const el = ref.current;
    drag.current = null;
    if (!d || !el) return;
    if (d.dy > 8) {
      // A pull isn't a tap: the button or Skip ad under the finger stays put.
      const swallow = (ev: Event) => ev.stopPropagation();
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
    }
    if (!cancelled && (d.dy > el.clientHeight * 0.25 || d.v > 0.5)) {
      settle(el, "translateY(100%)", "ease-in");
      setPulled(true);
      setTimeout(onClose, cssMs("--player-close"));
    } else settle(el, "", "ease-out");
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };
  const handlers = {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0 || !isNarrow()) return;
      drag.current = { y: e.clientY, t: e.timeStamp, dy: 0, v: 0 };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = drag.current;
      const el = ref.current;
      if (!d || !el) return;
      const dy = Math.max(0, e.clientY - d.y);
      // Held only once it's a pull, so a tap still reaches the button under the finger.
      if (dy > 8 && !e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId);
      const dt = e.timeStamp - d.t;
      if (dt > 0) d.v = (dy - d.dy) / dt;
      d.dy = dy;
      d.t = e.timeStamp;
      el.style.transition = "none";
      el.style.transform = dy ? `translateY(${dy}px)` : "";
    },
    onPointerUp: (e: React.PointerEvent) => end(e, false),
    onPointerCancel: (e: React.PointerEvent) => end(e, true),
  };
  return { ref, pulled, setPulled, handlers };
}

/**
 * On a wide window the side panel is open or closed as it was last left, after a reload too.
 * Opening it saves "open"; only closing it yourself saves "closed", so the player closing for
 * something else (a video taking over, playback stopping) doesn't change it.
 */
function usePanelMemory(docked: boolean, hasItem: boolean, expanded: boolean, setExpanded: (open: boolean) => void) {
  const restored = useRef(false);
  useEffect(() => {
    // Nothing loaded (stopped, or a video took over): the next item brings the panel back as it was left.
    if (!hasItem) restored.current = false;
    if (!docked || !hasItem || restored.current) return;
    restored.current = true;
    if (readPanel() === "open") setExpanded(true);
  }, [docked, hasItem, setExpanded]);
  useEffect(() => {
    if (docked && expanded && restored.current) savePanel("open");
  }, [docked, expanded]);
}

/** The side panel's width limits, in pixels. */
const PANEL_MIN = 320;
const PANEL_MAX = 560;

const setPanelWidth = (px: number) => {
  const w = Math.round(Math.min(PANEL_MAX, Math.max(PANEL_MIN, px)));
  document.documentElement.style.setProperty("--panel-w", `${w}px`);
  return w;
};

/**
 * The side panel's left edge: drag it (or use the arrow keys on it) to make the panel wider or
 * narrower. The width is kept in this browser.
 */
function PanelResizer() {
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(storageKeys.playerPanelWidth));
      if (saved) setPanelWidth(saved);
    } catch {
      // Blocked storage: the default width.
    }
  }, []);
  const save = (w: number) => {
    try {
      localStorage.setItem(storageKeys.playerPanelWidth, String(w));
    } catch {
      // Blocked storage: the width lasts until the tab closes.
    }
  };
  const current = () => document.querySelector(".player.docked")?.getBoundingClientRect().width ?? PANEL_MIN;
  return (
    <div
      className="panel-resize"
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the player"
      aria-valuemin={PANEL_MIN}
      aria-valuemax={PANEL_MAX}
      tabIndex={0}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        document.documentElement.classList.add("panel-resizing");
        const move = (ev: PointerEvent) => setPanelWidth(window.innerWidth - ev.clientX);
        const up = (ev: PointerEvent) => {
          save(setPanelWidth(window.innerWidth - ev.clientX));
          document.documentElement.classList.remove("panel-resizing");
          el.removeEventListener("pointermove", move);
          el.removeEventListener("pointerup", up);
          el.removeEventListener("pointercancel", up);
        };
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerup", up);
        el.addEventListener("pointercancel", up);
      }}
      onKeyDown={(e) => {
        const step = e.key === "ArrowLeft" ? 16 : e.key === "ArrowRight" ? -16 : 0;
        if (!step) return;
        e.preventDefault();
        save(setPanelWidth(current() + step));
      }}
    />
  );
}

/** Under a book's cover in the side panel (a book has no queue): its chapters and bookmarks. */
function BookLists({
  multiChapter,
  chapterIndex,
  bookmarks,
  onJump,
  empty,
}: {
  multiChapter: boolean;
  chapterIndex: number;
  bookmarks: BookmarkDto[];
  onJump: (b: BookmarkDto) => void;
  empty: React.ReactNode;
}) {
  const { seek } = usePlayerControls();
  const playing = usePlayerSelect((p) => p.playing);
  const chapters = usePlayerSelect((p) => p.item?.chapters ?? null);
  const [tab, setTab] = useState<"chapters" | "bookmarks">("chapters");
  const bookmarkList = bookmarks.length ? <BookmarkRows bookmarks={bookmarks} onJump={onJump} /> : empty;
  if (!multiChapter || !chapters) {
    return (
      <section className="panel-list" aria-label="Bookmarks">
        <div className="panel-list-head">
          <h2 className="eyebrow">Bookmarks</h2>
        </div>
        {bookmarkList}
      </section>
    );
  }
  return (
    <section className="panel-list" aria-label="Chapters and bookmarks">
      <Chips kind="tabs" label="Chapters or bookmarks">
        <Chip selected={tab === "chapters"} onClick={() => setTab("chapters")}>
          Chapters
        </Chip>
        <Chip selected={tab === "bookmarks"} onClick={() => setTab("bookmarks")}>
          Bookmarks
        </Chip>
      </Chips>
      <div key={tab} className="view-fade">
        {tab === "bookmarks" ? bookmarkList : <ChapterList chapters={chapters} current={chapterIndex} playing={playing} onPick={(sec) => seek(sec)} />}
      </div>
    </section>
  );
}

/** Under an episode's cover in the side panel: its chapters (when it has them, first, like a book's), its show's episodes, and this episode's bookmarks. */
function EpisodeLists({
  podcastId,
  multiChapter,
  chapterIndex,
  bookmarks,
  onJump,
  empty,
}: {
  podcastId: string;
  multiChapter: boolean;
  chapterIndex: number;
  bookmarks: BookmarkDto[];
  onJump: (b: BookmarkDto) => void;
  empty: React.ReactNode;
}) {
  const { seek } = usePlayerControls();
  const playing = usePlayerSelect((p) => p.playing);
  const chapters = usePlayerSelect((p) => p.item?.chapters ?? null);
  const hasChapters = multiChapter && !!chapters;
  const [picked, setTab] = useState<"chapters" | "episodes" | "bookmarks">("chapters");
  // An episode without chapters opens on Episodes.
  const tab = picked === "chapters" && !hasChapters ? "episodes" : picked;
  return (
    <section className="panel-list" aria-label={hasChapters ? "Chapters, episodes and bookmarks" : "Episodes and bookmarks"}>
      <Chips kind="tabs" label={hasChapters ? "Chapters, episodes or bookmarks" : "Episodes or bookmarks"}>
        {hasChapters ? (
          <Chip selected={tab === "chapters"} onClick={() => setTab("chapters")}>
            Chapters
          </Chip>
        ) : null}
        <Chip selected={tab === "episodes"} onClick={() => setTab("episodes")}>
          Episodes
        </Chip>
        <Chip selected={tab === "bookmarks"} onClick={() => setTab("bookmarks")}>
          Bookmarks
        </Chip>
      </Chips>
      <div key={tab} className="view-fade">
        {tab === "chapters" && chapters ? (
          <ChapterList chapters={chapters} current={chapterIndex} playing={playing} onPick={(sec) => seek(sec)} />
        ) : tab === "bookmarks" ? (
          bookmarks.length ? (
            <BookmarkRows bookmarks={bookmarks} onJump={onJump} />
          ) : (
            empty
          )
        ) : (
          <ShowEpisodeList podcastId={podcastId} />
        )}
      </div>
    </section>
  );
}

const episodeKey = (e: EpisodeDto) => e.id;

function PanelEpisodeRow({ episode, current }: { episode: EpisodeDto; current: boolean }) {
  const { playRef, toggle } = usePlayerControls();
  const playing = usePlayerSelect((p) => current && p.playing);
  const router = useRouter();
  const finished = !!episode.progress?.finished;
  // Refreshing the page reloads this list too (paged.tsx), and the show's page beside it.
  const toggles = useEpisodeToggles(episode.id, {
    current,
    played: finished && !current,
    finished,
    dur: episode.durationSec ?? 0,
    position: episode.progress?.positionSec,
    onChanged: () => router.refresh(),
  });
  return (
    <li className={`panel-row${finished && !current ? " done" : ""}`}>
      <button
        type="button"
        className="panel-row-open"
        aria-current={current || undefined}
        // A played one starts over, as from its row on the show's page.
        onClick={() => (current ? toggle() : void playRef({ itemType: "episode", itemId: episode.id }, finished ? 0 : undefined))}
      >
        {/* The chapter list's number column: the playing bars, or play while hovering. */}
        <span className="chapter-num">{current ? <MixerBars playing={playing} /> : <PlayIcon size={16} className="panel-row-play" />}</span>
        <span className="chapter-title">{episode.title}</span>
      </button>
      <span className="panel-row-end muted small">{episode.durationSec ? duration(episode.durationSec) : null}</span>
      <span className="panel-row-actions">
        <EpisodeToggleButtons finished={finished} toggles={toggles} current={current} />
      </span>
    </li>
  );
}

/**
 * The show's episodes, newest first, in rows like the chapter list's: the one playing in accent
 * with the playing bars, played ones dimmed. Hovering a row swaps its length for queue and played.
 */
function ShowEpisodeList({ podcastId }: { podcastId: string }) {
  const currentId = usePlayerSelect((p) => (p.item?.type === "episode" ? p.item.id : null));
  const list = usePaged<EpisodeDto>(apiPaths.podcastEpisodeList(podcastId), episodeKey, ROW_PAGE);
  return (
    <>
      <ol className="panel-rows">
        {list.items.map((e) => (
          <PanelEpisodeRow key={e.id} episode={e} current={e.id === currentId} />
        ))}
      </ol>
      <More more={list.more} failed={list.failed} loadMore={list.loadMore} loaded={list.items.length}>
        <RowsSkeleton />
      </More>
    </>
  );
}

export function FullPlayer() {
  const p = usePlayer();
  const castDevice = useCast().device;
  const [sheet, setSheet] = useState<null | "speed" | "sleep" | "chapters" | "bookmarks" | "more" | "ads" | "upnext">(null);
  const [chaptersTab, setChaptersTab] = useState<"chapters" | "bookmarks">("chapters");
  const [editingBookmark, setEditingBookmark] = useState<{ bookmark: BookmarkDto; isNew: boolean } | null>(null);
  const bookmarks = useBookmarks(p.item?.type, p.item?.id);
  const adPrefs = useAdPrefs();
  const marks = useAdMarks(p);
  const [scrub, setScrub] = useState<number | null>(null);
  const { item, expanded, setExpanded } = p;
  const tint = useTint(item);
  // Minimizing plays the opening animation in reverse before the player unmounts.
  const [closing, setClosing] = useState(false);
  const [wasExpanded, setWasExpanded] = useState(expanded);
  const pull = usePullToClose(() => setExpanded(false));
  // A wide window shows the player as a panel beside the page, with Now playing and Queue as tabs;
  // its controls are in the bar along the bottom (PlayerBar).
  const docked = useDocked();
  const [view, setView] = useState<"now" | "queue">("now");
  usePanelMemory(docked, !!item, expanded, setExpanded);
  // The panel's scrollbar shows while it scrolls (player.css), and fades a moment after it stops.
  const scrollTimer = useRef<number | undefined>(undefined);
  const onPanelScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    el.classList.add("scrolling");
    window.clearTimeout(scrollTimer.current);
    scrollTimer.current = window.setTimeout(() => el.classList.remove("scrolling"), 900);
  };
  if (wasExpanded !== expanded) {
    setWasExpanded(expanded);
    setClosing(!expanded);
    if (expanded) pull.setPulled(false);
  }
  // Minimized, the player draws nothing, so it needn't redraw on every tick.
  const position = usePosition(expanded || closing);
  useEffect(() => {
    if (!closing) return;
    const t = setTimeout(() => setClosing(false), cssMs("--player-close"));
    return () => clearTimeout(t);
  }, [closing]);

  // Over the page: close with Escape and stop the page behind from scrolling. As a panel, the page stays usable.
  useEffect(() => {
    if (!expanded || docked) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      setExpanded(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [expanded, docked, setExpanded]);

  // A song's like as it is now, since the queued copy may be older (liked on another device).
  const songId = item?.type === "track" ? item.id : null;
  useEffect(() => {
    if (!expanded || !songId) return;
    let live = true;
    const since = likeTaps();
    api<TrackDto>(apiPaths.track(songId)).then(
      (t) => live && noteFetchedLike(songId, !!t.liked, since),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [expanded, songId]);

  if (!item || (!expanded && !closing)) return null;

  const pos = scrub ?? position;
  // A finished book shows only Play (from the start), centred, as in the app.
  const ended = bookFinished(item.type, item.durationSec, pos, p.playing || p.loading);
  const ci = chapterAt(item.chapters, pos);
  const chapter = item.chapters[ci];
  const multiChapter = item.chapters.length > 1;
  // Without chapters, an episode's outer buttons step through Up Next and then its show.
  const inList = item.type !== "book";
  // An episode's chapters are segments on its seek bar, so its subtitle stays the podcast.
  const segmented = item.type === "episode" && multiChapter;
  const choose = (fn: () => void) => () => {
    fn();
    setSheet(null);
  };
  // Ads only ever exist for episodes, and their setting lives in More.
  const showAds = item.type === "episode" && p.adsEnabled;
  const slot = thirdTile(item.type, multiChapter);
  // Songs: previous and next instead of skips and chapters, no speed, no position kept.
  const song = item.type === "track";
  // Books never go in the queue and stop when they end, so a book's player has no Queue.
  const hasQueue = item.type !== "book";
  const queueView = docked && hasQueue && view === "queue";
  /** Following a link to a page: the full-screen player gets out of the way; the panel stays beside it. */
  const leaveForPage = () => {
    if (!docked) setExpanded(false);
  };
  const nearBookmark = song ? null : bookmarkNear(bookmarks, pos);
  const onBookmark = () =>
    setEditingBookmark(nearBookmark ? { bookmark: nearBookmark, isNew: false } : { bookmark: newBookmark(item, bookmarkSpot(position, p.playing, p.speed)), isNew: true });
  const jumpToBookmark = (b: BookmarkDto) => {
    setSheet(null);
    void p.jumpTo({ itemType: b.itemType, itemId: b.itemId }, b.positionSec);
  };
  const noBookmarks = <EmptyState title="No bookmarks yet">Tap the bookmark beside the title to save a spot.</EmptyState>;
  const adMode = adModeFor(adPrefs, item.podcastId);
  const adIndex = marks.findIndex((a) => pos >= a.startSec && pos < a.endSec);
  const inAd = adIndex >= 0 ? adBreak(marks, adIndex) : null;
  // An ad that runs to the end leaves nothing to skip to once the time is up.
  const canSkipAd = inAd !== null && !(item.durationSec && item.durationSec - pos < 1);
  const markPlayed = showMarkPlayed(item.type, item.durationSec, pos);
  const fromLine = bookFinished(item.type, item.durationSec, pos, p.playing || p.loading)
    ? "Finished"
    : castDevice
      ? `Playing on ${castDevice}`
      : `Playing from ${song ? (p.upNext.source?.title ?? "Music") : item.type === "book" ? "Books" : "Podcasts"}`;

  return (
    <div
      ref={pull.ref}
      className={`player${docked ? " docked" : ""}${closing ? " closing" : ""}${pull.pulled ? " pulled" : ""}`}
      role={docked ? "complementary" : "dialog"}
      aria-modal={docked ? undefined : "true"}
      aria-label="Player"
      onScroll={docked ? onPanelScroll : undefined}
      style={
        {
          "--tint": tint ?? FALLBACK_TINT.artwork,
          "--art": item.coverPathLarge ? `url("${item.coverPathLarge}")` : "none",
        } as React.CSSProperties
      }
    >
      {docked ? <PanelResizer /> : null}
      {/* A blurred copy of the cover bleeding out behind it, below the top bar. */}
      {queueView ? null : <div className="player-bleed" aria-hidden="true" />}
      <div className="player-top player-pull" {...pull.handlers}>
        {docked ? null : (
          <IconButton label="Close player" onClick={() => setExpanded(false)}>
            <DownIcon />
          </IconButton>
        )}
        {docked && hasQueue ? (
          <Chips kind="tabs" label="Player view">
            <Chip selected={view === "now"} onClick={() => setView("now")}>
              Now playing
            </Chip>
            <Chip selected={view === "queue"} onClick={() => setView("queue")}>
              Queue
            </Chip>
          </Chips>
        ) : docked ? (
          <h2 className="panel-title">Now playing</h2>
        ) : (
          <div className="player-from">{fromLine}</div>
        )}
        <div className="player-top-end">
          <CastButton />
          <IconButton label="More options" onClick={() => setSheet("more")}>
            <MoreIcon />
          </IconButton>
        </div>
      </div>
      {p.goBackTo !== null ? (
        <div className="float-card" role="status">
          <span>You were at {clock(p.goBackTo)}</span>
          <button type="button" className="more-link" onClick={p.goBack}>
            Go back
          </button>
          <IconButton label="Stay here" tone="dim" onClick={p.stayHere}>
            <CloseIcon size={18} />
          </IconButton>
        </div>
      ) : null}

      {queueView ? (
        <section className="panel-queue" aria-label="Queue">
          <div className="panel-list-head">
            <span>{p.upNext.source ? `From ${p.upNext.source.title}` : null}</span>
            <ClearQueueButton />
          </div>
          <UpNextList active />
        </section>
      ) : (
      <div className="player-main">
        {docked ? <div className="player-from">{fromLine}</div> : null}
        {/* Skip ad and Mark played sit on the cover so they never move the controls. */}
        <div className="player-cover-wrap player-pull" {...pull.handlers}>
          <Cover src={item.coverPathLarge} color={item.color} title={item.title} subtitle={item.subtitle} className="player-cover" large />
          {canSkipAd || markPlayed ? (
            <div className="cover-pills">
              {markPlayed ? (
                // Marking it played closes the player, as reaching the end does.
                <button
                  type="button"
                  className="finish-pill"
                  onClick={() => {
                    void p.markCurrent(true);
                    toast("Marked as played");
                  }}
                >
                  Mark played
                  <CheckIcon size={16} />
                </button>
              ) : null}
              {canSkipAd ? (
                <button type="button" className="skip-ad" onClick={() => p.seek(inAd.endSec)}>
                  Skip ad
                  <NextChapterIcon size={16} />
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="player-info-row audio">
          <div className="player-info">
            <h1 className="player-title">
              <Marquee text={item.title} />
            </h1>
            <div className="player-sub">
              {multiChapter && !segmented && chapter ? (
                chapter.title
              ) : song && item.artists && item.subtitle ? (
                <Credit credit={item.subtitle} artists={item.artists} onNavigate={leaveForPage} />
              ) : (
                item.subtitle
              )}
            </div>
          </div>
          {song ? (
            <AddButton key={item.id} target={{ kind: "track", track: item }} size={24} />
          ) : (
            <IconButton label={nearBookmark ? "Edit bookmark" : "Bookmark this spot"} on={!!nearBookmark} onClick={onBookmark}>
              <BookmarkIcon filled={!!nearBookmark} />
            </IconButton>
          )}
        </div>

        {docked ? (
          <>
            {p.error ? <p className="error player-error">{p.error}</p> : null}
            {item.type === "book" ? (
              <BookLists multiChapter={multiChapter} chapterIndex={ci} bookmarks={bookmarks} onJump={jumpToBookmark} empty={noBookmarks} />
            ) : item.type === "episode" && item.podcastId ? (
              <EpisodeLists
                podcastId={item.podcastId}
                multiChapter={multiChapter}
                chapterIndex={ci}
                bookmarks={bookmarks}
                onJump={jumpToBookmark}
                empty={noBookmarks}
              />
            ) : song && item.album ? (
              <SongLists albumId={item.album.id} artistId={item.artists?.[0]?.id ?? null} />
            ) : null}
          </>
        ) : (
        <>
        <PlayerScrub item={item} pos={pos} scrub={scrub} onScrub={setScrub} marks={marks} bookmarks={bookmarks} onChapterLine={() => setSheet("chapters")} />

        <div className={`player-controls${ended ? " ended" : ""}`}>
          {song ? (
            <>
              <IconButton
                label={p.repeat === "one" ? "Repeat song" : p.repeat === "all" ? "Repeat all" : "Repeat off"}
                tone="dim"
                on={p.repeat !== "off"}
                onClick={p.cycleRepeat}
              >
                {p.repeat === "one" ? <RepeatOneIcon /> : <RepeatIcon />}
              </IconButton>
              <button type="button" className="skip-btn" onClick={() => p.trackStep(-1)} aria-label="Previous song">
                <PrevChapterIcon size={32} />
              </button>
            </>
          ) : (
            <>
              <IconButton
                label={multiChapter ? "Previous chapter" : inList ? "Previous" : "Back 30 seconds"}
                tone="dim"
                onClick={() => p.chapterStep(-1)}
              >
                <PrevChapterIcon />
              </IconButton>
              <button type="button" className="skip-btn" onClick={() => p.skipBy(-p.skip.back)} aria-label={`Skip back ${p.skip.back} seconds`}>
                <SkipBackIcon size={36} />
                <span>{p.skip.back}</span>
              </button>
            </>
          )}
          <button
            type="button"
            className="play-btn"
            onClick={p.toggle}
            aria-label={ended ? "Play from the start" : p.playing ? "Pause" : "Play"}
            data-loading={p.loading || undefined}
          >
            {p.playing ? <PauseIcon size={32} /> : <PlayIcon size={32} />}
          </button>
          {song ? (
            <>
              <button type="button" className="skip-btn" onClick={() => p.trackStep(1)} aria-label="Next song">
                <NextChapterIcon size={32} />
              </button>
              <IconButton label="Shuffle" tone="dim" on={p.shuffle} onClick={p.toggleShuffle}>
                <ShuffleIcon />
              </IconButton>
            </>
          ) : (
            <>
              <button
                type="button"
                className="skip-btn"
                onClick={() => p.skipBy(p.skip.forward)}
                aria-label={`Skip forward ${p.skip.forward} seconds`}
              >
                <SkipForwardIcon size={36} />
                <span>{p.skip.forward}</span>
              </button>
              <IconButton
                label={multiChapter ? "Next chapter" : inList ? "Next" : "Forward 30 seconds"}
                tone="dim"
                onClick={() => p.chapterStep(1)}
              >
                <NextChapterIcon />
              </IconButton>
            </>
          )}
        </div>
        <VolumeRow />
        {p.error ? <p className="error player-error">{p.error}</p> : null}
        </>
        )}
      </div>
      )}

      {docked ? null : (
      <div className="player-tiles">
        <button type="button" className="tile" hidden={song} onClick={() => setSheet("speed")} aria-pressed={p.speed !== 1}>
          <strong>{speedText(p.speed)}</strong>
          <span>Speed</span>
        </button>
        {/* Phones only (player.css): nobody falls asleep at a desktop. */}
        <button type="button" className="tile tile-sleep" onClick={() => setSheet("sleep")} aria-pressed={p.sleep.mode !== "off"}>
          <MoonIcon size={22} />
          <span>{sleepLabel(p.sleep, Date.now())}</span>
        </button>
        {slot === "chapters" ? (
          <button type="button" className="tile" onClick={() => setSheet("chapters")}>
            <ListIcon size={22} />
            <span>Chapters</span>
          </button>
        ) : slot === "bookmarks" ? (
          <button type="button" className="tile" onClick={() => setSheet("bookmarks")}>
            <BookmarkIcon size={22} />
            <span>Bookmarks</span>
          </button>
        ) : null}
        {hasQueue ? (
          <button type="button" className="tile" onClick={() => setSheet("upnext")}>
            <QueueIcon size={22} />
            <span>Queue</span>
          </button>
        ) : null}
      </div>
      )}

      <UpNextSheet open={sheet === "upnext"} onClose={() => setSheet(null)} />

      <SpeedSheet open={sheet === "speed"} onClose={() => setSheet(null)} />

      <SleepSheet open={sheet === "sleep"} onClose={() => setSheet(null)} />

      <Sheet
        open={sheet === "chapters"}
        onClose={() => setSheet(null)}
        title={chaptersTab === "chapters" ? "Chapters" : "Bookmarks"}
      >
        <Chips kind="tabs" label="Chapters or bookmarks">
          <Chip selected={chaptersTab === "chapters"} onClick={() => setChaptersTab("chapters")}>
            Chapters
          </Chip>
          <Chip selected={chaptersTab === "bookmarks"} onClick={() => setChaptersTab("bookmarks")}>
            Bookmarks
          </Chip>
        </Chips>
        {chaptersTab === "bookmarks" ? (
          bookmarks.length ? (
            <BookmarkRows bookmarks={bookmarks} onJump={jumpToBookmark} />
          ) : (
            noBookmarks
          )
        ) : (
          <ChapterList chapters={item.chapters} current={ci} playing={p.playing} onPick={(sec) => choose(() => p.seek(sec))()} />
        )}
      </Sheet>

      <Sheet open={sheet === "bookmarks"} onClose={() => setSheet(null)} title="Bookmarks">
        {bookmarks.length ? <BookmarkRows bookmarks={bookmarks} onJump={jumpToBookmark} /> : noBookmarks}
      </Sheet>

      <BookmarkNoteSheet bookmark={editingBookmark?.bookmark ?? null} isNew={editingBookmark?.isNew} onClose={() => setEditingBookmark(null)} />

      <Sheet open={sheet === "ads"} onClose={() => setSheet(null)} title="Ads">
        <p className="sheet-note">This device only</p>
        {AD_MODES.map((m) => (
          <SheetItem key={m.id} active={adPrefs.mode === m.id} onClick={() => adPrefsStore.set({ ...adPrefs, mode: m.id })}>
            <span className="sheet-item-text">
              <span>{m.label}</span>
              <span className="sheet-item-sub">{m.hint}</span>
            </span>
          </SheetItem>
        ))}
        {item.podcastId ? (
          <div className="sheet-group">
            <div className="sheet-group-title">{item.subtitle ?? "This podcast"}</div>
            <Chips kind="radio" label="Ads for this podcast">
              {[{ id: null, label: "Default" }, ...AD_MODES].map((m) => (
                <Chip
                  key={m.id ?? "default"}
                  selected={(adPrefs.shows[item.podcastId!] ?? null) === m.id}
                  onClick={() => adPrefsStore.set(setShowMode(adPrefs, item.podcastId!, m.id))}
                >
                  {m.label}
                </Chip>
              ))}
            </Chips>
          </div>
        ) : null}
      </Sheet>

      <Sheet open={sheet === "more"} onClose={() => setSheet(null)} title={item.title}>
        <Link
          href={playableHref(item)}
          className="sheet-item"
          onClick={() => {
            setSheet(null);
            leaveForPage();
          }}
        >
          Go to {song ? "album" : item.type === "book" ? "book" : "podcast"}
        </Link>
        {song ? null : (
          <>
            {/* The panel lists an episode's queue, so its chapters and bookmarks are here instead. */}
            {docked && item.type === "episode" && slot ? (
              <SheetItem onClick={() => setSheet(slot)}>{slot === "chapters" ? "Chapters" : "Bookmarks"}</SheetItem>
            ) : null}
            <SheetItem
              onClick={choose(() => {
                void p.markCurrent(true);
                toast(item.type === "book" ? "Marked as finished" : "Marked as played");
              })}
            >
              {item.type === "book" ? "Mark as finished" : "Mark played"}
            </SheetItem>
            <SheetItem onClick={choose(() => p.markCurrent(false))}>Start from the beginning</SheetItem>
            {showAds ? (
              <SheetItem onClick={() => setSheet("ads")}>
                <span className="sheet-item-grow">Ads</span>
                <span className="setting-value">
                  <span>{AD_MODES.find((m) => m.id === adMode)?.short}</span>
                  <ChevronIcon size={18} />
                </span>
              </SheetItem>
            ) : null}
          </>
        )}
        <SheetItem danger onClick={choose(() => p.stop())}>
          Stop playback
        </SheetItem>
      </Sheet>
    </div>
  );
}
