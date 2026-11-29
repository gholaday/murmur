import { notFound } from "next/navigation";
import { requirePageUser } from "@/server/session";
import { IncompleteAlbumsView } from "@/web/dashboard/incomplete";

/** Admins only: every album with songs missing. */
export default async function IncompleteAlbumsPage() {
  const user = await requirePageUser();
  if (!user.isAdmin) notFound();
  return <IncompleteAlbumsView />;
}
