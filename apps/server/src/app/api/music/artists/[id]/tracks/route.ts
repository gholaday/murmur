import { requireUser } from "@/server/auth";
import { getContext } from "@/server/context";
import { hiddenFor, visibleArtist } from "@/server/hidden";
import { HttpError, json, route } from "@/server/http";
import { getArtist, tracksOfAlbums } from "@/server/music/queries";

type Ctx = { params: Promise<{ id: string }> };

/** Every song of an artist's for Play and Shuffle: their albums as the page orders them, then what they appear on. */
export const GET = route<Ctx>(async (req, { params }) => {
  const ctx = await getContext();
  const user = requireUser(ctx, req);
  const found = await getArtist(ctx, user.id, (await params).id);
  if (!found) throw new HttpError(404, "Artist not found.");
  const artist = visibleArtist(found, hiddenFor(ctx, user.id));
  return json([...tracksOfAlbums(ctx, user.id, artist.albums.map((a) => a.id)), ...artist.appearsOn]);
});
