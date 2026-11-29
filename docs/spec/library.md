# Library scanning rules

The scanner follows the Audiobookshelf folder layout, so an existing library works without moving files.

**Accepted layouts** (relative to a library folder)

```
Author/Title/book.m4b
Author/Title/01.mp3, 02.mp3, ...
Author/Series/Title/...
Author/Series/Book 3 - Title/...
```

## Rules

1. A **book** is a folder that directly contains audio files (`.m4b`, `.m4a`, `.mp3`, `.flac`, `.ogg`, `.opus`).
2. One `.m4b` file = one book; its embedded chapters are used.
3. Several audio files = one multi-file book, ordered by track tag, then disc tag, then natural filename sort. Each file becomes a chapter unless embedded chapters exist.
4. Path depth 2 (`Author/Title`) = no series; depth 3 (`Author/Series/Title`) = series name from the middle folder.
5. A leading number in the title folder (`Book 3 - Title`, `03. Title`) sets the series position.
6. Cover art: `cover.jpg` or `cover.png` in the folder, then the first image file, then embedded art.
7. Optional `desc.txt` (description) and `reader.txt` (narrator) are read, matching Audiobookshelf.

**Metadata priority:** embedded tags (title, author, narrator, year, description) win over folder names, except that folder names always decide author and series grouping, so one mis-tagged file can't split a series.

**Identity:** a book is keyed by its folder path plus a hash of its file list, so progress survives a rescan and renaming a file inside a book doesn't lose it. Moving a book folder is detected by matching the file hash.

**Scans:** a full scan on startup and on demand from Settings, where a running scan shows how many of what it found it has done (books by folder, songs and videos by file; `progress` in the scan status, polled every second while it runs). Between scans, a file watcher picks up changes after 30 s of quiet. Network mounts that don't report changes can use polling (`WATCH_POLLING`), and a periodic rescan is the safety net. Files still being downloaded or copied (`.part`, `.crdownload`, `.!qB` and the like) are ignored until they're renamed. A file Murmur may not read is skipped quietly, since its folder's watch still sees it change; a folder it may not read is logged, and the rest are still watched. If watching fails outright (the system's watch limit, say), Books, Music or Watch falls back to the periodic rescan, tries watching again after 5 minutes (doubling up to an hour), and You > Library says in red that it isn't watching until the watcher is ready again (`watchProblem` in the scan status).

**Missing files:** a book whose files are gone shows "Files missing" and is listed under Needs attention. It stays until an admin removes it, so a drive that's away for a while loses nothing.

**Removing a book:** Edit > Files > Remove from library takes any book out, for one whose files are gone or one that imported wrongly. The files are never touched, so a book whose folder is still there comes back on the next scan as a new book; move or fix the folder first. A book that comes back doesn't get its old edits, match or progress.

---

| [← Architecture](architecture.md) | [Contents](README.md) | [Metadata →](metadata.md) |
| :--- | :---: | ---: |
