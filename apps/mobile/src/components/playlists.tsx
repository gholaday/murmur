import { memo, useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { Image, type ImageStyle } from "expo-image";
import {
  albumCover,
  apiPaths,
  duration,
  LIKED_SONGS,
  type LikedMusicDto,
  plural,
  type PlaylistDetail,
  playlistCoverTiles,
  type PlaylistSummary,
} from "@murmur/shared/client";
import { absolute, api, authHeaders } from "@/lib/api";
import { selectHaptic, withLongPressHaptic } from "@/lib/haptics";
import { addToPlaylist, createPlaylist, deletePlaylist, fetchPlaylists, keys, takeFromPlaylist, updatePlaylist } from "@/lib/data";
import { downloadPlaylist, removeDownload, usePlaylistDownload } from "@/lib/downloads";
import { queryClient } from "@/lib/query";
import { addToUpNext, isPlayingFrom, isWaiting, type MusicSource, removeWaiting, usePlayerSelect } from "@/player/engine";
import { useTheme } from "@/theme";
import { Cover, useRetryOnFail } from "./cover";
import { HeroDownload } from "./hero";
import { CheckIcon, HeartIcon, PlusIcon, QueueAddIcon } from "./icons";
import { Mixer, useNowPlaying } from "./mixer";
import { addSongsToUpNext } from "./music";
import { Tile } from "./player-controls";
import { ConfirmSheet, RemoveDownloadSheet, Sheet, SHEET_ROW, SheetItem, useCardMenu, useMenuIdle } from "./sheet";
import { toast } from "./toast";
import { Button, Caption, Field, IconButton, Input, Text } from "./ui";

// Each person's own playlists: the Music tab's Playlists, a playlist's page, and adding songs.

/** Liked songs, which sits first on Playlists with the same card but has its own page and plays from LIKED_SONGS. */
const isLikedSongs = (p: PlaylistSummary) => p.id === LIKED_SONGS.refId;

export const openPlaylist = (id: string) => router.push(id === LIKED_SONGS.refId ? "/liked-songs" : `/playlist/${id}`);

/** Where a playlist plays from: Liked songs has its own source. */
export const playlistSource = (p: PlaylistDetail): MusicSource =>
  isLikedSongs(p) ? { ...LIKED_SONGS, tracks: p.tracks } : { kind: "playlist", refId: p.id, title: p.name, tracks: p.tracks };

/**
 * A playlist's download icon (Liked songs' too), as on an album: download, progress (tap to
 * cancel), or downloaded (tap to remove). Songs added since it was downloaded make it Download
 * again, for just those.
 */
export function PlaylistDownloadButton({ playlist }: { playlist: PlaylistDetail }) {
  const { download: d, missing } = usePlaylistDownload(playlist);
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <HeroDownload
        download={d}
        done={d?.status === "done" && !missing}
        label={isLikedSongs(playlist) ? "Download Liked songs" : "Download playlist"}
        onDownload={() => downloadPlaylist(playlist)}
        onCancel={() => removeDownload("playlist", playlist.id)}
        onRemove={() => setConfirm(true)}
      />
      <RemoveDownloadSheet open={confirm} title={playlist.name} onConfirm={() => removeDownload("playlist", playlist.id)} onClose={() => setConfirm(false)} />
    </>
  );
}

/** Every liked song, newest like first, as the Liked songs page has them. */
const fetchLikedSongs = async () =>
  (await queryClient.fetchQuery({ queryKey: keys.musicLiked, queryFn: () => api<LikedMusicDto>(apiPaths.musicLiked) })).tracks;

const errorText = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

/**
 * The playlist's albums tiled into one square, each shown once (see playlistCoverTiles); one
 * album is its own cover, and none is the name on a tile.
 */
export function PlaylistCover({
  playlist,
  size,
  radius = 10,
  children,
}: {
  playlist: PlaylistSummary;
  size?: number;
  radius?: number;
  /** Drawn over the cover, like the mixer. */
  children?: React.ReactNode;
}) {
  const { covers, name } = playlist;
  if (covers.length < 2) {
    const first = covers[0];
    return (
      <View>
        <Cover path={first ? albumCover(first.albumId, first.coverHash, 600) : null} title={name} size={size} radius={radius} />
        {children}
      </View>
    );
  }
  return (
    <View style={{ width: size ?? "100%", aspectRatio: 1, borderRadius: radius, overflow: "hidden" }}>
      {playlistCoverTiles(covers).map(({ cover, x, y, w, h }) => {
        // A full-height half needs the larger image to stay sharp.
        const path = albumCover(cover.albumId, cover.coverHash, h === 1 ? 600 : undefined)!;
        return (
          <MosaicTile
            key={cover.albumId}
            path={path}
            style={{ position: "absolute", left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` }}
          />
        );
      })}
      {children}
    </View>
  );
}

/** One album in a playlist's cover; one that failed to load tries again, as covers do. */
function MosaicTile({ path, style }: { path: string; style: ImageStyle }) {
  const attempt = useRetryOnFail(path);
  return (
    <Image
      key={attempt.count}
      onError={attempt.failed}
      source={{ uri: absolute(path), headers: authHeaders(), cacheKey: path }}
      cachePolicy="memory-disk"
      contentFit="cover"
      style={style}
    />
  );
}

/** A playlist in the grid: its cover, name, and how many songs. A long press opens its menu (none on an empty Liked songs). */
export const PlaylistCard = memo(function PlaylistCard({ playlist, width }: { playlist: PlaylistSummary; width: number }) {
  const t = useTheme();
  const liked = isLikedSongs(playlist);
  const now = useNowPlaying((s) => (liked ? isPlayingFrom(s, LIKED_SONGS.kind, LIKED_SONGS.refId) : isPlayingFrom(s, "playlist", playlist.id)));
  const menu = useCardMenu();
  const hasMenu = !liked || playlist.trackCount > 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${playlist.name}, ${plural(playlist.trackCount, "song")}`}
      accessibilityActions={hasMenu ? [{ name: "longpress", label: "Options" }] : undefined}
      onAccessibilityAction={hasMenu ? menu.show : undefined}
      onPress={() => openPlaylist(playlist.id)}
      onLongPress={hasMenu ? withLongPressHaptic(menu.show) : undefined}
      style={({ pressed }) => ({ width, gap: 8, opacity: pressed ? 0.75 : 1 })}
    >
      {menu.shown ? <PlaylistActions playlist={playlist} open={menu.open} onClose={menu.close} onIdle={menu.idle} /> : null}
      <PlaylistCover playlist={playlist}>{now ? <Mixer playing={now === "playing"} /> : null}</PlaylistCover>
      <View style={{ gap: 2 }}>
        <Text variant="bodyStrong" numberOfLines={1} style={{ fontSize: 14, color: now ? t.accent : t.text }}>
          {playlist.name}
        </Text>
        <Text variant="small" numberOfLines={1}>
          {plural(playlist.trackCount, "song")}
        </Text>
      </View>
    </Pressable>
  );
});

/** New playlist, first in the Playlists grid: a cover-sized tile in the cover placeholder's colour, with an accent plus. */
export function NewPlaylistTile({ width, onPress }: { width: number; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="New playlist" onPress={onPress} style={({ pressed }) => ({ width, gap: 8, opacity: pressed ? 0.75 : 1 })}>
      <View
        style={{
          width,
          aspectRatio: 1,
          borderRadius: 10,
          backgroundColor: t.surface2,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <PlusIcon size={32} color={t.accent} />
      </View>
      <Text variant="bodyStrong" numberOfLines={1} style={{ fontSize: 14 }}>
        New playlist
      </Text>
    </Pressable>
  );
}

/**
 * A playlist's menu, the same from its card's long press and its page's ⋯ (like the web's): Add to
 * queue, Rename… and Delete playlist, which asks first. `onDeleted` runs once it's gone (the page leaves).
 * Liked songs has Add to queue only.
 */
export function PlaylistActions({
  playlist,
  open,
  onClose,
  onIdle,
  onDeleted,
}: {
  playlist: PlaylistSummary;
  open: boolean;
  onClose: () => void;
  onIdle?: () => void;
  onDeleted?: () => void;
}) {
  const [step, setStep] = useState<"rename" | "delete" | null>(null);
  useMenuIdle(open || step !== null, onIdle);
  const then = (fn: () => void) => () => {
    onClose();
    fn();
  };
  const liked = isLikedSongs(playlist);
  const addToQueue = async () => {
    try {
      const tracks = liked
        ? await fetchLikedSongs()
        : (await queryClient.fetchQuery({ queryKey: keys.playlist(playlist.id), queryFn: () => api<PlaylistDetail>(apiPaths.playlist(playlist.id)) })).tracks;
      await addSongsToUpNext(tracks);
    } catch (err) {
      toast.error(errorText(err, "Couldn't do that."));
    }
  };
  return (
    <>
      <Sheet open={open} onClose={onClose} title={playlist.name}>
        {playlist.trackCount ? <SheetItem label="Add to queue" onPress={then(() => void addToQueue())} /> : null}
        {liked ? null : (
          <>
            <SheetItem label="Rename…" onPress={then(() => setStep("rename"))} />
            <SheetItem label="Delete playlist" danger onPress={then(() => setStep("delete"))} />
          </>
        )}
      </Sheet>
      <NamePlaylistSheet
        open={step === "rename"}
        onClose={() => setStep(null)}
        title="Rename playlist"
        initial={playlist.name}
        action="Save"
        onSubmit={async (name) => {
          await updatePlaylist(playlist.id, { name });
          toast.show("Renamed");
        }}
      />
      <ConfirmSheet
        open={step === "delete"}
        title={`Delete ${playlist.name}?`}
        message="Its songs stay in your library."
        confirmLabel="Delete"
        danger
        onConfirm={() => {
          setStep(null);
          deletePlaylist(playlist.id).then(
            () => {
              toast.show(`Deleted ${playlist.name}`);
              onDeleted?.();
            },
            (err: unknown) => toast.error(errorText(err, "Couldn't delete the playlist.")),
          );
        }}
        onClose={() => setStep(null)}
      />
    </>
  );
}

/** "13 songs" and "52m", for the pills on a playlist's page. */
export const playlistFacts = (p: PlaylistSummary): string[] =>
  p.durationSec ? [plural(p.trackCount, "song"), duration(p.durationSec)] : [plural(p.trackCount, "song")];

/** A name field and a button, for a new playlist or a rename. */
function NameForm({ initial = "", action, busyLabel, onSubmit }: { initial?: string; action: string; busyLabel: string; onSubmit: (name: string) => Promise<void> }) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const ok = name.trim().length > 0 && name.trim() !== initial.trim();
  const submit = async () => {
    if (!ok || busy) return;
    setBusy(true);
    try {
      await onSubmit(name.trim());
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 14, paddingHorizontal: 4, paddingBottom: 4 }}>
      <Field
        value={name}
        onChangeText={setName}
        placeholder="Playlist name"
        autoFocus
        maxLength={200}
        returnKeyType="done"
        onSubmitEditing={() => void submit()}
      />
      <Button label={busy ? busyLabel : action} busy={busy} disabled={!ok} onPress={() => void submit()} />
    </View>
  );
}

/** Asks for a name: "New playlist" on the Music tab, "Rename" on a playlist's page. */
export function NamePlaylistSheet({
  open,
  onClose,
  title,
  initial,
  action,
  busyLabel = "Saving…",
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  initial?: string;
  action: string;
  /** The button while it saves: "Making…" for a new one. */
  busyLabel?: string;
  /** Throws to keep the sheet open; it shows the error itself. */
  onSubmit: (name: string) => Promise<void>;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {open ? (
        <NameForm
          initial={initial}
          action={action}
          busyLabel={busyLabel}
          onSubmit={async (name) => {
            try {
              await onSubmit(name);
              onClose();
            } catch (err) {
              toast.error(errorText(err, "Couldn't save that."));
            }
          }}
        />
      ) : null}
    </Sheet>
  );
}

/**
 * The + on a song or an album: Like and Add to queue as two tiles, then your playlists to add it to,
 * or a new one. For one song, a playlist already holding it shows a check, and a tap takes it out.
 * The tiles stay open to show what changed; a playlist pick closes the sheet.
 */
export function AddSheet({
  open,
  onClose,
  title,
  songId,
  trackIds,
  liked,
  onLike,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** One song: its place in the queue and the playlists holding it show. */
  songId?: string;
  /** An album's songs, undefined while they load. */
  trackIds?: string[];
  /** Undefined on a server from before likes: no Like. */
  liked: boolean | undefined;
  onLike: (on: boolean) => void;
}) {
  const t = useTheme();
  const ids = songId ? [songId] : trackIds;
  const ref = songId ? { itemType: "track" as const, itemId: songId } : null;
  const queued = usePlayerSelect((s) => (ref ? isWaiting(s.upNext, ref) : false));
  const [naming, setNaming] = useState(false);
  const [busy, setBusy] = useState(false);
  // Fetched each time it opens, and the sheet rises only once they're in, so its height never jumps.
  const [lists, setLists] = useState<PlaylistSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Each time it opens, it starts at the New playlist row rather than the name field.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setNaming(false);
      setLists(null);
      setLoadError(null);
    }
  }
  useEffect(() => {
    if (!open) return;
    let live = true;
    fetchPlaylists(songId).then(
      (l) => live && setLists(l),
      (err: unknown) => live && setLoadError(errorText(err, "Couldn't load your playlists.")),
    );
    return () => {
      live = false;
    };
  }, [open, songId]);
  const ready = lists !== null || loadError !== null;

  const done = (p: PlaylistDetail, verb: string) => {
    onClose();
    toast.show(`${verb} ${p.name}`, { action: { label: "Open", onPress: () => openPlaylist(p.id) } });
  };
  const failed = (fallback: string) => (err: unknown) => toast.error(errorText(err, fallback));
  const pick = async (p: PlaylistSummary) => {
    if (!ids) return;
    setBusy(true);
    try {
      if (p.hasTrack && songId) {
        const undo = await takeFromPlaylist(p.id, songId);
        onClose();
        toast.show(`Removed from ${p.name}`, { action: { label: "Undo", onPress: () => void undo().catch(failed("Couldn't put it back.")) }, duration: 5000 });
      } else {
        done(await addToPlaylist(p.id, ids), "Added to");
      }
    } catch (err) {
      failed("Couldn't do that.")(err);
    } finally {
      setBusy(false);
    }
  };
  const queue = () => {
    if (!ids) return;
    selectHaptic();
    if (ref && queued) return removeWaiting(ref);
    const adding = addToUpNext(
      ids.map((id) => ({ itemType: "track" as const, itemId: id })),
      "last",
    );
    // A song shows Queued in place; an album's songs just go in, so say so and close.
    if (ref) return void adding.catch(failed("Couldn't add that."));
    onClose();
    adding.then(() => toast.show("Added to queue"), failed("Couldn't add that."));
  };

  return (
    <Sheet open={open && ready} onClose={onClose} title={title}>
      {/* Equal halves, so a label that changes (Queued) moves nothing. */}
      <View style={{ flexDirection: "row", paddingBottom: 8 }}>
        {liked === undefined ? null : (
          <View style={{ flex: 1, alignItems: "center" }}>
            <Tile
              label={liked ? "Liked" : "Like"}
              active={liked}
              onPress={() => {
                selectHaptic();
                onLike(!liked);
              }}
            >
              <HeartIcon size={22} filled={liked} color={liked ? t.accent : t.text} />
            </Tile>
          </View>
        )}
        <View style={{ flex: 1, alignItems: "center" }}>
          <Tile label={queued ? "Queued" : "Add to queue"} active={queued} disabled={!ids} onPress={queue}>
            <QueueAddIcon size={22} queued={queued} color={queued ? t.accent : t.text} />
          </Tile>
        </View>
      </View>
      <Caption style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 }}>Add to playlist</Caption>
      {naming ? (
        <NewPlaylistRow
          onMake={async (name) => {
            try {
              done(await createPlaylist(name, ids ?? []), "Made");
            } catch (err) {
              failed("Couldn't make that playlist.")(err);
            }
          }}
        />
      ) : (
        <SheetItem label="New playlist" accent disabled={!ids} onPress={() => setNaming(true)} />
      )}
      {lists ? (
        lists.map((p) => (
          <SheetItem
            key={p.id}
            label={p.name}
            // A check where the song is already; an older server doesn't say, and every one shows its count.
            active={p.hasTrack || undefined}
            value={p.hasTrack ? undefined : plural(p.trackCount, "song")}
            disabled={busy || !ids}
            onPress={() => void pick(p)}
          />
        ))
      ) : (
        <Text variant="small" style={{ color: t.danger, padding: 12 }}>
          {loadError}
        </Text>
      )}
    </Sheet>
  );
}

/**
 * New playlist, typed in place of its row: a name field and a check that makes it. The check stays
 * muted until there's a name; the playlists below stay in view.
 */
function NewPlaylistRow({ onMake }: { onMake: (name: string) => Promise<void> }) {
  const t = useTheme();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const ok = name.trim().length > 0 && !busy;
  const make = async () => {
    if (!ok) return;
    setBusy(true);
    try {
      await onMake(name.trim());
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: SHEET_ROW, paddingLeft: 12, paddingRight: 4 }}>
      <Input
        value={name}
        onChangeText={setName}
        placeholder="Playlist name"
        accessibilityLabel="Playlist name"
        autoFocus
        maxLength={200}
        returnKeyType="done"
        onSubmitEditing={() => void make()}
        style={{ flex: 1, minHeight: 40, height: 40, borderRadius: 12, paddingVertical: 0 }}
      />
      <IconButton label="Make playlist" disabled={!ok} onPress={() => void make()}>
        <CheckIcon size={22} color={ok ? t.accent : t.faint} />
      </IconButton>
    </View>
  );
}
