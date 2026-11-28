import { redirect } from "next/navigation";
import { getContext } from "@/server/context";
import { AdminProvider } from "@/web/admin";
import { getPrefs } from "@/server/prefs";
import { requirePageUser } from "@/server/session";
import { PlayerProvider } from "@/web/player/engine";
import { Shell } from "@/web/shell";
import { QualityPrefProvider } from "@/web/watch/quality-pref";
import { VideoProvider } from "@/web/watch/video-session";

/** Everything behind sign-in shares one player, so audio keeps going between pages. */
export default async function MainLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser();
  const ctx = await getContext();
  const prefs = getPrefs(ctx, user.id);
  // A new account sees the first-run steps once before anything else.
  if (!prefs.onboarded) redirect("/welcome");
  return (
    <AdminProvider isAdmin={user.isAdmin} tmdb={!!ctx.watch.tmdb}>
      <QualityPrefProvider initial={prefs.videoQuality}>
        <PlayerProvider>
          <VideoProvider>
            <Shell tabs={prefs.tabs} stamp={Date.now()}>
              {children}
            </Shell>
          </VideoProvider>
        </PlayerProvider>
      </QualityPrefProvider>
    </AdminProvider>
  );
}
