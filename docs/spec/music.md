# Music

Music is optional. It comes from one or more music folders, set up like the book folders in the compose file: `/music`, and any mounted beside it as `/music-<name>`, picked up on every start. A folder whose mount is gone is dropped. A path another kind already reads is left to it, so nothing is scanned twice. With no music folder, nothing about music shows anywhere.

## Scanning

- Music is read file by file, not folder by folder, and a file is probed again only when its size or modified time changes. One that can't be read isn't tried again for a day unless it changes (fixing its permissions counts) or an admin taps Rescan (books and videos too; for videos, not when the add-on was down). It has its own watcher, and a song whose file is gone is removed after `MISSING_GRACE_DAYS` (7 days).
- Albums are grouped by album artist plus album title. The album artist falls back to the song's artist.
- **Several artists:** a song is linked to everyone credited on it (`track_artists`, main artist first; `tracks.artist_id` is the main one). They come from the tags' separate artist values when there are several: Picard's ARTISTS (read from `TXXX:ARTISTS` in MP3s, which music-metadata doesn't map) or an artist tag with several values, such as Contributing artists. Otherwise the credit is split only on "feat.", "ft." and "featuring", bare or in brackets; "&", ",", ";" and "/" never split, so "Simon & Garfunkel" stays one. Songs show their artists comma-separated ("The Midnight, Nikki Flores"), each name linking to its artist (web and app); the tagged credit is kept for search (`artist_credit`). A song credited to someone other than the album artist is listed on their page under Appears on. The Artists list shows only artists with albums of their own; ones who only feature are reached from songs and search.
- **Untagged files:** the folder is the album, its parent folder the artist, and the file name the title. A leading `01 - ` is the track number, and `CD 1`, `Disc 2` or `Part 3` folders belong to the album above them.
- **Covers:** `cover.jpg`, `folder.jpg` or `front.jpg` in the album folder, else the first song's embedded picture.
- Older ID3 tags (v2.3 and before) split artists on "/", so their values are always joined back: "AC/DC" is one artist.
- **Incomplete albums:** the tagged totals are kept (`track_total` and `disc_total`, the "12" of "3/12"). An album is incomplete when its track numbers have gaps, stop short of the total, or a disc up to the disc total is missing; numbers from its Match win over the tags. On a multi-disc album, a total at least the songs on every disc together is the album's ("x/22" on 12 + 10, or numbering that runs on), so only gaps inside each disc count. Albums with an unnumbered song or a number past 999 are left out, and so are gaps bigger than the songs there when no total backs them ("101" numbering). Admins see them on the Dashboard (`music/incomplete.ts`, with unit tests).
- The grouping rules are in `music/parse.ts`, with unit tests.

## The Music section

- Music is a section of Library, beside Books and Watch. Everyone sees all the music on the server; there's nothing to add first. The UI never mentions the server.
- Its tabs are Home, Playlists, Albums and Artists, opening on Home. A link to the old Liked tab (`?tab=liked`) opens Playlists.
- **Likes:** Like is the first choice under the + on every song row, the album page (after Play and Shuffle, for the whole album), the side panel's album rows and the full player next to the song's title. Likes are per person (`music_likes`: kind, song or album id, time), with no foreign key on the item so they outlive a rescan, like `track_plays`. Liking an album doesn't like its songs. `PUT` and `DELETE /api/music/likes` take `{ trackIds, albumIds }`; songs and albums carry an optional `liked`. Likes are only for music.
- **Liked songs** is a playlist pinned after the New playlist tile, with the same 2×2 cover from its newest likes (`GET /api/music/liked?summary=1`, a `PlaylistSummary` with id `liked`). Its page (`/music/liked`) is a playlist's, newest like first, with Play and Shuffle; it can't be reordered, added to, renamed or deleted, and its ⋮ has only Add to queue. Unliking a song takes it out. With none: "No likes yet", and that liking a song from its + puts it there.
- **Liked albums** are a filter on Albums: its filter sheet has Show (All albums or Liked) over Sort, kept per device, and the filter icon turns accent while Liked is on. The web asks for them (`GET /api/music/albums?liked=1`); the app keeps the liked ones from the albums it already has, so a new like shows at once and it works offline. The app loads Liked songs whole, like its playlists, and leaves the card out when it can't get it (offline, or an older server). With none: "No liked albums". `GET /api/music/liked` without `summary` still answers liked albums and songs for older apps.
- **Hiding:** Hide in an album's or artist's ⋮ menu takes it out of the lists, Home's shelves, search and Android Auto, with Undo; hiding an artist hides their albums and the songs on them. It comes back from You > Account > Hidden. See [Features](features.md#hiding).
- Home (`GET /music/home`, `musicHome`) has five shelves, each built on its own so one that fails just doesn't show:
  - Jump back in: albums and playlists you played from, newest first.
  - On repeat: the songs you listened to longest over 30 days, from `listening_days`, so every device counts. It shows the top five; picking one queues up to 25. Its songs may come from albums in Jump back in: one shelf is songs, the other albums.
  - More like *album*, about the last album you played (the first album in Jump back in): that artist's other albums, then albums of the same genre by artists not in the next shelf. Albums in Jump back in are left out.
  - More like *artist*: other artists ranked by the genres of their albums, rarer genres counting for more (`rankSimilar`), as round artist cards.
  - New albums: found in the last 14 days, with a grey count.
  With none of them, Home says to play something.
- Playlists: the New playlist tile comes first in the grid, the size of a playlist cover, and opens the name sheet.
- Jump back in reads `recent_sources` (person, album or playlist, last played). A counted play sends its queue source with it (optional, so older apps still count plays); from an artist it records the song's album, and a list of songs (Liked, On repeat, search) records nothing. Song plays from before any source was recorded fill in by album. Rows for deleted albums and playlists drop out when read.
- **Before 1.5** each person added the music they wanted (`user_tracks`), with Browse for the rest. That table was dropped without carrying anything over. Until 2.0 the lists still accept an old `scope=`, and ignore it; `PUT` and `DELETE /api/music/mine` do nothing and answer with the counts; `mine` in the music summary is the same as the totals; `songsInMusic` is the song count and `inMusic` is always true.

## Playback

- A song always plays from the start at 1×, keeps no position on the server and is never marked finished. The device you're on remembers where the loaded song was (saved with what was playing, on pause and every 10 seconds), so after a reload, a restart or an app update it comes back paused at that spot; other devices don't see it. It counts as played after 30 seconds or half its length, whichever is shorter (`track_plays`, kept per person with no foreign key, like progress). The app keeps each counted play in a small outbox of its own and sends it when it can, so plays made offline still reach Jump back in and Stats: each carries an id, so a retry counts once (`track_play_ids`, kept for 30 days), and the time it was played, which the server caps at its own clock and never lets move a song's last play backwards.
- Playing an album, an artist's songs, Liked songs or a playlist fills the queue with its songs (see Queue below) and remembers where they came from and their own order, for Shuffle. An artist's page has Play and Shuffle under its name: every song on their albums, newest album first in album order, then what they appear on (`GET /music/artists/:id/tracks`).
- While that music is playing, its Play button turns into Pause and Continue, like a book's.
- Starting something new from a book's, album's or playlist's Play, an episode's play button or Downloads opens the full player. Pausing and resuming stay on the page, and tapping a song row doesn't open it.
- Shuffle and Repeat work like Spotify's and are kept in your settings (`shuffle`, `repeat` in `users.prefs`), so they stay on between sessions and devices. The player for songs shows Repeat left of Previous and Shuffle right of Next, in the accent colour when on. The Shuffle icon beside Play turns accent while Shuffle is on; it turns Shuffle on and plays, or just toggles it when on or when that music is already playing.
  - With Shuffle on, Play starts on any song, and tapping a song plays it first and then the rest shuffled.
  - Turning Shuffle on mid-play moves the item playing to the top, with nothing above it, and shuffles all the album's other songs after it, in a new order each time. Songs you added that are still to come and waiting episodes keep their places. Turning it off puts the whole album back in its own order around the song playing: the songs before it go above it and the ones after it are still to come.
  - Repeat goes off, all, one. Repeat one replays a song that ends by itself; pressing Next moves on and switches to Repeat all. Repeat all starts the queue over from the top.
- Previous restarts the song after 3 seconds. Otherwise it goes back one item in the queue, and on Repeat all the first goes round to the last.
- Two players take turns: the spare one loads the next song 10 seconds before the end and takes over at once.
- Previous and next step through songs in the player, the media session and the notification. Speed is hidden. Shuffle and Repeat aren't on the app's notification, but the media session carries them for songs, so a car's own Shuffle and Repeat buttons (over Bluetooth) show and set the app's, the same as the player's. The phone's players never shuffle or loop on their own; the app picks what plays next.
- Song time counts in the listening stats as Music.

## Playlists

- Playlists are each person's own (`playlists`, `playlist_tracks`). A playlist plays as its own context, and its songs can be reordered by dragging, removed, renamed or deleted. `.m3u` files in the music folders are not read.
  - A playlist can be any length. On the web its songs load a page at a time (`GET /music/playlists/:id/tracks?cursor=`); the app keeps the playlist whole on the phone, so it plays with no connection, and draws a page of rows at a time as you scroll.
  - A change sends only what changed, never the whole order: a drag is `POST /music/playlists/:id/move` (`{ trackId, afterId }`, null for the top), a remove is `DELETE .../tracks` (`{ trackIds }`), an add is `POST .../tracks?brief=1`, and Undo of a remove adds the song and moves it back after the one it followed. Each answers with the playlist's summary. The older calls (`PATCH` with every id, at most 5,000, and `POST .../tracks` answering with the whole playlist) still work, and the app falls back to them on a server from before these.
  - Play, Shuffle and Add to queue cover every song: the rest is fetched when pressed.
- Songs lists stay quick with tens of thousands of songs. Liked's songs, Add songs' search and Search's Songs (past its first results, `GET /search/songs`) are paged by the database, which reads only the page asked for; none has a ceiling.
- A playlist's + button (and Add songs on an empty one) opens Add songs: typing searches all the music, a page of matches at a time as you scroll; with nothing typed it shows Recently played (`GET /music/plays`) or Liked. Tap + to add a song to the end or its check to take it out, with Undo.
- Every song has a + and a ⋮; on a touch screen the ⋮ is a long press on the row instead. The + opens Like, Add to queue (Queued, which takes it out, while it's waiting there) and your playlists, newest change first, each marked when the song is in it (`GET /api/music/playlists?track=<id>` adds `hasTrack` to each); picking a marked one takes the song out, with Undo, which puts it back where it was. A song's Add to queue shows Queued in place, with no toast. An album's + does the same for all its songs, with no marks, and so does "Add to playlist…" in an album card's menu, since a card has no +. The ⋮ has Go to album, Go to its artist and extras such as Remove from this playlist. An album's menu and a playlist's also have Add to queue, which adds all their songs in order.

## Queue

One running list of songs and episodes, like YouTube Music's (`up_next`, one row per person: the items in order, which one is playing, and where the songs came from). The rules are shared (`packages/shared/src/up-next.ts`).

- What played stays above the item playing and what's next follows it. The sheet opens on the item playing.
- Tapping a row plays it; tapping the one playing pauses and resumes. Any row, played or not, can be dragged to a new place or taken out. Taking out the one playing starts the one after it.
- Starting an album, artist, Liked songs or a playlist replaces the list with its songs. Starting an episode from its show, or a book, does the same with nothing but that episode. Either way, episodes you added that haven't played yet stay, after the new songs.
- Add to queue on a song puts it right after the item playing and anything you added just before; an episode goes at the end. Something already waiting moves instead of doubling up.
- When an item ends, the next one plays. Books are never in the list: one playing sits above it, and when it ends, playback stops.
- Clear empties what's still to come, with Undo.
- Lists from before 0.5 (the album in `play_context` and the queue in `queue_items`) were carried into Up Next by migration 0027, which dropped those tables.

**Downloads (app):** a whole album, a playlist or one song. Downloads has a Music section, and downloaded music plays offline. A playlist shows there as one entry; it fetches only the songs not already saved with an album or on their own, so nothing downloads twice. Songs added to it later show its Download button again, which fetches just those.

## Matching (admins)

The books pattern, for albums: matched on their own after each scan when a result scores 100 (the song count has to agree), "Match…" in an album's menu, and Match all under You > Library > Not matched, with the same dialog, compare table and review screen as books. Matching on its own takes the cover (only when bigger) and fills a missing year or genre. An album is tried once, then again whenever it gains or changes a song, since songs often arrive a few at a time and the count only agrees once they're all there.

- **Sources:** MusicBrainz (covers from the Cover Art Archive) and Deezer are searched together. Apple Music is asked only when neither has a result scoring 70 or more. All three are free with no key, and go through the 30-day provider cache. On a tie, MusicBrainz wins, because Deezer and Apple often list a reissue's year. MusicBrainz is held to one request a second, with one retry when it's busy.
- **Scoring** (`music/match-score.ts`, with tests): title 40, artist 35, song count 25. Edition words ("Deluxe", "Remastered") and catalog numbers ("[2156]") are left out. A different song count is never suggested.
- **Fields:** cover (only when bigger), title, year, genre, and song titles and numbers. Songs are offered only in a single album's Match, and only when the result has the same number of songs; they're paired by position. Match all only fills a missing year or genre and never touches songs.
- Values go in `album_overrides` and `track_overrides`, so a rescan keeps them.

## Artist photos

- After each music scan, Deezer is searched by name for artists with no photo, featured ones included. A match counts only when the names are the same once normalised; with several, the one with the most fans wins. Nothing found is tried again after 30 days.
- Photos are kept in `artist_photos` by name key, so a rescan that recreates the artist keeps them. Without one, the artist shows their newest album's cover.
- "Change photo…" on the artist page (admins) is the same picture tab as a book's cover, round: upload one, paste a link (`POST` the photo path, multipart `image` or `{ url }`), pick from Deezer's search (a name field above the grid searches again; each photo is labelled with its artist, since Deezer lists similar artists too), or go back to the album cover. A pick sends the photo's `imageUrl` so the one saved is the one shown. Uploaded, linked and picked photos are all "chosen": the scan never replaces them.
- A pick sends the option's `imageUrl` with its id, so the photo saved is the one shown; the server only takes links on Deezer's image servers or Wikimedia Commons. Older apps send only the id, and the server looks it up again.

**Rejected:** audio fingerprinting (AcoustID needs `fpcalc` in the image and decoding every file), and TheAudioDB and fanart.tv (both need API keys).

---

| [← Metadata](metadata.md) | [Contents](README.md) | [Watch →](watch.md) |
| :--- | :---: | ---: |
