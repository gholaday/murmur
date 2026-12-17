import { count, eq } from "drizzle-orm";
import { resetPasswordSchema } from "@murmur/shared";
import { hashPassword, requireAdmin } from "@/server/auth";
import { getContext } from "@/server/context";
import { users } from "@/server/db/schema";
import { HttpError, json, readJson, route } from "@/server/http";

/** Sets someone else's password (they forgot theirs) and signs them out on every device. Your own goes through /me/password. */
export const PATCH = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const ctx = await getContext();
  const admin = requireAdmin(ctx, req);
  const id = Number((await params).id);
  if (id === admin.id) throw new HttpError(400, "Change your own password under Account.");
  const { newPassword } = await readJson(req, resetPasswordSchema);
  const target = ctx.db.select().from(users).where(eq(users.id, id)).get();
  if (!target) throw new HttpError(404, "User not found.");
  const hashed = await hashPassword(newPassword);
  ctx.sqlite.transaction(() => {
    ctx.sqlite.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashed, id);
    ctx.sqlite.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
  })();
  return json({ ok: true });
});

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const ctx = await getContext();
  const admin = requireAdmin(ctx, req);
  const id = Number((await params).id);
  if (id === admin.id) throw new HttpError(400, "You can't delete your own account.");
  const target = ctx.db.select().from(users).where(eq(users.id, id)).get();
  if (!target) throw new HttpError(404, "User not found.");
  if (target.isAdmin) {
    const admins = ctx.db.select({ n: count() }).from(users).where(eq(users.isAdmin, true)).get()?.n ?? 0;
    if (admins <= 1) throw new HttpError(400, "There must always be at least one admin.");
  }
  ctx.db.delete(users).where(eq(users.id, id)).run(); // sessions and progress cascade
  return json({ ok: true });
});
