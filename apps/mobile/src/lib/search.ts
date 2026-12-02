import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  albumMatches,
  apiPaths,
  type AlbumSummary,
  type BookSummary,
  byNameTier,
  type HiddenDto,
  type HiddenKind,
  matchesBook,
  type MovieSummary,
  parseRecent,
  storageKeys,
  SEARCH_LIMIT,
  type SearchKind,
  type SearchResultsDto,
  type ShowSummary,
  songMatches,
  type TrackDto,
  type WatchPoster,
  withRecent,
} from "@murmur/shared/client";
import { api, HttpError } from "./api";
import { keys, keyStartsWith } from "./query-keys";
import { type Download, useDownloads } from "./downloads";
import { queryClient, useOnline } from "./query";
import { getJson } from "./storage";
import { createSavedStore, createStore } from "./store";
import { watchKeys } from "./watch";

// Search everywhere: what's typed and which tab is picked sit here, so they're kept while you
// open a result and come back.

/** What's typed in Search's box. */
export const searchText = createStore("");
/** The Search screen's tab. */
export const searchKind = createStore<SearchKind>("all");

const recent = createSavedStore<string[]>(storageKeys.recentSearches, parseRecent(getJson<unknown>(storageKeys.recentSearches)));
export const useRecentSearches = recent.useValue;

/** Puts a search first in the recent list, once. */
export function rememberSearch(q: string) {
  if (q.trim()) recent.set(withRecent(recent.get(), q));
}

export const forgetSearch = (q: string) => recent.set(recent.get().filter((r) => r !== q));

/** The value once it has stopped changing for `ms`. */
export function useDebounced<T>(value: T, ms = 200): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return settled;
}

const searchQuery = (q: string, kind: SearchKind, enabled: boolean) => ({
  queryKey: keys.search(q, kind),
  queryFn: () => api<SearchResultsDto>(apiPaths.search(q, kind)),
  enabled: enabled && !!q,
  // The last results stay up while the next ones load, so the list doesn't blink per letter;
  // only the same kind's, as another kind's wouldn't fit the tab.
  placeholderData: (prev: SearchResultsDto | undefined, prevQuery?: { queryKey: readonly unknown[] }) =>
    prevQuery && keyStartsWith(prevQuery.queryKey, keys.searchKind(kind)) ? prev : undefined,
  retry: false,
});

/**
 * Results for `q` on a tab: the server's, or when it can't be reached, what's downloaded and
 * matches, from the lists already on the phone. `offline` says which. All is always asked for,
 * as `everything` says which kinds found anything and so which tabs show; a kind's tab asks for
 * its own as well, alongside.
 */
export function useSearch(q: string, kind: SearchKind) {
  const online = useOnline();
  const downloads = useDownloads();
  const allQuery = useQuery(searchQuery(q, "all", true));
  const kindQuery = useQuery(searchQuery(q, kind, kind !== "all"));
  const errors = [allQuery.error, kind === "all" ? null : kindQuery.error].filter((e) => !!e);
  const unreachable = !online || errors.some((e) => !(e instanceof HttpError));
  const offline = !!q && unreachable;
  const local = useMemo(
    () => (offline ? { all: offlineSearch(q, "all", downloads), kind: kind === "all" ? undefined : offlineSearch(q, kind, downloads) } : undefined),
    [offline, q, kind, downloads],
  );
  const everything = local ? local.all : q ? allQuery.data : undefined;
  // Until a kind's own answer comes, its part of All's stands in.
  const data = local ? (local.kind ?? local.all) : !q ? undefined : kind === "all" ? allQuery.data : (kindQuery.data ?? allQuery.data);
  return { data, everything, offline, pending: !!q && !offline && !everything, error: offline ? null : (errors[0] ?? null) };
}

const has = (q: string, ...values: (string | null | undefined)[]) => values.some((v) => !!v && v.toLowerCase().includes(q));

/** Searches what's downloaded, with the matchers the tabs use, best name first. */
function offlineSearch(q: string, kind: SearchKind, downloads: Record<string, Download>): SearchResultsDto {
  const k = q.trim().toLowerCase();
  const limit = kind === "all" ? SEARCH_LIMIT.all : SEARCH_LIMIT.kind;
  const want = (tab: SearchKind) => kind === "all" || kind === tab;
  const done = Object.values(downloads).filter((d) => d.status === "done");
  const saved = (type: Download["type"]) => new Set(done.flatMap((d) => (d.type === type ? [d.id] : [])));
  const top = <T>(items: T[], name: (item: T) => string) => byNameTier(items, name, q).slice(0, limit);
  // What you hid stays out, as online: downloads keep their own copies, so they're checked here.
  const hiddenList = queryClient.getQueryData<HiddenDto | null>(keys.hidden);
  const hidden = new Set(hiddenList ? [...hiddenList.books, ...hiddenList.music, ...hiddenList.watch].map((h) => `${h.kind}:${h.id}`) : []);
  const shown = (kind: HiddenKind, id: string) => !hidden.has(`${kind}:${id}`);
  const albumShown = (a: { id: string; artistId: string }) => shown("album", a.id) && shown("artist", a.artistId);
  // A song's album (and that album's artist) may be hidden; a downloaded album knows its artist.
  const albumArtist = new Map(done.flatMap((d) => (d.type === "album" ? [[d.album.id, d.album.artistId] as const] : [])));
  const songShown = (s: TrackDto) => shown("album", s.albumId) && shown("artist", s.artistId) && shown("artist", albumArtist.get(s.albumId) ?? "");

  const books = want("books")
    ? (queryClient.getQueryData<BookSummary[]>(keys.books) ?? []).filter((b) => saved("book").has(b.id) && shown("book", b.id) && matchesBook(b, k))
    : [];
  // Like the server, an episode by its own name or its show's, not its notes.
  const episodes = want("podcasts") ? done.flatMap((d) => (d.type === "podcast" && has(k, d.episode.title, d.episode.podcastTitle) ? [d.episode] : [])) : [];
  const albumIds = saved("album");
  const albums = want("music")
    ? done.flatMap((d): AlbumSummary[] => (d.type === "album" && albumShown(d.album) && albumMatches(d.album, k) ? [d.album] : []))
    : [];
  const songs = want("music")
    ? done
        .flatMap((d): TrackDto[] =>
          d.type === "track" && !albumIds.has(d.track.albumId) && songMatches(d.track, k)
            ? [d.track]
            : d.type === "album"
              ? d.album.tracks.filter((s) => songMatches(s, k))
              : // A playlist's own songs; the rest are saved, and found, elsewhere.
                d.type === "playlist"
                ? d.playlist.tracks.filter((s, at) => d.files[at] && songMatches(s, k))
                : [],
        )
        .filter(songShown)
    : [];
  const movieIds = saved("movie");
  const showIds = new Set(done.flatMap((d) => (d.type === "show" ? [d.show.id] : [])));
  const watch: WatchPoster[] = want("watch")
    ? [
        ...(queryClient.getQueryData<MovieSummary[]>(watchKeys.movies) ?? [])
          .filter((m) => movieIds.has(m.id) && shown("movie", m.id) && has(k, m.title))
          .map((m): WatchPoster => ({ kind: "movie", id: m.id, title: m.title, year: m.year, posterHash: m.posterHash, color: m.color, watched: !!m.progress?.finished, addedAt: m.addedAt })),
        ...(queryClient.getQueryData<ShowSummary[]>(watchKeys.shows) ?? [])
          .filter((s) => showIds.has(s.id) && shown("show", s.id) && has(k, s.title))
          .map((s): WatchPoster => ({ kind: "show", id: s.id, title: s.title, year: s.year, posterHash: s.posterHash, color: s.color, watched: s.episodes > 0 && s.watched === s.episodes, addedAt: s.addedAt })),
      ]
    : [];

  return {
    q,
    books: top(books, (b) => b.title),
    authors: [],
    series: [],
    podcasts: [],
    episodes: top(episodes, (e) => e.title),
    artists: [],
    albums: top(albums, (a) => a.title),
    songs: top(songs, (s) => s.title),
    watch: top(watch, (w) => w.title),
    tvEpisodes: [],
  };
}
