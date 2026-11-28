import { requireUser } from "@/server/auth";
import { getContext } from "@/server/context";
import { json, jsonWithEtag, pageParams, route } from "@/server/http";
import { listNewEpisodes, pageNewEpisodes, shortNotes } from "@/server/podcasts/queries";

/**
 * Newest unplayed episodes across your shows; `?limit=` up to 200, `?short=1` cuts the notes.
 * With `?cursor=` it answers a page at a time (Page<EpisodeWithShow>), with no end to how far back.
 */
export const GET = route(async (req) => {
  const ctx = await getContext();
  const user = requireUser(ctx, req);
  const url = new URL(req.url);
  const short = url.searchParams.get("short") === "1";
  const paged = pageParams(url);
  if (paged) {
    const page = await pageNewEpisodes(ctx.sqlite, user.id, paged.cursor, paged.limit);
    return json(short ? { ...page, items: shortNotes(page.items) } : page);
  }
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit")) || 50));
  const episodes = await listNewEpisodes(ctx.sqlite, user.id, limit);
  return jsonWithEtag(req, short ? shortNotes(episodes) : episodes);
});
