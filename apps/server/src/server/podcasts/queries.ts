import type { EpisodeDto, EpisodeWithShow, Page, PodcastDetail, PodcastSummary } from "@murmur/shared";
import { adsEnabled } from "../ads";
import type { Sqlite } from "../db";
import { coverColors } from "../library/covers";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

interface PodcastRow {
  id: string;
  title: string;
  author: string | null;
  cover_hash: string | null;
  last_error: string | null;
  description: string | null;
  link: string | null;
  feed_url: string;
  last_checked_at: number | null;
  episode_count: number;
  unplayed_count: number;
  latest_published_at: number | null;
  speed: number;
  private_feed: number;
}

// "New for you": published no more than a week before the user subscribed, not finished and
// not archived, so subscribing to a show with 300 back episodes doesn't start with "300 unplayed".
const IS_NEW = `e.published_at >= s.created_at - ${WEEK_MS}
  AND (pr.finished IS NULL OR pr.finished = 0)
  AND NOT EXISTS (SELECT 1 FROM episode_archives a WHERE a.user_id = s.user_id AND a.episode_id = e.id)`;

/** Listened past the first few seconds and not finished, same rule as books. */
const IS_STARTED = `COALESCE(pr.finished = 0 AND pr.position_sec > 5, 0)`;

const PODCAST_SELECT = `
  SELECT p.*, s.speed,
    (SELECT COUNT(*) FROM episodes e WHERE e.podcast_id = p.id) AS episode_count,
    (SELECT MAX(published_at) FROM episodes e WHERE e.podcast_id = p.id) AS latest_published_at,
    (SELECT COUNT(*) FROM episodes e
       LEFT JOIN progress pr ON pr.user_id = s.user_id AND pr.item_type = 'episode' AND pr.item_id = e.id
       WHERE e.podcast_id = p.id AND ${IS_NEW}) AS unplayed_count
  FROM podcasts p
  JOIN subscriptions s ON s.podcast_id = p.id AND s.user_id = ?`;

function toSummary(r: PodcastRow, colors: Map<string, string>): PodcastSummary {
  return {
    id: r.id,
    title: r.title,
    author: r.author,
    coverHash: r.cover_hash,
    coverColor: r.cover_hash ? (colors.get(r.cover_hash) ?? null) : null,
    episodeCount: r.episode_count,
    unplayedCount: r.unplayed_count,
    latestPublishedAt: r.latest_published_at,
    speed: r.speed,
    lastError: r.last_error,
    privateFeed: r.private_feed === 1,
  };
}

export async function listPodcasts(sqlite: Sqlite, userId: number): Promise<PodcastSummary[]> {
  const rows = sqlite.prepare(`${PODCAST_SELECT} ORDER BY latest_published_at DESC`).all(userId) as PodcastRow[];
  const colors = await coverColors(rows.map((r) => r.cover_hash));
  return rows.map((r) => toSummary(r, colors));
}

/** Only returns podcasts the user is subscribed to. */
export async function getPodcast(sqlite: Sqlite, podcastId: string, userId: number): Promise<PodcastDetail | null> {
  const r = sqlite.prepare(`${PODCAST_SELECT} WHERE p.id = ?`).get(userId, podcastId) as PodcastRow | undefined;
  if (!r) return null;
  const colors = await coverColors([r.cover_hash]);
  return {
    ...toSummary(r, colors),
    description: r.description,
    link: r.link,
    feedUrl: r.feed_url,
    lastCheckedAt: r.last_checked_at,
  };
}

interface EpisodeRow {
  id: string;
  podcast_id: string;
  title: string;
  description: string | null;
  published_at: number;
  duration_sec: number | null;
  audio_url: string;
  image_url: string | null;
  season: number | null;
  episode_number: number | null;
  archived: number;
  p_position: number | null;
  p_finished: number | null;
  p_updated: number | null;
  p_speed: number | null;
  ads_checked: number;
}

interface EpisodeWithShowRow extends EpisodeRow {
  podcast_title: string;
  podcast_cover_hash: string | null;
  speed: number;
}

const EPISODE_COLUMNS = `e.*,
  EXISTS (SELECT 1 FROM episode_archives a WHERE a.user_id = s.user_id AND a.episode_id = e.id) AS archived,
  pr.position_sec AS p_position, pr.finished AS p_finished, pr.updated_at AS p_updated, pr.speed AS p_speed,
  EXISTS (SELECT 1 FROM episode_files f JOIN ad_scans sc ON sc.file_id = f.id AND sc.status = 'done'
          WHERE f.episode_id = e.id) AS ads_checked`;

const EPISODE_WITH_SHOW_COLUMNS = `${EPISODE_COLUMNS},
  p.title AS podcast_title, p.cover_hash AS podcast_cover_hash, s.speed`;

// Every episode query goes through the user's subscription, which doubles as the access check.
// `progress` is LEFT JOIN, or JOIN for only the episodes the user has started.
const episodeJoins = (progress: "LEFT JOIN" | "JOIN") => `
  JOIN subscriptions s ON s.podcast_id = e.podcast_id AND s.user_id = ?
  JOIN podcasts p ON p.id = e.podcast_id
  ${progress} progress pr ON pr.user_id = s.user_id AND pr.item_type = 'episode' AND pr.item_id = e.id`;
const EPISODE_JOINS = episodeJoins("LEFT JOIN");

function toEpisode(e: EpisodeRow): EpisodeDto {
  return {
    id: e.id,
    podcastId: e.podcast_id,
    title: e.title,
    description: e.description,
    publishedAt: e.published_at,
    durationSec: e.duration_sec,
    audioUrl: e.audio_url,
    archived: e.archived === 1,
    imageUrl: e.image_url,
    season: e.season,
    episodeNumber: e.episode_number,
    progress:
      e.p_updated === null
        ? null
        : { positionSec: e.p_position ?? 0, finished: e.p_finished === 1, speed: e.p_speed ?? 1, updatedAt: e.p_updated },
    adsChecked: adsEnabled() && e.ads_checked === 1,
  };
}

async function withShow(rows: EpisodeWithShowRow[]): Promise<EpisodeWithShow[]> {
  const colors = await coverColors(rows.map((r) => r.podcast_cover_hash));
  return rows.map((r) => ({
    ...toEpisode(r),
    podcastTitle: r.podcast_title,
    podcastCoverHash: r.podcast_cover_hash,
    podcastCoverColor: r.podcast_cover_hash ? (colors.get(r.podcast_cover_hash) ?? null) : null,
    speed: r.speed,
  }));
}

/** Enough notes for a list row's one-line preview. */
export const SHORT_NOTES = 200;

/**
 * Cuts episode notes down for lists, where a row shows one line. Show notes can run to
 * 20k characters each, so a long show's full list was megabytes; the row fetches the
 * full text from `GET /api/episodes/:id` when it's expanded.
 */
export function shortNotes<T extends EpisodeDto>(episodes: T[]): T[] {
  return episodes.map((e) =>
    e.description && e.description.length > SHORT_NOTES
      ? { ...e, description: e.description.slice(0, SHORT_NOTES), descriptionCut: true }
      : e,
  );
}

/** A show's episodes, newest first; `limit` for just the first page. */
export function listEpisodes(sqlite: Sqlite, podcastId: string, userId: number, limit = -1): EpisodeDto[] {
  const rows = sqlite
    .prepare(
      `SELECT ${EPISODE_COLUMNS} FROM episodes e ${EPISODE_JOINS} WHERE e.podcast_id = ? ORDER BY e.published_at DESC LIMIT ?`,
    )
    .all(userId, podcastId, limit) as EpisodeRow[];
  return rows.map(toEpisode);
}

/** How a show's paged episode list is ordered and narrowed; the web and the app ask the same way. */
export interface EpisodeListQuery {
  oldest: boolean;
  /** Only episodes not finished, in progress ones included. */
  unplayed: boolean;
  /** Search in the title and the start of the notes, as `matchesEpisode` does. */
  q: string | null;
}

/**
 * Where a page of episodes starts. The cursor is the last episode sent, as "published.id":
 * episodes are ordered by date then id, so a new episode arriving while you scroll neither
 * repeats nor skips a row.
 */
function afterEpisode(cursor: string, oldest: boolean): { sql: string; params: unknown[] } {
  const cut = cursor.indexOf(".");
  const at = Number(cursor.slice(0, cut));
  if (!cursor || cut < 0 || !Number.isFinite(at)) return { sql: "", params: [] };
  const op = oldest ? ">" : "<";
  return { sql: `AND (e.published_at ${op} ? OR (e.published_at = ? AND e.id ${op} ?))`, params: [at, at, cursor.slice(cut + 1)] };
}

const episodeCursor = (rows: EpisodeRow[], limit: number) => {
  const last = rows[rows.length - 1];
  return last && rows.length === limit ? `${last.published_at}.${last.id}` : null;
};

/** One page of a show's episodes, with how many the whole (narrowed) list has. */
export function pageEpisodes(sqlite: Sqlite, podcastId: string, userId: number, query: EpisodeListQuery, cursor: string, limit: number): Page<EpisodeDto> {
  const where = ["e.podcast_id = ?"];
  const params: unknown[] = [userId, podcastId];
  if (query.unplayed) where.push("COALESCE(pr.finished, 0) = 0");
  if (query.q) {
    const like = `%${query.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    where.push(`(e.title LIKE ? ESCAPE '\\' OR substr(COALESCE(e.description, ''), 1, ${SHORT_NOTES}) LIKE ? ESCAPE '\\')`);
    params.push(like, like);
  }
  const from = `FROM episodes e ${EPISODE_JOINS} WHERE ${where.join(" AND ")}`;
  const total = (sqlite.prepare(`SELECT COUNT(*) AS n ${from}`).get(...params) as { n: number }).n;
  const after = afterEpisode(cursor, query.oldest);
  const dir = query.oldest ? "ASC" : "DESC";
  const rows = sqlite
    .prepare(`SELECT ${EPISODE_COLUMNS} ${from} ${after.sql} ORDER BY e.published_at ${dir}, e.id ${dir} LIMIT ?`)
    .all(...params, ...after.params, limit) as EpisodeRow[];
  return { items: rows.map(toEpisode), next: episodeCursor(rows, limit), total };
}

/** One page of the newest unplayed episodes across your shows. */
export async function pageNewEpisodes(sqlite: Sqlite, userId: number, cursor: string, limit: number): Promise<Page<EpisodeWithShow>> {
  const from = `FROM episodes e ${EPISODE_JOINS} WHERE ${IS_NEW} AND NOT (${IS_STARTED})`;
  const total = (sqlite.prepare(`SELECT COUNT(*) AS n ${from}`).get(userId) as { n: number }).n;
  const after = afterEpisode(cursor, false);
  const rows = sqlite
    .prepare(`SELECT ${EPISODE_WITH_SHOW_COLUMNS} ${from} ${after.sql} ORDER BY e.published_at DESC, e.id DESC LIMIT ?`)
    .all(userId, ...after.params, limit) as EpisodeWithShowRow[];
  return { items: await withShow(rows), next: episodeCursor(rows, limit), total };
}

/** Newest unplayed, unarchived episodes across every show the user follows. */
export function listNewEpisodes(sqlite: Sqlite, userId: number, limit: number): Promise<EpisodeWithShow[]> {
  const rows = sqlite
    .prepare(
      `SELECT ${EPISODE_WITH_SHOW_COLUMNS} FROM episodes e ${EPISODE_JOINS}
       WHERE ${IS_NEW} AND NOT (${IS_STARTED}) ORDER BY e.published_at DESC LIMIT ?`,
    )
    .all(userId, limit) as EpisodeWithShowRow[];
  return withShow(rows);
}

/**
 * Started, unfinished episodes, most recently listened first. A started episode always has
 * progress, so this joins it rather than LEFT JOINs, letting SQLite start from the user's
 * progress instead of reading every episode of every show.
 */
export function listContinueEpisodes(sqlite: Sqlite, userId: number, limit: number): Promise<EpisodeWithShow[]> {
  const rows = sqlite
    .prepare(
      `SELECT ${EPISODE_WITH_SHOW_COLUMNS} FROM episodes e ${episodeJoins("JOIN")}
       WHERE ${IS_STARTED} ORDER BY pr.updated_at DESC LIMIT ?`,
    )
    .all(userId, limit) as EpisodeWithShowRow[];
  return withShow(rows);
}

export async function episodesByIds(sqlite: Sqlite, ids: string[], userId: number): Promise<EpisodeWithShow[]> {
  if (ids.length === 0) return [];
  const rows = sqlite
    .prepare(
      `SELECT ${EPISODE_WITH_SHOW_COLUMNS} FROM episodes e ${EPISODE_JOINS}
       WHERE e.id IN (${ids.map(() => "?").join(",")})`,
    )
    .all(userId, ...ids) as EpisodeWithShowRow[];
  return withShow(rows);
}

/** An episode's audio location, if the user is subscribed to its podcast. */
export function getEpisodeForUser(sqlite: Sqlite, episodeId: string, userId: number) {
  return sqlite
    .prepare(
      `SELECT e.audio_url AS audioUrl, e.mime_type AS mimeType
       FROM episodes e JOIN subscriptions s ON s.podcast_id = e.podcast_id AND s.user_id = ?
       WHERE e.id = ?`,
    )
    .get(userId, episodeId) as { audioUrl: string; mimeType: string | null } | undefined;
}

export function subscribedFeeds(sqlite: Sqlite, userId: number) {
  return sqlite
    .prepare(
      `SELECT p.title, p.feed_url AS feedUrl FROM podcasts p
       JOIN subscriptions s ON s.podcast_id = p.id AND s.user_id = ? ORDER BY p.title`,
    )
    .all(userId) as Array<{ title: string; feedUrl: string }>;
}

/**
 * The episode beside this one in its show's list (newest first): 1 is the one below it (older), -1
 * the one above (newer). Null at either end, or for a show you don't follow.
 */
export function neighborEpisode(sqlite: Sqlite, episodeId: string, userId: number, dir: 1 | -1): string | null {
  const row = sqlite
    .prepare(
      `SELECT n.id FROM episodes e
       JOIN subscriptions s ON s.podcast_id = e.podcast_id AND s.user_id = ?
       JOIN episodes n ON n.podcast_id = e.podcast_id AND ${dir === 1 ? "n.published_at < e.published_at" : "n.published_at > e.published_at"}
       WHERE e.id = ? ORDER BY n.published_at ${dir === 1 ? "DESC" : "ASC"} LIMIT 1`,
    )
    .get(userId, episodeId) as { id: string } | undefined;
  return row?.id ?? null;
}

export function isSubscribed(sqlite: Sqlite, podcastId: string, userId: number): boolean {
  return !!sqlite.prepare("SELECT 1 FROM subscriptions WHERE podcast_id = ? AND user_id = ?").get(podcastId, userId);
}
