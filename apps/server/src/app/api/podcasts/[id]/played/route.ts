import { requireUser } from "@/server/auth";
import { getContext } from "@/server/context";
import { HttpError, json, route } from "@/server/http";
import { isSubscribed } from "@/server/podcasts/queries";
import { markShowPlayed } from "@/server/progress";

type Ctx = { params: Promise<{ id: string }> };

/** Marks every episode of a show you follow played, except `?keep=` (the one playing); `previous` is for Undo. */
export const POST = route<Ctx>(async (req, { params }) => {
  const ctx = await getContext();
  const user = requireUser(ctx, req);
  const id = (await params).id;
  if (!isSubscribed(ctx.sqlite, id, user.id)) throw new HttpError(404, "Podcast not found.");
  return json({ previous: markShowPlayed(ctx, user.id, id, new URL(req.url).searchParams.get("keep")) });
});
