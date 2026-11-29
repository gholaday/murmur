import { notFound } from "next/navigation";
import { requirePageUser } from "@/server/session";
import { DashboardView } from "@/web/dashboard/dashboard-view";

/** Admins only: who's using the server and how it's doing. */
export default async function DashboardPage() {
  const user = await requirePageUser();
  if (!user.isAdmin) notFound();
  return <DashboardView />;
}
