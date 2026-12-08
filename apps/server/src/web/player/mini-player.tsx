"use client";

import { useState } from "react";
import { Cover } from "../cover";
import { chapterAt, clock, timeLeft } from "@murmur/shared/client";
import { useCast } from "../cast/cast";
import { CastIcon, NextChapterIcon, PauseIcon, PlayIcon, PrevChapterIcon, SkipBackIcon, SkipForwardIcon } from "../icons";
import { type Playable, usePlayerControls, usePlayerSelect, usePosition, useTint } from "./engine";
import { IconButton } from "../ui";

/**
 * Floating player above the tabs. On desktop it grows on hover to reveal a seek bar,
 * so you can scrub without opening the full player.
 */
export function MiniPlayer() {
  const item = usePlayerSelect((p) => p.item);
  const playing = usePlayerSelect((p) => p.playing);
  const loading = usePlayerSelect((p) => p.loading);
  const error = usePlayerSelect((p) => p.error);
  const skip = usePlayerSelect((p) => p.skip);
  const { toggle, skipBy, setExpanded, trackStep } = usePlayerControls();
  const castDevice = useCast().device;
  const [scrub, setScrub] = useState<number | null>(null);
  const tint = useTint(item);
  if (!item) return null;

  const song = item.type === "track";

  return (
    <div
      className="mini"
      role="region"
      aria-label="Now playing"
      style={
        {
          ...(tint ? { "--tint": tint } : {}),
          ...(item.coverPath ? { "--art": `url("${item.coverPath}")` } : {}),
        } as React.CSSProperties
      }
    >
      <div className="mini-row">
        <button type="button" className="mini-open" onClick={() => setExpanded(true)} aria-label={`Open player: ${item.title}`}>
          <Cover src={item.coverPath} color={item.color} title={item.title} className="mini-cover" />
          <span className="mini-text">
            <span className="mini-title">{item.title}</span>
            {error ? (
              <span className="mini-sub error">{error}</span>
            ) : castDevice ? (
              <span className="mini-sub mini-cast">
                <CastIcon size={13} />
                {castDevice}
              </span>
            ) : (
              <MiniLine item={item} scrub={scrub} />
            )}
          </span>
        </button>
        {song ? (
          <IconButton label="Previous song" tone="dim" className="mini-skip" onClick={() => trackStep(-1)}>
            <PrevChapterIcon size={24} />
          </IconButton>
        ) : (
          <IconButton label={`Skip back ${skip.back} seconds`} tone="dim" className="mini-skip" onClick={() => skipBy(-skip.back)}>
            <SkipBackIcon size={30} />
            <span>{skip.back}</span>
          </IconButton>
        )}
        <IconButton label={playing ? "Pause" : "Play"} onClick={toggle} data-loading={loading || undefined}>
          {playing ? <PauseIcon /> : <PlayIcon />}
        </IconButton>
        {song ? (
          <IconButton label="Next song" tone="dim" className="mini-skip" onClick={() => trackStep(1)}>
            <NextChapterIcon size={24} />
          </IconButton>
        ) : (
          <IconButton label={`Skip forward ${skip.forward} seconds`} tone="dim" className="mini-skip" onClick={() => skipBy(skip.forward)}>
            <SkipForwardIcon size={30} />
            <span>{skip.forward}</span>
          </IconButton>
        )}
      </div>
      <MiniProgress item={item} scrub={scrub} onScrub={setScrub} />
    </div>
  );
}

// The two parts that follow the playhead sit in their own components, so a tick redraws only them.

/** The line under the title, here and in the desktop bar. */
/** `previewChapter`: the chapter a seek-bar hover or drag is over, named in accent instead of the playing one. */
export function MiniLine({ item, scrub, previewChapter = null }: { item: Playable; scrub: number | null; previewChapter?: number | null }) {
  const position = usePosition();
  const pos = scrub ?? position;
  const dur = item.durationSec || 0;
  const previewing = previewChapter !== null && !!item.chapters[previewChapter];
  const chapterLine = item.chapters.length > 1 ? item.chapters[previewing ? previewChapter : chapterAt(item.chapters, pos)]?.title : null;
  // A song shows its artist; a book or episode the time left.
  const leftLine = item.type === "track" ? item.subtitle : dur ? timeLeft(dur, pos) : item.subtitle;
  if (chapterLine) {
    // A book's chapter and time left share a line, like the app; a long chapter name gives way first.
    return (
      <span className="mini-sub mini-split">
        <span className={previewing ? "mini-preview" : undefined}>{chapterLine}</span>
        {leftLine ? <span className="mini-time">{leftLine}</span> : null}
      </span>
    );
  }
  return leftLine ? <span className="mini-sub">{leftLine}</span> : null;
}

/** The seek bar that shows on hover, and the thin line along the bottom. */
function MiniProgress({ item, scrub, onScrub }: { item: Playable; scrub: number | null; onScrub: (to: number | null) => void }) {
  const seek = usePlayerControls().seek;
  const position = usePosition();
  const pos = scrub ?? position;
  const dur = item.durationSec || 0;
  const done = dur ? Math.min(1, pos / dur) : 0;
  const commit = () => {
    if (scrub !== null) seek(scrub);
    onScrub(null);
  };
  return (
    <>
      {dur ? (
        <div className="mini-seek">
          <span>{clock(pos)}</span>
          <input
            type="range"
            className="scrubber mini-scrubber no-thumb"
            aria-label="Position"
            min={0}
            max={Math.floor(dur)}
            step={1}
            value={Math.floor(pos)}
            style={{ "--pct": `${done * 100}%` } as React.CSSProperties}
            onChange={(e) => onScrub(Number(e.target.value))}
            onPointerUp={commit}
            onKeyUp={commit}
          />
          <span>-{clock(dur - pos)}</span>
        </div>
      ) : null}
      <div className="mini-bar" style={{ transform: `scaleX(${done})` }} />
    </>
  );
}
