import { playlistMoveSchema } from "@murmur/shared";
import { requireUser } from "@/server/auth";
import { getContext } from "@/server/context";
import { json, readJson, route } from "@/server/http";
import { movePlaylistTrack } from "@/server/music/playlists";

/**
 * Moves one song: `{ trackId, afterId }` puts it just after another, or at the top when `afterId`
 * is null. Reordering a long playlist this way doesn't send every song. Answers with its summary.
 */
export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const ctx = await getContext();
  const user = requireUser(ctx, req);
  const { trackId, afterId } = await readJson(req, playlistMoveSchema);
  return json(movePlaylistTrack(ctx, user.id, (await params).id, trackId, afterId));
});
