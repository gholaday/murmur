import type { SearchKind } from "@murmur/shared/client";

// Every React Query key in the app, in one place. Each kind's first part is written once (`root`);
// matching on it reaches every query of that kind, which is how the saved cache (query.ts) and
// live updates (changes.ts) pick theirs.

const root = {
  serverVersion: ["server-version"],
  health: ["health"],
  libraryAdmin: ["library-admin"],
  libraryFolders: ["library-folders"],
  users: ["users"],
  episodeCache: ["episode-cache"],
  stats: ["stats"],
  search: ["search"],
  books: ["books"],
  book: ["book"],
  podcasts: ["podcasts"],
  podcast: ["podcast"],
  podcastSearch: ["podcast-search"],
  podcastPreview: ["podcast-preview"],
  podcastDirectory: ["podcast-directory"],
  episodes: ["episodes"],
  episode: ["episode"],
  newEpisodes: ["newEpisodes"],
  continueEpisodes: ["continueEpisodes"],
  upNext: ["upNext"],
  prefs: ["prefs"],
  music: ["music"],
  albums: ["albums"],
  album: ["album"],
  artists: ["artists"],
  artist: ["artist"],
  tracks: ["tracks"],
  trackList: ["track-list"],
  searchSongs: ["search-songs"],
  track: ["track"],
  playlists: ["playlists"],
  playlist: ["playlist"],
  trackPlays: ["trackPlays"],
  watch: ["watch"],
  hidden: ["hidden"],
} as const;

const watchMovie = [...root.watch, "movie"] as const;
const watchShow = [...root.watch, "show"] as const;

export const keys = {
  /** Each kind's first part: every query of that kind. */
  all: root,
  serverVersion: root.serverVersion,
  health: root.health,
  libraryAdmin: root.libraryAdmin,
  libraryFolders: (kind: string) => [...root.libraryFolders, kind] as const,
  users: root.users,
  episodeCache: root.episodeCache,
  stats: (period: string, today: string, year: number | null) => [...root.stats, period, today, year] as const,
  /** Every search on one kind's tab. */
  searchKind: (kind: SearchKind) => [...root.search, kind] as const,
  search: (q: string, kind: SearchKind) => [...root.search, kind, q] as const,
  books: root.books,
  book: (id: string) => [...root.book, id] as const,
  podcasts: root.podcasts,
  podcast: (id: string) => [...root.podcast, id] as const,
  podcastSearch: (term: string) => [...root.podcastSearch, term] as const,
  podcastPreview: (feedUrl: string) => [...root.podcastPreview, feedUrl] as const,
  /** Browse's shelves and the charts: every list from the podcast directory. */
  podcastDirectory: root.podcastDirectory,
  podcastBrowse: [...root.podcastDirectory, "browse"] as const,
  podcastChart: (genreId: number | null) => [...root.podcastDirectory, "chart", genreId] as const,
  podcastMoreLike: (feedUrl: string) => [...root.podcastDirectory, "more-like", feedUrl] as const,
  episodes: (podcastId: string) => [...root.episodes, podcastId] as const,
  /** A show's episodes in one order and narrowing, loaded a page at a time. Under the show's key, so invalidating that covers each. */
  episodeList: (podcastId: string, list: { oldest: boolean; unplayed: boolean; q: string }) =>
    [...root.episodes, podcastId, "list", list.oldest ? "oldest" : "newest", list.unplayed ? "unplayed" : "all", list.q] as const,
  episode: (id: string) => [...root.episode, id] as const,
  newEpisodes: root.newEpisodes,
  /** Home's first page of new episodes, with how many there are in all; under `newEpisodes`. */
  newEpisodeHome: [...root.newEpisodes, "home"] as const,
  /** Every new episode, a page at a time; under `newEpisodes`, so refreshing that covers it. */
  newEpisodeList: [...root.newEpisodes, "list"] as const,
  continueEpisodes: root.continueEpisodes,
  /** The player's own copy of Up Next, kept for offline; the player owns it, nothing fetches it. */
  upNext: root.upNext,
  prefs: root.prefs,
  music: root.music,
  musicHome: [...root.music, "home"] as const,
  /** What you liked: albums and songs. */
  musicLiked: [...root.music, "liked"] as const,
  /** Liked songs as a playlist (its card and page); under `musicLiked`, so refreshing that covers it. */
  likedSongs: [...root.music, "liked", "summary"] as const,
  albums: root.albums,
  album: (id: string) => [...root.album, id] as const,
  artists: root.artists,
  artist: (id: string) => [...root.artist, id] as const,
  /** Songs matching a search, for picking. */
  tracks: (q: string) => [...root.tracks, q] as const,
  /** Search's Songs past its first results, a page at a time. Its own kind: a like's update expects whole search answers under `search`. */
  searchSongs: (q: string) => [...root.searchSongs, q] as const,
  /** The same search a page at a time, for Add songs. */
  trackList: (q: string) => [...root.trackList, q] as const,
  /** One song, as the player's heart reads it. */
  track: (id: string) => [...root.track, id] as const,
  playlists: root.playlists,
  /** Your playlists, each saying whether it holds this song; under `playlists`, so any playlist change refetches it. */
  playlistsWith: (trackId: string) => [...root.playlists, "with", trackId] as const,
  trackPlays: root.trackPlays,
  hidden: root.hidden,
  playlist: (id: string) => [...root.playlist, id] as const,
  watch: {
    all: root.watch,
    home: [...root.watch, "home"] as const,
    movies: [...root.watch, "movies"] as const,
    /** Every movie page. */
    allMovies: watchMovie,
    movie: (id: string) => [...watchMovie, id] as const,
    shows: [...root.watch, "shows"] as const,
    /** Every show page. */
    allShows: watchShow,
    show: (id: string) => [...watchShow, id] as const,
  },
};

/** Whether `key` is `prefix` or a key under it. */
export const keyStartsWith = (key: readonly unknown[], prefix: readonly unknown[]) => prefix.every((part, i) => key[i] === part);
