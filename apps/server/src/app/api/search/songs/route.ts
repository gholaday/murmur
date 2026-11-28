import { ROW_PAGE, searchQuerySchema } from "@murmur/shared";
import { requireUser } from "@/server/auth";
import { getContext } from "@/server/context";
import { json, pageParams, queryText, route } from "@/server/http";
import { searchSongs } from "@/server/search";

/** The songs a search finds, a page at a time (Page<TrackDto>): what Search's Songs carries on with past its first results. */
export const GET = route(async (req) => {
  const ctx = await getContext();
  const user = requireUser(ctx, req);
  const url = new URL(req.url);
  const { q } = searchQuerySchema.parse({ q: queryText(url, "q") });
  const paged = pageParams(url) ?? { cursor: "", limit: ROW_PAGE };
  return json(searchSongs(ctx, user.id, q, paged.cursor, paged.limit));
});
