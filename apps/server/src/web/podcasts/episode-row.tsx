"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "../toast";
import { apiPaths, type BookmarkDto, duration, type EpisodeWithShow, errorText, pastStart, shortDate, timeLeft } from "@murmur/shared/client";
import { api } from "../api";
import { BookmarkRows } from "../bookmark-rows";
import { useBookmarks } from "../bookmarks";
import { Cover } from "../cover";
import { BookmarkIcon, EnhancedIcon, PlayedIcon, QueueAddIcon } from "../icons";
import { IconButton, RoundPlay } from "../ui";
import { episodeToPlayable, usePlayerControls, usePlayerSelect, usePosition } from "../player/engine";
import { setFinished, setPosition } from "../progress";

/** An episode's play state, for its Play and time: played, where it's up to, and what a tap does. */
export function useEpisodePlay(episode: EpisodeWithShow) {
  const player = usePlayerControls();
  const current = usePlayerSelect((s) => s.isCurrent("episode", episode.id));
  const playing = usePlayerSelect((s) => current && s.playing);
  const loading = usePlayerSelect((s) => current && s.loading);
  const liveDur = usePlayerSelect((s) => (current ? s.item?.durationSec : null));
  const live = usePosition(current);

  const played = !!episode.progress?.finished && !current;
  const dur = liveDur || episode.durationSec || 0;
  const position = current ? live : episode.progress && !episode.progress.finished ? episode.progress.positionSec : 0;

  // Starting an episode opens the full player; pausing and resuming leave it as it is.
  const onPlay = () => {
    if (current) return player.toggle();
    player.play(episodeToPlayable(episode), played ? 0 : undefined);
    player.openPlayer();
  };
  return { current, playing, loading, played, dur, position, onPlay };
}

/** An episode's small round Play, ringed with how far you are once it's started, like a book's. */
function EpisodePlay({ play }: { play: ReturnType<typeof useEpisodePlay> }) {
  const { playing, loading, played, dur, position, onPlay } = play;
  const started = pastStart(position) && !played && dur > 0;
  return (
    <RoundPlay
      small
      className="episode-play"
      playing={playing}
      loading={loading}
      label={playing ? "Pause" : played ? "Play again" : "Play"}
      onClick={onPlay}
      progress={started ? Math.min(100, (position / dur) * 100) : null}
    />
  );
}

/** How long an episode is, or how long is left (in accent) once it's started. */
function EpisodeTime({ play }: { play: ReturnType<typeof useEpisodePlay> }) {
  const { played, dur, position } = play;
  if (!dur) return null;
  const left = pastStart(position) && !played;
  return <span className={`episode-time${left ? " left" : ""}`}>{left ? timeLeft(dur, position) : duration(dur)}</span>;
}

export function EpisodeRow({
  episode,
  showThumb = false,
  newCount = 0,
  firstBookmarks,
  onChanged,
}: {
  episode: EpisodeWithShow;
  showThumb?: boolean;
  /** The server's copy, on the podcast's page, so badges don't pop in. */
  firstBookmarks?: BookmarkDto[];
  /** When this row stands for a show's new episodes, how many there are; links to the show. */
  newCount?: number;
  /** Called after played changes so the list can refresh. */
  onChanged?: () => void;
}) {
  const player = usePlayerControls();
  const play = useEpisodePlay(episode);
  const bookmarks = useBookmarks("episode", episode.id, firstBookmarks);
  const [open, setOpen] = useState(false);
  // Lists carry only the start of long notes; the rest loads when the row is expanded.
  const [fullNotes, setFullNotes] = useState<string | null>(null);

  const toggleNotes = () => {
    setOpen((o) => !o);
    if (!open && episode.descriptionCut && fullNotes === null) {
      api<EpisodeWithShow>(apiPaths.episode(episode.id))
        .then((e) => setFullNotes(e.description ?? ""))
        .catch(() => {
          // The excerpt stays; nothing else to do.
        });
    }
  };
  const notes = fullNotes ?? episode.description;

  const showHref = `/podcasts/${episode.podcastId}`;

  return (
    <div className={`episode ${play.played ? "played" : ""} ${open ? "episode-open" : ""}`}>
      {showThumb ? (
        <Link href={showHref} className="episode-thumb" aria-label={episode.podcastTitle} tabIndex={-1}>
          <Cover
            className="thumb"
            src={episode.podcastCoverHash ? apiPaths.podcastCoverUrl(episode.podcastId, episode.podcastCoverHash, 200) : null}
            color={episode.podcastCoverColor}
            title={episode.podcastTitle}
          />
        </Link>
      ) : null}
      <div className="episode-main">
        {newCount > 1 ? (
          <Link href={showHref} className="episode-more">
            {newCount} new
          </Link>
        ) : null}
        <div className="episode-info">
          <span className="episode-meta">
            {showThumb ? (
              <Link href={showHref} className="episode-show">
                {episode.podcastTitle}
              </Link>
            ) : null}
            <span className="episode-date">{shortDate(episode.publishedAt)}</span>
            {episode.adsChecked ? (
              <span className="ads-checked" data-tip="Checked for ads and chapters" aria-label="Checked for ads and chapters">
                <EnhancedIcon size={14} />
              </span>
            ) : null}
            {bookmarks.length ? (
              <span className="ads-checked" data-tip="Has bookmarks" aria-label="Has bookmarks">
                <BookmarkIcon size={14} />
              </span>
            ) : null}
          </span>
          {/* The title and description expand the notes in place. */}
          <button type="button" className="episode-text" onClick={toggleNotes} aria-expanded={open}>
            <span className="episode-title">{episode.title}</span>
            {notes ? <span className="episode-desc">{notes}</span> : null}
          </button>
          {open && bookmarks.length ? (
            <div className="episode-bookmarks">
              <div className="eyebrow">Bookmarks</div>
              <BookmarkRows bookmarks={bookmarks} onJump={(b) => void player.jumpTo({ itemType: "episode", itemId: episode.id }, b.positionSec)} />
            </div>
          ) : null}
        </div>
        <EpisodeActions episode={episode} play={play} onChanged={onChanged} />
      </div>
    </div>
  );
}

/** An episode's buttons: the small round Play with the time beside it, then queue and played. Episode rows and Continue listening cards share them. */
export function EpisodeActions({
  episode,
  play,
  onChanged,
}: {
  episode: EpisodeWithShow;
  play: ReturnType<typeof useEpisodePlay>;
  /** Called after played changes so the list can refresh. */
  onChanged?: () => void;
}) {
  const { current, played, dur } = play;
  const toggles = useEpisodeToggles(episode.id, {
    current,
    played,
    finished: !!episode.progress?.finished,
    position: episode.progress?.positionSec,
    dur,
    onChanged,
  });

  return (
    <div className="episode-actions">
      <EpisodePlay play={play} />
      <EpisodeTime play={play} />
      <EpisodeToggleButtons finished={!!episode.progress?.finished} toggles={toggles} current={current} />
    </div>
  );
}

/** An episode's queue and played buttons, wherever it's listed. */
export function EpisodeToggleButtons({
  finished,
  toggles,
  current,
}: {
  finished: boolean;
  toggles: ReturnType<typeof useEpisodeToggles>;
  current: boolean;
}) {
  const { queued, busy, toggleQueue, togglePlayed } = toggles;
  return (
    <>
      <IconButton
        label={queued ? "Remove from queue" : "Add to queue"}
        small
        tone="dim"
        on={queued}
        disabled={busy || current}
        onClick={() => void toggleQueue()}
      >
        <QueueAddIcon size={20} queued={queued} />
      </IconButton>
      <IconButton
        label={finished ? "Mark unplayed" : "Mark played"}
        small
        tone="dim"
        on={finished}
        disabled={busy}
        onClick={() => void togglePlayed()}
      >
        <PlayedIcon size={20} played={finished} />
      </IconButton>
    </>
  );
}

/** Adding an episode to the queue (or taking it out) and marking it played (or not), with a toast for each. */
export function useEpisodeToggles(
  episodeId: string,
  { current, played, finished, dur, position = 0, onChanged }: { current: boolean; played: boolean; finished: boolean; dur: number; /** Where it was, for Undo. */ position?: number; onChanged?: () => void },
) {
  const player = usePlayerControls();
  const queued = usePlayerSelect((s) => s.isWaiting({ itemType: "episode", itemId: episodeId }));
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>, done: string, undo?: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      toast(done, undo ? { duration: 5000, action: { label: "Undo", onClick: () => void undo().then(onChanged, (err: unknown) => toast.error(errorText(err))) } } : undefined);
      onChanged?.();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleQueue = () =>
    queued
      ? run(async () => player.removeWaiting({ itemType: "episode", itemId: episodeId }), "Removed from queue")
      : run(() => player.addToUpNext({ itemType: "episode", itemId: episodeId }, "last"), "Added to queue");

  const togglePlayed = () =>
    run(
      async () => {
        const next = current ? !played : !finished;
        // The player saves the one it has loaded; the refresh after this waits for either save.
        if (current) await player.markCurrent(next);
        else await setFinished("episode", episodeId, dur, next);
      },
      finished ? "Marked as unplayed" : "Marked as played",
      // Undo puts a mis-tapped one back where it was; not for the one loaded, which the player owns.
      !current && !finished ? () => setPosition("episode", episodeId, dur, position) : undefined,
    );

  return { queued, busy, toggleQueue, togglePlayed };
}
