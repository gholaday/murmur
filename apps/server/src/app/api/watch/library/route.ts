import { GRID_PAGE, HttpError, pageOf, WATCH_LIST_TABS, WATCH_SORTS, watchItemKey, watchList } from "@murmur/shared";
import { requireUser } from "@/server/auth";
import { getContext } from "@/server/context";
import { hiddenFor, withoutIds } from "@/server/hidden";
import { json, pageParams, route } from "@/server/http";
import { listMovies, listShows } from "@/server/watch/queries";

/**
 * Watch's Movies, Shows or Watched tab a page at a time: `?tab=movies|shows|watched`,
 * `?sort=added|title|year`, leaving out what you hid. Page<WatchItem>.
 */
export const GET = route(async (req) => {
  const ctx = await getContext();
  const user = requireUser(ctx, req);
  const url = new URL(req.url);
  const tab = WATCH_LIST_TABS.find((t) => t === url.searchParams.get("tab"));
  if (!tab) throw new HttpError(400, "tab has to be movies, shows or watched.");
  const sort = WATCH_SORTS.find((s) => s.id === url.searchParams.get("sort"))?.id ?? "added";
  const hidden = hiddenFor(ctx, user.id);
  const [movies, shows] = await Promise.all([tab === "shows" ? [] : listMovies(ctx, user.id), tab === "movies" ? [] : listShows(ctx, user.id)]);
  const paged = pageParams(url, GRID_PAGE) ?? { cursor: "", limit: GRID_PAGE };
  return json(pageOf(watchList(withoutIds(movies, hidden.movies), withoutIds(shows, hidden.shows), tab, sort), watchItemKey, paged.cursor, paged.limit));
});
