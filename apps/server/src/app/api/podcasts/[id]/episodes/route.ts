import { requireUser } from "@/server/auth";
import { getContext } from "@/server/context";
import { HttpError, json, jsonWithEtag, pageParams, queryText, route } from "@/server/http";
import { isSubscribed, listEpisodes, pageEpisodes, shortNotes } from "@/server/podcasts/queries";

/**
 * A show's episodes, newest first. `?short=1` cuts the notes for list rows (see
 * `descriptionCut`); `?limit=N` returns just the newest N.
 *
 * With `?cursor=` it answers a page at a time (Page<EpisodeDto>): `order=oldest` turns it round,
 * `filter=unplayed` leaves out finished ones and `q=` searches titles and the start of the notes.
 */
export const GET = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const ctx = await getContext();
  const user = requireUser(ctx, req);
  const id = (await params).id;
  if (!isSubscribed(ctx.sqlite, id, user.id)) throw new HttpError(404, "Podcast not found.");
  const url = new URL(req.url);
  const query = url.searchParams;
  const short = query.get("short") === "1";
  const paged = pageParams(url);
  if (paged) {
    const page = pageEpisodes(
      ctx.sqlite,
      id,
      user.id,
      { oldest: query.get("order") === "oldest", unplayed: query.get("filter") === "unplayed", q: queryText(url, "q")?.trim() || null },
      paged.cursor,
      paged.limit,
    );
    return json(short ? { ...page, items: shortNotes(page.items) } : page);
  }
  const limitParam = query.get("limit");
  const limit = limitParam === null ? -1 : Number(limitParam);
  if (limitParam !== null && !(Number.isInteger(limit) && limit > 0)) throw new HttpError(400, "limit has to be a whole number above 0.");
  const episodes = listEpisodes(ctx.sqlite, id, user.id, limit);
  return jsonWithEtag(req, short ? shortNotes(episodes) : episodes);
});
