import { artistPhotoSchema, coverUrlSchema } from "@murmur/shared";
import { requireAdmin, requireUser } from "@/server/auth";
import { getContext } from "@/server/context";
import { coverResponse } from "@/server/cover-response";
import { HttpError, json, readJson, route } from "@/server/http";
import { downloadImage } from "@/server/metadata/edits";
import { setArtistPhoto, setOwnArtistPhoto } from "@/server/music/match";
import { getArtistPhotoHash } from "@/server/music/queries";

type Ctx = { params: Promise<{ id: string }> };

/** The artist's photo, same caching as covers. */
export const GET = route<Ctx>(async (req, { params }) => {
  const ctx = await getContext();
  requireUser(ctx, req);
  return coverResponse(req, getArtistPhotoHash(ctx, (await params).id));
});

/** Uses a photo from the options, or the newest album's cover when `providerId` is null. */
export const PUT = route<Ctx>(async (req, { params }) => {
  const ctx = await getContext();
  requireAdmin(ctx, req);
  const { providerId, imageUrl } = await readJson(req, artistPhotoSchema);
  await setArtistPhoto(ctx, (await params).id, providerId, imageUrl);
  return json({ ok: true });
});

/** Uses their own photo: an uploaded image (multipart field "image") or `{ url }` to download. */
export const POST = route<Ctx>(async (req, { params }) => {
  const ctx = await getContext();
  requireAdmin(ctx, req);
  const id = (await params).id;
  let image: Buffer;
  if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
    const file = (await req.formData()).get("image");
    if (!(file instanceof File)) throw new HttpError(400, "No image was uploaded.");
    image = Buffer.from(await file.arrayBuffer());
  } else {
    image = await downloadImage((await readJson(req, coverUrlSchema)).url);
  }
  await setOwnArtistPhoto(ctx, id, image);
  return json({ ok: true });
});
