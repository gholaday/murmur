import { apiPaths } from "./api-paths";
import { clock, duration } from "./format";
import type { ChapterDto, PlayType, QueueEntry } from "./index";
import { REPEAT_MODES, type RepeatMode } from "./music";

// Player rules shared by the web player and the app's, so both behave the same.

// ---------- Speed ----------

export const MIN_SPEED = 0.5;
/** The app's player (expo-audio) can't go faster, so the web player stops there too. */
export const MAX_SPEED = 2;
/** The speeds to pick from, slowest first. */
export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

/**
 * A title too long for its line scrolls at a steady reading speed, so a long one takes longer
 * rather than going faster. It waits `firstRestMs` before its first lap, then rests `restMs` at its
 * start between laps.
 */
export const TITLE_SCROLL = { pxPerSec: 25, firstRestMs: 5000, restMs: 18_000 };

/** One lap of a scrolling title that moves `distance` px: its length, and the share spent resting. */
export function titleScrollLap(distance: number): { durationMs: number; restShare: number } {
  const moveMs = (distance / TITLE_SCROLL.pxPerSec) * 1000;
  const durationMs = TITLE_SCROLL.restMs + moveMs;
  return { durationMs, restShare: TITLE_SCROLL.restMs / durationMs };
}

/** Within the limits, to two decimals. Also brings speeds saved under an older, higher limit back in range. */
export const clampSpeed = (v: number) => Math.round(Math.min(MAX_SPEED, Math.max(MIN_SPEED, v)) * 100) / 100;

/** 1×, 1.25×, 1.5×: no trailing zeros. */
export const speedText = (v: number) => `${Number(v.toFixed(2))}×`;

// ---------- Sleep timer ----------

export const SLEEP_MINUTES = [5, 10, 15, 30, 45, 60, 90];
/** The sleep timer eases the volume out over its last this long, so it doesn't stop dead. */
export const SLEEP_FADE_MS = 10_000;
/** What "+5 minutes" adds while a timer runs. */
export const SLEEP_EXTEND_MINUTES = 5;

/** What "End of …" stops at. */
export type SleepEnd = "chapter" | "book" | "episode" | "song";

/** `chapter` mode stops at `endSec`: the end of the chapter, or of the whole item (`what`; a chapter if missing). */
export type SleepTimer = { mode: "off" } | { mode: "timer"; endsAt: number } | { mode: "chapter"; endSec: number; what?: SleepEnd };

/** The sleep button's label: the time left, "End of chapter" (or book, episode, song), or "Sleep" when it's off. */
export function sleepLabel(sleep: SleepTimer, now: number): string {
  if (sleep.mode === "timer") return clock(Math.max(0, (sleep.endsAt - now) / 1000));
  if (sleep.mode === "chapter") return `End of ${sleep.what ?? "chapter"}`;
  return "Sleep";
}

/**
 * The sheet's last choice: stop at the end of the chapter playing, or of the whole item when it has
 * no chapters. `timer` is null when there's no end to stop at.
 */
export function sleepAtEnd(item: { type: PlayType; chapters: ChapterDto[]; durationSec: number }, position: number): { label: string; timer: SleepTimer | null } {
  const chapter = item.chapters.length > 1 ? item.chapters[chapterAt(item.chapters, position)] : undefined;
  const what: SleepEnd = item.type === "track" ? "song" : item.chapters.length > 1 ? "chapter" : item.type === "book" ? "book" : "episode";
  const endSec = chapter ? chapter.endSec : item.durationSec;
  return { label: `End of ${what}`, timer: endSec ? { mode: "chapter", endSec, what } : null };
}

// ---------- Chapters ----------

/** The chapter playing at `position`, or -1 before the first. A hair early, so a seek to a chapter's start lands in it. */
export function chapterAt(chapters: ChapterDto[], position: number): number {
  return chapters.findLastIndex((c) => c.startSec <= position + 0.25);
}

/** A book stopped at its very end; the player's top line says Finished instead of where it's playing from. */
export function bookFinished(type: PlayType, durationSec: number, position: number, playing: boolean): boolean {
  return type === "book" && !playing && durationSec > 0 && position >= durationSec - 1;
}

/** An episode's chapters once the file's real length is known: the last one runs to the new end. */
export function fitChapters(chapters: ChapterDto[], durationSec: number): ChapterDto[] {
  const last = chapters.at(-1);
  if (!last || last.endSec === durationSec || durationSec <= last.startSec) return chapters;
  return [...chapters.slice(0, -1), { ...last, endSec: durationSec }];
}

// ---------- Skip buttons ----------

export interface SkipSettings {
  back: number;
  forward: number;
}

export const DEFAULT_SKIP: SkipSettings = { back: 10, forward: 30 };
export const SKIP_BACK_OPTIONS = [5, 10, 15, 30];
export const SKIP_FORWARD_OPTIONS = [10, 15, 30, 45, 60];

/** Saved skip settings, or the defaults when there are none or they don't make sense. */
export function parseSkip(raw: unknown): SkipSettings {
  const s = raw as Partial<SkipSettings> | null;
  if (s && typeof s.back === "number" && typeof s.forward === "number" && s.back > 0 && s.forward > 0) {
    return { back: s.back, forward: s.forward };
  }
  return DEFAULT_SKIP;
}

// ---------- Saving ----------

/** How often the position is saved while playing. */
export const SAVE_EVERY_MS = 10_000;
/** How often ad times are re-fetched while the current episode is still being scanned. */
export const ADS_POLL_MS = 60_000;

// ---------- Mark played on the cover ----------

/** An episode's "Mark played" button shows on the cover this long before its end. */
const MARK_PLAYED_AT_SEC = 180;

/**
 * Whether an episode's "Mark played" button shows on the cover: in its last few minutes, so it
 * can be marked played before the outro runs out. Not for books or songs, nor for an episode so
 * short it would show from near the start. Skip ad takes the spot while an ad plays.
 */
export function showMarkPlayed(type: PlayType, durationSec: number, position: number): boolean {
  if (type !== "episode" || durationSec < MARK_PLAYED_AT_SEC * 2) return false;
  const left = durationSec - position;
  // 0 left counts: holding the scrubber at the very end still offers it.
  return left >= 0 && left <= MARK_PLAYED_AT_SEC;
}

// ---------- Up Next ----------

/** A playable item as a reference: what's saved as now playing, and what the queue holds. */
export type PlayRef = { itemType: PlayType; itemId: string };

/** What an Up Next row shows. `kind` is the author or show, which sits above the title. */
export function queueEntryView(e: QueueEntry) {
  if (e.itemType === "track") {
    const t = e.track;
    return {
      kind: t.artist,
      title: t.title,
      // Songs read like a track list (3:19); episodes in hours and minutes.
      length: t.durationSec > 0 ? clock(t.durationSec) : "",
      cover: t.coverHash ? apiPaths.albumCoverUrl(t.albumId, t.coverHash, 200) : null,
      color: null,
      remaining: t.durationSec,
    };
  }
  const ep = e.episode;
  const dur = ep.durationSec ?? 0;
  const pos = ep.progress && !ep.progress.finished ? ep.progress.positionSec : 0;
  return {
    kind: ep.podcastTitle,
    title: ep.title,
    length: duration(pos > 5 && dur ? Math.max(0, dur - pos) : dur),
    cover: ep.podcastCoverHash ? apiPaths.podcastCoverUrl(ep.podcastId, ep.podcastCoverHash, 200) : null,
    color: ep.podcastCoverColor,
    remaining: Math.max(0, dur - pos),
  };
}

/** Repeat off, then all, then one. */
export const nextRepeatMode = (m: RepeatMode): RepeatMode => REPEAT_MODES[(REPEAT_MODES.indexOf(m) + 1) % REPEAT_MODES.length]!;
