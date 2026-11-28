import { notFound } from "next/navigation";
import { ROW_PAGE } from "@murmur/shared";
import { getContext } from "@/server/context";
import { HttpError } from "@/server/http";
import { getPlaylistSummary, pagePlaylistTracks } from "@/server/music/playlists";
import { requirePageUser } from "@/server/session";
import { PlaylistView } from "@/web/music/playlist-view";

export default async function PlaylistPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser();
  const ctx = await getContext();
  const id = (await params).id;
  try {
    // The page carries the playlist's summary and its first songs; the rest load as you scroll.
    const playlist = getPlaylistSummary(ctx, user.id, id);
    return <PlaylistView key={`${playlist.id}:${playlist.updatedAt}`} playlist={playlist} first={pagePlaylistTracks(ctx, user.id, id, "", ROW_PAGE)} />;
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) notFound();
    throw err;
  }
}
