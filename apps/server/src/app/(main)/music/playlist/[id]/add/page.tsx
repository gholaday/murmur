import { notFound } from "next/navigation";
import { getContext } from "@/server/context";
import { HttpError } from "@/server/http";
import { getPlaylistSummary, playlistTrackIds } from "@/server/music/playlists";
import { requirePageUser } from "@/server/session";
import { AddSongsView } from "@/web/music/add-songs";

export default async function AddSongsPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser();
  const ctx = await getContext();
  const id = (await params).id;
  try {
    // The playlist's summary and its songs' ids: enough to mark which songs are already in it.
    return <AddSongsView playlist={getPlaylistSummary(ctx, user.id, id)} trackIds={playlistTrackIds(ctx, user.id, id)} />;
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) notFound();
    throw err;
  }
}
