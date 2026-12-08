"use client";

import { useEffect, useState } from "react";
import { chapterAt, clock, timeLeft, type AdSpan, type BookmarkDto } from "@murmur/shared/client";
import { adModeFor, useAdPrefs } from "./ad-prefs";
import { type Playable, type PlayerApi, usePlayerControls } from "./engine";

/** The ad breaks to draw on the seek bar: an episode's, unless ads are switched off for it. */
export function useAdMarks(p: PlayerApi): AdSpan[] {
  const adPrefs = useAdPrefs();
  const item = p.item;
  if (item?.type !== "episode" || !p.adsEnabled) return [];
  return adModeFor(adPrefs, item.podcastId) !== "off" ? p.ads : [];
}

/**
 * The seek bar and the times under it, shared by the full player and the desktop bar. An
 * episode's chapters split the bar into segments over the whole episode; a book's bar spans the
 * current chapter, like Pocket Casts. Without chapters it's the whole item. Ad breaks and
 * bookmarks sit on it. `onChapterLine`: the chapter title in the times row opens the chapters.
 */
export function PlayerScrub({
  item,
  pos,
  scrub,
  onScrub,
  marks,
  bookmarks,
  onChapterLine,
  onPreviewChapter,
}: {
  item: Playable;
  /** Where it's playing, or where a drag would land. */
  pos: number;
  scrub: number | null;
  onScrub: (sec: number | null) => void;
  marks: AdSpan[];
  bookmarks: BookmarkDto[];
  onChapterLine?: () => void;
  /** The chapter a hover or drag is over, or null once it ends: the desktop bar names it on its left. */
  onPreviewChapter?: (index: number | null) => void;
}) {
  const { seek } = usePlayerControls();
  /** Where a mouse hovers over a chaptered bar, for the bubble. */
  const [hoverAt, setHoverAt] = useState<number | null>(null);
  const song = item.type === "track";
  const ci = chapterAt(item.chapters, pos);
  const chapter = item.chapters[ci];
  const multiChapter = item.chapters.length > 1;
  const segmented = item.type === "episode" && multiChapter;
  const span =
    chapter && multiChapter && !segmented ? { start: chapter.startSec, end: chapter.endSec } : { start: 0, end: item.durationSec || 0 };
  const within = Math.max(0, pos - span.start);
  const spanLen = Math.max(1, span.end - span.start);
  const commit = () => {
    if (scrub !== null) seek(scrub);
    onScrub(null);
  };
  // Hovering a mouse over the bar lights up that chapter's segment and shows its title in the
  // times row; a drag shows the chapter it would land in the same way. Both in accent.
  const hoverIndex = segmented && scrub === null && hoverAt !== null ? chapterAt(item.chapters, hoverAt) : -1;
  const lineIndex = hoverIndex >= 0 ? hoverIndex : ci;
  const previewing = hoverIndex >= 0 || (segmented && scrub !== null);
  const previewChapter = !multiChapter ? null : scrub !== null ? chapterAt(item.chapters, scrub) : hoverIndex >= 0 ? hoverIndex : null;
  useEffect(() => onPreviewChapter?.(previewChapter), [onPreviewChapter, previewChapter]);
  const pct = (sec: number) => `${(Math.min(Math.max(sec - span.start, 0), spanLen) / spanLen) * 100}%`;
  const adSpans = marks.map((a) => (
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
  ));
  const line = segmented ? item.chapters[lineIndex] : undefined;

  return (
    <div className={`player-scrub${segmented ? " chaptered" : ""}`}>
      <div className={`scrub-wrap${scrub !== null ? " dragging" : ""}`}>
        {segmented ? (
          <div className="scrub-segs" aria-hidden="true">
            {item.chapters.map((c, i) => (
              <div
                key={c.index}
                className={`scrub-seg${i === item.chapters.length - 1 ? " last" : ""}${i < ci ? " played" : i === ci ? " current" : i === hoverIndex ? " hovered" : ""}`}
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
            {adSpans}
          </div>
        ) : (
          <div className="scrub-track" aria-hidden="true">
            <div className="scrub-played" style={{ width: pct(pos) }} />
            {adSpans}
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
          className="scrubber no-thumb"
          aria-label="Position"
          min={0}
          max={Math.floor(spanLen)}
          step={1}
          value={Math.min(Math.floor(within), Math.floor(spanLen))}
          onChange={(e) => onScrub(span.start + Number(e.target.value))}
          onPointerUp={commit}
          onKeyUp={commit}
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
        {line && onChapterLine ? (
          <button type="button" className={`player-chapter-line${previewing ? " preview" : ""}`} onClick={onChapterLine}>
            {line.title}
          </button>
        ) : line ? (
          <span className={`player-chapter-line${previewing ? " preview" : ""}`}>{line.title}</span>
        ) : (
          <span>{item.durationSec && !song ? timeLeft(item.durationSec, pos) : ""}</span>
        )}
        <span>-{clock(spanLen - within)}</span>
      </div>
    </div>
  );
}
