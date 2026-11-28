import { getContext } from "@/server/context";
import { listContinueEpisodes, listPodcasts, pageNewEpisodes, shortNotes } from "@/server/podcasts/queries";
import { requirePageUser } from "@/server/session";
import { PodcastsView } from "@/web/podcasts/podcasts-view";

export default async function PodcastsPage() {
  const user = await requirePageUser();
  const { sqlite } = await getContext();
  const [podcasts, continueEpisodes, newEpisodes] = await Promise.all([
    listPodcasts(sqlite, user.id),
    listContinueEpisodes(sqlite, user.id, 20),
    // Home groups these by show; the full list carries on from them as you scroll.
    pageNewEpisodes(sqlite, user.id, "", 50),
  ]);
  return (
    <PodcastsView
      podcasts={podcasts}
      continueEpisodes={shortNotes(continueEpisodes)}
      newEpisodes={{ ...newEpisodes, items: shortNotes(newEpisodes.items) }}
    />
  );
}
