"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiPaths, errorText, plural, type PodcastDetail, type PodcastSummary, type ProgressItem } from "@murmur/shared/client";
import { api } from "../api";
import { CardMenu, MenuItem } from "../card-menu";
import { ConfirmSheet } from "../sheet";
import { usePlayerSelect } from "../player/engine";
import { putBack } from "../progress";
import { toast } from "../toast";

type Choose = (fn: () => unknown) => () => void;

/**
 * A show's menu, the same on its card and its page: Check for new episodes, Mark all played (which
 * asks first), then the website and Copy feed URL where they're known (the page), then Unsubscribe,
 * which asks first.
 */
export function PodcastMenuItems({
  podcast,
  choose,
  markAll,
  unsubscribe,
}: {
  podcast: PodcastSummary & Partial<Pick<PodcastDetail, "link" | "feedUrl">>;
  choose: Choose;
  markAll: () => void;
  unsubscribe: () => void;
}) {
  const router = useRouter();
  return (
    <>
      <MenuItem
        onClick={choose(async () => {
          // The menu closes at once, so the toast says it's under way, then becomes the result.
          const id = `check-${podcast.id}`;
          toast("Checking for new episodes…", { id, duration: Infinity });
          try {
            await api(apiPaths.podcastRefresh(podcast.id), { method: "POST" });
          } catch (err) {
            toast.dismiss(id);
            throw err;
          }
          toast("Checked for new episodes", { id, duration: 4000 });
          router.refresh();
        })}
      >
        Check for new episodes
      </MenuItem>
      <MenuItem onClick={choose(markAll)}>Mark all played</MenuItem>
      {podcast.link ? <MenuItem onClick={choose(() => window.open(podcast.link!, "_blank", "noreferrer"))}>Podcast website</MenuItem> : null}
      {podcast.feedUrl ? (
        <MenuItem onClick={choose(() => navigator.clipboard?.writeText(podcast.feedUrl!).then(() => toast("Feed URL copied")))}>Copy feed URL</MenuItem>
      ) : null}
      <MenuItem danger onClick={choose(unsubscribe)}>
        Unsubscribe
      </MenuItem>
    </>
  );
}

/** Asks before unsubscribing; `after` runs once it's done (the show's page leaves). */
export function UnsubscribeSheet({ podcast, open, onClose, after }: { podcast: PodcastSummary; open: boolean; onClose: () => void; after?: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <ConfirmSheet
      open={open}
      title={`Unsubscribe from ${podcast.title}?`}
      message="Your listening history for this podcast is removed from your lists."
      confirmLabel="Unsubscribe"
      busy={busy}
      onConfirm={async () => {
        setBusy(true);
        try {
          await api(apiPaths.podcast(podcast.id), { method: "DELETE" });
          toast(`Unsubscribed from ${podcast.title}`);
          onClose();
          after?.();
          router.refresh();
        } catch (err) {
          toast.error(errorText(err, "Couldn't unsubscribe."));
          onClose();
        } finally {
          setBusy(false);
        }
      }}
      onClose={onClose}
    />
  );
}

/**
 * Asks before marking every episode of a show played, then says how many with Undo, which puts
 * each one back where it was. The episode in the player is left alone: the player saves it.
 */
export function MarkAllPlayedSheet({ podcast, open, onClose }: { podcast: PodcastSummary; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const playing = usePlayerSelect((p) => (p.item?.type === "episode" ? p.item.id : null));
  return (
    <ConfirmSheet
      open={open}
      title={`Mark all of ${podcast.title} played?`}
      message="Every episode leaves Unplayed and New episodes."
      confirmLabel="Mark all played"
      danger={false}
      busy={busy}
      onConfirm={async () => {
        setBusy(true);
        try {
          const { previous } = await api<{ previous: ProgressItem[] }>(apiPaths.podcastPlayed(podcast.id, playing ?? undefined), { method: "POST" });
          onClose();
          router.refresh();
          if (!previous.length) return toast("Everything here was already played");
          toast(`Marked ${plural(previous.length, "episode")} played`, {
            duration: 6000,
            action: {
              label: "Undo",
              onClick: () => void putBack(previous).then(() => router.refresh(), (err: unknown) => toast.error(errorText(err))),
            },
          });
        } catch (err) {
          toast.error(errorText(err, "Couldn't mark them played."));
          onClose();
        } finally {
          setBusy(false);
        }
      }}
      onClose={onClose}
    />
  );
}

/** A show card's ⋯ and right-click menu. */
export function PodcastCardMenu({ podcast }: { podcast: PodcastSummary }) {
  const [asking, setAsking] = useState<"unsubscribe" | "played" | null>(null);
  return (
    <>
      <CardMenu
        label={podcast.title}
        items={(choose) => <PodcastMenuItems podcast={podcast} choose={choose} markAll={() => setAsking("played")} unsubscribe={() => setAsking("unsubscribe")} />}
      />
      <MarkAllPlayedSheet podcast={podcast} open={asking === "played"} onClose={() => setAsking(null)} />
      <UnsubscribeSheet podcast={podcast} open={asking === "unsubscribe"} onClose={() => setAsking(null)} />
    </>
  );
}
