import { requireUser } from "@/server/auth";
import { getContext } from "@/server/context";
import { hiddenFor, visibleTracks } from "@/server/hidden";
import { json, jsonWithEtag, pageParams, route } from "@/server/http";
import { listTracks, pageTracks } from "@/server/music/queries";

/**
 * Songs A to Z, or `?q=` to search titles, artists and albums; the whole list stops at 5,000.
 * With `?cursor=` it answers a page at a time (Page<TrackDto>) with no ceiling, however many
 * songs match. An old `?scope=` is ignored (gone in 2.0).
 */
export const GET = route(async (req) => {
  const ctx = await getContext();
  const user = requireUser(ctx, req);
  const url = new URL(req.url);
  const q = url.searchParams.get("q")?.trim().slice(0, 200) || null;
  const hidden = hiddenFor(ctx, user.id);
  const paged = pageParams(url);
  if (paged) return json(pageTracks(ctx, user.id, q, hidden, paged.cursor, paged.limit));
  return jsonWithEtag(req, visibleTracks(listTracks(ctx, user.id, q), hidden));
});
