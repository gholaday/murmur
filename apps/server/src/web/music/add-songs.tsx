"use client";

import { useEffect, useState } from "react";
import { toast } from "../toast";
import { albumCover, apiPaths, errorText, type LikedMusicDto, type PlaylistSummary, ROW_PAGE, songSub, type TrackDto } from "@murmur/shared/client";
import { api } from "../api";
import { More, useDebounced, usePaged, useShown } from "../paged";
import { RowsSkeleton } from "../skeletons";
import { Cover } from "../cover";
import { AddCircleIcon } from "../icons";
import { Chip, Chips, EmptyState, NestedHead, SearchBox } from "../ui";

type Source = "recent" | "liked";
const SOURCES: { id: Source; label: string }[] = [
  { id: "recent", label: "Recently played" },
  { id: "liked", label: "Liked" },
];

const load = async (source: Source): Promise<TrackDto[]> =>
  source === "recent" ? api<TrackDto[]>(apiPaths.trackPlays) : (await api<LikedMusicDto>(apiPaths.musicLiked)).tracks;

const trackId = (t: TrackDto) => t.id;
const NONE: TrackDto[] = [];

/**
 * Find songs and add each to the playlist with one tap; tapping its check takes it back out.
 * Typing searches all the music; with nothing typed, Recently played or Liked.
 */
export function AddSongsView({ playlist, trackIds }: { playlist: PlaylistSummary; /** The ids of the songs already in it. */ trackIds: string[] }) {
  // Only ids are kept, so a playlist of any length knows which songs it has.
  const [inList, setInList] = useState(() => new Set(trackIds));
  const [source, setSource] = useState<Source>("recent");
  const [query, setQuery] = useState("");
  const [songs, setSongs] = useState<TrackDto[] | null>(null);
  // Typing waits a moment before searching, then the matches load a page at a time.
  const q = useDebounced(query.trim(), 250);
  const found = usePaged<TrackDto>(q ? apiPaths.tracks(q) : null, trackId, ROW_PAGE);

  useEffect(() => {
    let live = true;
    load(source).then(
      (list) => live && setSongs(list),
      (err: unknown) => {
        if (!live) return;
        toast.error(errorText(err));
        setSongs([]);
      },
    );
    return () => {
      live = false;
    };
  }, [source]);

  // Recently played and Liked come whole, and draw a page at a time.
  const listed = useShown(songs ?? NONE, ROW_PAGE, source);
  const shown = q ? found.items : listed.shown;
  const empty = q ? found.total === 0 : songs !== null && songs.length === 0;
  const tail = q ? found : listed;

  const setIn = async (track: TrackDto, on: boolean, undoable = true) => {
    try {
      // Just this song is sent, and just the playlist's summary comes back.
      const body = { trackIds: [track.id] };
      if (on) await api(apiPaths.playlistAppend(playlist.id), { method: "POST", body });
      else await api(apiPaths.playlistTracks(playlist.id), { method: "DELETE", body });
      setInList((ids) => {
        const next = new Set(ids);
        if (on) next.add(track.id);
        else next.delete(track.id);
        return next;
      });
      if (undoable) {
        toast(on ? `Added to ${playlist.name}` : `Removed from ${playlist.name}`, {
          action: { label: "Undo", onClick: () => void setIn(track, !on, false) },
        });
      }
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  return (
    <>
      <NestedHead title={`Add to ${playlist.name}`} fallback={`/music/playlist/${playlist.id}`} />
      <SearchBox value={query} onChange={setQuery} placeholder="Search songs, albums or artists" label="Search songs" />
      {q ? null : (
        <Chips kind="tabs" label="Songs to add">
          {SOURCES.map((s) => (
            <Chip key={s.id} selected={source === s.id} onClick={() => setSource(s.id)}>
              {s.label}
            </Chip>
          ))}
        </Chips>
      )}

      <section className="section">
        {!q && songs === null ? null : empty ? (
          <EmptyState>
            {q ? `No songs match "${q}".` : source === "recent" ? "Songs you play show up here." : "Songs you like show up here."}
          </EmptyState>
        ) : (
          <div className="list">
            {shown.map((t) => {
              const added = inList.has(t.id);
              return (
                <div key={t.id} className="list-row">
                  <span className="add-song-info">
                    <Cover src={albumCover(t.albumId, t.coverHash)} color={null} title={t.album} className="thumb" />
                    <span className="list-row-main">
                      <span className="list-row-title">{t.title}</span>
                      <span className="list-row-sub">{songSub(t)}</span>
                    </span>
                  </span>
                  <button
                    type="button"
                    className="icon-btn add-song"
                    aria-pressed={added}
                    aria-label={added ? `Remove ${t.title} from ${playlist.name}` : `Add ${t.title} to ${playlist.name}`}
                    onClick={() => void setIn(t, !added)}
                  >
                    <AddCircleIcon size={26} added={added} />
                  </button>
                </div>
              );
            })}
            <More more={tail.more} failed={q ? found.failed : null} loadMore={tail.loadMore} loaded={shown.length}>
              <RowsSkeleton />
            </More>
          </div>
        )}
      </section>
    </>
  );
}
