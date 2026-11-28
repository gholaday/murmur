import { bookGroups, GROUP_PAGE, HttpError, pageOf } from "@murmur/shared";
import { requireUser } from "@/server/auth";
import { listBooks } from "@/server/books";
import { getContext } from "@/server/context";
import { hiddenFor, visibleBooks } from "@/server/hidden";
import { json, pageParams, route } from "@/server/http";

/**
 * The Authors or Series tab a page at a time: `?by=author|series`, A to Z, each with its books
 * in the order they show. Page<BookGroup>.
 */
export const GET = route(async (req) => {
  const ctx = await getContext();
  const user = requireUser(ctx, req);
  const url = new URL(req.url);
  const by = url.searchParams.get("by");
  if (by !== "author" && by !== "series") throw new HttpError(400, "by has to be author or series.");
  const books = visibleBooks(await listBooks(ctx, user.id), hiddenFor(ctx, user.id));
  const paged = pageParams(url, GROUP_PAGE) ?? { cursor: "", limit: GROUP_PAGE };
  return json(pageOf(bookGroups(books, by), (g) => g.name, paged.cursor, paged.limit));
});
