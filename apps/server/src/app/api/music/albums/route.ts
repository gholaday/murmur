import { albumSortSchema, GRID_PAGE, pageOf } from "@murmur/shared";
import { requireUser } from "@/server/auth";
import { getContext } from "@/server/context";
import { hiddenFor, visibleAlbums } from "@/server/hidden";
import { json, jsonWithEtag, pageParams, route } from "@/server/http";
import { listAlbums } from "@/server/music/queries";

/**
 * Albums, `?sort=added|name|artist|year`, leaving out ones you hid; `&liked=1` keeps only the ones
 * you liked. With `?cursor=` it answers a page at a time (Page<AlbumSummary>). An old `?scope=` is
 * ignored (gone in 2.0).
 */
export const GET = route(async (req) => {
  const ctx = await getContext();
  const user = requireUser(ctx, req);
  const url = new URL(req.url);
  const sort = albumSortSchema.parse(url.searchParams.get("sort") ?? undefined);
  const liked = url.searchParams.get("liked") === "1";
  const all = visibleAlbums(await listAlbums(ctx, user.id, sort), hiddenFor(ctx, user.id));
  const albums = liked ? all.filter((a) => a.liked) : all;
  const paged = pageParams(url, GRID_PAGE);
  return paged ? json(pageOf(albums, (a) => a.id, paged.cursor, paged.limit)) : jsonWithEtag(req, albums);
});
