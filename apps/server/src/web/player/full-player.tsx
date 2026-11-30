"use client";

import Link from "next/link";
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
  clampSpeed,
  clock,
  MAX_SPEED,
  MIN_SPEED,
  showMarkPlayed,
  SLEEP_MINUTES,
  sleepLabel,
  SPEED_STEP,
  speedText,
  thirdTile,
  timeLeft,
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
  MinusIcon,
  MoonIcon,
  MoreIcon,
  NextChapterIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  PrevChapterIcon,
  QueueIcon,
  RepeatIcon,
  RepeatOneIcon,
  ShuffleIcon,
  SkipBackIcon,
  SkipForwardIcon,
} from "../icons";
import { Sheet, SheetItem } from "../sheet";
import { Chip, Chips, EmptyState } from "../ui";
import { ClearQueueButton, UpNextList, UpNextSheet } from "../up-next";
import { Credit } from "../music/credit";
import { AD_MODES, adBreak, adModeFor, adPrefsStore, setShowMode, useAdPrefs } from "./ad-prefs";
import { CastButton } from "../cast/cast-button";
import { cssMs, isNarrow, useDocked } from "../css-vars";
import { useCast } from "../cast/cast";
import { playableHref, usePlayer, usePosition, useTint } from "./engine";
import { VolumeRow } from "./volume-control";
import { LikeButton, likeTaps, noteFetchedLike } from "../music/likes";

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

function readPanel(): string | null {
  try {
    return localStorage.getItem(storageKeys.playerPanel);
  } catch {
    return null;
  }
}

function savePanel(state: "open" | "closed") {
  try {
    localStorage.setItem(storageKeys.playerPanel, state);
  } catch {
    // Blocked storage: the panel just starts closed.
  }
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

export function FullPlayer() {
  const p = usePlayer();
  const castDevice = useCast().device;
  const [sheet, setSheet] = useState<null | "speed" | "sleep" | "chapters" | "bookmarks" | "more" | "ads" | "upnext">(null);
  const [chaptersTab, setChaptersTab] = useState<"chapters" | "bookmarks">("chapters");
  const [editingBookmark, setEditingBookmark] = useState<{ bookmark: BookmarkDto; isNew: boolean } | null>(null);
  const bookmarks = useBookmarks(p.item?.type, p.item?.id);
  const adPrefs = useAdPrefs();
  /** Slider value while dragging; saved once you let go. */
  const [speedDraft, setSpeedDraft] = useState<number | null>(null);
  const [scrub, setScrub] = useState<number | null>(null);
  /** Where a mouse hovers over a chaptered bar, for the bubble. */
  const [hoverAt, setHoverAt] = useState<number | null>(null);
  const { item, expanded, setExpanded } = p;
  const tint = useTint(item);
  // Minimizing plays the opening animation in reverse before the player unmounts.
  const [closing, setClosing] = useState(false);
  const [wasExpanded, setWasExpanded] = useState(expanded);
  const pull = usePullToClose(() => setExpanded(false));
  // A wide window shows the player as a panel beside the page, with Now playing and Queue as tabs.
  const docked = useDocked();
  const [view, setView] = useState<"now" | "queue">("now");
  usePanelMemory(docked, !!item, expanded, setExpanded);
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
  const ci = chapterAt(item.chapters, pos);
  const chapter = item.chapters[ci];
  const multiChapter = item.chapters.length > 1;
  // Without chapters, an episode's outer buttons step through Up Next and then its show.
  const inList = item.type !== "book";
  // An episode's chapters split the bar into segments over the whole episode; a book's bar spans
  // the current chapter, like Pocket Casts. Without chapters it's the whole item.
  const segmented = item.type === "episode" && multiChapter;
  const span =
    chapter && multiChapter && !segmented ? { start: chapter.startSec, end: chapter.endSec } : { start: 0, end: item.durationSec || 0 };
  const within = Math.max(0, pos - span.start);
  const spanLen = Math.max(1, span.end - span.start);
  const commitScrub = () => {
    if (scrub !== null) p.seek(scrub);
    setScrub(null);
  };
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
  const marks = showAds && adMode !== "off" ? p.ads : [];
  const adIndex = marks.findIndex((a) => pos >= a.startSec && pos < a.endSec);
  const inAd = adIndex >= 0 ? adBreak(marks, adIndex) : null;
  // An ad that runs to the end leaves nothing to skip to once the time is up.
  const canSkipAd = inAd !== null && !(item.durationSec && item.durationSec - pos < 1);
  const markPlayed = showMarkPlayed(item.type, item.durationSec, pos);
  // Hovering a mouse over the bar lights up that chapter's segment and shows its title in the
  // times row; a drag shows the chapter it would land in the same way. Both in accent.
  const hoverIndex = segmented && scrub === null && hoverAt !== null ? chapterAt(item.chapters, hoverAt) : -1;
  const lineIndex = hoverIndex >= 0 ? hoverIndex : ci;
  const previewing = hoverIndex >= 0 || (segmented && scrub !== null);
  const pct = (sec: number) => `${(Math.min(Math.max(sec - span.start, 0), spanLen) / spanLen) * 100}%`;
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
      style={
        {
          "--tint": tint ?? FALLBACK_TINT.artwork,
          "--art": item.coverPathLarge ? `url("${item.coverPathLarge}")` : "none",
        } as React.CSSProperties
      }
    >
      {docked ? (
        <>
          <PanelResizer />
          {/* A solid bar along the panel's bottom, like its top row, with close at the left (player.css). */}
          <div className="panel-foot">
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                savePanel("closed");
                setExpanded(false);
              }}
              aria-label="Close player"
            >
              <ChevronIcon />
            </button>
          </div>
        </>
      ) : null}
      {/* A blurred copy of the cover bleeding out behind it, below the top bar. */}
      {queueView ? null : <div className="player-bleed" aria-hidden="true" />}
      <div className="player-top player-pull" {...pull.handlers}>
        {docked ? null : (
          <button type="button" className="icon-btn" onClick={() => setExpanded(false)} aria-label="Close player">
            <DownIcon />
          </button>
        )}
        {docked && !hasQueue ? (
          <span />
        ) : docked ? (
          <Chips kind="tabs" label="Player view">
            <Chip selected={view === "now"} onClick={() => setView("now")}>
              Now playing
            </Chip>
            <Chip selected={view === "queue"} onClick={() => setView("queue")}>
              Queue
            </Chip>
          </Chips>
        ) : (
          <div className="player-from">{fromLine}</div>
        )}
        <div className="player-top-end">
          <CastButton />
          <button type="button" className="icon-btn" onClick={() => setSheet("more")} aria-label="More options">
            <MoreIcon />
          </button>
        </div>
      </div>
      {p.goBackTo !== null ? (
        <div className="float-card" role="status">
          <span>You were at {clock(p.goBackTo)}</span>
          <button type="button" className="more-link" onClick={p.goBack}>
            Go back
          </button>
          <button type="button" className="icon-btn dim" aria-label="Stay here" onClick={p.stayHere}>
            <CloseIcon size={18} />
          </button>
        </div>
      ) : null}

      {queueView ? (
        <div className="panel-queue">
          {/* The item playing stays in reach above the list. */}
          <div className="panel-now">
            <Cover src={item.coverPath} color={item.color} title={item.title} className="mini-cover" />
            <span className="mini-text">
              <span className="mini-title">{item.title}</span>
              <span className="mini-sub">{item.subtitle}</span>
            </span>
            <button type="button" className="panel-play" onClick={p.toggle} aria-label={p.playing ? "Pause" : "Play"} data-loading={p.loading || undefined}>
              {p.playing ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
            </button>
            {song ? (
              <button type="button" className="mini-skip" onClick={() => p.trackStep(1)} aria-label="Next song">
                <NextChapterIcon size={22} />
              </button>
            ) : null}
          </div>
          <div className="panel-queue-head">
            <span>{p.upNext.source ? `From ${p.upNext.source.title}` : null}</span>
            <ClearQueueButton />
          </div>
          <UpNextList active />
        </div>
      ) : (
      <>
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

        <div className="player-info-row">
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
            <LikeButton key={item.id} title={item.title} liked={!!item.liked} change={{ trackIds: [item.id] }} size={24} />
          ) : (
            <button type="button" className={`icon-btn${nearBookmark ? " on" : ""}`} aria-label={nearBookmark ? "Edit bookmark" : "Bookmark this spot"} aria-pressed={!!nearBookmark} onClick={onBookmark}>
              <BookmarkIcon filled={!!nearBookmark} />
            </button>
          )}
        </div>

        <div className={`player-scrub${segmented ? " chaptered" : ""}`}>
          <div className={`scrub-wrap${scrub !== null ? " dragging" : ""}`}>
            {segmented ? (
              <div className="scrub-segs" aria-hidden="true">
                {item.chapters.map((c, i) => (
                  <div
                    key={c.index}
                    className={`scrub-seg${i < ci ? " played" : i === ci ? " current" : i === hoverIndex ? " hovered" : ""}`}
                    style={
                      {
                        left: pct(c.startSec),
                        // A 3px gap before the next chapter; a very short chapter stays a dot.
                        width: `max(2px, calc(${pct(c.endSec)} - ${pct(c.startSec)} - ${i < item.chapters.length - 1 ? 3 : 0}px))`,
                        "--fill": `${Math.min(100, Math.max(0, ((pos - c.startSec) / (c.endSec - c.startSec || 1)) * 100))}%`,
                      } as React.CSSProperties
                    }
                  />
                ))}
                {marks.map((a) => (
                  <div
                    key={a.startSec}
                    className="scrub-ad"
                    style={
                      {
                        left: pct(a.startSec),
                        width: `calc(${pct(a.endSec)} - ${pct(a.startSec)})`,
                        "--heard": `${Math.min(100, Math.max(0, ((pos - a.startSec) / (a.endSec - a.startSec || 1)) * 100))}%`,
                      } as React.CSSProperties
                    }
                  />
                ))}
              </div>
            ) : (
              <div className="scrub-track" aria-hidden="true">
                <div className="scrub-played" style={{ width: pct(pos) }} />
                {marks.map((a) => (
                  <div
                    key={a.startSec}
                    className="scrub-ad"
                    style={
                      {
                        left: pct(a.startSec),
                        width: `calc(${pct(a.endSec)} - ${pct(a.startSec)})`,
                        "--heard": `${Math.min(100, Math.max(0, ((pos - a.startSec) / (a.endSec - a.startSec || 1)) * 100))}%`,
                      } as React.CSSProperties
                    }
                  />
                ))}
              </div>
            )}
            {bookmarks.length ? (
              <div className="scrub-bookmarks" aria-hidden="true">
                {bookmarks
                  .filter((b) => b.positionSec >= span.start && b.positionSec <= span.end)
                  .map((b) => (
                    <span key={b.id} style={{ left: pct(b.positionSec) }} />
                  ))}
              </div>
            ) : null}
          <input
            type="range"
            className="scrubber hover-thumb"
            aria-label="Position"
            min={0}
            max={Math.floor(spanLen)}
            step={1}
            value={Math.min(Math.floor(within), Math.floor(spanLen))}
            onChange={(e) => setScrub(span.start + Number(e.target.value))}
            onPointerUp={commitScrub}
            onKeyUp={commitScrub}
            onPointerMove={(e) => {
              if (!segmented || e.pointerType !== "mouse") return;
              const r = e.currentTarget.getBoundingClientRect();
              setHoverAt(span.start + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * spanLen);
            }}
            onPointerLeave={() => setHoverAt(null)}
          />
          </div>
          <div className="player-times">
            <span>{clock(within)}</span>
            {/* With chapters, the playing one's title takes the middle; the time left is on the right anyway. */}
            {segmented && item.chapters[lineIndex] ? (
              <button
                type="button"
                className={`player-chapter-line${previewing ? " preview" : ""}`}
                onClick={() => setSheet("chapters")}
              >
                {item.chapters[lineIndex]!.title}
              </button>
            ) : (
              <span>{item.durationSec && !song ? timeLeft(item.durationSec, pos) : ""}</span>
            )}
            <span>-{clock(spanLen - within)}</span>
          </div>
        </div>

        <div className="player-controls">
          {song ? (
            <>
              <button
                type="button"
                className={`icon-btn dim${p.repeat !== "off" ? " on" : ""}`}
                onClick={p.cycleRepeat}
                aria-label={p.repeat === "one" ? "Repeat song" : p.repeat === "all" ? "Repeat all" : "Repeat off"}
              >
                {p.repeat === "one" ? <RepeatOneIcon /> : <RepeatIcon />}
              </button>
              <button type="button" className="skip-btn" onClick={() => p.trackStep(-1)} aria-label="Previous song">
                <PrevChapterIcon size={32} />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="icon-btn dim"
                onClick={() => p.chapterStep(-1)}
                aria-label={multiChapter ? "Previous chapter" : inList ? "Previous" : "Back 30 seconds"}
              >
                <PrevChapterIcon />
              </button>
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
            aria-label={bookFinished(item.type, item.durationSec, pos, p.playing || p.loading) ? "Play from the start" : p.playing ? "Pause" : "Play"}
            data-loading={p.loading || undefined}
          >
            {p.playing ? <PauseIcon size={32} /> : <PlayIcon size={32} />}
          </button>
          {song ? (
            <>
              <button type="button" className="skip-btn" onClick={() => p.trackStep(1)} aria-label="Next song">
                <NextChapterIcon size={32} />
              </button>
              <button
                type="button"
                className={`icon-btn dim${p.shuffle ? " on" : ""}`}
                onClick={p.toggleShuffle}
                aria-label="Shuffle"
                aria-pressed={p.shuffle}
              >
                <ShuffleIcon />
              </button>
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
              <button
                type="button"
                className="icon-btn dim"
                onClick={() => p.chapterStep(1)}
                aria-label={multiChapter ? "Next chapter" : inList ? "Next" : "Forward 30 seconds"}
              >
                <NextChapterIcon />
              </button>
            </>
          )}
        </div>
        <VolumeRow />
        {p.error ? <p className="error player-error">{p.error}</p> : null}
      </div>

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
        {docked || !hasQueue ? null : (
          <button type="button" className="tile" onClick={() => setSheet("upnext")}>
            <QueueIcon size={22} />
            <span>Queue</span>
          </button>
        )}
      </div>
      </>
      )}

      <UpNextSheet open={sheet === "upnext"} onClose={() => setSheet(null)} />

      <Sheet open={sheet === "speed"} onClose={() => setSheet(null)} title="Playback speed">
        <div className="speed-body">
          <div className="speed-head">
            <span className="speed-value">{speedText(speedDraft ?? p.speed)}</span>
            {(speedDraft ?? p.speed) !== 1 ? (
              <button type="button" className="speed-reset" onClick={() => p.setSpeed(1)}>
                Reset
              </button>
            ) : null}
          </div>
          <div className="speed-row">
            <button
              type="button"
              className="speed-step"
              aria-label={`Slower by ${SPEED_STEP}`}
              disabled={p.speed <= MIN_SPEED}
              onClick={() => p.setSpeed(clampSpeed(p.speed - SPEED_STEP))}
            >
              <MinusIcon size={20} />
            </button>
            <input
              type="range"
              className="speed-slider"
              aria-label="Playback speed"
              min={MIN_SPEED}
              max={MAX_SPEED}
              step={0.05}
              value={speedDraft ?? p.speed}
              style={{ "--pct": `${(((speedDraft ?? p.speed) - MIN_SPEED) / (MAX_SPEED - MIN_SPEED)) * 100}%` } as React.CSSProperties}
              onChange={(e) => setSpeedDraft(clampSpeed(Number(e.target.value)))}
              onPointerUp={() => {
                if (speedDraft !== null) p.setSpeed(speedDraft);
                setSpeedDraft(null);
              }}
              onKeyUp={() => {
                if (speedDraft !== null) p.setSpeed(speedDraft);
                setSpeedDraft(null);
              }}
            />
            <button
              type="button"
              className="speed-step"
              aria-label={`Faster by ${SPEED_STEP}`}
              disabled={p.speed >= MAX_SPEED}
              onClick={() => p.setSpeed(clampSpeed(p.speed + SPEED_STEP))}
            >
              <PlusIcon size={20} />
            </button>
          </div>
        </div>
      </Sheet>

      <Sheet open={sheet === "sleep"} onClose={() => setSheet(null)} title="Sleep timer">
        <SheetItem active={p.sleep.mode === "off"} onClick={choose(() => p.setSleep({ mode: "off" }))}>
          Off
        </SheetItem>
        {SLEEP_MINUTES.map((m) => (
          <SheetItem key={m} onClick={choose(() => p.setSleep({ mode: "timer", endsAt: Date.now() + m * 60_000 }))}>
            {m} minutes
          </SheetItem>
        ))}
        <SheetItem
          active={p.sleep.mode === "chapter"}
          disabled={!(multiChapter && chapter) && !item.durationSec}
          onClick={choose(() =>
            p.setSleep({ mode: "chapter", endSec: multiChapter && chapter ? chapter.endSec : item.durationSec }),
          )}
        >
          End of {multiChapter ? "chapter" : song ? "song" : item.type === "book" ? "book" : "episode"}
        </SheetItem>
      </Sheet>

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
