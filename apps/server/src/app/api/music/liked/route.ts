import { requireUser } from "@/server/auth";
import { getContext } from "@/server/context";
import { hiddenFor, visibleAlbums, visibleTracks } from "@/server/hidden";
import { json, pageParams, route } from "@/server/http";
import { likedSongsSummary } from "@/server/music/playlists";
import { likedMusic, pageLikedTracks } from "@/server/music/queries";

/**
 * LikedMusicDto: liked albums, then liked songs, newest first, leaving out ones you hid.
 * With `?cursor=` it answers the liked songs a page at a time (Page<TrackDto>), reading only that page.
 * With `?summary=1`, Liked songs as a playlist (PlaylistSummary).
 */
export const GET = route(async (req) => {
  const ctx = await getContext();
  const user = requireUser(ctx, req);
  const hidden = hiddenFor(ctx, user.id);
  const url = new URL(req.url);
  if (url.searchParams.get("summary") === "1") return json(likedSongsSummary(ctx, user.id, hidden));
  const paged = pageParams(url);
  if (paged) return json(pageLikedTracks(ctx, user.id, hidden, paged.cursor, paged.limit));
  const liked = await likedMusic(ctx, user.id);
  return json({ albums: visibleAlbums(liked.albums, hidden), tracks: visibleTracks(liked.tracks, hidden) });
});
