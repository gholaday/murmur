import type { BookSummary } from "./index";

// Library ordering shared by the web player and the Android app.

export type BookSort = "added" | "title" | "author" | "listened";

/** The sort choices, in the order the sort sheet lists them. */
/** You > Library's lists for admins: Needs attention, and books or albums not matched. */
export const LIBRARY_LISTS = ["attention", "unmatched", "albums"] as const;
export type LibraryList = (typeof LIBRARY_LISTS)[number];

export const BOOK_SORTS: { id: BookSort; label: string }[] = [
  { id: "added", label: "Recently added" },
  { id: "listened", label: "Recently listened" },
  { id: "title", label: "Title" },
  { id: "author", label: "Author" },
];

/** How far through a book you are, 0 to 100, for its progress bar. */
export function progressPct(b: BookSummary): number {
  if (!b.progress || b.durationSec <= 0) return 0;
  return Math.min(100, (b.progress.positionSec / b.durationSec) * 100);
}

/** Under a Next in series card: which book it is (series names are too long to fit), else the author. */
export const nextInSeriesSub = (b: BookSummary) => (b.seriesPosition !== null ? `Book ${b.seriesPosition}` : b.author);

/** Problems an admin can fix from a book's Edit, listed under Needs attention. */
const BOOK_ISSUES: Array<{ label: string; test: (b: BookSummary) => boolean }> = [
  { label: "No cover", test: (b) => !b.coverHash },
  { label: "Unknown author", test: (b) => !b.author },
  { label: "Files missing", test: (b) => b.missingSince !== null },
];

/** A book's problems, as labels for under its cover; none means it's fine. */
export const bookIssues = (b: BookSummary): string[] => BOOK_ISSUES.filter((i) => i.test(b)).map((i) => i.label);

export interface ScanStatusDto {
  running: boolean;
  lastFinishedAt: number | null;
  lastError: string | null;
  /** While running, once it has found what to scan: items done of the total (1.7.1 on; absent before). */
  progress?: { done: number; total: number } | null;
  /**
   * Set when the folders aren't being watched for changes, so new files only show at the next
   * periodic scan: the line You > Library shows in red (1.9.1 on; absent before).
   */
  watchProblem?: string | null;
}

/** The scan's problem to show in red, if any: a failed scan, or folders not being watched. */
export const scanProblem = (scan: ScanStatusDto): string | null => (scan.running ? null : (scan.lastError ?? scan.watchProblem ?? null));

export type ScanKind = "books" | "music" | "watch";

/** What a scan counts, one per kind: a book's folder, a song file, a video file. */
const SCAN_NOUN: Record<ScanKind, [string, string]> = { books: ["book", "books"], music: ["song", "songs"], watch: ["video", "videos"] };

/** How far a running scan is, 0 to 1, or null when there's nothing to show yet. */
export function scanShare(scan: ScanStatusDto): number | null {
  const p = scan.running ? scan.progress : null;
  return p && p.total > 0 ? Math.min(1, p.done / p.total) : null;
}

/** You > Library for admins: each kind's counts, scan and what needs a look. */
export interface LibraryAdminDto {
  books: { total: number; attention: number; unmatched: number; scan: ScanStatusDto };
  music: { albums: number; unmatched: number; scan: ScanStatusDto };
  watch: { movies: number; shows: number; scan: ScanStatusDto };
}

/** Under a kind's count in You > Library: whether it's scanning, failed, or when it last scanned. */
export function scanStatusText(scan: ScanStatusDto, kind?: ScanKind, now = Date.now()): string {
  if (scan.running) {
    const p = scan.progress;
    if (!p?.total || !kind) return "Scanning now";
    const [one, many] = SCAN_NOUN[kind];
    return `Scanning, ${p.done.toLocaleString("en-US")} of ${p.total.toLocaleString("en-US")} ${p.total === 1 ? one : many}`;
  }
  const problem = scanProblem(scan);
  if (problem) return problem;
  if (!scan.lastFinishedAt) return "Not scanned yet";
  const mins = Math.round((now - scan.lastFinishedAt) / 60_000);
  if (mins < 1) return "Scanned just now";
  if (mins < 60) return `Scanned ${mins} ${mins === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `Scanned ${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.round(hours / 24);
  return `Scanned ${days} ${days === 1 ? "day" : "days"} ago`;
}

/** Under "No books yet": why the library is empty, from the scan state in `/api/health`. */
export function emptyLibraryReason(scan: { running: boolean; lastError: string | null }): string {
  if (scan.running) return "The first scan is running. Books appear as soon as it finishes.";
  return scan.lastError ?? "Check that the library folder is mounted, then rescan from You > Library.";
}

export const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** "The Martian" files under M. */
export const sortTitle = (t: string) => t.replace(/^(the|a|an)\s+/i, "");

export function sortBooks(books: BookSummary[], sort: BookSort): BookSummary[] {
  const out = [...books];
  switch (sort) {
    case "title":
      return out.sort((a, b) => collator.compare(sortTitle(a.title), sortTitle(b.title)));
    case "author":
      return out.sort(
        (a, b) =>
          collator.compare(a.author ?? "~", b.author ?? "~") ||
          collator.compare(a.series ?? "", b.series ?? "") ||
          (a.seriesPosition ?? 0) - (b.seriesPosition ?? 0) ||
          collator.compare(sortTitle(a.title), sortTitle(b.title)),
      );
    case "listened":
      return out.sort((a, b) => (b.progress?.updatedAt ?? 0) - (a.progress?.updatedAt ?? 0) || b.addedAt - a.addedAt);
    default:
      return out.sort((a, b) => b.addedAt - a.addedAt);
  }
}

export function bySeriesOrder(a: BookSummary, b: BookSummary) {
  return (a.seriesPosition ?? 9999) - (b.seriesPosition ?? 9999) || collator.compare(a.title, b.title);
}

/** Adds to a key's list, starting it if it's the first. */
export function addTo<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

export function groupBy(books: BookSummary[], key: (b: BookSummary) => string | null) {
  const map = new Map<string, BookSummary[]>();
  for (const b of books) {
    const k = key(b);
    if (k) addTo(map, k, b);
  }
  return [...map.entries()].sort(([a], [b]) => collator.compare(sortTitle(a), sortTitle(b)));
}

export function matchesBook(b: BookSummary, q: string) {
  return [b.title, b.author, b.narrator, b.series].some((v) => v?.toLowerCase().includes(q));
}


/** Lower case, without accents or punctuation, single-spaced: for comparing names as people type them. */
export const searchKey = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Existing series to offer while a series name is typed: names that contain what's typed,
 * ignoring case, accents and punctuation, with ones where a word starts with it first. A name typed
 * exactly is left out; one that only differs in case or punctuation stays in, so the
 * library's spelling can be picked.
 */
export function suggestSeries<T extends { name: string }>(known: T[], typed: string, limit = 6): T[] {
  const q = searchKey(typed);
  if (!q) return [];
  const hits = known.filter((s) => s.name !== typed.trim() && searchKey(s.name).includes(q));
  const starts = (s: T) => (` ${searchKey(s.name)}`.includes(` ${q}`) ? 0 : 1);
  return hits.sort((a, b) => starts(a) - starts(b)).slice(0, limit);
}
