import { LIKED_SONGS, type Page, type PlaylistDetail, playlistCovers, type PlaylistSummary, type TrackDto } from "@murmur/shared";
import type { AppContext } from "../context";
import { HttpError } from "../http";
import { newId } from "../ids";
import { likedSongTotals, tracksByIds } from "./queries";

// Playlists belong to one person: nobody else sees them, and every call checks the owner.
// Songs keep their order in `position`; replacing the order rewrites them all, which is fine
// at playlist sizes and keeps reorder and remove to one call.

interface PlaylistRow {
  id: string;
  name: string;
  updated_at: number;
}

/** The playlist's song ids in order, skipping songs whose file has gone missing. */
function songIds(ctx: AppContext, playlistId: string): string[] {
  return (
    ctx.sqlite
      .prepare(
        `SELECT pt.track_id AS id FROM playlist_tracks pt JOIN tracks t ON t.id = pt.track_id
         WHERE pt.playlist_id = ? AND t.missing_since IS NULL ORDER BY pt.position`,
      )
      .all(playlistId) as Array<{ id: string }>
  ).map((r) => r.id);
}

function owned(ctx: AppContext, userId: number, id: string): PlaylistRow {
  const row = ctx.sqlite.prepare("SELECT id, name, updated_at FROM playlists WHERE id = ? AND user_id = ?").get(id, userId) as
    | PlaylistRow
    | undefined;
  if (!row) throw new HttpError(404, "Playlist not found.");
  return row;
}

/** The count, length and first album covers, from songs in order (whole songs or just these columns). */
function summarize(row: PlaylistRow, tracks: Array<{ albumId: string; coverHash: string | null; durationSec: number }>): PlaylistSummary {
  return {
    id: row.id,
    name: row.name,
    trackCount: tracks.length,
    durationSec: tracks.reduce((sum, t) => sum + t.durationSec, 0),
    covers: playlistCovers(tracks),
    updatedAt: row.updated_at,
  };
}

function detail(ctx: AppContext, userId: number, row: PlaylistRow): PlaylistDetail {
  const tracks = tracksByIds(ctx, userId, songIds(ctx, row.id));
  return { ...summarize(row, tracks), tracks };
}

/** Your playlists, the most recently changed first. With `trackId`, each says whether that song is in it. */
export function listPlaylists(ctx: AppContext, userId: number, trackId?: string): PlaylistSummary[] {
  const rows = ctx.sqlite.prepare("SELECT id, name, updated_at FROM playlists WHERE user_id = ? ORDER BY updated_at DESC").all(userId) as PlaylistRow[];
  const holding = trackId
    ? new Set(
        (ctx.sqlite.prepare("SELECT playlist_id AS id FROM playlist_tracks WHERE track_id = ?").all(trackId) as Array<{ id: string }>).map((r) => r.id),
      )
    : null;
  // The count and length are added up by the database, and only the first songs are read for the covers.
  return rows.map((r) => (holding ? { ...leanSummary(ctx, r), hasTrack: holding.has(r.id) } : leanSummary(ctx, r)));
}

export function getPlaylist(ctx: AppContext, userId: number, id: string): PlaylistDetail {
  return detail(ctx, userId, owned(ctx, userId, id));
}

// ---------- A long playlist, a page at a time ----------
// These read and change a playlist without loading or sending every song, so one with tens of
// thousands stays quick. They answer with its summary, not its songs.

/** The playlist's name, count, length and covers, without its songs. */
export function getPlaylistSummary(ctx: AppContext, userId: number, id: string): PlaylistSummary {
  return leanSummary(ctx, owned(ctx, userId, id));
}

function leanSummary(ctx: AppContext, row: PlaylistRow): PlaylistSummary {
  const { id } = row;
  const first = ctx.sqlite
    .prepare(
      `SELECT t.album_id AS albumId, COALESCE(o.cover_hash, al.cover_hash) AS coverHash, 0 AS durationSec
       FROM playlist_tracks pt JOIN tracks t ON t.id = pt.track_id JOIN albums al ON al.id = t.album_id
       LEFT JOIN album_overrides o ON o.album_id = al.id
       WHERE pt.playlist_id = ? AND t.missing_since IS NULL ORDER BY pt.position LIMIT 200`,
    )
    .all(id) as Array<{ albumId: string; coverHash: string | null; durationSec: number }>;
  const totals = ctx.sqlite
    .prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(t.duration_sec), 0) AS sec FROM playlist_tracks pt JOIN tracks t ON t.id = pt.track_id
       WHERE pt.playlist_id = ? AND t.missing_since IS NULL`,
    )
    .get(id) as { n: number; sec: number };
  // The covers come from its first songs; the count and length from all of them.
  return { ...summarize(row, first), trackCount: totals.n, durationSec: totals.sec };
}

/** Liked songs as a playlist: newest like first, so its covers are the albums liked last. */
export function likedSongsSummary(ctx: AppContext, userId: number, hidden: { albums: Set<string>; artists: Set<string> }): PlaylistSummary {
  const t = likedSongTotals(ctx, userId, hidden);
  const row = { id: LIKED_SONGS.refId, name: LIKED_SONGS.title, updated_at: t.likedAt };
  return { ...summarize(row, t.first), trackCount: t.count, durationSec: t.durationSec };
}

/** One page of the playlist's songs in order. The cursor is the last position sent. */
export function pagePlaylistTracks(ctx: AppContext, userId: number, id: string, cursor: string, limit: number): Page<TrackDto> {
  owned(ctx, userId, id);
  const after = cursor && Number.isInteger(Number(cursor)) ? Number(cursor) : -1;
  const rows = ctx.sqlite
    .prepare(
      `SELECT pt.track_id AS id, pt.position FROM playlist_tracks pt JOIN tracks t ON t.id = pt.track_id
       WHERE pt.playlist_id = ? AND t.missing_since IS NULL AND pt.position > ? ORDER BY pt.position LIMIT ?`,
    )
    .all(id, after, limit) as Array<{ id: string; position: number }>;
  const total = (
    ctx.sqlite
      .prepare("SELECT COUNT(*) AS n FROM playlist_tracks pt JOIN tracks t ON t.id = pt.track_id WHERE pt.playlist_id = ? AND t.missing_since IS NULL")
      .get(id) as { n: number }
  ).n;
  const last = rows[rows.length - 1];
  return { items: tracksByIds(ctx, userId, rows.map((r) => r.id)), next: last && rows.length === limit ? String(last.position) : null, total };
}

/** Every song id in the playlist, in order: enough to mark which songs are already in it. */
export function playlistTrackIds(ctx: AppContext, userId: number, id: string): string[] {
  owned(ctx, userId, id);
  return songIds(ctx, id);
}

/** Every row's id in order, missing songs too, so positions stay whole numbers with no gaps. */
const allIds = (ctx: AppContext, id: string) =>
  (ctx.sqlite.prepare("SELECT track_id FROM playlist_tracks WHERE playlist_id = ? ORDER BY position").all(id) as Array<{ track_id: string }>).map((r) => r.track_id);

/** Writes the order back, touching only the rows whose place changed. */
function reposition(ctx: AppContext, id: string, before: string[], after: string[]) {
  const place = ctx.sqlite.prepare("UPDATE playlist_tracks SET position = ? WHERE playlist_id = ? AND track_id = ?");
  after.forEach((trackId, i) => {
    if (before[i] !== trackId) place.run(i, id, trackId);
  });
  ctx.sqlite.prepare("UPDATE playlists SET updated_at = ? WHERE id = ?").run(Date.now(), id);
}

/** Moves one song to just after another, or to the top when `afterId` is null. */
export function movePlaylistTrack(ctx: AppContext, userId: number, id: string, trackId: string, afterId: string | null): PlaylistSummary {
  owned(ctx, userId, id);
  ctx.sqlite.transaction(() => {
    const before = allIds(ctx, id);
    if (!before.includes(trackId) || trackId === afterId) return;
    const rest = before.filter((t) => t !== trackId);
    const at = afterId === null ? 0 : rest.indexOf(afterId) + 1;
    // A song to go after that isn't there (removed meanwhile) leaves the order alone.
    if (afterId !== null && at === 0) return;
    rest.splice(at, 0, trackId);
    reposition(ctx, id, before, rest);
  })();
  return getPlaylistSummary(ctx, userId, id);
}

/** Takes songs out of the playlist. */
export function removeFromPlaylist(ctx: AppContext, userId: number, id: string, trackIds: string[]): PlaylistSummary {
  owned(ctx, userId, id);
  ctx.sqlite.transaction(() => {
    const gone = new Set(trackIds);
    const before = allIds(ctx, id);
    ctx.sqlite.prepare("DELETE FROM playlist_tracks WHERE playlist_id = ? AND track_id IN (SELECT value FROM json_each(?))").run(id, JSON.stringify(trackIds));
    reposition(ctx, id, before, before.filter((t) => !gone.has(t)));
  })();
  return getPlaylistSummary(ctx, userId, id);
}

/** Adds songs to the end without reading the playlist back; ones already in it stay where they are. */
export function appendToPlaylist(ctx: AppContext, userId: number, id: string, trackIds: string[]): PlaylistSummary {
  owned(ctx, userId, id);
  const now = Date.now();
  ctx.sqlite.transaction(() => {
    const known = ctx.sqlite.prepare("SELECT 1 FROM tracks WHERE id = ?");
    const add = ctx.sqlite.prepare(
      "INSERT OR IGNORE INTO playlist_tracks (playlist_id, track_id, position, added_at) VALUES (?, ?, (SELECT COALESCE(MAX(position), -1) + 1 FROM playlist_tracks WHERE playlist_id = ?), ?)",
    );
    for (const trackId of trackIds) if (known.get(trackId)) add.run(id, trackId, id, now);
    ctx.sqlite.prepare("UPDATE playlists SET updated_at = ? WHERE id = ?").run(now, id);
  })();
  return getPlaylistSummary(ctx, userId, id);
}

/** Puts exactly these songs in the playlist, in this order; unknown ids and repeats are dropped. */
function writeSongs(ctx: AppContext, playlistId: string, trackIds: string[], now: number) {
  const known = new Set(
    (ctx.sqlite.prepare("SELECT id FROM tracks WHERE id IN (SELECT value FROM json_each(?))").all(JSON.stringify(trackIds)) as Array<{ id: string }>).map(
      (r) => r.id,
    ),
  );
  const ids = [...new Set(trackIds)].filter((id) => known.has(id));
  const added = new Map(
    (ctx.sqlite.prepare("SELECT track_id, added_at FROM playlist_tracks WHERE playlist_id = ?").all(playlistId) as Array<{ track_id: string; added_at: number }>).map(
      (r) => [r.track_id, r.added_at],
    ),
  );
  const ins = ctx.sqlite.prepare("INSERT INTO playlist_tracks (playlist_id, track_id, position, added_at) VALUES (?, ?, ?, ?)");
  ctx.sqlite.prepare("DELETE FROM playlist_tracks WHERE playlist_id = ?").run(playlistId);
  ids.forEach((id, i) => ins.run(playlistId, id, i, added.get(id) ?? now));
}

export function createPlaylist(ctx: AppContext, userId: number, name: string, trackIds: string[]): PlaylistDetail {
  const id = newId();
  const now = Date.now();
  ctx.sqlite.transaction(() => {
    ctx.sqlite.prepare("INSERT INTO playlists (id, user_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").run(id, userId, name, now, now);
    writeSongs(ctx, id, trackIds, now);
  })();
  return getPlaylist(ctx, userId, id);
}

/** Renames, and/or replaces the songs with this list in this order. */
export function updatePlaylist(ctx: AppContext, userId: number, id: string, change: { name?: string; trackIds?: string[] }): PlaylistDetail {
  owned(ctx, userId, id);
  const now = Date.now();
  ctx.sqlite.transaction(() => {
    if (change.name !== undefined) ctx.sqlite.prepare("UPDATE playlists SET name = ? WHERE id = ?").run(change.name, id);
    if (change.trackIds) writeSongs(ctx, id, change.trackIds, now);
    ctx.sqlite.prepare("UPDATE playlists SET updated_at = ? WHERE id = ?").run(now, id);
  })();
  return getPlaylist(ctx, userId, id);
}

/** Adds songs to the end; songs already in it stay where they are. */
export function addToPlaylist(ctx: AppContext, userId: number, id: string, trackIds: string[]): PlaylistDetail {
  owned(ctx, userId, id);
  const current = (ctx.sqlite.prepare("SELECT track_id FROM playlist_tracks WHERE playlist_id = ? ORDER BY position").all(id) as Array<{ track_id: string }>).map(
    (r) => r.track_id,
  );
  return updatePlaylist(ctx, userId, id, { trackIds: [...current, ...trackIds] });
}

export function deletePlaylist(ctx: AppContext, userId: number, id: string) {
  owned(ctx, userId, id);
  ctx.sqlite.prepare("DELETE FROM playlists WHERE id = ?").run(id);
  // No foreign key there (ref_id also names albums), so Jump back in's row goes by hand.
  ctx.sqlite.prepare("DELETE FROM recent_sources WHERE kind = 'playlist' AND ref_id = ?").run(id);
}
