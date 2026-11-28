import { BOOK_SORTS, bookList, GRID_PAGE, pageOf, SHELF_IDS } from "@murmur/shared";
import { requireUser } from "@/server/auth";
import { listBooks } from "@/server/books";
import { getContext } from "@/server/context";
import { hiddenFor, visibleBooks } from "@/server/hidden";
import { json, jsonWithEtag, pageParams, queryText, route } from "@/server/http";

/**
 * Every book, newest first, leaving out ones you hid.
 *
 * With `?cursor=` it answers a page at a time (Page<BookSummary>) of one list: `sort=` orders all
 * books; `shelf=` (with `day=YYYY-MM-DD`) is a Home shelf's full list; `finished=1`, `author=`
 * and `series=` narrow it.
 */
export const GET = route(async (req) => {
  const ctx = await getContext();
  const user = requireUser(ctx, req);
  const url = new URL(req.url);
  const books = visibleBooks(await listBooks(ctx, user.id), hiddenFor(ctx, user.id));
  const paged = pageParams(url, GRID_PAGE);
  if (!paged) return jsonWithEtag(req, books);
  const q = url.searchParams;
  const list = bookList(books, {
    sort: BOOK_SORTS.find((s) => s.id === q.get("sort"))?.id,
    shelf: SHELF_IDS.find((s) => s === q.get("shelf")),
    day: q.get("day")?.slice(0, 10),
    finished: q.get("finished") === "1",
    author: queryText(url, "author"),
    series: queryText(url, "series"),
  });
  return json(pageOf(list, (b) => b.id, paged.cursor, paged.limit));
});
