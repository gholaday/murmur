// Music: what the server sends for the Music tab, album and artist pages, and songs.

import { apiPaths } from "./api-paths";
import { clock, duration, plural } from "./format";
import { addTo, collator } from "./library";

export type AlbumSort = "added" | "name" | "artist" | "year";
export type MusicTab = "home" | "playlists" | "albums" | "artists";

/** The Music section's tabs, in order. Liked songs is a playlist; liked albums are a filter on Albums. */
export const MUSIC_TABS: Array<{ id: MusicTab; label: string }> = [
  { id: "home", label: "Home" },
  { id: "playlists", label: "Playlists" },
  { id: "albums", label: "Albums" },
  { id: "artists", label: "Artists" },
];

/** The tab a link names; the old Liked tab is Playlists now, where Liked songs sits first. */
export const musicTabFrom = (tab: string | null | undefined): MusicTab =>
  tab === "liked" ? "playlists" : (MUSIC_TABS.find((t) => t.id === tab)?.id ?? "home");

/**
 * Where Liked songs play from in Up Next, the same on the web and the app, so each shows it as
 * playing. Its refId is also its id as a playlist (apiPaths.likedSongs).
 */
export const LIKED_SONGS = { kind: "songs", refId: "liked", title: "Liked songs" } as const;

export type AlbumShow = "all" | "liked";

/** The Albums tab's filter: every album, or only liked ones. */
export const ALBUM_SHOWS: Array<{ id: AlbumShow; label: string }> = [
  { id: "all", label: "All albums" },
  { id: "liked", label: "Liked" },
];

export const ALBUM_SORTS: Array<{ id: AlbumSort; label: string }> = [
  { id: "added", label: "Recently added" },
  { id: "name", label: "Album" },
  { id: "artist", label: "Artist" },
  { id: "year", label: "Year" },
];

/** Deprecated, gone in 2.0: the server shows all music whichever is asked for. */
export type MusicScope = "mine" | "all";

/** An album counts as new on Music's Home for this long after the scan finds it. */
export const NEW_ALBUM_DAYS = 14;

/** Whether the server has music at all, and how much. Music is hidden everywhere when `enabled` is false. */
export interface MusicSummaryDto {
  /** At least one music folder is set up. */
  enabled: boolean;
  albums: number;
  artists: number;
  tracks: number;
  /** Albums found in the last NEW_ALBUM_DAYS days. */
  newAlbums: number;
  /** Deprecated, gone in 2.0: the same as `albums` and `tracks`, for older apps. */
  mine: { albums: number; tracks: number };
}

/** Repeat off, the whole album or list, or the one song: the player's loop button cycles through them. */
export type RepeatMode = "off" | "all" | "one";
export const REPEAT_MODES: RepeatMode[] = ["off", "all", "one"];

/** A song counts as played after this long, or half its length if that's shorter. */
export const PLAY_COUNTS_AFTER_SEC = 30;

/** In random order (Fisher-Yates), with `first` moved to the front when given. */
export function shuffled<T>(list: T[], first?: T): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  if (first !== undefined) {
    const at = out.indexOf(first);
    if (at > 0) out.unshift(...out.splice(at, 1));
  }
  return out;
}

/** Deprecated, gone in 2.0: what older apps send to apiPaths.mine, which does nothing now. */
export interface MusicMineChange {
  trackIds?: string[];
  albumIds?: string[];
}

/** Songs and albums to like or unlike. */
export interface MusicLikeChange {
  trackIds?: string[];
  albumIds?: string[];
}

/** The Liked tab: liked albums, then liked songs, newest like first. */
export interface LikedMusicDto {
  albums: AlbumSummary[];
  tracks: TrackDto[];
}

export interface AlbumSummary {
  id: string;
  title: string;
  artistId: string;
  artist: string;
  year: string | null;
  genre: string | null;
  /** Append as `?h=` to the cover URL for permanent caching. */
  coverHash: string | null;
  /** Dominant cover colour (#rrggbb) for placeholders. */
  coverColor: string | null;
  trackCount: number;
  durationSec: number;
  addedAt: number;
  /** Deprecated, gone in 2.0: always trackCount now that all music is shown. */
  songsInMusic: number;
  /** Details were applied through Match. */
  matched: boolean;
  /** You liked the album. */
  liked?: boolean;
}

export interface TrackArtist {
  id: string;
  name: string;
}

export interface TrackDto {
  id: string;
  title: string;
  albumId: string;
  album: string;
  /** The song's main artist; differs from the album's on compilations. */
  artistId: string;
  /** Everyone credited, comma-separated ("Daft Punk, Pharrell Williams"); from older servers, the artist tag as it is. */
  artist: string;
  /** Everyone credited, main artist first. Missing from servers before 1.10. */
  artists?: TrackArtist[];
  discNo: number | null;
  trackNo: number | null;
  durationSec: number;
  mimeType: string;
  /** The album's cover, which songs share. */
  coverHash: string | null;
  /** Deprecated, gone in 2.0: always true now that all music is shown. */
  inMusic: boolean;
  /** You liked the song. */
  liked?: boolean;
}

export interface AlbumDetail extends AlbumSummary {
  /** In play order: disc, then track number, then title. */
  tracks: TrackDto[];
  /** Set when details were applied through Match; those win over the tags. */
  match: { provider: AlbumMatchProvider; providerId: string; matchedAt: number } | null;
}

export interface ArtistSummary {
  id: string;
  name: string;
  albumCount: number;
  trackCount: number;
  /** Their photo, when one was found or picked. Use `artistImage` to show it. */
  photoHash: string | null;
  /** An album of theirs, shown when there's no photo. */
  coverAlbumId: string | null;
  coverHash: string | null;
}

/** An artist with their albums, newest first: a row of the Artists tab, which loads a page of these at a time. */
export interface ArtistWithAlbums extends ArtistSummary {
  albums: AlbumSummary[];
}

// ---------- Playlists (each person's own) ----------

export interface PlaylistSummary {
  id: string;
  name: string;
  trackCount: number;
  durationSec: number;
  /** Up to four different album covers from its songs, for the cover grid. */
  covers: Array<{ albumId: string; coverHash: string }>;
  updatedAt: number;
  /** Only when the list was asked for with a song (`playlistsWith`): whether that song is in it. */
  hasTrack?: boolean;
}

/** A playlist's cover grid: the first four different albums with a cover, from its songs in order. */
export function playlistCovers(tracks: Array<{ albumId: string; coverHash: string | null }>): PlaylistSummary["covers"] {
  const covers: PlaylistSummary["covers"] = [];
  for (const t of tracks) {
    if (covers.length === 4) break;
    if (t.coverHash && !covers.some((c) => c.albumId === t.albumId)) covers.push({ albumId: t.albumId, coverHash: t.coverHash });
  }
  return covers;
}

/** An album or playlist you played from lately. */
export type JumpBackItem = { kind: "album"; album: AlbumSummary } | { kind: "playlist"; playlist: PlaylistSummary };

/** The Music Home chip's shelves. Each is empty when it has nothing, or when it couldn't be built. */
export interface MusicHomeDto {
  jumpBackIn: JumpBackItem[];
  /** The songs you listened to most over the last ON_REPEAT_DAYS days. */
  onRepeat: TrackDto[];
  /** Albums like the last album you played: its artist's other albums, then the same genre by artists not in moreLikeArtist. */
  moreLikeAlbum?: { title: string; items: AlbumSummary[] } | null;
  /** Artists like that album's artist, by shared genres. */
  moreLikeArtist?: { title: string; items: ArtistSummary[] } | null;
  /** Albums found in the last NEW_ALBUM_DAYS days, newest first. */
  newAlbums: AlbumSummary[];
}

export const ON_REPEAT_DAYS = 30;

export interface PlaylistDetail extends PlaylistSummary {
  /** In playlist order. */
  tracks: TrackDto[];
}

// ---------- Matching (admins) ----------

export type AlbumMatchProvider = "musicbrainz" | "deezer" | "itunes";
export const ALBUM_PROVIDER_NAME: Record<AlbumMatchProvider, string> = {
  musicbrainz: "MusicBrainz",
  deezer: "Deezer",
  itunes: "Apple Music",
};

export interface AlbumCandidate {
  provider: AlbumMatchProvider;
  providerId: string;
  title: string;
  artist: string;
  year: string | null;
  genre: string | null;
  trackCount: number | null;
  /** The biggest cover the source has, for applying. */
  coverUrl: string | null;
  /** A small one for the results list. */
  thumbUrl: string | null;
  /** 0 to 100; 90 and up is suggested. */
  score: number;
  reasons: string[];
}

export interface AlbumMatchSearch {
  query: { title: string; artist: string };
  candidates: AlbumCandidate[];
  /** `provider:providerId` of a result good enough to pick for you. */
  suggested: string | null;
  /** Sources that couldn't be searched. */
  errors: string[];
}

/** "tracks" is the songs' titles and numbers, offered only in a single album's Match. */
export type AlbumMatchField = "cover" | "title" | "year" | "genre" | "tracks";
/** Match all takes these; songs are only ever matched one album at a time. */
export type AlbumMatchAllField = Exclude<AlbumMatchField, "tracks">;

interface AlbumMatchSong {
  /** "1", or "2-3" on a multi-disc album. */
  number: string | null;
  title: string;
}

export interface AlbumMatchValues {
  title: string;
  year: string | null;
  genre: string | null;
  coverUrl: string | null;
  /** The original image's width, when known. */
  coverWidth: number | null;
  /** In play order. */
  songs: AlbumMatchSong[];
}

export interface AlbumMatchPreview {
  provider: AlbumMatchProvider;
  providerId: string;
  current: AlbumMatchValues;
  proposed: AlbumMatchValues;
  /** Ticked to start with: what's missing or poorer now. */
  recommended: AlbumMatchField[];
  /** Why the songs can't be taken from this result (a different number of them), or null. */
  songsNote: string | null;
}

/** One field a Match all result changes, as text for both sides. */
export interface AlbumMatchChange {
  field: AlbumMatchAllField;
  from: string | null;
  to: string | null;
}

export interface AlbumMatchAllItem {
  albumId: string;
  title: string;
  artist: string;
  coverHash: string | null;
  coverColor: string | null;
  status: "pending" | "review" | "applied" | "none";
  candidate: AlbumCandidate | null;
  /** Fields this run applied. */
  applied: AlbumMatchAllField[];
  /** What applying the result changes. */
  changes: AlbumMatchChange[];
  message: string | null;
}

/**
 * The current or last Match all over unmatched albums, like books' bulk match. Kept in memory
 * only, until it's cleared or the server restarts.
 */
export interface AlbumMatchAllDto {
  running: boolean;
  fields: AlbumMatchAllField[];
  total: number;
  done: number;
  current: string | null;
  items: AlbumMatchAllItem[];
}

/** A photo an admin can pick for an artist. */
export interface ArtistPhotoOption {
  providerId: string;
  name: string;
  fans: number;
  imageUrl: string;
  thumbUrl: string;
  current: boolean;
}

export interface ArtistDetail extends ArtistSummary {
  /** Their own albums, newest first. */
  albums: AlbumSummary[];
  /** Songs of theirs on other artists' albums (compilations, features). */
  appearsOn: TrackDto[];
}

// ---------- Display helpers, shared by the web and the app ----------

/** An album's cover URL, or null when it has none (draw the placeholder). */
export const albumCover = (albumId: string, coverHash: string | null, size: 200 | 600 = 200): string | null =>
  coverHash ? apiPaths.albumCoverUrl(albumId, coverHash, size) : null;

/** An artist's photo, else an album cover of theirs, else null (draw the placeholder). */
export const artistImage = (a: ArtistSummary, size: 200 | 600 = 200): string | null =>
  a.photoHash
    ? apiPaths.artistPhotoUrl(a.id, a.photoHash, size)
    : a.coverAlbumId && a.coverHash
      ? apiPaths.albumCoverUrl(a.coverAlbumId, a.coverHash, size)
      : null;

/** A song's length as 3:42, or blank when unknown. */
export const songLength = (t: TrackDto): string => (t.durationSec > 0 ? clock(t.durationSec) : "");

/** The number shown beside a song on its album: its track number, else its place in the list. */
export const songNumber = (t: TrackDto, index: number): number => t.trackNo ?? index + 1;

/** A song by someone other than the album's artist, or with a guest, shows its credit under the title. */
export const guestArtist = (t: TrackDto, albumArtistId: string): string | null =>
  t.artistId !== albumArtistId || songArtists(t).length > 1 ? t.artist : null;

/** Everyone credited on a song, main artist first; just the main artist from older servers. */
export const songArtists = (t: TrackDto): TrackArtist[] => t.artists ?? [{ id: t.artistId, name: t.artist }];

export interface CreditPart {
  text: string;
  /** Set on an artist's name, which links to their page. */
  artistId?: string;
}

/**
 * A credit ("The Midnight feat. Nikki Flores") cut into its artists' names and the text between,
 * so each name can link to its own page. A credit naming none of them links whole to the first.
 */
export function creditParts(credit: string, artists: TrackArtist[]): CreditPart[] {
  const lower = credit.toLowerCase();
  const parts: CreditPart[] = [];
  let at = 0;
  for (const a of artists) {
    const i = lower.indexOf(a.name.toLowerCase(), at);
    if (i < 0) continue;
    if (i > at) parts.push({ text: credit.slice(at, i) });
    parts.push({ text: credit.slice(i, i + a.name.length), artistId: a.id });
    at = i + a.name.length;
  }
  if (!parts.length) return [{ text: credit, artistId: artists[0]?.id }];
  if (at < credit.length) parts.push({ text: credit.slice(at) });
  return parts;
}

/** The facts line under an album page's artist: year, song count, length. */
export function albumFacts(a: AlbumSummary): string[] {
  return [a.year, plural(a.trackCount, "song"), duration(a.durationSec)].filter((p): p is string => !!p);
}

/** The line under an artist's name: albums, or songs when they only appear on others' albums. */
export const artistSub = (a: ArtistSummary): string => (a.albumCount ? plural(a.albumCount, "album") : plural(a.trackCount, "song"));

/** Found by the scan in the last NEW_ALBUM_DAYS days. */
export const isNewAlbum = (a: AlbumSummary, now: number = Date.now()): boolean => now - a.addedAt < NEW_ALBUM_DAYS * 86_400_000;

/** An album's songs split by disc; one group with `disc: null` when there's only one disc. */
export function albumDiscs(tracks: TrackDto[]): Array<{ disc: number | null; tracks: TrackDto[] }> {
  const out: Array<{ disc: number | null; tracks: TrackDto[] }> = [];
  for (const t of tracks) {
    const disc = t.discNo ?? 1;
    const last = out.at(-1);
    if (last && last.disc === disc) last.tracks.push(t);
    else out.push({ disc, tracks: [t] });
  }
  return out.length > 1 ? out : [{ disc: null, tracks }];
}

/** An album with songs missing, for admins (the dashboard, web only). */
export interface IncompleteAlbum {
  album: AlbumSummary;
  /** Songs on the server. */
  have: number;
  /** Songs it should have; null when a whole disc is missing, since its length isn't known. */
  expected: number | null;
  missingDiscs: number[];
  /** `disc` is null on a one-disc album. */
  missingSongs: Array<{ disc: number | null; track: number }>;
}

/** Past this many runs, the rest are counted: "Missing 2, 5, 9 and 6 more". */
const MISSING_SHOWN = 3;

/** "Missing 7 and 22", "Missing disc 2", "Missing 2-3 to 2-8": runs of three or more read as a range. */
export function missingText(a: Pick<IncompleteAlbum, "missingDiscs" | "missingSongs">): string {
  const name = (s: { disc: number | null; track: number }) => (s.disc ? `${s.disc}-${s.track}` : String(s.track));
  const runs: Array<{ text: string; songs: number }> = a.missingDiscs.map((d) => ({ text: `disc ${d}`, songs: 0 }));
  for (let i = 0; i < a.missingSongs.length; ) {
    let j = i;
    const next = (k: number) => a.missingSongs[k + 1];
    while (next(j) && next(j)!.disc === a.missingSongs[i]!.disc && next(j)!.track === a.missingSongs[j]!.track + 1) j++;
    const first = a.missingSongs[i]!;
    const length = j - i + 1;
    if (length >= 3) runs.push({ text: `${name(first)} to ${name(a.missingSongs[j]!)}`, songs: length });
    else for (let k = i; k <= j; k++) runs.push({ text: name(a.missingSongs[k]!), songs: 1 });
    i = j + 1;
  }
  const shown = runs.length > MISSING_SHOWN + 1 ? runs.slice(0, MISSING_SHOWN) : runs;
  const rest = runs.slice(shown.length);
  const texts = shown.map((r) => r.text);
  if (rest.length) texts.push(`${rest.reduce((n, r) => n + Math.max(1, r.songs), 0)} more`);
  const list = texts.length > 1 ? `${texts.slice(0, -1).join(", ")} and ${texts.at(-1)}` : (texts[0] ?? "");
  return `Missing ${list}`;
}

// ---------- Search and sort on the device ----------

const has = (q: string, ...fields: Array<string | null>) => fields.some((f) => f?.toLowerCase().includes(q));

/** `q` is the trimmed, lower-cased search; empty matches everything. */
export const albumMatches = (a: AlbumSummary, q: string) => !q || has(q, a.title, a.artist);
export const songMatches = (t: TrackDto, q: string) => !q || has(q, t.title, t.artist, t.album);

const byText = collator.compare;
// Only "The", like the server's sort_name for artists (sortTitle, for titles, also drops A and An).
const artistKey = (s: string) => s.replace(/^the\s+/i, "");

/** The same orders the server sorts by, so changing the sort needs no round trip. */
export function sortAlbums(albums: AlbumSummary[], sort: AlbumSort): AlbumSummary[] {
  const list = [...albums];
  if (sort === "added") return list.sort((a, b) => b.addedAt - a.addedAt || byText(a.title, b.title));
  if (sort === "name") return list.sort((a, b) => byText(a.title, b.title));
  if (sort === "artist") {
    return list.sort((a, b) => byText(artistKey(a.artist), artistKey(b.artist)) || byText(a.year ?? "", b.year ?? "") || byText(a.title, b.title));
  }
  return list.sort((a, b) => (b.year ?? "").localeCompare(a.year ?? "") || byText(a.title, b.title));
}

/** Each artist's own albums, newest first. */
export function albumsByArtist(albums: AlbumSummary[]): Map<string, AlbumSummary[]> {
  const out = new Map<string, AlbumSummary[]>();
  for (const a of albums) addTo(out, a.artistId, a);
  for (const list of out.values()) list.sort((x, y) => (y.year ?? "").localeCompare(x.year ?? ""));
  return out;
}

/** One album cover in a playlist's cover, placed as fractions of the square. */
interface CoverTile<T> {
  cover: T;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * How a playlist's album covers fill its square, each album once: one fills it, two split it
 * down the middle, three are a left half with two quarters on the right, four are a 2×2 grid.
 */
export function playlistCoverTiles<T>(covers: T[]): CoverTile<T>[] {
  const [a, b, c, d] = covers;
  if (!a) return [];
  if (!b) return [{ cover: a, x: 0, y: 0, w: 1, h: 1 }];
  if (!c) return [{ cover: a, x: 0, y: 0, w: 0.5, h: 1 }, { cover: b, x: 0.5, y: 0, w: 0.5, h: 1 }];
  if (!d) {
    return [
      { cover: a, x: 0, y: 0, w: 0.5, h: 1 },
      { cover: b, x: 0.5, y: 0, w: 0.5, h: 0.5 },
      { cover: c, x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
    ];
  }
  return [a, b, c, d].map((cover, i) => ({ cover, x: (i % 2) / 2, y: Math.floor(i / 2) / 2, w: 0.5, h: 0.5 }));
}
