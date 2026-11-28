// Long lists arrive a page at a time: the web and the app ask for the next page as the end of
// the list comes near. A call pages only when it passes `cursor`; without it the endpoint answers
// as it always did, which is what apps from before paging still ask for.

/** One page of a list. `next` goes back as `cursor` for the page after; null on the last page. */
export interface Page<T> {
  items: T[];
  next: string | null;
  /** How many the whole list has, for counts and empty states. */
  total: number;
}

/** Cards per page: divides evenly into rows of 2 to 6, so a page never ends mid-row. */
export const GRID_PAGE = 60;
/** Artists, authors or series per page: each brings a row of cards. */
export const GROUP_PAGE = 20;
/** Rows per page. */
export const ROW_PAGE = 30;
/** What a web page carries of each list it can open, enough to fill the first screen with no wait. */
export const FIRST_CARDS = 24;
export const FIRST_GROUPS = 6;
/** The most one request may ask for: reloading what's already on screen asks for it all at once. */
export const MAX_PAGE = 600;

/** The query for a page: the first when `cursor` is null. Joined to a path with `?` or `&`. */
export function pageQuery(cursor: string | null, limit: number): string {
  return `cursor=${encodeURIComponent(cursor ?? "")}&limit=${limit}`;
}

/** Adds a page's query to a path that may already have one. */
export function pagedPath(path: string, cursor: string | null, limit: number): string {
  return `${path}${path.includes("?") ? "&" : "?"}${pageQuery(cursor, limit)}`;
}

/** A paged answer. A server from before paging ignores `cursor` and sends the whole list: that's one last page. */
export function asPage<T>(body: Page<T> | T[]): Page<T> {
  return Array.isArray(body) ? { items: body, next: null, total: body.length } : body;
}

/**
 * A page cut from a whole list the server already has in order. The cursor names the last item
 * sent and where it was, so the next page starts right after it even when items were added or
 * removed ahead of it. If that item is itself gone, it carries on from where it was: that can
 * repeat an item (which `mergePages` drops) but doesn't skip one.
 */
export function pageOf<T>(items: T[], idOf: (item: T) => string, cursor: string, limit: number): Page<T> {
  let start = 0;
  if (cursor) {
    const cut = cursor.indexOf(".");
    const offset = Number(cursor.slice(0, cut));
    const at = items.findIndex((item) => idOf(item) === cursor.slice(cut + 1));
    start = at >= 0 ? at + 1 : Number.isInteger(offset) && offset > 0 ? Math.min(offset - 1, items.length) : 0;
  }
  const page = items.slice(start, start + limit);
  const end = start + page.length;
  return { items: page, next: end < items.length && page.length ? `${end}.${idOf(page[page.length - 1]!)}` : null, total: items.length };
}

/**
 * Which one item moved between two orders of the same items, or null when nothing did. A drag
 * moves one row, so a long list's reorder can be sent as "this one, after that one".
 */
export function movedKey(before: string[], after: string[]): string | null {
  const first = before.findIndex((k, i) => k !== after[i]);
  if (first < 0) return null;
  // Taking the moved item out of both leaves the same order; it's one of the two at the first difference.
  const without = (list: string[], key: string) => list.filter((k) => k !== key);
  const candidate = after[first]!;
  return without(before, candidate).every((k, i) => k === without(after, candidate)[i]) ? candidate : before[first]!;
}

/** Pages loaded so far, as one list. An item that moved between two loads shows once. */
export function mergePages<T>(pages: Array<Page<T>>, idOf: (item: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const p of pages) {
    for (const item of p.items) {
      const id = idOf(item);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(item);
    }
  }
  return out;
}
