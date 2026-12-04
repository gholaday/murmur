"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "../toast";
import {
  albumCover,
  apiPaths,
  duration,
  errorText,
  FALLBACK_TINT,
  LIKED_SONGS,
  type Page,
  pagedPath,
  type PlaylistDetail,
  type PlaylistSummary,
  playlistCoverTiles,
  plural,
  ROW_PAGE,
  type TrackDto,
} from "@murmur/shared/client";
import { More, usePaged } from "../paged";
import { RowsSkeleton } from "../skeletons";
import { api } from "../api";
import { CardMenu, MenuItem, MenuSheet } from "../card-menu";
import { Cover } from "../cover";
import { Mixer } from "../mixer";
import { PlusIcon } from "../icons";
import { ShuffleButton } from "./shuffle-button";
import { type MusicSource, usePlayerControls, usePlayerSelect } from "../player/engine";
import { ConfirmSheet, Sheet, SheetItem } from "../sheet";
import { reorder, useSortable } from "../sortable";
import { EmptyState, HeroActions, HeroBar, IconButton, RoundPlay } from "../ui";
import { SongRow } from "./song-row";

const trackId = (t: TrackDto) => t.id;

/** The playlist's album covers sharing one square (playlistCoverTiles), or a tile with the name when it has none. */
function PlaylistCover({ playlist, large }: { playlist: PlaylistSummary; large?: boolean }) {
  const { covers } = playlist;
  if (covers.length < 2) {
    const first = covers[0];
    return <Cover src={first ? albumCover(first.albumId, first.coverHash, large ? 600 : 200) : null} color={null} title={playlist.name} large={large} />;
  }
  return (
    <div className="cover playlist-cover" aria-hidden="true">
      {playlistCoverTiles(covers).map(({ cover, x, y, w, h }) => (
        // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP from our own server
        <img
          key={cover.albumId}
          src={albumCover(cover.albumId, cover.coverHash, large ? 600 : 200)!}
          alt=""
          style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` }}
        />
      ))}
    </div>
  );
}

/** Where a playlist plays from in the queue, and its page: Liked songs has its own. */
const playlistRef = (playlist: PlaylistSummary, liked?: boolean) =>
  liked ? { kind: LIKED_SONGS.kind, refId: LIKED_SONGS.refId, href: "/music/liked" } : { kind: "playlist" as const, refId: playlist.id, href: `/music/playlist/${playlist.id}` };

/** A playlist's card; `liked` for Liked songs, which has the same card but can't be renamed or deleted. */
export function PlaylistCard({ playlist, liked }: { playlist: PlaylistSummary; liked?: boolean }) {
  const ref = playlistRef(playlist, liked);
  const current = usePlayerSelect((s) => s.isPlayingFrom(ref.kind, ref.refId));
  const playing = usePlayerSelect((s) => current && s.playing);
  return (
    <div className={`card${current ? " playing" : ""}`}>
      <div className="card-cover">
        <Link href={ref.href} aria-label={playlist.name} tabIndex={-1}>
          <PlaylistCover playlist={playlist} />
        </Link>
        {current ? <Mixer playing={playing} /> : null}
      </div>
      <Link href={ref.href} className="card-link">
        <div className="card-title">{playlist.name}</div>
        <div className="card-sub">{plural(playlist.trackCount, "song")}</div>
      </Link>
      {liked && !playlist.trackCount ? null : <PlaylistCardMenu playlist={playlist} liked={liked} />}
    </div>
  );
}

/** A playlist card's ⋯ and right-click menu: the same items as its page's ⋯. */
function PlaylistCardMenu({ playlist, liked }: { playlist: PlaylistSummary; liked?: boolean }) {
  const router = useRouter();
  const menu = usePlaylistMenu(playlist, { liked, onRenamed: () => router.refresh(), onDeleted: () => router.refresh() });
  return (
    <>
      <CardMenu label={playlist.name} items={menu.items} />
      {menu.sheets}
    </>
  );
}

/** Every liked song, a page at a time, for a card's Add to queue. */
async function allLikedSongs(): Promise<TrackDto[]> {
  const out: TrackDto[] = [];
  let cursor = "";
  do {
    const page = await api<Page<TrackDto>>(pagedPath(apiPaths.musicLiked, cursor, ROW_PAGE));
    out.push(...page.items);
    cursor = page.next ?? "";
  } while (cursor);
  return out;
}

type Choose = (fn: () => unknown) => () => void;

/**
 * A playlist's menu, the same on its card and its page: Add to queue, Rename…, then Delete playlist,
 * which asks first. `items` go in a CardMenu or MenuSheet; `sheets` are the rename and delete sheets.
 */
function usePlaylistMenu(
  playlist: PlaylistSummary,
  {
    liked,
    loadTracks,
    onRenamed,
    onDeleted,
  }: {
    /** Liked songs: Add to queue only. */
    liked?: boolean;
    /** Every song, for Add to queue. A card has only the summary and fetches them itself. */
    loadTracks?: () => Promise<TrackDto[]>;
    onRenamed: (p: PlaylistSummary) => void;
    onDeleted: () => void;
  },
) {
  const player = usePlayerControls();
  const [open, setOpen] = useState<"rename" | "delete" | null>(null);
  const [name, setName] = useState(playlist.name);
  const [busy, setBusy] = useState(false);

  const rename = async () => {
    setBusy(true);
    try {
      onRenamed(await api<PlaylistDetail>(apiPaths.playlist(playlist.id), { method: "PATCH", body: { name: name.trim() } }));
      toast("Renamed");
      setOpen(null);
    } catch (err) {
      toast.error(errorText(err, "Couldn't save the playlist."));
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    setBusy(true);
    try {
      await api(apiPaths.playlist(playlist.id), { method: "DELETE" });
      toast(`Deleted ${playlist.name}`);
      setOpen(null);
      onDeleted();
    } catch (err) {
      toast.error(errorText(err, "Couldn't delete the playlist."));
    } finally {
      setBusy(false);
    }
  };

  const items = (choose: Choose) => (
    <>
      {playlist.trackCount ? (
        <MenuItem
          onClick={choose(async () => {
            // A card has only the summary, so it loads the songs first.
            const list = loadTracks
              ? await loadTracks()
              : liked
                ? await allLikedSongs()
                : (await api<PlaylistDetail>(apiPaths.playlist(playlist.id))).tracks;
            await player.addToUpNext(
              list.map((t) => ({ itemType: "track", itemId: t.id })),
              "last",
            );
            toast("Added to queue");
          })}
        >
          Add to queue
        </MenuItem>
      ) : null}
      {liked ? null : (
        <>
          <MenuItem
            onClick={choose(() => {
              setName(playlist.name);
              setOpen("rename");
            })}
          >
            Rename…
          </MenuItem>
          <MenuItem danger onClick={choose(() => setOpen("delete"))}>
            Delete playlist
          </MenuItem>
        </>
      )}
    </>
  );

  const sheets = (
    <>
      <ConfirmSheet
        open={open === "delete"}
        title={`Delete ${playlist.name}?`}
        message="Its songs stay in your library."
        confirmLabel="Delete"
        busy={busy}
        onConfirm={() => void del()}
        onClose={() => setOpen(null)}
      />
      <Sheet open={open === "rename"} onClose={() => setOpen(null)} title="Rename playlist">
        <NameForm name={name} setName={setName} busy={busy} label="Save" onSubmit={() => void rename()} />
      </Sheet>
    </>
  );
  return { items, sheets };
}

/** The New playlist tile, first in the Playlists grid, and its sheet; opens the new playlist once it's made. */
export function NewPlaylistButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    try {
      const p = await api<PlaylistDetail>(apiPaths.playlists, { method: "POST", body: { name: name.trim() } });
      router.push(`/music/playlist/${p.id}`);
    } catch (err) {
      toast.error(errorText(err, "Couldn't make that playlist."));
      setBusy(false);
    }
  };
  return (
    <>
      <button
        type="button"
        className="new-tile"
        onClick={() => {
          setName("");
          setOpen(true);
        }}
      >
        <span className="new-tile-art">
          <PlusIcon size={34} />
        </span>
        <span className="card-title">New playlist</span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="New playlist">
        <NameForm name={name} setName={setName} busy={busy} label="Make playlist" busyLabel="Making…" onSubmit={() => void create()} />
      </Sheet>
    </>
  );
}

function NameForm({
  name,
  setName,
  busy,
  label,
  busyLabel = "Saving…",
  onSubmit,
}: {
  name: string;
  setName: (s: string) => void;
  busy: boolean;
  label: string;
  busyLabel?: string;
  onSubmit: () => void;
}) {
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onSubmit();
      }}
    >
      <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Playlist name" aria-label="Playlist name" autoFocus />
      <button type="submit" className="btn btn-primary btn-big" disabled={busy || !name.trim()}>
        {busy ? busyLabel : label}
      </button>
    </form>
  );
}

/**
 * One playlist: play or shuffle it, drag songs to reorder, remove them, rename or delete it.
 * Its songs load a page at a time, and each change tells the server just what moved, was taken
 * out or put back, so a playlist of any length stays quick. Liked songs (`liked`) is the same page,
 * newest like first, without reordering, adding, renaming or deleting: unliking a song takes it out.
 */
export function PlaylistView({
  playlist: initial,
  first,
  liked,
}: {
  playlist: PlaylistSummary;
  /** Its first songs, sent with the page. */
  first: Page<TrackDto>;
  liked?: boolean;
}) {
  const router = useRouter();
  const player = usePlayerControls();
  const [playlist, setPlaylist] = useState<PlaylistSummary>(initial);
  const [menu, setMenu] = useState(false);
  const ref = playlistRef(playlist, liked);
  const path = liked ? apiPaths.musicLiked : apiPaths.playlistTracks(playlist.id);
  const list = usePaged<TrackDto>(path, trackId, ROW_PAGE, { [path]: first });
  // A change shows at once in this copy of what's loaded; the server's list replaces it when it comes back.
  const [local, setLocal] = useState<{ of: TrackDto[]; tracks: TrackDto[] } | null>(null);
  const tracks = local && local.of === list.items ? local.tracks : list.items;
  // Playing and adding to the queue cover every song, not just the ones scrolled to, so the rest load first.
  const source = async (): Promise<MusicSource> => ({ kind: ref.kind, refId: ref.refId, title: playlist.name, tracks: await list.loadAll() });
  const from = usePlayerSelect((s) => s.isPlayingFrom(ref.kind, ref.refId));
  const nowId = usePlayerSelect((s) => (s.item?.type === "track" ? s.item.id : null));
  const nowHere = nowId !== null && tracks.some((t) => t.id === nowId);
  // Only while this playlist's song is loaded, so other music playing doesn't re-render the list.
  const playing = usePlayerSelect((s) => (from || nowHere) && s.playing);
  const play = (index: number) => source().then((s) => player.playMusic(s, index));
  // Starting the playlist opens the full player; pausing and resuming leave it as it is.
  const onPlay = () => {
    if (from) return player.toggle();
    void play(-1).then(() => player.openPlayer());
  };
  const onMore = liked && !playlist.trackCount ? undefined : () => setMenu(true);

  const actions = usePlaylistMenu(playlist, {
    liked,
    loadTracks: list.loadAll,
    onRenamed: setPlaylist,
    onDeleted: () => {
      // Replaced, not pushed: Back mustn't return to the deleted playlist.
      router.replace("/music?tab=playlists");
      router.refresh();
    },
  });

  /** Shows `next` at once, sends the change, then takes the server's list; a failure puts the list back. */
  const change = (next: TrackDto[], send: () => Promise<PlaylistSummary>) => {
    setLocal({ of: list.items, tracks: next });
    send().then(
      (summary) => {
        setPlaylist(summary);
        list.reload();
      },
      (err: unknown) => {
        setLocal(null);
        toast.error(errorText(err, "Couldn't save the playlist."));
      },
    );
  };
  const post = (url: string, body: unknown, method = "POST") => api<PlaylistSummary>(url, { method, body });

  const sortable = useSortable((fromIndex, to) => {
    const next = reorder(tracks, fromIndex, to);
    // Only the song that moved is sent, with the one it now follows.
    change(next, () => post(apiPaths.playlistMove(playlist.id), { trackId: next[to]!.id, afterId: next[to - 1]?.id ?? null }));
  });

  const remove = (track: TrackDto) => {
    const at = tracks.indexOf(track);
    const before = tracks[at - 1]?.id ?? null;
    change(
      tracks.filter((t) => t !== track),
      () => post(path, { trackIds: [track.id] }, "DELETE"),
    );
    toast("Removed from the playlist", {
      action: {
        label: "Undo",
        // Back where it was: added to the end, then moved to follow the song it followed.
        onClick: () =>
          change(tracks, async () => {
            await post(apiPaths.playlistAppend(playlist.id), { trackIds: [track.id] });
            return post(apiPaths.playlistMove(playlist.id), { trackId: track.id, afterId: before });
          }),
      },
    });
  };

  const firstCover = playlist.covers[0];
  const heroArt = firstCover ? albumCover(firstCover.albumId, firstCover.coverHash, 600) : null;

  return (
    <>
      {/* Laid out like a book's page; the first album's cover colours the backdrop. */}
      <div
        className="hero"
        style={
          {
            "--tint": FALLBACK_TINT.page,
            "--art": heroArt ? `url("${heroArt}")` : "none",
          } as React.CSSProperties
        }
      >
        <HeroBar fallback="/music" onMore={onMore} moreInRow={!!playlist.trackCount} mini={{ title: playlist.name, art: heroArt }} />
        <div className="book-hero">
          <PlaylistCover playlist={playlist} large />
          <div className="book-hero-text">
            <div className="book-narrator">Playlist</div>
            <h1 className="book-title">{playlist.name}</h1>
            <div className="book-meta">
              <span>{plural(playlist.trackCount, "song")}</span>
              {playlist.durationSec ? <span>{duration(playlist.durationSec)}</span> : null}
            </div>
            {playlist.trackCount ? (
              <HeroActions
                play={<RoundPlay playing={from && playing} label={from ? (playing ? "Pause" : "Resume") : `Play ${playlist.name}`} onClick={onPlay} />}
                start={<ShuffleButton source={{ kind: ref.kind, refId: ref.refId }} load={source} size={24} />}
                end={
                  liked ? null : (
                    <IconButton href={`/music/playlist/${playlist.id}/add`} label="Add songs">
                      <PlusIcon size={24} />
                    </IconButton>
                  )
                }
                onMore={onMore}
              />
            ) : null}
          </div>
        </div>
      </div>

      {playlist.trackCount ? (
        <>
          <section className="section">
            <div ref={sortable.listRef} className={`list ${sortable.sorting ? "sorting" : ""}`}>
              {tracks.map((t, i) => (
                <SongRow
                  key={t.id}
                  track={t}
                  onPlay={() => void play(i)}
                  sortable={liked ? undefined : { list: sortable, index: i }}
                  menuExtra={liked ? undefined : (close) => (
                    <SheetItem
                      danger
                      onClick={() => {
                        close();
                        remove(t);
                      }}
                    >
                      Remove from this playlist
                    </SheetItem>
                  )}
                />
              ))}
            </div>
            <More more={list.more} failed={list.failed} loadMore={list.loadMore} loaded={tracks.length}>
              <RowsSkeleton />
            </More>
          </section>
        </>
      ) : liked ? (
        <EmptyState title="No likes yet" style={{ marginTop: 24 }}>
          Like a song from its + to find it here.
        </EmptyState>
      ) : (
        <EmptyState title="No songs yet" style={{ marginTop: 24 }}>
          <div className="muted small">Find songs and add them with one tap.</div>
          <Link href={`/music/playlist/${playlist.id}/add`} className="btn btn-primary btn-big" style={{ marginTop: 12 }}>
            <PlusIcon size={20} />
            <span>Add songs</span>
          </Link>
        </EmptyState>
      )}

      <MenuSheet open={menu} onClose={() => setMenu(false)} title={playlist.name} items={actions.items} />
      {actions.sheets}
    </>
  );
}
