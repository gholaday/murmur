"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { albumCover, type AlbumDetail, apiPaths, type ArtistDetail, songLength, songNumber, type TrackDto } from "@murmur/shared/client";
import { api } from "../api";
import { Cover } from "../cover";
import { PlayIcon } from "../icons";
import { MixerBars } from "../mixer";
import { LikeButton } from "../music/likes";
import { SongMenuButton } from "../music/song-menu";
import { RowsSkeleton } from "../skeletons";
import { Chip, Chips, EmptyState } from "../ui";
import { useNowPlaying, usePlayerControls } from "./engine";

/** Fetches a page's data once per path; null while it loads, "failed" if it couldn't. */
function useFetched<T>(path: string): T | null | "failed" {
  const [state, setState] = useState<{ path: string; data: T | null | "failed" }>({ path, data: null });
  useEffect(() => {
    let live = true;
    api<T>(path).then(
      (data) => live && setState({ path, data }),
      () => live && setState({ path, data: "failed" }),
    );
    return () => {
      live = false;
    };
  }, [path]);
  return state.path === path ? state.data : null;
}

/**
 * Under a song's cover in the side panel, like a book's chapters or an episode's show: the
 * song's album, and its artist's albums.
 */
export function SongLists({ albumId, artistId }: { albumId: string; artistId: string | null }) {
  const [tab, setTab] = useState<"album" | "artist">("album");
  return (
    <section className="panel-list" aria-label="Album and artist">
      <Chips kind="tabs" label="Album or artist">
        <Chip selected={tab === "album"} onClick={() => setTab("album")}>
          Album
        </Chip>
        {artistId ? (
          <Chip selected={tab === "artist"} onClick={() => setTab("artist")}>
            Artist
          </Chip>
        ) : null}
      </Chips>
      {tab === "artist" && artistId ? <ArtistAlbums artistId={artistId} albumId={albumId} /> : <AlbumSongs albumId={albumId} />}
    </section>
  );
}

const failedText = <EmptyState>Couldn't load this. Try again in a moment.</EmptyState>;

/** The album's songs in play order; a click plays the album from that song, as on its page. */
function AlbumSongs({ albumId }: { albumId: string }) {
  const album = useFetched<AlbumDetail>(apiPaths.album(albumId));
  if (album === null) return <RowsSkeleton />;
  if (album === "failed") return failedText;
  return (
    <ol className="panel-rows">
      {album.tracks.map((t, i) => (
        <PanelSongRow key={t.id} track={t} index={i} album={album} />
      ))}
    </ol>
  );
}

function PanelSongRow({ track, index, album }: { track: TrackDto; index: number; album: AlbumDetail }) {
  const { current, playing } = useNowPlaying((n) => n.type === "track" && n.id === track.id);
  const { toggle, playMusic } = usePlayerControls();
  return (
    <li className="panel-row">
      <button
        type="button"
        className="panel-row-open"
        aria-current={current || undefined}
        onClick={() =>
          current ? toggle() : playMusic({ kind: "album", refId: album.id, title: album.title, tracks: album.tracks }, index)
        }
      >
        {/* The number turns into play on hover, as on the album's page. */}
        <span className="chapter-num">
          {current ? (
            <MixerBars playing={playing} />
          ) : (
            <>
              <span className="panel-row-num">{songNumber(track, index)}</span>
              <PlayIcon size={16} className="panel-row-play" />
            </>
          )}
        </span>
        <span className="chapter-title">{track.title}</span>
      </button>
      <span className="panel-row-end muted small">{songLength(track)}</span>
      <span className="panel-row-actions">
        <LikeButton title={track.title} liked={!!track.liked} change={{ trackIds: [track.id] }} />
        <SongMenuButton track={track} />
      </span>
    </li>
  );
}

/** The artist's own albums, newest first; the playing song's album in accent. Each opens its page. */
function ArtistAlbums({ artistId, albumId }: { artistId: string; albumId: string }) {
  const artist = useFetched<ArtistDetail>(apiPaths.artist(artistId));
  if (artist === null) return <RowsSkeleton />;
  if (artist === "failed") return failedText;
  if (!artist.albums.length) return <EmptyState>No albums of theirs.</EmptyState>;
  return (
    <ol className="panel-rows">
      {artist.albums.map((a) => (
        <li key={a.id} className="panel-row">
          <Link className="panel-row-open" href={`/music/album/${a.id}`} aria-current={a.id === albumId || undefined}>
            <Cover src={albumCover(a.id, a.coverHash)} color={a.coverColor} title={a.title} className="panel-row-cover" />
            <span className="chapter-title">{a.title}</span>
          </Link>
          <span className="panel-row-end muted small">{a.year}</span>
          <span className="panel-row-actions">
            <LikeButton title={a.title} liked={!!a.liked} change={{ albumIds: [a.id] }} />
          </span>
        </li>
      ))}
    </ol>
  );
}
