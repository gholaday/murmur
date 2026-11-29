import type { IncompleteAlbum } from "@murmur/shared";
import type { AppContext } from "../context";
import { albumsByIds, sortAlbumIdsByArtist } from "./queries";

export interface NumberedSong {
  disc: number | null;
  track: number | null;
  trackTotal: number | null;
  discTotal: number | null;
}

type Missing = Omit<IncompleteAlbum, "album">;

/** Numbers past this are a stray tag (a date, a catalog number), not a track or disc. */
const MAX_NUMBER = 999;

/**
 * What an album is missing, from its songs' numbers: gaps in each disc's track numbers, songs past
 * the last one up to the tagged total ("3/12"), and discs missing up to the tagged disc total.
 * On a multi-disc album whose total covers every disc ("x/22" on 12 + 10 songs, or numbering that
 * runs on from disc to disc), only gaps inside each disc count, plus songs past the last one.
 * Null when nothing is missing, or the numbers can't be trusted: a song without one, a number
 * past 999, or gaps bigger than the songs there with no total to back them ("101" numbering).
 */
export function missingFrom(songs: NumberedSong[]): Missing | null {
  if (!songs.length || songs.some((s) => s.track === null)) return null;
  const tooBig = (n: number | null) => n !== null && n > MAX_NUMBER;
  if (songs.some((s) => tooBig(s.track) || tooBig(s.disc) || tooBig(s.trackTotal) || tooBig(s.discTotal))) return null;
  const discs = new Map<number, { tracks: Set<number>; songs: number }>();
  const totals = new Map<number, number>();
  let discTotal = 0;
  for (const s of songs) {
    const d = s.disc ?? 1;
    if (!discs.has(d)) discs.set(d, { tracks: new Set(), songs: 0 });
    const disc = discs.get(d)!;
    disc.tracks.add(s.track!);
    disc.songs++;
    if (s.trackTotal) totals.set(d, Math.max(totals.get(d) ?? 0, s.trackTotal));
    discTotal = Math.max(discTotal, s.discTotal ?? 0);
  }
  const lastDisc = Math.max(discTotal, ...discs.keys());
  const missingDiscs = range(1, lastDisc).filter((d) => !discs.has(d));
  const multiDisc = lastDisc > 1;
  const maxTotal = Math.max(0, ...totals.values());
  // A total at least the songs on every disc together counts for the whole album, not one disc.
  const albumWide = discs.size > 1 && maxTotal >= songs.length;
  const order = [...discs.keys()].sort((a, b) => a - b);
  const missingSongs: Missing["missingSongs"] = [];
  let have = 0;
  let expected = 0;
  for (const d of order) {
    const { tracks, songs: count } = discs.get(d)!;
    const top = Math.max(...tracks);
    const total = albumWide ? undefined : totals.get(d);
    // Numbering that runs on from the last disc starts where this disc's songs start.
    const start = albumWide ? Math.min(...tracks) : 1;
    let end = total && total >= top ? total : top;
    // The last disc of run-on numbering ends at the album's total.
    if (albumWide && d === order.at(-1) && start > 1 && maxTotal > top) end = maxTotal;
    const gaps = range(start, end).filter((n) => !tracks.has(n));
    if (!total && !albumWide && gaps.length > tracks.size) return null;
    missingSongs.push(...gaps.map((track) => ({ disc: multiDisc ? d : null, track })));
    have += count;
    expected += count + gaps.length;
  }
  if (!missingSongs.length && !missingDiscs.length) return null;
  return { have, expected: missingDiscs.length ? null : expected, missingDiscs, missingSongs };
}

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

/**
 * Albums with songs missing, by artist then title, and how many there are in all. With `limit`,
 * only the first that many get their summaries. Numbers from an album's Match win over the tags.
 */
export async function incompleteAlbums(ctx: AppContext, userId: number, limit?: number): Promise<{ count: number; albums: IncompleteAlbum[] }> {
  const rows = ctx.sqlite
    .prepare(
      `SELECT t.album_id AS albumId, COALESCE(o.disc_no, t.disc_no) AS disc, COALESCE(o.track_no, t.track_no) AS track,
              t.track_total AS trackTotal, t.disc_total AS discTotal
       FROM tracks t LEFT JOIN track_overrides o ON o.track_id = t.id
       WHERE t.missing_since IS NULL`,
    )
    .all() as Array<NumberedSong & { albumId: string }>;
  const byAlbum = new Map<string, NumberedSong[]>();
  for (const r of rows) {
    if (!byAlbum.has(r.albumId)) byAlbum.set(r.albumId, []);
    byAlbum.get(r.albumId)!.push(r);
  }
  const missing = new Map<string, Missing>();
  for (const [id, songs] of byAlbum) {
    const m = missingFrom(songs);
    if (m) missing.set(id, m);
  }
  const ids = sortAlbumIdsByArtist(ctx, [...missing.keys()]);
  const shown = limit === undefined ? ids : ids.slice(0, limit);
  const byId = new Map((await albumsByIds(ctx, userId, shown)).map((a) => [a.id, a]));
  const albums = shown.flatMap((id) => {
    const album = byId.get(id);
    return album ? [{ album, ...missing.get(id)! }] : [];
  });
  return { count: ids.length, albums };
}
