"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  type AlbumDetail,
  apiPaths,
  errorText,
  type PlaylistDetail,
  type PlaylistSummary,
  plural,
  type TrackDto,
} from "@murmur/shared/client";
import { api } from "../api";
import { isNarrow } from "../css-vars";
import { AddCircleIcon, CheckIcon, HeartIcon, PlusIcon, QueueAddIcon } from "../icons";
import { usePlayerControls, usePlayerSelect } from "../player/engine";
import { Sheet } from "../sheet";
import { toast } from "../toast";
import { useLike } from "./likes";

/** What the + is for: a song, or a whole album (its songs fetched when they're needed). */
type AddTarget =
  | { kind: "track"; track: { id: string; title: string; liked?: boolean } }
  | { kind: "album"; album: { id: string; title: string; liked?: boolean }; tracks?: TrackDto[] };

const POP_WIDTH = 300;

/**
 * The circled + on every song and album: Like and Add to queue, then your playlists, with a check
 * on the ones the song is already in. A popover under it with a mouse, a sheet on phones.
 */
export function AddButton({ target, size = 20, round }: { target: AddTarget; size?: number; round?: boolean }) {
  const [pos, setPos] = useState<React.CSSProperties | null>(null);
  const [sheet, setSheet] = useState(false);
  // Mounted the first time it's pressed, since a long list has one per song.
  const [used, setUsed] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const title = target.kind === "track" ? target.track.title : target.album.title;
  const { lists, ready } = usePlaylistChoices(!!pos, target);

  const open = () => {
    setUsed(true);
    if (pos) return setPos(null);
    const r = button.current?.getBoundingClientRect();
    if (isNarrow() || !r) return setSheet(true);
    // Right-aligned to the button, toward whichever side has more room, and no taller than that
    // room: the playlists shrink to fit and scroll (music.css).
    const left = Math.max(8, Math.min(r.right - POP_WIDTH, window.innerWidth - POP_WIDTH - 8));
    const above = r.top - 6 - 8;
    const below = window.innerHeight - r.bottom - 6 - 8;
    setPos(
      above > below
        ? { left, bottom: window.innerHeight - r.top + 6, maxHeight: above }
        : { left, top: r.bottom + 6, maxHeight: below },
    );
  };
  const close = () => {
    setPos(null);
    setSheet(false);
  };

  useEffect(() => {
    if (!pos) return;
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!button.current?.contains(t) && !pop.current?.contains(t)) setPos(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPos(null);
    };
    const shut = () => setPos(null);
    // It's fixed, so it would drift away from its button when what holds the button scrolls; other
    // lists scrolling (the panel following the playing chapter) leave it be.
    const scrolled = (e: Event) => {
      const t = e.target;
      if (t === document || (t instanceof Node && button.current && t.contains(button.current))) shut();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", esc);
    window.addEventListener("scroll", scrolled, true);
    window.addEventListener("resize", shut);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("scroll", scrolled, true);
      window.removeEventListener("resize", shut);
    };
  }, [pos]);

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`${round ? "btn-round" : "icon-btn dim"} add-btn`}
        aria-label={`Like, queue or add ${title} to a playlist`}
        data-tip="Like, queue or add to a playlist"
        aria-haspopup="dialog"
        aria-expanded={!!pos || sheet}
        onClick={open}
      >
        <AddCircleIcon size={size} />
      </button>
      {pos && ready && lists
        ? createPortal(
            <div ref={pop} className="add-pop" role="dialog" aria-label={title} style={{ ...pos, width: POP_WIDTH }}>
              <AddChoices target={target} lists={lists} onDone={close} />
            </div>,
            document.body,
          )
        : null}
      {used ? <AddSheet open={sheet} onClose={close} target={target} /> : null}
    </>
  );
}

/** The +'s choices in a sheet: phones, and an album card's "Add to playlist…", which has no + of its own. */
export function AddSheet({ open, onClose, target }: { open: boolean; onClose: () => void; target: AddTarget }) {
  const { lists, ready } = usePlaylistChoices(open, target);
  return (
    <Sheet open={open && ready} onClose={onClose} title={target.kind === "track" ? target.track.title : target.album.title}>
      {lists ? <AddChoices target={target} lists={lists} onDone={onClose} /> : null}
    </Sheet>
  );
}

/**
 * The playlists to add to, with checks on the ones a song is in, fetched each time the + opens so
 * they're current. `ready` comes once they're in: the popover or sheet opens at its full height
 * instead of growing or shrinking as they arrive mid-animation.
 */
function usePlaylistChoices(active: boolean, target: AddTarget) {
  const [lists, setLists] = useState<PlaylistSummary[] | null>(null);
  const [ready, setReady] = useState(false);
  const trackId = target.kind === "track" ? target.track.id : undefined;
  useEffect(() => {
    if (!active) {
      setReady(false);
      return;
    }
    let live = true;
    const done = (l: PlaylistSummary[]) => {
      if (!live) return;
      setLists(l);
      setReady(true);
    };
    api<PlaylistSummary[]>(trackId ? apiPaths.playlistsWith(trackId) : apiPaths.playlists).then(done, (err: unknown) => {
      if (live) toast.error(errorText(err));
      done([]);
    });
    return () => {
      live = false;
    };
  }, [active, trackId]);
  return { lists, ready };
}

function AddChoices({ target, lists, onDone }: { target: AddTarget; lists: PlaylistSummary[]; onDone: () => void }) {
  const router = useRouter();
  const player = usePlayerControls();
  const track = target.kind === "track" ? target.track : null;
  const like = useLike(
    target.kind === "track" ? { trackIds: [target.track.id] } : { albumIds: [target.album.id] },
    target.kind === "track" ? !!target.track.liked : !!target.album.liked,
  );
  const ref = track ? ({ itemType: "track", itemId: track.id } as const) : null;
  const queued = usePlayerSelect((s) => (ref ? s.isWaiting(ref) : false));
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const trackIds = async (): Promise<string[]> => {
    if (target.kind === "track") return [target.track.id];
    if (target.tracks) return target.tracks.map((t) => t.id);
    return (await api<AlbumDetail>(apiPaths.album(target.album.id))).tracks.map((t) => t.id);
  };

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      toast.error(errorText(err, "Couldn't do that."));
    } finally {
      setBusy(false);
    }
  };

  const toggleQueue = () =>
    run(async () => {
      // A song's tile shows Queued itself; an album's has no state, so it says so and closes.
      if (ref && queued) return player.removeWaiting(ref);
      await player.addToUpNext(
        (await trackIds()).map((id) => ({ itemType: "track", itemId: id })),
        "last",
      );
      if (ref) return;
      onDone();
      toast("Added to queue");
    });

  const append = async (p: { id: string }, ids: string[]) => api<PlaylistSummary>(apiPaths.playlistAppend(p.id), { method: "POST", body: { trackIds: ids } });
  const remove = async (p: { id: string }, ids: string[]) => api<PlaylistSummary>(apiPaths.playlistTracks(p.id), { method: "DELETE", body: { trackIds: ids } });
  const open = (p: { id: string }) => ({ label: "Open", onClick: () => router.push(`/music/playlist/${p.id}`) });

  const pick = (p: PlaylistSummary) =>
    run(async () => {
      const ids = await trackIds();
      onDone();
      if (p.hasTrack) {
        // Only a song is marked, so this is one song. Undo puts it back after the one it followed.
        const id = ids[0]!;
        const order = await api<string[]>(apiPaths.playlistTrackIds(p.id));
        const at = order.indexOf(id);
        const afterId = at > 0 ? order[at - 1]! : null;
        const last = at === order.length - 1;
        await remove(p, ids);
        router.refresh();
        const undo = async () => {
          await append(p, ids);
          if (!last) await api(apiPaths.playlistMove(p.id), { method: "POST", body: { trackId: id, afterId } });
          router.refresh();
        };
        toast(`Removed from ${p.name}`, {
          action: { label: "Undo", onClick: () => void undo().catch((err: unknown) => toast.error(errorText(err))) },
        });
      } else {
        await append(p, ids);
        router.refresh();
        toast(`Added to ${p.name}`, { action: open(p) });
      }
    });

  const create = () =>
    run(async () => {
      const made = await api<PlaylistDetail>(apiPaths.playlists, { method: "POST", body: { name: name.trim(), trackIds: await trackIds() } });
      onDone();
      router.refresh();
      toast(`Made ${made.name}`, { action: open(made) });
    });

  return (
    <div className="add-choices">
      <div className="add-tiles">
        <button type="button" className="tile" aria-pressed={like.liked} onClick={like.toggle}>
          <HeartIcon size={22} filled={like.liked} />
          <span>{like.liked ? "Liked" : "Like"}</span>
        </button>
        <button type="button" className="tile" aria-pressed={queued} disabled={busy} onClick={() => void toggleQueue()}>
          <QueueAddIcon size={22} queued={queued} />
          <span>{queued ? "Queued" : "Add to queue"}</span>
        </button>
      </div>
      <div className="eyebrow add-eyebrow">Add to playlist</div>
      {naming ? (
        // In place of the New playlist row: type a name, then the check makes it.
        <form
          className="add-name"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) void create();
          }}
        >
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Playlist name" aria-label="Playlist name" autoFocus />
          <button type="submit" className="icon-btn add-name-save" aria-label="Make playlist" disabled={busy || !name.trim()}>
            <CheckIcon size={20} />
          </button>
        </form>
      ) : (
        <button type="button" className="sheet-item add-new" onClick={() => setNaming(true)}>
          <PlusIcon size={18} />
          New playlist
        </button>
      )}
      <div className="add-lists">
        {lists.map((p) => (
          <button key={p.id} type="button" className="sheet-item" disabled={busy} aria-pressed={!!p.hasTrack} onClick={() => void pick(p)}>
            <span className="add-name-text">{p.name}</span>
            {p.hasTrack ? <span className="add-check"><CheckIcon size={18} /></span> : <span className="muted small">{plural(p.trackCount, "song")}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
