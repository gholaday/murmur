import type { BookSummary } from "./index";
import { duration } from "./format";
import { addTo, type BookSort, bySeriesOrder, groupBy, nextInSeriesSub, sortBooks } from "./library";
import { ladderKeys, rankSimilar, splitPeople, type SimilarItem } from "./similar";

// The rows at the top of the Books tab, shared by the web and the app. Each heading opens
// its full list.

export type ShelfId = "continue" | "playnext" | "next" | "like" | "short" | "added" | "unstarted";

export const SHELF_IDS: ShelfId[] = ["continue", "playnext", "next", "like", "short", "added", "unstarted"];

/** Fixed titles, as Customize lists them; `shelfTitle` names the book on More like. */
export const SHELF_TITLES: Record<ShelfId, string> = {
  continue: "Continue listening",
  playnext: "Play next",
  next: "Next in series",
  like: "More like",
  short: "Short listens",
  added: "Recently added",
  unstarted: "Not started",
};

/** Short listens are under this long. */
const SHORT_LISTEN_SEC = 5 * 3600;

/** How many books a shelf shows before its full list. */
export const SHELF_SIZE = 12;

const present = (b: BookSummary) => b.missingSince === null;
/** Past the first few seconds: anything less is opening it, not starting it. Books, episodes and videos alike. */
export const pastStart = (positionSec: number) => positionSec > 5;
/** Finished, or played past the first few seconds; a started book can't go on Play next. */
export const bookStarted = (b: BookSummary) => !!b.progress && (b.progress.finished || pastStart(b.progress.positionSec));
const started = bookStarted;
/** Part way through: started and not finished. */
export const bookListening = (b: BookSummary) => !!b.progress && !b.progress.finished && pastStart(b.progress.positionSec);
const listening = bookListening;

/** Books you're part way through, most recently played first. */
export function continueListening(books: BookSummary[]): BookSummary[] {
  return books.filter((b) => present(b) && listening(b)).sort((a, b) => b.progress!.updatedAt - a.progress!.updatedAt);
}

/**
 * For each series you've finished a book of, the first book after the last finished one
 * that you haven't started. Series with a book in progress are left out; that book is
 * already in Continue listening. Most recently finished series first.
 */
export function nextInSeries(books: BookSummary[]): BookSummary[] {
  const bySeries = new Map<string, BookSummary[]>();
  for (const b of books) {
    if (!b.series || !present(b)) continue;
    addTo(bySeries, b.series, b);
  }
  const picks: { book: BookSummary; finishedAt: number }[] = [];
  for (const list of bySeries.values()) {
    if (list.some(listening)) continue;
    const ordered = [...list].sort((a, b) => (a.seriesPosition ?? Infinity) - (b.seriesPosition ?? Infinity));
    const lastDone = ordered.findLastIndex((b) => b.progress?.finished);
    if (lastDone === -1) continue;
    const next = ordered.slice(lastDone + 1).find((b) => !started(b));
    // A book you already put on Play next shows there instead.
    if (next && next.playNext === null) picks.push({ book: next, finishedAt: ordered[lastDone]!.progress!.updatedAt });
  }
  return picks.sort((a, b) => b.finishedAt - a.finishedAt).map((p) => p.book);
}

/**
 * The books you lined up with Add to Play next, in your order. The server takes a book off
 * once it's started; started ones are left out here too, until that change arrives.
 */
function playNextBooks(books: BookSummary[]): BookSummary[] {
  return books.filter((b) => b.playNext !== null && present(b) && !started(b)).sort((a, b) => a.playNext! - b.playNext!);
}

/** Newest books on the server first. */
export function recentlyAdded(books: BookSummary[]): BookSummary[] {
  return books.filter(present).sort((a, b) => b.addedAt - a.addedAt);
}

/**
 * Books you've never played, in an order that reshuffles once a day. Seeded by the date
 * so it stays put between visits on the same day. Books already in Play next or Next in
 * series are left out so the shelves don't repeat each other.
 */
export function notStarted(books: BookSummary[], day: string): BookSummary[] {
  const rank = (id: string) => {
    let h = 2166136261;
    for (const c of day + id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return h >>> 0;
  };
  const next = new Set(nextInSeries(books).map((b) => b.id));
  return books.filter((b) => present(b) && !started(b) && b.playNext === null && !next.has(b.id)).sort((a, b) => rank(a.id) - rank(b.id));
}

/**
 * Unstarted books under five hours, shortest first. Books of unknown length, and ones already
 * on Play next or Next in series, are left out.
 */
export function shortListens(books: BookSummary[]): BookSummary[] {
  const next = new Set(nextInSeries(books).map((b) => b.id));
  return books
    .filter((b) => present(b) && !started(b) && b.playNext === null && !next.has(b.id) && b.durationSec > 0 && b.durationSec < SHORT_LISTEN_SEC)
    .sort((a, b) => a.durationSec - b.durationSec);
}

const similarItem = (b: BookSummary): SimilarItem & { book: BookSummary } => ({
  id: b.id,
  title: b.title,
  // A book list cached by an older app build has no genres yet.
  keys: ladderKeys(b.genres ?? []),
  authors: splitPeople(b.author),
  narrators: splitPeople(b.narrator),
  book: b,
});

/**
 * The book More like is about: the one you finished last that has genres, or at least an author.
 * One you only marked finished doesn't count; a server too old to say is taken as listened.
 */
export function moreLikeSource(books: BookSummary[]): BookSummary | null {
  const finished = books
    .filter((b) => present(b) && b.progress?.finished && b.listened !== false)
    .sort((a, b) => b.progress!.updatedAt - a.progress!.updatedAt);
  return finished.find((b) => (b.genres ?? []).length > 0) ?? finished.find((b) => b.author) ?? null;
}

/** How many books More like shows, the same as Watch's. */
const MORE_LIKE_LIMIT = 20;

/** Each series' first book you haven't started. */
function firstUnread(books: BookSummary[]): Set<string> {
  const firsts = new Map<string, BookSummary>();
  for (const b of books) {
    if (!b.series || started(b)) continue;
    const first = firsts.get(b.series);
    if (!first || (b.seriesPosition ?? Infinity) < (first.seriesPosition ?? Infinity)) firsts.set(b.series, b);
  }
  return new Set([...firsts.values()].map((b) => b.id));
}

/**
 * Unstarted books like the one you finished last, best match first. Play next books are left out,
 * and a series only shows its first unread book, so nothing comes up before you've reached it.
 */
export function moreLike(books: BookSummary[]): BookSummary[] {
  const source = moreLikeSource(books);
  if (!source) return [];
  const shelved = books.filter(present);
  const firsts = firstUnread(shelved);
  // Rarity is judged against the whole library, not just what's left to play.
  const ranked = rankSimilar(similarItem(source), shelved.map(similarItem));
  return ranked
    .map((r) => r.book)
    .filter((b) => !started(b) && b.playNext === null && (!b.series || firsts.has(b.id)))
    .slice(0, MORE_LIKE_LIMIT);
}

/** The line under a card on a shelf, when it isn't the author: which book of the series, or how long. */
export function shelfSub(id: ShelfId, b: BookSummary): string | null | undefined {
  if (id === "next") return nextInSeriesSub(b);
  if (id === "short") return duration(b.durationSec);
  return undefined;
}

/** A shelf's heading: More like names its book. */
export function shelfTitle(id: ShelfId, books: BookSummary[]): string {
  if (id !== "like") return SHELF_TITLES[id];
  const source = moreLikeSource(books);
  return source ? `More like ${source.title}` : SHELF_TITLES.like;
}

export function shelfBooks(id: ShelfId, books: BookSummary[], day: string): BookSummary[] {
  if (id === "continue") return continueListening(books);
  if (id === "playnext") return playNextBooks(books);
  if (id === "next") return nextInSeries(books);
  if (id === "like") return moreLike(books);
  if (id === "short") return shortListens(books);
  if (id === "added") return recentlyAdded(books);
  return notStarted(books, day);
}

// ---------- Books tab layout ----------

/** Everything on the Books tab that can be moved or hidden: the shelves, then All books. */
export type BookSectionId = ShelfId | "all";

export const BOOK_SECTION_IDS = [...SHELF_IDS, "all"] as const satisfies readonly BookSectionId[];

export const BOOK_SECTION_TITLES: Record<BookSectionId, string> = { ...SHELF_TITLES, all: "All books" };

export interface BookSection {
  id: BookSectionId;
  hidden: boolean;
}

/**
 * A saved Books tab layout made whole: sections that no longer exist are dropped and any
 * the layout doesn't mention yet (added in a later version) go in, shown, right after the
 * section they follow by default.
 */
export function bookSections(saved: readonly BookSection[] | null | undefined): BookSection[] {
  const known = new Set<string>(BOOK_SECTION_IDS);
  const out = (saved ?? []).filter((s, i, all) => known.has(s.id) && all.findIndex((o) => o.id === s.id) === i);
  BOOK_SECTION_IDS.forEach((id, i) => {
    if (out.some((s) => s.id === id)) return;
    const after = i === 0 ? -1 : out.findIndex((s) => s.id === BOOK_SECTION_IDS[i - 1]);
    out.splice(after + 1, 0, { id, hidden: false });
  });
  return out;
}

// ---------- The Books tab from the server ----------
// The web's Books tab doesn't hold every book: the server works the shelves out with the rules
// above and sends just their cards, and each full list comes a page at a time.

/** What Books' Home needs: each section's first cards, how many it has in all, and More like's title. */
export interface BookHome {
  /** Every book you can see, for the empty state and All books' count. */
  total: number;
  shelves: Record<ShelfId, BookSummary[]>;
  /** All books' first cards, newest added first; another sort asks for its own. */
  all: BookSummary[];
  /** Books on each shelf. Nothing shows them since 1.11; kept for older apps until 2.0. */
  counts: Record<BookSectionId, number>;
  likeTitle: string;
  /** Any book is in a series, so the Series tab has something to show. */
  hasSeries: boolean;
}

/** A shelf's books; one whose rule fails comes back empty and hides, so the rest of the tab still shows. */
function safeShelf(id: ShelfId, books: BookSummary[], day: string): BookSummary[] {
  try {
    return shelfBooks(id, books, day);
  } catch {
    return [];
  }
}

export function bookHome(books: BookSummary[], day: string): BookHome {
  const shelves = {} as Record<ShelfId, BookSummary[]>;
  const counts = { all: books.length } as Record<BookSectionId, number>;
  for (const id of SHELF_IDS) {
    const list = safeShelf(id, books, day);
    counts[id] = list.length;
    shelves[id] = list.slice(0, SHELF_SIZE);
  }
  let likeTitle = SHELF_TITLES.like;
  try {
    likeTitle = shelfTitle("like", books);
  } catch {
    // The plain title stands.
  }
  return { total: books.length, shelves, all: sortBooks(books, "added").slice(0, SHELF_SIZE), counts, likeTitle, hasSeries: books.some((b) => b.series) };
}

/** Which books a paged list holds, and in what order. One of these at a time. */
export interface BookListQuery {
  /** All books in this order; the other lists have their own. */
  sort?: BookSort;
  /** A shelf's full list; `day` (YYYY-MM-DD) seeds Not started's shuffle. */
  shelf?: ShelfId;
  day?: string;
  finished?: boolean;
  author?: string;
  series?: string;
}

export function bookList(books: BookSummary[], q: BookListQuery): BookSummary[] {
  if (q.shelf) return safeShelf(q.shelf, books, q.day ?? "");
  if (q.finished) return books.filter((b) => b.progress?.finished).sort((a, b) => b.progress!.updatedAt - a.progress!.updatedAt);
  if (q.series !== undefined) return books.filter((b) => b.series === q.series).sort(bySeriesOrder);
  if (q.author !== undefined) return books.filter((b) => b.author === q.author);
  return sortBooks(books, q.sort ?? "added");
}

/** An author or a series with its books in the order they show: a row of the Authors or Series tab. */
export interface BookGroup {
  name: string;
  books: BookSummary[];
}

export function bookGroups(books: BookSummary[], by: "author" | "series"): BookGroup[] {
  return by === "author"
    ? groupBy(books, (b) => b.author).map(([name, items]) => ({ name, books: sortBooks(items, "author") }))
    : groupBy(books, (b) => b.series).map(([name, items]) => ({ name, books: [...items].sort(bySeriesOrder) }));
}
