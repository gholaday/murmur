# Android app

The layout follows the familiar podcast-app pattern: bottom tabs, a persistent mini player, and a full-screen player tinted from the cover art. The design system is in [DESIGN.md](../DESIGN.md).

## Screens

| Tab or screen | Contents |
| --- | --- |
| Search | The first tab: a box that stays at the top, then a tab per kind once you type, and recent searches; books, authors and series, podcasts and episodes, music, and Watch in one search; offline it searches what's downloaded |
| Library | Books, Music and Watch as sections, switched by tapping their names in the title row |
| Books (Library) | Home shelves, then books by author or series, and finished; All books has the sort and filters |
| Podcasts | Subscribed shows with unplayed counts and new episodes; find a show by name or add one by RSS URL |
| Music (Library) | Home, Playlists (Liked songs first), Albums (with a Liked filter) and Artists, with a + (like, queue, playlists) on albums, songs and the player |
| Watch (Library) | Home, Movies, Shows and Watched |
| You | Downloads at the top in the app (what's saved on the phone, with its size), then the listening stats card and settings: account, appearance, playback, server, tabs, Hidden, and admin settings |
| Book, show, album, artist or playlist page | Header with cover and colour band, description, chapters, episodes or songs, download and play buttons; once the header scrolls away a slim bar fades in at the top with back, small art, the title and the page's ⋮ (movies and TV shows too) |
| Full-screen player | Large cover, chapter or song name, scrubber, speed, sleep timer, skip buttons, chapter list, and, for anything but a book, a Queue button that opens the running list (what played, what's playing and what's next; drag to reorder, remove, Clear) |

The bar is Search, Library, Podcasts and You. Books, Music, Watch and Podcasts are turned on and off at first run and under You > Appearance > Choose what you see, and that alone decides whether they show; Music and Watch start off. A section that's off leaves Library, and with all three off Library goes. You is always there, and the app opens on Library's first section, else Podcasts, else You. The keyboard covers the bar; Search has no special Back handling. A shown tab with no folder set up has an empty state that, for admins, names the folder to mount.

**Look and feel:** dark theme by default; Light, or one of seven other themes (Paper, Sage, Rose, Forest, Ocean, Dusk, Navy) under You > Appearance, shared with the web player; periwinkle accent on Dark and Light (#8E9BFF on dark, #4F5BD5 on light); the player background takes its colour from the cover; large touch targets.

**Playback:** `expo-audio` runs as a media session service so audio keeps playing with the screen off, with lock-screen and notification controls. One player is shared by the whole app; a multi-file book plays file by file on one continuous timeline. Streams use the server's range-request endpoint with the app's token, and downloaded files play from local storage. Limits of `expo-audio` on Android: speed goes up to 2×, and the lock-screen and headset skip buttons always move 10 seconds (the in-app skip buttons use the lengths set in Settings).

**Android Auto:** a pnpm patch to `expo-audio` turns the playback service into a media library service, and the `with-android-auto` config plugin adds the manifest entries. Auto shows Now playing and, while Music shows in Library, Music with Playlists, Albums, Artists and Liked songs, leaving out what you hid. The app answers those lists from its saved copies, so they work offline. A picked song plays its album, artist or playlist like the app, with previous and next. Cover art reaches Auto as `content://` links from a read-only provider, because it can't open the app's own files or authenticated links. One media session lasts across songs and books, so Auto stays connected.

**Subtitles:** the app draws the line itself over the picture, from the place in the video, so `expo-video` needs no patch. The pick is made in the player or on the movie or show page, and is remembered per movie and per show on the phone. See [Subtitles](watch.md#subtitles).

**Coming back:** the lists refresh when the app returns after five minutes or more, since live changes only cover scans and edits, not progress from another device or new episodes.

**Downloads:** two audio downloads run at a time; the rest say "Waiting" until a slot frees. Next.js 16.4.5 and later drop Content-Length from route handlers (a security fix aimed at forwarded `fetch()` bodies). `patches/next@16.4.6.patch` keeps it on bodies with no Content-Encoding; drop the patch once Next keeps it itself. Every `/api/stream` answer, HEAD included, also carries the whole file's size as `X-File-Size` (`FILE_SIZE_HEADER`). The app reads it with a HEAD before each file and measures progress against it.

**Seeking:** without a length, Android's player can't seek in most MP3s and every seek starts over at 0:00. So the app's player also works the length out itself when a server leaves it off (from Content-Range, else `X-File-Size`), and it estimates seek positions from the bitrate in MP3s with no seek table.

**Offline:** lists and the newest opened pages are cached on the phone, so the app opens and downloaded items play without a connection. A show keeps the first page of its episodes; with no connection, Unplayed, Oldest first and search are worked out from that. The mini player comes back from the saved place at once, then moves if the server has a newer one. A downloaded video keeps its subtitles as VTT files beside it; any that weren't ready are fetched the next time it's opened with a connection. Progress and bookmarks are written to a local outbox first and sent to the server when it's reachable. Offline means the server can't be reached, not that Android sees no internet: no network at all is offline at once, otherwise a request that doesn't get through turns it on and the server is asked again every 15 seconds while the app is open until it answers.

**First run:** enter the server URL, then username and password; the app stores a token and never asks again until it's revoked.

**Distribution:** an APK installed directly, built with EAS Build or locally with Gradle.

---

| [← Casting](casting.md) | [Contents](README.md) | [Podcasts and ad detection →](podcasts.md) |
| :--- | :---: | ---: |
