import { albumsByArtist, type ArtistWithAlbums, GROUP_PAGE, pageOf } from "@murmur/shared";
import { requireUser } from "@/server/auth";
import { getContext } from "@/server/context";
import { hiddenFor, visibleAlbums, visibleArtists } from "@/server/hidden";
import { json, jsonWithEtag, pageParams, route } from "@/server/http";
import { listAlbums, listArtists } from "@/server/music/queries";

/**
 * Album artists, A to Z, leaving out ones you hid. With `?cursor=` it answers a page at a time,
 * each artist with their albums (Page<ArtistWithAlbums>). An old `?scope=` is ignored (gone in 2.0).
 */
export const GET = route(async (req) => {
  const ctx = await getContext();
  const user = requireUser(ctx, req);
  const hidden = hiddenFor(ctx, user.id);
  const artists = visibleArtists(listArtists(ctx), hidden);
  const paged = pageParams(new URL(req.url), GROUP_PAGE);
  if (!paged) return jsonWithEtag(req, artists);
  const page = pageOf(artists, (a) => a.id, paged.cursor, paged.limit);
  const albums = albumsByArtist(visibleAlbums(await listAlbums(ctx, user.id, "added"), hidden));
  return json({ ...page, items: page.items.map((a): ArtistWithAlbums => ({ ...a, albums: albums.get(a.id) ?? [] })) });
});
