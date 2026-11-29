import type { IncompleteAlbum } from "@murmur/shared";
import type { AppContext } from "../context";
import { albumsByIds } from "./queries";

export interface NumberedSong {
  disc: number | null;
  track: number | null;
  trackTotal: number | null;
  discTotal: number | null;
}

type Missing = Omit<IncompleteAlbum, "album">;

/**
 * What an album is missing, from its songs' numbers: gaps in each disc's track numbers, songs past
 * the last one up to the tagged total ("3/12"), and discs missing up to the tagged disc total.
 * Null when nothing is missing, or the numbers can't be trusted: a song without one, or gaps
 * bigger than the songs there with no total to back them ("101", "102" numbering).
 */
export function missingFrom(songs: NumberedSong[]): Missing | null {
  if (!songs.length || songs.some((s) => s.track === null)) return null;
  const discs = new Map<number, Set<number>>();
  const totals = new Map<number, number>();
  let discTotal = 0;
  for (const s of songs) {
    const d = s.disc ?? 1;
    if (!discs.has(d)) discs.set(d, new Set());
    discs.get(d)!.add(s.track!);
    if (s.trackTotal) totals.set(d, Math.max(totals.get(d) ?? 0, s.trackTotal));
    discTotal = Math.max(discTotal, s.discTotal ?? 0);
  }
  const lastDisc = Math.max(discTotal, ...discs.keys());
  const missingDiscs = range(lastDisc).filter((d) => !discs.has(d));
  const multiDisc = lastDisc > 1;
  const missingSongs: Missing["missingSongs"] = [];
  let have = 0;
  let expected = 0;
  for (const d of [...discs.keys()].sort((a, b) => a - b)) {
    const tracks = discs.get(d)!;
    const top = Math.max(...tracks);
    const total = totals.get(d);
    const end = total && total >= top ? total : top;
    const gaps = range(end).filter((n) => !tracks.has(n));
    if (!total && gaps.length > tracks.size) return null;
    missingSongs.push(...gaps.map((track) => ({ disc: multiDisc ? d : null, track })));
    have += tracks.size;
    expected += end;
  }
  if (!missingSongs.length && !missingDiscs.length) return null;
  return { have, expected: missingDiscs.length ? null : expected, missingDiscs, missingSongs };
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

/** Every album with songs missing, by artist then title. Numbers from an album's Match win over the tags. */
export async function incompleteAlbums(ctx: AppContext, userId: number): Promise<IncompleteAlbum[]> {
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
  const albums = await albumsByIds(ctx, userId, [...missing.keys()]);
  return albums
    .sort((a, b) => a.artist.localeCompare(b.artist, undefined, { sensitivity: "base" }) || a.title.localeCompare(b.title, undefined, { sensitivity: "base" }))
    .map((album) => ({ album, ...missing.get(album.id)! }));
}
