"use client";

import Link from "next/link";
import { albumCover, songArtists, songLength, type TrackDto } from "@murmur/shared/client";
import { Credit } from "./credit";
import { Cover } from "../cover";
import { Mixer } from "../mixer";
import { PauseIcon, PlayIcon } from "../icons";
import { useNowPlaying, usePlayerControls, usePlayerSelect } from "../player/engine";
import type { UpNextSource } from "@murmur/shared/client";
import { DragHandle, type useSortable } from "../sortable";
import { LikeButton } from "./likes";
import { SongMenuButton } from "./song-menu";

/**
 * A song with its album's cover, title, artists (each linking to their page) and length. With `onPlay` the row plays it,
 * otherwise it opens the album. Every row has its heart. In a list that's dragged into order,
 * `sortable` gives the row its place and a drag handle.
 */
export function SongRow({
  track,
  onPlay,
  from,
  menuExtra,
  sortable,
}: {
  track: TrackDto;
  onPlay?: () => void;
  /** The list `onPlay` plays: while the song plays from it, the row pauses instead. From anywhere else it starts this list. */
  from?: Pick<UpNextSource, "kind" | "refId">;
  /** More items for the song's ⋯ menu, such as removing it from a playlist. */
  menuExtra?: (close: () => void) => React.ReactNode;
  sortable?: { list: ReturnType<typeof useSortable>; index: number };
}) {
  const { current, playing } = useNowPlaying((n) => n.type === "track" && n.id === track.id);
  const { toggle } = usePlayerControls();
  const fromHere = usePlayerSelect((s) => !!from && s.isPlayingFrom(from.kind, from.refId));
  const toggles = current && fromHere;
  const body = (
    <>
      <span className="thumb-wrap">
        <Cover src={albumCover(track.albumId, track.coverHash)} color={null} title={track.album} className="thumb" />
        {current ? <Mixer playing={playing} thumb /> : null}
        {/* Under a mouse (library.css), play over the cover, or pause on the song that's on. */}
        {onPlay ? <span className="thumb-play" aria-hidden="true">{toggles && playing ? <PauseIcon size={20} /> : <PlayIcon size={20} />}</span> : null}
      </span>
      <span className="list-row-main">
        <span className="list-row-title">{track.title}</span>
        <span className="list-row-sub">
          <Credit credit={track.artist} artists={songArtists(track)} nested />
        </span>
      </span>
    </>
  );
  const row = sortable?.list.rowProps(sortable.index);
  return (
    <div
      data-row={sortable ? true : undefined}
      className={`${sortable ? "queue-row" : "list-row"}${current ? " playing" : ""} ${row?.className ?? ""}`}
      style={row?.style}
    >
      {onPlay ? (
        <button type="button" className="list-row-play" onClick={toggles ? toggle : onPlay} aria-label={toggles && playing ? `Pause ${track.title}` : undefined}>
          {body}
        </button>
      ) : (
        <Link href={`/music/album/${track.albumId}`} className="list-row-link">
          {body}
        </Link>
      )}
      <span className="muted small">{songLength(track)}</span>
      <LikeButton title={track.title} liked={!!track.liked} change={{ trackIds: [track.id] }} />
      <SongMenuButton track={track} extra={menuExtra} />
      {sortable ? <DragHandle label={track.title} {...sortable.list.handleProps(sortable.index)} /> : null}
    </div>
  );
}
