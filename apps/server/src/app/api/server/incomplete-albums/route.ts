import { requireAdmin } from "@/server/auth";
import { getContext } from "@/server/context";
import { json, route } from "@/server/http";
import { incompleteAlbums } from "@/server/music/incomplete";

/** Admins: every album with songs missing, by artist (IncompleteAlbum[]). */
export const GET = route(async (req) => {
  const ctx = await getContext();
  const user = requireAdmin(ctx, req);
  return json((await incompleteAlbums(ctx, user.id)).albums);
});
