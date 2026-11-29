import fs from "node:fs/promises";
import path from "node:path";
import {
  adScanStatus,
  apiPaths,
  DASHBOARD_INCOMPLETE_COUNT,
  type DashboardDisk,
  type DashboardDto,
  type DashboardPlaying,
  emptySplit,
  type EpisodeCacheStatusDto,
  periodRange,
  STATS_KIND_OF,
  STATS_KINDS,
  STATS_TOP_COUNT,
  type StatsPeriod,
  type StatsType,
} from "@murmur/shared";
import { booksByIds } from "./books";
import type { AppContext } from "./context";
import { env } from "./env";
import { libraryAdmin } from "./library-admin";
import { incompleteAlbums } from "./music/incomplete";
import { tracksByIds } from "./music/queries";
import { playingNow } from "./now-playing";
import { cacheStatus } from "./podcasts/cache-status";
import { statsTop } from "./stats";
import { videoHealth, videoStatus } from "./watch/video-addon";

const ACTIVITY_COUNT = 8;
/** A finish only shows in Recent activity after this much listening, so Mark as finished on a pile of books doesn't fill it. */
const FINISHED_AFTER_SEC = 60;

/**
 * Everything the admin dashboard shows, for a period of the Stats page's kind. `viewerId` is the
 * admin asking, whose view of the library names things. The period's days are the admin's: each
 * listener's days are their own, so for someone in another time zone its edges are off by up to a day.
 */
export async function dashboard(ctx: AppContext, viewerId: number, period: StatsPeriod, today: string, tzMinutes: number): Promise<DashboardDto> {
  const db = ctx.sqlite;
  const now = Date.now();
  const users = db.prepare("SELECT id, username FROM users ORDER BY username").all() as Array<{ id: number; username: string }>;
  const lastSeen = new Map(
    (db.prepare("SELECT user_id AS id, MAX(last_used_at) AS at FROM sessions GROUP BY user_id").all() as Array<{ id: number; at: number }>).map((r) => [r.id, r.at]),
  );

  // Everyone's listening for the period in one read: the totals, each person's time, and one top list over all of it.
  const first = db.prepare("SELECT MIN(day) AS day FROM listening_days").get() as { day: string | null };
  const range = periodRange(period, today, first.day);
  const rows = db
    .prepare(
      `SELECT user_id AS userId, item_type AS type, item_id AS id, SUM(listened_sec) AS sec
       FROM listening_days WHERE day BETWEEN ? AND ? GROUP BY user_id, item_type, item_id`,
    )
    .all(range.from, range.to) as Array<{ userId: number; type: StatsType; id: string; sec: number }>;
  const split = emptySplit();
  const secOf = new Map<number, number>();
  const byItem = new Map<string, number>();
  for (const r of rows) {
    split[STATS_KIND_OF[r.type]] += r.sec;
    secOf.set(r.userId, (secOf.get(r.userId) ?? 0) + r.sec);
    byItem.set(`${r.type}:${r.id}`, (byItem.get(`${r.type}:${r.id}`) ?? 0) + r.sec);
  }
  for (const k of STATS_KINDS) split[k] = Math.round(split[k]);

  const live = playingNow(now);
  const playing = await playingRows(ctx, viewerId, users, live);
  const people = users
    .map((u) => ({ id: u.id, username: u.username, sec: Math.round(secOf.get(u.id) ?? 0), playing: live.has(u.id), lastSeenAt: lastSeen.get(u.id) ?? null }))
    .sort((a, b) => Number(b.playing) - Number(a.playing) || b.sec - a.sec || (b.lastSeenAt ?? 0) - (a.lastSeenAt ?? 0));

  const admin = libraryAdmin(ctx);
  const cache = cacheStatus(ctx);
  const ads = adScanStatus(cache.ads, now);
  const scan = [admin.books.scan, admin.music.scan, admin.watch.scan];
  const watchFolders = (db.prepare("SELECT COUNT(*) AS n FROM library_folders WHERE kind IN ('movies', 'shows')").get() as { n: number }).n;
  // Optional: a failure leaves the section out rather than the whole Dashboard.
  const incomplete = await incompleteAlbums(ctx, viewerId, DASHBOARD_INCOMPLETE_COUNT).catch(() => ({ count: 0, albums: [] }));

  return {
    period,
    totalSec: STATS_KINDS.reduce((sum, k) => sum + split[k], 0),
    split,
    top: await statsTop(ctx, viewerId, byItem, STATS_TOP_COUNT[period], true),
    peopleActive: people.filter((p) => p.sec > 0 || p.playing).length,
    people,
    playing,
    library: {
      books: admin.books.total,
      albums: admin.music.albums,
      movies: admin.watch.movies,
      shows: admin.watch.shows,
      podcasts: (db.prepare("SELECT COUNT(DISTINCT podcast_id) AS n FROM subscriptions").get() as { n: number }).n,
    },
    cache: cache.available ? { usedBytes: cache.usedBytes, maxBytes: cache.maxBytes } : null,
    disks: await disks(cache),
    server: {
      version: env.version,
      upSec: Math.round(process.uptime()),
      dbBytes: await dbBytes(),
      scansRunning: scan.some((s) => s.running),
      scanError: scan.find((s) => !s.running && s.lastError)?.lastError ?? null,
      ads: !cache.ads.enabled ? "off" : ads.state === "ok" ? "working" : ads.state === "paused" ? "paused" : ads.state === "missing" ? "missing" : "error",
      adsQueued: cache.ads.queued,
      // Only asked when there's something to watch, so a server without videos never waits on the add-on.
      video: watchFolders ? await videoLine() : null,
    },
    activity: await activity(ctx, viewerId, now, tzMinutes),
    incomplete,
  };
}

/** The add-on is asked at most once a minute, however many dashboards are open. */
let video: { at: number; line: Promise<{ text: string; ok: boolean }> } | null = null;
function videoLine(): Promise<{ text: string; ok: boolean }> {
  if (!video || Date.now() - video.at > 60_000) {
    video = {
      at: Date.now(),
      line: videoHealth().then((h) => {
        const s = videoStatus(h);
        return s.problem ? { text: s.problem, ok: false } : { text: s.working ?? "Working", ok: true };
      }),
    };
  }
  return video.line;
}

/** Each person playing, with what and on which device. */
async function playingRows(
  ctx: AppContext,
  viewerId: number,
  users: Array<{ id: number; username: string }>,
  now: Map<number, { itemType: StatsType; itemId: string; device: string }>,
): Promise<DashboardPlaying[]> {
  const out: DashboardPlaying[] = [];
  const position = ctx.sqlite.prepare("SELECT position_sec AS pos, duration_sec AS dur FROM progress WHERE user_id = ? AND item_type = ? AND item_id = ?");
  for (const u of users) {
    const p = now.get(u.id);
    if (!p) continue;
    const item = await itemInfo(ctx, viewerId, p.itemType, p.itemId);
    if (!item) continue;
    const at = p.itemType === "track" ? undefined : (position.get(u.id, p.itemType, p.itemId) as { pos: number; dur: number } | undefined);
    out.push({
      username: u.username,
      kind: p.itemType === "track" ? "song" : p.itemType,
      ...item,
      progress: at && at.dur > 0 ? Math.min(1, at.pos / at.dur) : null,
      device: p.device,
    });
  }
  return out;
}

/** A book's, episode's, song's or video's title as the library shows it (edits and matches included), what it belongs to, and its cover. */
async function itemInfo(ctx: AppContext, viewerId: number, type: StatsType, id: string): Promise<{ title: string; sub: string | null; cover: string | null } | null> {
  const db = ctx.sqlite;
  if (type === "book") {
    const b = (await booksByIds(ctx, [id], viewerId))[0];
    return b ? { title: b.title, sub: b.author, cover: b.coverHash ? apiPaths.coverUrl(id, b.coverHash, 200) : null } : null;
  }
  if (type === "track") {
    const t = tracksByIds(ctx, viewerId, [id])[0];
    return t ? { title: t.title, sub: t.artist || t.album, cover: t.coverHash ? apiPaths.albumCoverUrl(t.albumId, t.coverHash, 200) : null } : null;
  }
  if (type === "episode") {
    const e = db
      .prepare("SELECT e.title, p.id AS podcastId, p.title AS show, p.cover_hash AS hash FROM episodes e JOIN podcasts p ON p.id = e.podcast_id WHERE e.id = ?")
      .get(id) as { title: string; podcastId: string; show: string; hash: string | null } | undefined;
    return e ? { title: e.title, sub: e.show, cover: e.hash ? apiPaths.podcastCoverUrl(e.podcastId, e.hash, 200) : null } : null;
  }
  const m = db.prepare("SELECT title, poster_hash AS hash FROM movies WHERE id = ?").get(id) as { title: string; hash: string | null } | undefined;
  if (m) return { title: m.title, sub: null, cover: m.hash ? apiPaths.movieArtUrl(id, "poster", m.hash, "small") : null };
  const v = db
    .prepare("SELECT v.season, v.episode, v.title, s.id AS showId, s.title AS show, s.poster_hash AS hash FROM videos v JOIN shows s ON s.id = v.show_id WHERE v.id = ?")
    .get(id) as { season: number | null; episode: number | null; title: string | null; showId: string; show: string; hash: string | null } | undefined;
  if (!v) return null;
  const where = v.season != null && v.episode != null ? `Season ${v.season} episode ${v.episode}` : null;
  return { title: v.title ?? where ?? v.show, sub: v.title && where ? `${v.show}, ${where.toLowerCase()}` : v.show, cover: v.hash ? apiPaths.showArtUrl(v.showId, "poster", v.hash, "small") : null };
}

/** What happened lately: things finished after real listening, new follows, new sign-ins, and what was added each day. Newest first. */
async function activity(ctx: AppContext, viewerId: number, now: number, tzMinutes: number): Promise<Array<{ at: number; text: string }>> {
  const db = ctx.sqlite;
  const since = now - 14 * 86_400_000;
  const out: Array<{ at: number; text: string }> = [];
  const finished = db
    .prepare(
      `SELECT u.username, p.item_type AS type, p.item_id AS id, p.updated_at AS at FROM progress p JOIN users u ON u.id = p.user_id
       WHERE p.finished = 1 AND p.updated_at > ?
         AND (SELECT SUM(l.listened_sec) FROM listening_days l WHERE l.user_id = p.user_id AND l.item_type = p.item_type AND l.item_id = p.item_id) >= ?
       ORDER BY p.updated_at DESC LIMIT ?`,
    )
    .all(since, FINISHED_AFTER_SEC, ACTIVITY_COUNT) as Array<{ username: string; type: "book" | "episode" | "video"; id: string; at: number }>;
  for (const f of finished) {
    const item = await itemInfo(ctx, viewerId, f.type, f.id);
    if (item) out.push({ at: f.at, text: `${f.username} finished ${item.title}` });
  }
  const follows = db
    .prepare(
      `SELECT u.username, p.title, s.created_at AS at FROM subscriptions s JOIN users u ON u.id = s.user_id JOIN podcasts p ON p.id = s.podcast_id
       WHERE s.created_at > ? ORDER BY s.created_at DESC LIMIT ?`,
    )
    .all(since, ACTIVITY_COUNT) as Array<{ username: string; title: string; at: number }>;
  for (const f of follows) out.push({ at: f.at, text: `${f.username} followed ${f.title}` });
  const devices = db
    .prepare(
      `SELECT u.username, s.kind, s.device_name AS name, s.created_at AS at FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.created_at > ? ORDER BY s.created_at DESC LIMIT ?`,
    )
    .all(since, ACTIVITY_COUNT) as Array<{ username: string; kind: "web" | "app"; name: string | null; at: number }>;
  for (const d of devices) out.push({ at: d.at, text: `${d.username} signed in on ${d.name || (d.kind === "app" ? "the Android app" : "the web player")}` });
  // Things arrive in bursts, so they're counted per day, the admin's day: "Added 3 books".
  for (const [table, noun] of [
    ["books", "book"],
    ["albums", "album"],
    ["movies", "movie"],
  ] as const) {
    const added = db
      .prepare(`SELECT MAX(added_at) AS at, COUNT(*) AS n FROM ${table} WHERE added_at > ? GROUP BY date(added_at / 1000 + ? * 60, 'unixepoch') ORDER BY at DESC LIMIT ?`)
      .all(since, tzMinutes, ACTIVITY_COUNT) as Array<{ at: number; n: number }>;
    for (const a of added) out.push({ at: a.at, text: `Added ${a.n} ${noun}${a.n === 1 ? "" : "s"}` });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, ACTIVITY_COUNT);
}

async function dbBytes(): Promise<number> {
  let total = 0;
  for (const f of [env.dbPath, `${env.dbPath}-wal`]) total += await fs.stat(f).then((s) => s.size, () => 0);
  return total;
}

/**
 * Murmur's own files in its data folder (the database, covers, backups and the rest), leaving out
 * the episode cache when it's inside, as that's counted on its own. It's many small files, so it's
 * added up at most every ten minutes, one count at a time, and the last count answers meanwhile.
 */
let dataSize: { at: number; bytes: number } | null = null;
let counting: Promise<number> | null = null;
function dataBytes(): Promise<number> {
  if (dataSize && Date.now() - dataSize.at < 10 * 60_000) return Promise.resolve(dataSize.bytes);
  counting ??= countData()
    .then((bytes) => {
      dataSize = { at: Date.now(), bytes };
      return bytes;
    })
    .finally(() => {
      counting = null;
    });
  return dataSize ? Promise.resolve(dataSize.bytes) : counting;
}

async function countData(): Promise<number> {
  const cache = path.resolve(env.episodeCacheDir) + path.sep;
  let bytes = 0;
  for (const e of await fs.readdir(env.dataDir, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const file = path.join(e.parentPath, e.name);
    if (file.startsWith(cache)) continue;
    bytes += await fs.stat(file).then((s) => s.size, () => 0);
  }
  return bytes;
}

/**
 * How full each disk under Murmur's folders is. Folders on the same disk are one row, named by
 * what's on it. A folder that isn't there (Watch not set up, say) is left out.
 */
async function disks(cache: EpisodeCacheStatusDto): Promise<DashboardDisk[]> {
  const folders: Array<{ dir: string; name: string; murmur: () => Promise<number> }> = [
    { dir: env.libraryDir, name: "books", murmur: async () => 0 },
    { dir: env.musicDir, name: "music", murmur: async () => 0 },
    { dir: env.moviesDir, name: "movies", murmur: async () => 0 },
    { dir: env.showsDir, name: "shows", murmur: async () => 0 },
    { dir: env.episodeCacheDir, name: "episodes", murmur: async () => (cache.available ? cache.usedBytes : 0) },
    { dir: env.dataDir, name: "backups", murmur: () => dataBytes().catch(() => 0) },
  ];
  const byDisk = new Map<string, DashboardDisk & { names: string[] }>();
  for (const f of folders) {
    try {
      const [st, fsInfo] = await Promise.all([fs.stat(f.dir), fs.statfs(f.dir)]);
      const key = String(st.dev);
      const disk = byDisk.get(key) ?? {
        label: "",
        names: [],
        totalBytes: fsInfo.blocks * fsInfo.bsize,
        usedBytes: (fsInfo.blocks - fsInfo.bfree) * fsInfo.bsize,
        murmurBytes: 0,
      };
      disk.names.push(f.name);
      disk.murmurBytes += await f.murmur();
      byDisk.set(key, disk);
    } catch {
      // Not mounted here.
    }
  }
  return [...byDisk.values()].map(({ names, ...d }) => ({ ...d, label: listWords(names) }));
}

/** "Books, music and shows", with the first word capitalised. */
function listWords(words: string[]): string {
  const text = words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}` : (words[0] ?? "");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
