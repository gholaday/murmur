"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { type SleepTimer, sleepLabel, speedText } from "@murmur/shared/client";
import { Cover } from "../cover";
import { Marquee } from "../marquee";
import { useBookmarks } from "../bookmarks";
import { useCast } from "../cast/cast";
import { AddButton } from "../music/add-button";
import {
  CastIcon,
  MoonIcon,
  NextChapterIcon,
  PanelIcon,
  PauseIcon,
  PlayIcon,
  PrevChapterIcon,
  RepeatIcon,
  RepeatOneIcon,
  ShuffleIcon,
  SkipBackIcon,
  SkipForwardIcon,
} from "../icons";
import { savePanel } from "./panel-state";
import { MiniLine } from "./mini-player";
import { type Playable, type PlayerApi, playableHref, usePlayer, usePosition } from "./engine";
import { PlayerScrub, useAdMarks } from "./scrub";
import { SleepChoices } from "./sleep-sheet";
import { SpeedChoices } from "./speed-sheet";
import { VolumeRow } from "./volume-control";
import { IconButton } from "../ui";

/**
 * Wide windows: the player is a solid bar along the bottom with every control, and the side
 * panel above it shows what's playing and the queue. The button at its right end opens and
 * closes the panel; the song on the left goes to its album, show or book.
 */
export function PlayerBar() {
  const p = usePlayer();
  const castDevice = useCast().device;
  const [pop, setPop] = useState<null | "speed" | "sleep">(null);
  const [previewChapter, setPreviewChapter] = useState<number | null>(null);
  const closePop = useCallback(() => setPop(null), []);
  const togglePop = (which: "speed" | "sleep") => setPop((o) => (o === which ? null : which));
  const item = p.item;
  if (!item) return null;

  const song = item.type === "track";
  const multiChapter = item.chapters.length > 1;
  // Without chapters, an episode's outer buttons step through the queue and then its show.
  const inList = item.type !== "book";
  const togglePanel = () => {
    if (!p.expanded) return p.setExpanded(true);
    savePanel("closed");
    p.setExpanded(false);
  };

  return (
    <div className="pbar" role="region" aria-label="Now playing">
      <div className="pbar-start">
        <Link className="pbar-open" href={playableHref(item)} aria-label={`Go to ${song ? "album" : item.type === "book" ? "book" : "podcast"}: ${item.title}`}>
          <Cover src={item.coverPath} color={item.color} title={item.title} className="mini-cover" />
          <span className="mini-text">
            <span className="mini-title">
              <Marquee text={item.title} />
            </span>
            {p.error ? (
              <span className="mini-sub error">{p.error}</span>
            ) : castDevice ? (
              <span className="mini-sub mini-cast">
                <CastIcon size={13} />
                {castDevice}
              </span>
            ) : (
              <MiniLine item={item} scrub={null} previewChapter={previewChapter} />
            )}
          </span>
        </Link>
        {/* A song's + sits right after its name. */}
        {song ? <AddButton key={item.id} target={{ kind: "track", track: item }} /> : null}
      </div>

      <div className="pbar-center">
        <div className="pbar-controls">
          {song ? (
            <>
              <IconButton
                label={p.repeat === "one" ? "Repeat song" : p.repeat === "all" ? "Repeat all" : "Repeat off"}
                tone="dim"
                on={p.repeat !== "off"}
                onClick={p.cycleRepeat}
              >
                {p.repeat === "one" ? <RepeatOneIcon size={20} /> : <RepeatIcon size={20} />}
              </IconButton>
              <IconButton label="Previous song" tone="dim" className="mini-skip" onClick={() => p.trackStep(-1)}>
                <PrevChapterIcon size={24} />
              </IconButton>
            </>
          ) : (
            <>
              <IconButton
                label={multiChapter ? "Previous chapter" : inList ? "Previous" : "Back 30 seconds"}
                tone="dim"
                onClick={() => p.chapterStep(-1)}
              >
                <PrevChapterIcon size={20} />
              </IconButton>
              <IconButton label={`Skip back ${p.skip.back} seconds`} tone="dim" className="mini-skip" onClick={() => p.skipBy(-p.skip.back)}>
                <SkipBackIcon size={30} />
                <span>{p.skip.back}</span>
              </IconButton>
            </>
          )}
          <button type="button" className="pbar-play" onClick={p.toggle} aria-label={p.playing ? "Pause" : "Play"} data-loading={p.loading || undefined}>
            {p.playing ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
          </button>
          {song ? (
            <>
              <IconButton label="Next song" tone="dim" className="mini-skip" onClick={() => p.trackStep(1)}>
                <NextChapterIcon size={24} />
              </IconButton>
              <IconButton label="Shuffle" tone="dim" on={p.shuffle} onClick={p.toggleShuffle}>
                <ShuffleIcon size={20} />
              </IconButton>
            </>
          ) : (
            <>
              <IconButton label={`Skip forward ${p.skip.forward} seconds`} tone="dim" className="mini-skip" onClick={() => p.skipBy(p.skip.forward)}>
                <SkipForwardIcon size={30} />
                <span>{p.skip.forward}</span>
              </IconButton>
              <IconButton
                label={multiChapter ? "Next chapter" : inList ? "Next" : "Forward 30 seconds"}
                tone="dim"
                onClick={() => p.chapterStep(1)}
              >
                <NextChapterIcon size={20} />
              </IconButton>
            </>
          )}
        </div>
        <BarScrub p={p} item={item} onPreviewChapter={setPreviewChapter} />
      </div>

      <div className="pbar-end">
        <BarPopover open={pop === "sleep"} onClose={closePop} title="Sleep timer" button={<SleepButton sleep={p.sleep} open={pop === "sleep"} onClick={() => togglePop("sleep")} />}>
          <SleepChoices open={pop === "sleep"} onDone={closePop} />
        </BarPopover>
        {song ? null : (
          <BarPopover
            open={pop === "speed"}
            onClose={closePop}
            title="Speed"
            button={
              <button
                type="button"
                className="pbar-speed"
                onClick={() => togglePop("speed")}
                aria-label={`Playback speed ${speedText(p.speed)}`}
                aria-pressed={p.speed !== 1}
                aria-expanded={pop === "speed"}
              >
                {speedText(p.speed)}
              </button>
            }
          >
            <SpeedChoices onDone={closePop} />
          </BarPopover>
        )}
        <VolumeRow />
        <IconButton
          label={p.expanded ? "Hide the player panel" : "Show the player panel"}
          on={p.expanded}
          className="pbar-panel"
          onClick={togglePanel}
        >
          <PanelIcon open={p.expanded} size={22} />
        </IconButton>
      </div>
    </div>
  );
}

/**
 * The bar's own menus (Speed, Sleep): a small card right above its button, pointing at it,
 * instead of a sheet. The page stays usable; a click outside, Esc, or the button again closes it.
 */
function BarPopover({
  open,
  onClose,
  title,
  button,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  button: React.ReactNode;
  children: React.ReactNode;
}) {
  const wrap = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open, onClose]);
  return (
    <span ref={wrap} className="pbar-pop-wrap">
      {button}
      {open ? (
        <div className="pbar-pop" role="dialog" aria-label={title}>
          <div className="pbar-pop-title eyebrow">{title}</div>
          {children}
        </div>
      ) : null}
    </span>
  );
}

/** Like speed: a moon that opens the sleep timer, `accent` with what's left once one is set. It ticks on its own. */
function SleepButton({ sleep, open, onClick }: { sleep: SleepTimer; open: boolean; onClick: () => void }) {
  usePosition(sleep.mode === "timer");
  const on = sleep.mode !== "off";
  const label = sleepLabel(sleep, Date.now());
  return (
    <button
      type="button"
      className="pbar-speed pbar-sleep"
      onClick={onClick}
      aria-label={on ? `Sleep timer: ${label}` : "Sleep timer"}
      aria-pressed={on}
      aria-expanded={open}
    >
      <MoonIcon size={18} />
      {on ? <span>{label}</span> : null}
    </button>
  );
}

/** The seek bar follows the playhead in its own component, so a tick redraws only it. */
function BarScrub({ p, item, onPreviewChapter }: { p: PlayerApi; item: Playable; onPreviewChapter: (index: number | null) => void }) {
  const position = usePosition();
  const [scrub, setScrub] = useState<number | null>(null);
  const bookmarks = useBookmarks(item.type, item.id);
  const marks = useAdMarks(p);
  return (
    <PlayerScrub
      item={item}
      pos={scrub ?? position}
      scrub={scrub}
      onScrub={setScrub}
      marks={marks}
      bookmarks={bookmarks}
      onPreviewChapter={onPreviewChapter}
    />
  );
}
