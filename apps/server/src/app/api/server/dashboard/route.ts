import { statsQuerySchema } from "@murmur/shared";
import { requireAdmin } from "@/server/auth";
import { getContext } from "@/server/context";
import { dashboard } from "@/server/dashboard";
import { json, route } from "@/server/http";

/** Admins: who's using the server and how it's doing. `?period=week|month|year|all&today=YYYY-MM-DD&tz=<minutes>`, as for Stats. */
export const GET = route(async (req) => {
  const ctx = await getContext();
  const user = requireAdmin(ctx, req);
  const q = statsQuerySchema.parse(Object.fromEntries(new URL(req.url).searchParams));
  return json(await dashboard(ctx, user.id, q.period, q.today, q.tz));
});
