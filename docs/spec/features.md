# Features

## Search

- One search for books, authors and series, the podcasts you follow and their episodes, music, and movies, shows and TV episodes. Search is the first tab in the bottom bar (on wide screens a box always in the top bar, with a dropdown of the best results as you type and a link to all of them), an ordinary tab like the others
- The Search page has its title, then a pill-shaped box that stays at the top while the results scroll. It takes focus when Search opens with nothing typed, has an accent outline while focused and an X to clear it. The keyboard covers the bottom bar rather than lifting it
- Matches any part of a word, ignoring case and accents, in names and people (not descriptions, notes or chapter titles); names count most. Hidden things aren't found
- Once you type, All, Books, Podcasts, Music and Watch tabs narrow it to one kind, showing only the kinds that have matches (and none when only one kind does); recent searches show while the box is empty; offline, the app searches what's downloaded

## Library

- The bottom bar is Search, Library, Podcasts and You. Library holds Books, Music and Watch as sections; its title row is their names side by side at title size, the current one bright and the others dimmed, always in the same order. Tap one to switch. The title row and the section's tabs stay at the top while the content scrolls. Each section keeps its own tabs and its own buttons at the top right
- Library opens the section you were last in (kept on the device). On the web the sections keep their addresses (`/`, `/music`, `/watch`) and Library is highlighted on all of them
- A section switched off under Tabs drops out of the title row; with one left it reads as a plain title, and with none the Library tab goes

## Menus

- Every book, album, artist, playlist, podcast, movie and show card opens its item's menu: ⋮ in the corner or a right-click on the web, a long press in the app. Its page's ⋮ has the same items. Podcasts' wide Continue listening cards show their buttons instead

## Hiding

- Hide, at the end of the ⋮ menu of a book, album, artist, movie or show, takes it out of your lists, home shelves (Continue listening and Continue watching too), search and Android Auto, with Undo. Hiding an artist hides their albums. Podcasts aren't hidden this way: you unfollow them
- Hidden things stay in Downloads and in your stats, and their pages still open from a link
- You > Account > Hidden lists them under Books, Music and Watch, with an Unhide button per row, which confirms with Undo; empty sections don't show, and with nothing hidden it says "Nothing hidden"
- Per person (`hidden_items`: kind, id, time), with no foreign key so it outlives a rescan. Books, albums, movies and shows keep their ids while their files are there; artists are kept by name key, like `artist_photos`, since a rescan can recreate the artist. `GET /api/hidden` lists them by section, `PUT` hides and `DELETE` unhides (`{ kind, id }`)

## Audiobooks

- Library with covers, sorted and filtered by author, series, recently added and progress
- Home shelves: Continue listening, Play next, Next in series, More like, Short listens, Recently added and Not started, each but Continue listening opening a full list
- More like *book*: the 20 unstarted books most like the last one you finished that has genres (or at least an author), not on Play next. A book you only marked finished, without listening to it for 5 minutes (`listened` on the book, the same rule as Stats), isn't used as that book. A series only appears through its first unread book. Short listens: unstarted books under 5 hours with a known length, shortest first, leaving out Play next and Next in series books. Both rules live in `packages/shared` (`shelves.ts`, `similar.ts`), and a shelf whose rule fails shows nothing instead of breaking the tab
- Ranking (`rankSimilar`): book genres are Audible's ladders ("A > B > C"), saved in `book_overrides.genres` when a book is matched on Audible, whatever fields were ticked. Every prefix two or more levels deep is a key, weighted by depth (two levels 1, three 2, and so on) times its rarity in the library (`1 / log(1 + n)`), so deep, rare matches count most and a shared root counts for nothing. Ties go to shared authors, then narrators (comma-split, spaces and dots ignored), then title. Books matched on Audible before genres were kept are filled once each after a scan, a second apart; '[]' marks one fetched with none. Audible names genres in each store's language, so books matched on different regions don't match each other
- Play next: books you haven't started that you want to remember to read next, added from a book's menu or page and dragged into order in the full list (`play_next`, per person). It is a holding list, not a queue: nothing plays from it on its own, and it isn't like Up Next in other apps or Murmur's own queue for episodes and songs. A book leaves it once it's started, since it's in Continue listening from then on. A book on Play next isn't repeated in Next in series or Not started. Books never go in the queue, and when a book ends, playback stops
- Book page: cover, author, narrator, series and position, description, duration, chapter list
- Single-file `.m4b` and multi-file books, played as one continuous timeline
- Automatic rescan when files are added, moved or removed
- One or more library folders, set up in the compose file only: `/audiobooks`, and any mounted beside it as `/audiobooks-<name>`, picked up on every start. You > Library lists them with their counts
- Mark finished, Start over in a started book's ⋮ (with Undo back to where you were), and Start from the beginning in the player's ⋮. Marking anything finished or played, here or on a card, confirms with Undo, which puts back the exact place it was at
- Select several books from Select in a card's menu, wherever book cards are (not Continue listening), and mark them finished, hide them, or for admins edit their shared details or remove them at once, each with Undo where it can be undone
- Metadata Match and editing for admins (see [Metadata](metadata.md))

## Podcasts

- Browse to find shows: search by name (Apple's public directory, no API key needed) or paste a feed link, More like shelves for shows you listen to (and a More like tab on every show's page, followed or not), the top shows overall and per category, and Not interested; OPML import and export
- Feeds are checked on a schedule (default every 30 minutes, and once at startup)
- Episodes stream through the server, which keeps the newest episodes of each followed show on disk (see [Podcasts and ad detection](podcasts.md)); the phone can download any episode
- A queue, and played and unplayed states per episode
- The Podcasts tab has Home, Shows and Browse. Home has Continue listening as a shelf of wide cards on each show's colour, and the 6 latest New episodes grouped by show; Shows is every show in a grid, in the chosen sort
- A show's page has Episodes, Unplayed (episodes not finished) and Bookmarks (only when it has some, grouped by episode) and More like as tabs, with search and sort beside them
- Optional ad detection: ads marked on the seek bar, Skip ad, or Auto-skip with Undo

## Music

Optional. More in [Music](music.md).

- Music folders mounted at `/music` (and `/music-<name>`); with none, Library's Music section (if you've turned it on) shows an empty state
- Albums, artists and songs from the tags, with covers from the folder or the files. Everyone sees all of it
- Home, Playlists, Albums and Artists tabs. A + on albums, songs and the player likes them, queues them or adds them to a playlist: liked songs gather in the Liked songs playlist, and Albums can show only liked albums
- Play or shuffle an album, an artist's songs, Liked songs or a playlist, with the next song loaded early so albums play without a gap
- Playlists of your own, and single songs in the queue
- Download albums or songs to the phone
- Album Match and artist photos for admins

## Watch

Optional. More in [Watch](watch.md).

- Movie and show folders mounted at `/movies` and `/shows` (and `/movies-<name>`, `/shows-<name>`); with none, Library's Watch section (if you've turned it on) shows an empty state. A Video row there says whether the video add-on works and what converts video (`watch.status` in `/api/health`, worded by the server for the web and the app)
- TMDB's logo and notice under You > Server while Watch is on, as TMDB's terms ask
- Posters, descriptions and episode names from TMDB when a key is set, matched on their own like Plex, with Match to fix a wrong one
- Edit for admins: title, year, description, and the poster and background (an image, a link, or one of TMDB's). What you save is kept over TMDB, like an .nfo; Remove takes a chosen picture off again, bringing back the files' or TMDB's
- Plays the file as it is when the device can, else streams it through ffmpeg with the sound or the picture converted, on the GPU where there is one
- Quality (1080p or 720p) for converted video, picked per video or as a setting; audio track choice; subtitles, from `.srt` and `.vtt` files or text tracks in the video, picked in the player or on the movie or show page; the next episode with a countdown (Play next episode turns it off)
- Download movies and episodes to the phone

## Listening stats

- On You, a card with this week's time, how it compares and a line of its days. It opens Stats
- Stats has Week, Month, Year and All time, each ending with the top things you played and watched: 10 for a week, 15 for a month, and 25 for a year or all time. The top book, podcast, album and video come first, labelled Top book and so on, then everything else longest first. Something only appears, or counts as watched, after enough time in the period: 30 seconds for a song, 3 minutes for an album, 5 for a book, podcast or TV show (or TV episode), and 10 for a movie. Shorter time still adds to the totals. A finished book counts only if you've listened to it for those 5 minutes, at any time: one you only marked finished isn't in the finished count or sentences. Picking a kind shows only that kind, longest first. Songs only join them with Music picked, since an album already counts its songs
- Week and Month lead with a sentence and that line, which stops at today, with the first and last day, the 15th on Month, and Today under it, and Month's is averaged so zero days don't spike. Week then lists each day so far with what you played most. Month has short sentences on what you finished and played most and your streak, each opening what it names
- Year is a ring with a spoke for every day, by date: longer for more time, coloured by that week's main kind, so one close day doesn't flip colour. Days with nothing played are faint stubs. Picking a kind below it shows only that kind. Your first weeks say how far in you are
- All time shows the total and one year's ring, with a row of years to pick from, which also changes what played most. In your first calendar year there's nothing to pick, so it uses sentences like Month
- Kinds whose tab is hidden are left out of the stats altogether: the total, every sentence and the ring's colours
- Books, Music, Watch and Podcasts can each be shown or hidden per person under Tabs, in that order ("Books in Library" and so on; Music and Watch start hidden); a hidden one leaves Library or the bar, its parts of You go away, and the app opens on Library's first section, else Podcasts, else You (`firstTab`)

## Player

- Mini player, expanding to a full-screen player tinted from the cover. On a wide web window (1200px and up) a solid bar along the bottom holds the controls instead, and the player opens as a side panel on the right above it, with Now playing and Queue tabs (a book has no Queue, since books never go in the queue, and shows its chapters and bookmarks instead), beside a page that stays usable; its width (drag its left edge) and whether it was left open are kept in the browser
- Skip back and forward (configurable, defaults 10 s and 30 s), chapter skip. On an episode without chapters, previous and next (in the player, media keys and the notification) go to the item before or after it in the queue, and past either end to the episode above or below it in its show's list (`GET /episodes/:id/neighbor`). Previous restarts the episode first once it's more than 3 s in
- Playback speed 0.5× to 2×, remembered per book and per show
- Sleep timer: minutes, or the end of the chapter (or of the book, episode or song when it has no chapters; `sleepAtEnd` in shared), on phones and tablets (the app, and the web except on a wide window with a mouse); on a wide window, on the player bar. While a timer runs, "+5 minutes" sits first in its sheet and adds to it. The volume eases out over the last 10 seconds of any timer (`SLEEP_FADE_MS`), and comes back to full once it stops
- Episode chapters, when the show publishes them: the scrubber splits into one segment per chapter over the whole episode, with the playing chapter's title between the elapsed and remaining times in place of the time left (tap for the list), and dragging (or, on the web, hovering with a mouse) shows the title of the chapter you'd land in there, in the accent colour. A book's bar spans its current chapter instead
- The third player tile is Chapters for anything with more than one chapter, where its sheet also has your bookmarks, else Bookmarks. Songs have none. The ad setting is in the episode's ⋮ menu. Which one is decided when the item loads, so tiles never change mid-listen
- Bookmarks on books and episodes, per person, on the web and in the app (see [Bookmarks](#bookmarks))
- In an episode's last 3 minutes, a Mark played button on the cover marks it played and closes the player, so a long outro needn't run out (not on episodes under 6 minutes). During an ad it sits above Skip ad, and Skip ad goes once the episode is in its last second
- Volume slider and mute in the web player on desktop, remembered per browser (phones use their own buttons): a row under the audio player's controls, and a speaker that slides a slider out on the video player
- Lock screen, notification, Bluetooth and headphone controls in the app
- Casting books, podcasts, music, movies and shows to a Chromecast from the web (Chrome and Edge) and the app (see [Casting](casting.md))

## Bookmarks

- Tap the bookmark beside the player's title to open a sheet for a note, and Save there adds it. While playing it lands 10 seconds of listening earlier, since you tap after you hear the thing. A toast confirms it and offers Undo. The app's media notification has a bookmark button too, which saves right away
- The icon fills within 15 seconds of a bookmark. Tapping it then opens that bookmark's sheet
- A note runs up to 500 characters, and the sheet can move the bookmark 15 seconds either way
- Bookmarks show as ticks on the scrubber, in the player's sheet, in a section on the book's page, and on an expanded episode row. A podcast's page has a Bookmarks tab once it has any, with them grouped by episode
- Jumping more than 30 seconds to a bookmark offers Go back to your real place. Until you take it, close it with the X, play for 5 minutes, or play up to that place, your saved position stays where it was, so a look back doesn't move Continue listening. Finishing the item ends it too, and leaving the item or closing the player keeps the old position. A bookmark in another book or episode does the same against that item's saved place
- They're kept until you delete them or your account goes. If a book or podcast is removed they're hidden, and they return with it
- A bookmark is a time, so one in an episode whose ads change, or a book whose files are replaced by another edition, can land in a slightly different spot

## Sync and offline

- Listening position saved to the server every few seconds and on pause
- Resume on any device where you left off
- Download books, episodes, music, movies and TV episodes to the phone; offline progress and bookmarks sync when back online

## Accounts

- Multiple users, each with their own progress, subscriptions, queue, music and playlists
- The first account is the admin, who manages users and library settings. The admin can set a new password for someone else from You > Users (Reset password), another admin included, which signs them out everywhere; cast links already made keep working until they expire, as after changing your own password
- Admins have a Dashboard on the web (an icon in the top bar on wide screens, You > Server on a phone; not in the app): time played by everyone for Week, Month, Year or All time split by kind, how many people were active, the library's size, the episode cache, who is playing what now and on which device, how full each disk under Murmur's folders is (Murmur's own files shown apart, and "Almost full" from 90%), each person's time and when they were last seen, recent activity (finished things, follows, sign-ins, what scans added), everyone's top things, albums with songs missing (the first five, and all of them behind the section's title), and the server's state: uptime, scans, ad detection, the video add-on and the database size. It asks again every 30 seconds while open. Its totals are each person's Stats added up, so they always agree
- Login with username and password; the app keeps a long-lived token

---

|   | [Contents](README.md) | [Architecture →](architecture.md) |
| :--- | :---: | ---: |
