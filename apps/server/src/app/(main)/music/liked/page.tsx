import { ROW_PAGE } from "@murmur/shared";
import { getContext } from "@/server/context";
import { hiddenFor } from "@/server/hidden";
import { likedSongsSummary } from "@/server/music/playlists";
import { pageLikedTracks } from "@/server/music/queries";
import { requirePageUser } from "@/server/session";
import { PlaylistView } from "@/web/music/playlist-view";

/** Liked songs, laid out as a playlist: newest like first. */
export default async function LikedSongsPage() {
  const user = await requirePageUser();
  const ctx = await getContext();
  const hidden = hiddenFor(ctx, user.id);
  const playlist = likedSongsSummary(ctx, user.id, hidden);
  return <PlaylistView key={`${playlist.updatedAt}:${playlist.trackCount}`} liked playlist={playlist} first={pageLikedTracks(ctx, user.id, hidden, "", ROW_PAGE)} />;
}
