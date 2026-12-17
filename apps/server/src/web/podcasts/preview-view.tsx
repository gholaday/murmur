"use client";

import { toast } from "../toast";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  duration,
  plural,
  type PodcastPreview,
  type PodcastPreviewEpisode,
  type PodcastSummary,
  ROW_PAGE,
  shortDate,
  apiPaths,
  FALLBACK_TINT,
  SHOW_TABS,
  type ShowTab,
} from "@murmur/shared/client";
import { api } from "../api";
import { Cover } from "../cover";
import { PlusIcon } from "../icons";
import { BackRow, Chip, Chips, HeroBar, Description, EmptyState } from "../ui";
import { MoreLikeList } from "./browse";
import { More, useShown } from "../paged";
import { RowsSkeleton } from "../skeletons";

const NO_EPISODES: PodcastPreview["episodes"] = [];
/** A show you don't follow has no unplayed episodes or bookmarks yet. */
const PREVIEW_TABS = SHOW_TABS.filter((t) => t.id === "episodes" || t.id === "morelike");

/** A podcast from search, read live from its feed, with Subscribe. Episodes can't be played yet. */
export function PreviewView({ preview, error }: { preview?: PodcastPreview; error?: string }) {
  const router = useRouter();
  // The feed came whole; a long one is drawn a page at a time as you scroll.
  const episodes = useShown(preview?.episodes ?? NO_EPISODES, ROW_PAGE);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<ShowTab>("episodes");

  if (!preview) {
    return (
      <>
        <BackRow fallback="/podcasts" />
        <EmptyState title="Couldn't open this podcast">{error}</EmptyState>
      </>
    );
  }

  const subscribe = async () => {
    setBusy(true);
    try {
      const podcast = await api<PodcastSummary>(apiPaths.podcasts, { method: "POST", body: { feedUrl: preview.feedUrl } });
      toast(`Subscribed to ${podcast.title}`);
      // Replace, so back from the new podcast goes to the search, not this preview.
      router.replace(`/podcasts/${podcast.id}`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't subscribe.");
      setBusy(false);
    }
  };

  return (
    <>
      <div className="hero" style={{ "--tint": FALLBACK_TINT.show } as React.CSSProperties}>
        <HeroBar fallback="/podcasts" mini={{ title: preview.title, art: preview.artworkUrl }} />
        <div className="book-hero">
          <Cover src={preview.artworkUrl} color={null} title={preview.title} large />
          <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
            <h1 className="book-title">{preview.title}</h1>
            {preview.author ? <div className="book-narrator">{preview.author}</div> : null}
            <div className="book-meta">
              <span>{plural(preview.episodeCount, "episode")}</span>
              {preview.latestPublishedAt ? <span>Latest {shortDate(preview.latestPublishedAt)}</span> : null}
            </div>
          </div>
        </div>
      </div>

      {/* Where a book has Play; once subscribed, the show's page only marks it with a check on the cover. */}
      <div className="actions">
        <button type="button" className="btn btn-primary btn-big" disabled={busy} onClick={() => void subscribe()}>
          <PlusIcon size={20} />
          <span>{busy ? "Subscribing…" : "Subscribe"}</span>
        </button>
      </div>

      {preview.description ? <Description text={preview.description} longerThan={140} lines={2} /> : null}

      <div className="episodes-head">
        <div className="show-tabs">
          <Chips kind="tabs" label="Episodes view">
            {PREVIEW_TABS.map((t) => (
              <Chip key={t.id} selected={tab === t.id} onClick={() => setTab(t.id)}>
                {t.label}
              </Chip>
            ))}
          </Chips>
        </div>
      </div>

      <div key={tab} className="view-fade">
      {tab === "morelike" ? (
        <MoreLikeList feedUrl={preview.feedUrl} />
      ) : preview.episodes.length === 0 ? (
        <EmptyState title="No episodes yet">New episodes show up here once the feed has them.</EmptyState>
      ) : (
        <div>
          {episodes.shown.map((e) => (
            <PreviewEpisodeRow key={e.guid} episode={e} />
          ))}
          <More more={episodes.more} loadMore={episodes.loadMore} loaded={episodes.shown.length}>
            <RowsSkeleton />
          </More>
        </div>
      )}
      </div>
    </>
  );
}

function PreviewEpisodeRow({ episode }: { episode: PodcastPreviewEpisode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`episode ${open ? "episode-open" : ""}`}>
      <div className="episode-main">
        <button type="button" className="episode-text" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <span className="episode-meta">
            <span className="episode-date">{shortDate(episode.publishedAt)}</span>
            {episode.durationSec ? <span className="episode-date">{duration(episode.durationSec)}</span> : null}
          </span>
          <span className="episode-title">{episode.title}</span>
          {episode.description ? <span className="episode-desc">{episode.description}</span> : null}
        </button>
      </div>
    </div>
  );
}
