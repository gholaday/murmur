import { playlistAddSchema, playlistRemoveSchema } from "@murmur/shared";
import { requireUser } from "@/server/auth";
import { getContext } from "@/server/context";
import { HttpError, json, pageParams, readJson, route } from "@/server/http";
import { addToPlaylist, appendToPlaylist, pagePlaylistTracks, playlistTrackIds, removeFromPlaylist } from "@/server/music/playlists";

type Ctx = { params: Promise<{ id: string }> };

/**
 * The playlist's songs a page at a time (`?cursor=`, Page<TrackDto>), or with `?ids=1` every
 * song's id in order, which is enough to mark what's already in it.
 */
export const GET = route<Ctx>(async (req, { params }) => {
  const ctx = await getContext();
  const user = requireUser(ctx, req);
  const id = (await params).id;
  const url = new URL(req.url);
  if (url.searchParams.get("ids") === "1") return json(playlistTrackIds(ctx, user.id, id));
  const paged = pageParams(url);
  if (!paged) throw new HttpError(400, "Ask for a page with cursor, or for ids.");
  return json(pagePlaylistTracks(ctx, user.id, id, paged.cursor, paged.limit));
});

/**
 * Adds songs to the end of the playlist. Answers with the whole playlist; with `?brief=1`, just
 * its summary, which is all a long playlist's page needs.
 */
export const POST = route<Ctx>(async (req, { params }) => {
  const ctx = await getContext();
  const user = requireUser(ctx, req);
  const { trackIds } = await readJson(req, playlistAddSchema);
  const id = (await params).id;
  if (new URL(req.url).searchParams.get("brief") === "1") return json(appendToPlaylist(ctx, user.id, id, trackIds));
  return json(addToPlaylist(ctx, user.id, id, trackIds));
});

/** Takes songs out of the playlist: `{ trackIds }`. Answers with its summary. */
export const DELETE = route<Ctx>(async (req, { params }) => {
  const ctx = await getContext();
  const user = requireUser(ctx, req);
  const { trackIds } = await readJson(req, playlistRemoveSchema);
  return json(removeFromPlaylist(ctx, user.id, (await params).id, trackIds));
});
