import { requireAdmin } from "@/server/auth";
import { getContext } from "@/server/context";
import { json, route } from "@/server/http";

/** Starts a music rescan in the background. */
export const POST = route(async (req) => {
  const ctx = await getContext();
  requireAdmin(ctx, req);
  ctx.music.scanner.retryUnreadable();
  void ctx.music.scanner.scan();
  return json({ started: true }, { status: 202 });
});
