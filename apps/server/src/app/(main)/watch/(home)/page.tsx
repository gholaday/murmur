import { apiPaths, FIRST_CARDS, pageOf, WATCH_LIST_TABS, watchItemKey, watchList, watchPosterItems } from "@murmur/shared";
import { getContext } from "@/server/context";
import { hiddenFor, visibleWatchHome, withoutIds } from "@/server/hidden";
import { requirePageUser } from "@/server/session";
import { listMovies, listShows, watchHome } from "@/server/watch/queries";
import { WatchView } from "@/web/watch/watch-view";

/** Movies and shows: Continue watching, Next episodes and Recently added, then the whole collection. */
export default async function WatchPage() {
  const user = await requirePageUser();
  const ctx = await getContext();
  const hidden = hiddenFor(ctx, user.id);
  const [found, allMovies, allShows] = await Promise.all([watchHome(ctx, user.id), listMovies(ctx, user.id), listShows(ctx, user.id)]);
  const home = visibleWatchHome(found, hidden);
  const movies = withoutIds(allMovies, hidden.movies);
  const shows = withoutIds(allShows, hidden.shows);
  // Home's shelves go with the page as cards; Movies, Shows and Watched load a page at a time.
  const items = (posters: Parameters<typeof watchPosterItems>[0] | undefined) => watchPosterItems(posters ?? [], movies, shows);
  return (
    <WatchView
      home={home}
      count={movies.length + shows.length}
      firsts={Object.fromEntries(
        WATCH_LIST_TABS.map((tab) => [apiPaths.watchLibrary(tab, "added"), pageOf(watchList(movies, shows, tab, "added"), watchItemKey, "", FIRST_CARDS)]),
      )}
      shelves={{
        recent: items(home.recentlyAdded),
        nextInCollection: items(home.nextInCollection),
        moreLike: home.moreLike ? { title: home.moreLike.title, items: items(home.moreLike.items) } : null,
        surprise: items(home.surprise),
      }}
    />
  );
}
