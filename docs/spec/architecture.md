# Architecture

## Tech stack

| Layer | Choice | Why |
| --- | --- | --- |
| Server and web UI | Next.js (App Router), self-hosted with `standalone` output | Route handlers serve the API, pages serve the web player |
| Database | SQLite via `better-sqlite3` + Drizzle ORM | A single file in `/data`; typed queries and migrations |
| Background jobs | Started from `instrumentation.ts` with `node-cron` and `chokidar` | Feed checks and library watching inside the same process |
| Audio metadata | `music-metadata` (pure JavaScript, no ffmpeg) | Reads tags, duration, chapters and embedded covers from m4b, mp3, flac and ogg/opus |
| Video | `ffmpeg` and `ffprobe`, with the VAAPI drivers, in the video add-on's image (`addons/video`) | Reads video files and their subtitle tracks, grabs stills, and makes HLS streams and downloads; only Watch needs them, and Murmur's own image has no ffmpeg |
| RSS | `rss-parser` | Parses podcast feeds and iTunes tags |
| Auth | Session cookie for web, bearer token for the app; passwords hashed with argon2 | Simple, no external provider |
| Web styling | Plain CSS with custom properties, a file per feature loaded in order by `apps/server/src/app/globals.css` | Themes without a build step: their colours, shared with the app, are written into the page head as custom properties |
| Android app | Expo (React Native) + Expo Router | React and TypeScript; shares types with the server |
| App playback | `expo-audio` | Background audio, lock-screen and notification controls, Bluetooth buttons |
| App downloads | `expo-file-system` | Offline books, episodes, music, movies and TV episodes |
| App data | TanStack Query persisted to `expo-sqlite` key-value storage | Cached lists that open offline, offline progress queue |
| Shared code | `packages/shared`: API types and Zod schemas, and the logic both clients run: the player core (`player-core.ts`), the bookmark store, Up Next, ads, stats | One definition used by server, web and app. Each client only supplies its audio, storage, requests and toasts. Every API path (`apiPaths`) and saved key (`storageKeys`) is here. The video add-on imports only `@murmur/shared/video`: its routes, shapes and HTTP helpers. adscan, in Python, keeps its copy of Murmur's paths and limits in one block that a server test checks |
| Repo | pnpm workspace monorepo | `apps/server`, `apps/mobile`, `packages/shared`, `addons/adscan`, `addons/video` |

All dependency versions are pinned; upgrades happen deliberately, not on every rebuild. What a build downloads is checked against a known hash: base images by digest, pnpm by its `packageManager` hash, the ad add-on's Python packages with `--require-hashes`, its Vosk model with `ADD --checksum`, and the Gradle wrapper by `distributionSha256Sum`. pnpm refuses npm versions published less than seven days ago (`minimumReleaseAge`), and Dependabot moves the pins on monthly.

## How it fits together

Everything runs in one Next.js process: the web pages, the JSON API the app calls, audio streaming and the background jobs.

```mermaid
flowchart LR
  app[Android app] --> proxy[Reverse proxy or tunnel]
  web[Web browser] --> proxy
  proxy -- HTTPS --> next
  subgraph container[Murmur container]
    next[Next.js server<br/>Web pages and /api route handlers<br/>Audio streaming with range requests]
    jobs[Background jobs<br/>Library scanner and file watcher<br/>Podcast feed checker]
  end
  container -- read and write --> data[(/data<br/>SQLite, covers, backups)]
  container -- read only --> lib[(/audiobooks<br/>Your library)]
  container -- read and write --> cache[(/cache<br/>Podcast episodes)]
  jobs -- fetch feeds --> pub[Podcast publishers]
  adscan[Optional ad detection add-on] -- read only --> cache
  adscan -- API --> next
  next -- API, bytes passed through --> video[Optional video add-on<br/>ffmpeg, streams, downloads]
  video -- read only --> vids[(/movies, /shows)]
  container -- read only --> vids
```

Podcast episodes are served from the server's episode cache, falling back to relaying the publisher's audio with range requests. The optional ad detection add-on runs as a second container (see [Podcasts and ad detection](podcasts.md)), and so does the video add-on (see Watch).

**Data model** (SQLite)

| Table | Holds |
| --- | --- |
| `users` | Username, password hash, admin flag |
| `sessions` | Web sessions and app tokens |
| `library_folders` | The folders the library is read from |
| `books` | Title, author, narrator, series, position, description, duration, cover path, library folder and path inside it, file hash |
| `book_files` | Each audio file in a book: path, order, duration, start offset |
| `chapters` | Title, start and end time per book |
| `podcasts` | Feed URL, title, author, artwork, last checked |
| `episodes` | GUID, title, publish date, duration, audio URL, chapters file URL and the chapters found (unset until looked up, empty when there are none) |
| `progress` | Per user and item: position, finished flag, last updated, speed |
| `bookmarks` | Per user: a saved time and note in a book or episode, with an id made by the client. Kept when the item goes, left out of reads until it returns |
| `up_next` | Per user: the queue as one running list of episodes and songs, with the one playing |
| `play_next` | Per user: the ordered Play next books |
| `music_likes` | Per user: liked songs and albums, by id with no foreign key, so likes outlive a rescan |
| `hidden_items` | Per user: hidden books, albums, artists (by name key), movies and shows, with no foreign key |
| `episode_files`, `episode_ads`, `ad_scans` | The episode cache and ad times (see [Podcasts and ad detection](podcasts.md)) |
| `search_index`, `search_rows` | Search everywhere: a contentless FTS5 trigram index over what the `search_source` view says each thing is found by: its name, and its people or show (descriptions, notes and chapter titles are left out, as they matched too much). Triggers on every table the view reads queue the changed thing on `search_dirty`, whose own trigger rewrites its rows, so no write path can miss it |

**API** (all under `/api`, JSON, token or cookie auth)

| Area | Endpoints |
| --- | --- |
| Auth | `POST /auth/setup` (first run only), `POST /auth/login`, `POST /auth/logout`, `GET /me`, `GET/PUT /me/prefs` |
| Library | `GET /books`, `GET /books/groups?by=author\|series` (the Authors and Series tabs), `GET /books/:id`, `GET /books/:id/cover`, `POST /library/scan` |
| Paging | A list call that passes `cursor=` (empty for the first page) and `limit=` answers `{ items, next, total }` (`Page` in shared) instead of the whole list; `next` goes back as the next `cursor`. Without `cursor` every endpoint answers as it always did, which is what apps from before paging ask for. Paged: `/books` (`sort=`, `shelf=` with `day=`, `finished=1`, `author=`, `series=`), `/books/groups`, `/music/albums`, `/music/artists` (each with their albums), `/music/liked` (the songs), `/music/tracks`, `/music/playlists/:id/tracks`, `/search/songs?q=`, `/watch/library?tab=movies\|shows\|watched&sort=`, `/podcasts/:id/episodes` (`order=`, `filter=unplayed`, `q=`) and `/episodes/new`. Episodes and songs are paged by the database, which reads only the page asked for (episodes on publish date and id, songs on title or liked date and id, a playlist on position, a song search on how many were sent), so they have no ceiling. The library's lists page on the last item sent, so something added or removed between two pages neither repeats nor skips a row (`pageOf`). The rest of Search isn't paged: each group is its best 50 |
| Playlists | `GET/POST /music/playlists`, `GET/PATCH/DELETE /music/playlists/:id` (`PATCH` renames, or replaces the songs with up to 5,000 ids), `POST /music/playlists/:id/tracks` (adds; `?brief=1` answers with the summary instead of every song), `GET .../tracks?cursor=` or `?ids=1`, `DELETE .../tracks` (`{ trackIds }`), `POST .../move` (`{ trackId, afterId }`). The last three and `brief` change a playlist of any length without sending or returning every song |
| Book editing (admin) | `GET /books/:id/edit`, `PUT /books/:id/details`, `PUT /books/:id/chapters`, `POST/DELETE /books/:id/cover`, `POST /books/:id/rescan`, `GET/POST/DELETE /books/:id/match` |
| Streaming | `GET /stream/book/:id/:fileIndex`, `GET /stream/episode/:id` (range requests) |
| Podcasts | `GET/POST /podcasts`, `GET /podcasts/search?q=` (directory search, marks podcasts you follow), `GET /podcasts/preview?feedUrl=` (reads a feed without subscribing), `GET /podcasts/browse` (More like shelves and the top shows), `GET /podcasts/more-like?feedUrl=` (a show's More like tab), `GET /podcasts/charts?genre=` (top 50), `PUT/DELETE /podcasts/not-interested`, `DELETE /podcasts/:id`, `GET /podcasts/:id/episodes`, `POST /podcasts/:id/refresh`, `POST /podcasts/:id/played` (Mark all played; answers the episodes' previous state for Undo), OPML import and export |
| Search | `GET /search?q=&kind=` (`all`, `books`, `podcasts`, `music` or `watch`): books, authors and series, podcasts you follow and their episodes, artists, albums and songs, and movies, shows and TV episodes, each group best match first and built like its list. Matches any part of a word, ignoring case and accents; names count most, then people. Searches under 3 characters match the start of a name or of a word in it. Hidden tabs, and things you hid, are left out |
| Progress | `GET /progress?since=`, `PUT /progress` (batched, newest update wins) |
| Bookmarks | `GET /bookmarks` (the whole list; clients replace theirs), `PUT /bookmarks` (batched, newest update wins), `DELETE /bookmarks/:id` |
| Queue | `GET /up-next`, `PUT /up-next` (the whole list), `PATCH /up-next` (where it's at), `POST /up-next` (add one item, or several in order) |
| Play next | `POST/DELETE /books/:id/play-next`, `PUT /play-next` (order) |
| Hiding and likes | `GET/PUT/DELETE /hidden` (`{ kind, id }`), `PUT/DELETE /music/likes` (`{ trackIds, albumIds }`), `GET /music/liked`. `PUT/DELETE /music/mine` and the lists' `scope=` do nothing until 2.0 |
| Admin | `GET/POST/DELETE /users`, `PATCH /users/:id` (a new password for someone else; signs them out everywhere), `GET /library/admin` (You > Library's counts and scans), `GET /library/folders`, `GET /server/dashboard?period=&today=&tz=` (the Dashboard, the same query as Stats), `GET /server/incomplete-albums` (every album with songs missing) |
| Video editing (admin) | `PATCH /watch/{movies,shows}/:id` (title, year, description), `POST /watch/{movies,shows}/:id/{poster,backdrop}` (upload, `{ url }` or `{ tmdbPath }`), `DELETE` the same to remove a chosen one, `GET .../{poster,backdrop}/options` (TMDB's pictures) |
| Episode cache, chapters and ads | `GET /episodes/:id/chapters`, `GET /episodes/:id/ads`; admin: `GET/PUT /server/cache`, `POST /server/ads/retry` |
| Add-on (shared secret) | `POST /addon/ads/next`, `POST /addon/ads/:fileId`, `POST /addon/status` |
| Casting | `POST /cast` `{ paths }` (prefixes of one item's stream and cover) returns `{ base, expiresAt }`; the Chromecast opens `base` + an API path (see [Casting](casting.md)) |
| Changes | `GET /changes`: a 204 whose `x-murmur-changes` header is `boot.books.music.watch.busy`, a count per kind that goes up as scans and matching add or change things, and whether one is running. `src/proxy.ts` puts the same header on every API answer. Clients (`createChangesPoller` in shared) ask every 3 s while busy and every 10 minutes otherwise, only while in front, take the header from calls they make anyway, and reload a kind's lists when its count moves, so new items appear as they're scanned and posters as they're matched |
| Health | `GET /health`: `ok` and the version with no token (Docker's check, the app recognising a server); signed in, also database, library, scan and watcher status, the add-ons and the video status. A token that no longer works gets a 401, so a client never reads the short answer as the full one |

Conflicts in progress sync resolve to the most recent update by timestamp, so listening offline on the phone and then online in the browser keeps the newer position.

## Performance and reliability

The bar is high: every screen opens instantly, playback starts in about a second, and nothing breaks without someone touching it.

**Targets** (a low-power home server with a 1,000-book library)

| Measure | Target |
| --- | --- |
| Server cold start to ready | under 3 s |
| Library list API, p95 | under 50 ms |
| Playback start, LAN / remote | under 1 s / under 2 s |
| Full rescan, nothing changed | under 5 s |
| Memory at idle | under 200 MB |
| Docker image size | under 350 MB |
| App: library screen open, cached | under 300 ms, works offline |

### Server speed

- SQLite in WAL mode with indexes on every lookup column; the library list is one query, not one per book.
- No transcoding: audio is streamed byte for byte with range requests, so playback costs almost no CPU.
- Covers are resized once at scan time (200 px and 600 px WebP) and served with a content hash in the URL and a one-year immutable cache header.
- JSON responses carry ETags, so unchanged data returns `304 Not Modified` with no body, and big ones are gzipped.
- Cover colours are read into memory at boot, so lists never go to the disk for them.
- Incremental scans: only files whose size or modified time changed are probed again, at most 2 at a time so a big import doesn't swamp the disk.
- Progress updates are tiny writes, debounced on the client to one every 10 s plus on pause.

### Web speed

- A page carries only what it shows first. Books' Home is its shelves, worked out on the server with the shared rules (`bookHome`) and sent as their first 12 cards with counts; Music's and Watch's Home the same. A change that redraws the page (`router.refresh()`) sends those again, not the whole library.
- The page also carries the first screen of each list it can open (24 cards, or 6 authors, series or artists with theirs; `Firsts` in `web/paged.tsx`), so a tab or a shelf opens on real cards at once, never on placeholders. Placeholders only show at the end of a list while its next page comes. A list in a sort other than the first one, and one author's or series' page, load their own first page.
- Every full list loads a page at a time as you scroll (`usePaged` and `More` in `web/paged.tsx`): 60 cards, 30 rows, or 20 authors, series or artists with their cards. The server sorts, groups and narrows. A redraw reloads what's loaded in one request and keeps the place; the last dozen lists opened keep their pages, so Back lands where you were.
- Lists that have to be whole stay whole: Play next (dragging sends the whole order), the queue (at most 5,000 items; its rows off screen aren't drawn), an album, a TV show's seasons, Hidden. The admin's Needs attention and Not matched lists and Match all's results come whole too, because Match all works on all of them, and draw a page at a time.

### App speed

- Library, podcasts and progress are cached on the phone, so screens draw from local data first and refresh in the background.
- Long lists use virtualized rendering (FlatList); covers load through `expo-image` with disk caching.
- Lists dragged into order (a playlist, the queue, Play next) aren't virtualized: every row drawn stays mounted. A playlist draws 30 rows and adds 30 as the end comes near, and `SortableList` works out every row's place in one pass per change (`tops`), so a few hundred rows stay smooth. Scrolling thousands deep in one playlist gets slower the further it goes.
- The library's own lists (books, albums, artists, movies, shows) stay whole on the phone: the shelves, Authors and Series, search with no connection, Android Auto and Select all are worked out from them, and an unchanged list costs a 304. Lists that have no end load a page at a time as you scroll (`usePagedList` in `lib/data.ts`): a show's episodes, New episodes, and Add songs' search.
- Progress is written on the phone first and synced after, so a flaky connection never stalls the player.

### Safeguards

- **Never lose progress.** Progress rows are never deleted when a book disappears; if the book comes back, so does your place.
- **Survive a storage hiccup.** If a library folder is empty or unreachable, the scanner leaves its books alone and reports the problem in Settings; the other folders still scan. Missing books are marked missing and stay until an admin removes them. A folder whose mount is taken out of the compose file is dropped on the next start, and its books go on the next scan, unless they turn up in another folder, which keeps their progress.
- **Failures are said, once.** Clients tell a call the server turned down (a 4xx other than 401 and 429, `refusedStatus` in shared) from one that couldn't reach it. Turned down, the change is dropped and a toast says so once; unreachable, it waits in the outbox, or for the next save that sends the same. A failed step after a scan (auto-match, artist photos) shows with that scan's problems. The video add-on's check says why it failed: not reachable, a different `ADDON_SECRET`, or its answer.
- **Safe updates.** Migrations run in a transaction after copying the database to `/data/backups`; a failed migration rolls back and the old image still works.
- **Nightly backup** of the database to `/data/backups`, keeping the last 7. You > Server shows admins when the newest one was written, read from the folder so it survives a restart, and warns when the last try failed or none has run for two days. A test upgrades a 0.7 database, with data in it, through every migration since. Restoring is in [Getting started](../GETTING_STARTED.md#backups-and-restoring).
- **Health check.** `/api/health` answers `ok` and the version to anyone, for Docker's health check; the library, scan and add-on details are only for someone signed in, since scan errors name folders. A fatal error exits the process so the restart policy brings it back.
- **Addresses people give Murmur** (feeds, their audio and artwork, a cover URL) go through `safeFetch` (`server/safe-fetch.ts`): the host is looked up and refused when it points at the server itself (loopback, link-local) or, unless `FETCH_ALLOW_PRIVATE` is set, its LAN; every redirect is checked the same way; bodies are read up to a cap. Feed enclosure types are kept only from a list of audio types, so nothing a feed says is ever served as a page, and every response carries `nosniff`. Sign-in failures are limited per name and per address, and a session unused for over a year ends on the server too.
- **Files stay in their folders.** A stored path is joined onto its library folder and resolved with symlinks followed (`resolveInside`); a link inside a library folder that points outside it is refused. Search boxes sent to Match are capped at 200 characters.
- **Errors in plain words.** What people see never quotes another program: a feed that fails shows a plain reason (`feedProblem`), and the video add-on answers with its own words while ffmpeg's go to its log, since both can name addresses or paths on the server.
- **Outside artwork through the server.** Search results and previews show Apple's and the publisher's artwork through `/api/podcasts/artwork`, so browsers and phones never contact those hosts. Its links are signed (HMAC with the server's own key), so it only fetches images the server handed out: at most 5 MB, images only, never SVG.
- **Clean shutdown.** On stop, pending writes are flushed and the database closed, so a redeploy can't corrupt it.
- **Podcast feeds are isolated.** Each check has a 15 s timeout, retries with backoff, and uses conditional requests; one broken feed never blocks the rest.
- **Bounded logs**: one JSON line per event to stdout, rotated by Docker's log settings.
- **Few dependencies,** all pinned.
- **Tested before release.** A small set of unit tests covers the rules that matter most (folder and title parsing, file ordering, chapter timing, episode chapter parsing, range requests, match scoring, cache eviction, ad spans); no integration tests. CI must pass before an image is published.

---

| [← Features](features.md) | [Contents](README.md) | [Library scanning →](library.md) |
| :--- | :---: | ---: |
