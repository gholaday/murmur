import { useState } from "react";
import { Linking, Pressable, useWindowDimensions, View } from "react-native";
import { router } from "expo-router";
import * as Clipboard from "expo-clipboard";
import {
  apiPaths,
  type EpisodeWithShow,
  errorText,
  plural,
  PODCAST_SORT_LABEL,
  type PodcastDetail,
  type PodcastSort,
  type PodcastSummary,
  type ProgressItem,
  shortDate,
} from "@murmur/shared/client";
import { api } from "@/lib/api";
import { invalidateListening, keys } from "@/lib/data";
import { selectHaptic, withLongPressHaptic } from "@/lib/haptics";
import { queryClient } from "@/lib/query";
import { createStore } from "@/lib/store";
import { getPlayerState, refreshUpNext } from "@/player/engine";
import { toast } from "./toast";
import { fonts, mixColor, useTheme } from "@/theme";
import { Cover } from "./cover";
import { EpisodeActions, useEpisodePlay } from "./episode-row";
import { HeroBones, ItemHero, MetaLine } from "./hero";
import { CheckIcon, LockIcon, PlusIcon } from "./icons";
import { PAD } from "./library";
import { Mixer, useNowPlaying } from "./mixer";
import { ActionButton } from "./music";
import { ConfirmSheet, Sheet, SheetItem, useCardMenu, useMenuIdle } from "./sheet";
import { Bone, ListRowBone, Skeleton, TabBones } from "./skeleton";
import { ACTION_HEIGHT, NumberBadge, Text } from "./ui";

// The Shows tab's sort, kept for the whole session.
const sortStore = createStore<PodcastSort>("latest");
const setSort = sortStore.set;
export const useSort = sortStore.useValue;

export function SortSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const current = useSort();
  return (
    <Sheet open={open} onClose={onClose} title="Sort podcasts">
      {(Object.keys(PODCAST_SORT_LABEL) as PodcastSort[]).map((s) => (
        <SheetItem
          key={s}
          label={PODCAST_SORT_LABEL[s]}
          active={s === current}
          onPress={() => {
            setSort(s);
            onClose();
          }}
        />
      ))}
    </Sheet>
  );
}

/** Every new episode. Continue listening has no full list. */
export function openNewEpisodes() {
  router.push("/podcast-list");
}

/**
 * The top of a show's page, laid out like a book's: cover, title, author and the facts line
 * (episodes, the latest one, a private feed). A subscribed show has a quiet check on the cover's
 * corner that asks to unsubscribe; a search preview puts Subscribe below instead (SubscribeButton).
 */
export function ShowHero({
  cover,
  color,
  title,
  author,
  episodeCount,
  latestPublishedAt,
  privateFeed,
  onUnsubscribe,
}: {
  cover: string | null;
  color: string | null;
  title: string;
  author: string | null;
  episodeCount: number;
  latestPublishedAt: number | null;
  privateFeed?: boolean;
  /** Subscribed: shows the corner check, which calls this (it asks first). */
  onUnsubscribe?: () => void;
}) {
  const t = useTheme();
  return (
    <>
      <ItemHero
        cover={cover}
        color={color}
        title={title}
        corner={
          onUnsubscribe ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Subscribed. Unsubscribe"
              onPress={onUnsubscribe}
              hitSlop={6}
              style={({ pressed }) => ({
                width: 32,
                height: 32,
                borderRadius: 16,
                alignItems: "center",
                justifyContent: "center",
                // Dark in both themes, like the web's, so it reads on any cover.
                backgroundColor: "rgba(11, 11, 13, 0.55)",
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <CheckIcon size={16} color="#fff" />
            </Pressable>
          ) : undefined
        }
      >
        {author ? (
          <Text variant="small" numberOfLines={1} style={{ color: t.text2, textAlign: "center" }}>
            {author}
          </Text>
        ) : null}
        <MetaLine>
          <Text variant="small">{plural(episodeCount, "episode")}</Text>
          {latestPublishedAt ? <Text variant="small">Latest {shortDate(latestPublishedAt)}</Text> : null}
          {/* A personal feed, so the server never sends it for ad detection. */}
          {privateFeed ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <LockIcon size={12} color={t.muted} />
              <Text variant="small">Private</Text>
            </View>
          ) : null}
        </MetaLine>
      </ItemHero>
    </>
  );
}

/** Where a book has Play, on a search preview. */
export function SubscribeButton({ busy, onPress }: { busy: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", marginTop: 22 }}>
      <ActionButton
        label={busy ? "Subscribing…" : "Subscribe"}
        primary
        icon={<PlusIcon size={20} color={t.onAccent} />}
        onPress={busy ? undefined : onPress}
      />
    </View>
  );
}

/**
 * A podcast page while the show loads: the hero (and a preview's Subscribe button), two lines of
 * description, the tabs, then episode rows.
 */
export function ShowHeroBones({ preview }: { preview?: boolean }) {
  return (
    <Skeleton>
      <HeroBones />
      {preview ? <Bone height={ACTION_HEIGHT} radius={ACTION_HEIGHT / 2} style={{ marginTop: 22 }} /> : null}
      <View style={{ marginTop: 18, gap: 8 }}>
        <Bone width="90%" height={14} />
        <Bone width="60%" height={14} />
      </View>
      <TabBones widths={preview ? [66, 62] : [66, 64, 62]} gap={20} style={{ marginTop: 14 }} />
      <EpisodeRowBones />
    </Skeleton>
  );
}

/** Episode rows while a podcast's episodes load. */
export function EpisodeRowBones({ count = 4 }: { count?: number }) {
  return Array.from({ length: count }, (_, i) => <ListRowBone key={i} thumb={0} lines={3} />);
}

/** Width of a Continue listening card: wide, with the next one peeking in at the edge. */
export function useContinueWidth() {
  const { width } = useWindowDimensions();
  return Math.min(290, width - PAD * 2 - 40);
}

/**
 * An episode you're part way through, on Home's Continue listening shelf: the show's cover, its
 * name and the episode, then Play with the time left and the episode's actions. Tinted with the show's colour.
 */
export function ContinueCard({ episode, width }: { episode: EpisodeWithShow; width: number }) {
  const t = useTheme();
  const play = useEpisodePlay(episode);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${episode.title}, ${episode.podcastTitle}`}
      accessibilityHint="Opens the podcast"
      onPress={() => router.push(`/show/${episode.podcastId}`)}
      style={({ pressed }) => ({
        width,
        padding: 12,
        gap: 12,
        borderRadius: 14,
        justifyContent: "space-between",
        backgroundColor: mixColor(episode.podcastCoverColor ?? t.accent, t.surface, 0.15),
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Cover
          path={episode.podcastCoverHash ? apiPaths.podcastCoverUrl(episode.podcastId, episode.podcastCoverHash, 200) : null}
          title={episode.podcastTitle}
          color={episode.podcastCoverColor}
          size={64}
          radius={10}
        />
        <View style={{ flex: 1, gap: 2 }}>
          <Text numberOfLines={1} style={{ fontFamily: fonts.bold, fontSize: 13, color: t.text2 }}>
            {episode.podcastTitle}
          </Text>
          <Text variant="bodyStrong" numberOfLines={2} style={{ fontSize: 15, lineHeight: 20 }}>
            {episode.title}
          </Text>
        </View>
      </View>
      <EpisodeActions episode={episode} play={play} />
    </Pressable>
  );
}

/** Unsubscribes, and takes the show out of your lists and Up Next. The toast says so. */
export async function unsubscribeShow(show: { id: string; title: string }) {
  await api(apiPaths.podcast(show.id), { method: "DELETE" });
  void queryClient.invalidateQueries({ queryKey: keys.podcasts });
  void queryClient.invalidateQueries({ queryKey: keys.newEpisodes });
  void queryClient.invalidateQueries({ queryKey: keys.continueEpisodes });
  void refreshUpNext();
  toast.show(`Unsubscribed from ${show.title}`);
}

/** After a change to a show's progress: its page, the lists and the counts. */
function refreshShow(showId: string) {
  invalidateListening();
  void queryClient.invalidateQueries({ queryKey: keys.podcast(showId) });
  void queryClient.invalidateQueries({ queryKey: keys.podcasts });
}

/**
 * Marks every episode of a show played, then says how many with Undo, which puts each one back
 * where it was, newer than the mark, in batches the server takes. Like the web's.
 */
async function markAllPlayed(show: { id: string }) {
  // The loaded episode keeps its place, as the other marks leave it to the player.
  const item = getPlayerState().item;
  const keep = item?.type === "episode" ? item.id : undefined;
  const { previous } = await api<{ previous: ProgressItem[] }>(apiPaths.podcastPlayed(show.id, keep), { method: "POST" });
  refreshShow(show.id);
  if (!previous.length) return toast.show("Everything here was already played");
  toast.show(`Marked ${plural(previous.length, "episode")} played`, {
    duration: 6000,
    action: {
      label: "Undo",
      onPress: () => {
        // `previous` carries the server's time of the mark; past it, so a phone clock behind the server's still wins.
        const now = Date.now();
        void (async () => {
          for (let i = 0; i < previous.length; i += 500) {
            const items = previous.slice(i, i + 500).map((p) => ({ ...p, updatedAt: Math.max(now, p.updatedAt + 1) }));
            await api(apiPaths.progress, { method: "PUT", body: { items } });
          }
        })().then(
          () => refreshShow(show.id),
          (err: unknown) => toast.error(errorText(err)),
        );
      },
    },
  });
}

/** A show with what its page knows: the website and feed, which a card has only once the page was opened. */
type ShowRef = PodcastSummary & Partial<Pick<PodcastDetail, "link" | "feedUrl">>;

/**
 * A show's menu, the same from its card's long press and its page's ⋯ (like the web's): Check for
 * new episodes, Mark all played (which asks first), then the website and Copy feed URL where
 * they're known, then Unsubscribe, which asks first. `onUnsubscribed` runs once that's done (the
 * page leaves).
 */
export function ShowActions({
  show,
  open,
  onClose,
  onIdle,
  onUnsubscribed,
}: {
  show: ShowRef;
  open: boolean;
  onClose: () => void;
  onIdle?: () => void;
  onUnsubscribed?: () => void;
}) {
  const [confirming, setConfirming] = useState<"unsubscribe" | "played" | null>(null);
  useMenuIdle(open || !!confirming, onIdle);
  const then = (fn: () => Promise<unknown> | void) => () => {
    onClose();
    Promise.resolve()
      .then(fn)
      .catch((err: unknown) => toast.error(errorText(err)));
  };
  return (
    <>
      <Sheet open={open} onClose={onClose} title={show.title}>
        <SheetItem
          label="Check for new episodes"
          onPress={then(async () => {
            await api(apiPaths.podcastRefresh(show.id), { method: "POST" });
            invalidateListening();
            void queryClient.invalidateQueries({ queryKey: keys.podcast(show.id) });
            toast.show("Checked for new episodes");
          })}
        />
        <SheetItem label="Mark all played" onPress={then(() => setConfirming("played"))} />
        {show.link ? <SheetItem label="Podcast website" onPress={then(() => Linking.openURL(show.link!))} /> : null}
        {show.feedUrl ? (
          <SheetItem
            label="Copy feed URL"
            onPress={then(async () => {
              await Clipboard.setStringAsync(show.feedUrl!);
              toast.show("Feed URL copied");
            })}
          />
        ) : null}
        <SheetItem label="Unsubscribe" danger onPress={then(() => setConfirming("unsubscribe"))} />
      </Sheet>
      <ConfirmSheet
        open={confirming === "played"}
        title={`Mark all of ${show.title} played?`}
        message="Every episode leaves Unplayed and New episodes."
        confirmLabel="Mark all played"
        onConfirm={() => {
          selectHaptic();
          markAllPlayed(show).catch((err: unknown) => toast.error(errorText(err, "Couldn't mark them played.")));
        }}
        onClose={() => setConfirming(null)}
      />
      <UnsubscribeSheet show={show} open={confirming === "unsubscribe"} onClose={() => setConfirming(null)} after={onUnsubscribed} />
    </>
  );
}

/** Asks before unsubscribing; `after` runs once it's done (the show's page leaves). */
export function UnsubscribeSheet({ show, open, onClose, after }: { show: PodcastSummary; open: boolean; onClose: () => void; after?: () => void }) {
  return (
    <ConfirmSheet
      open={open}
      title={`Unsubscribe from ${show.title}?`}
      message="Your listening history for this podcast is removed from your lists."
      confirmLabel="Unsubscribe"
      danger
      onConfirm={() => {
        selectHaptic();
        onClose();
        unsubscribeShow(show).then(after, (err: unknown) => toast.error(errorText(err, "Couldn't unsubscribe.")));
      }}
      onClose={onClose}
    />
  );
}

/** A followed show's card. A long press opens its menu, like every other card. */
export function ShowCard({ show, width }: { show: PodcastSummary; width: number }) {
  const t = useTheme();
  const now = useNowPlaying((s) => s.item?.type === "episode" && s.item.podcastId === show.id);
  const menu = useCardMenu();
  // The website and feed, if the show's page was opened.
  const detail = menu.shown ? queryClient.getQueryData<PodcastDetail>(keys.podcast(show.id)) : undefined;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={show.unplayedCount ? `${show.title}, ${show.unplayedCount} unplayed` : show.title}
      accessibilityActions={[{ name: "longpress", label: "Options" }]}
      onAccessibilityAction={menu.show}
      onPress={() => router.push(`/show/${show.id}`)}
      onLongPress={withLongPressHaptic(menu.show)}
      style={({ pressed }) => ({ width, gap: 6, opacity: pressed ? 0.75 : 1 })}
    >
      {menu.shown ? (
        <ShowActions show={{ ...show, link: detail?.link, feedUrl: detail?.feedUrl }} open={menu.open} onClose={menu.close} onIdle={menu.idle} />
      ) : null}
      <View>
        <Cover path={show.coverHash ? apiPaths.podcastCoverUrl(show.id, show.coverHash, 200) : null} title={show.title} color={show.coverColor} />
        {show.unplayedCount > 0 ? (
          <NumberBadge
            value={show.unplayedCount > 99 ? "99+" : show.unplayedCount}
            style={{ position: "absolute", top: 6, right: 6 }}
          />
        ) : null}
        {now ? <Mixer playing={now === "playing"} /> : null}
      </View>
      <Text variant="bodyStrong" numberOfLines={2} style={{ fontSize: 13, color: now ? t.accent : t.text }}>
        {show.title}
      </Text>
      {show.lastError ? (
        <Text variant="small" style={{ color: t.danger }}>
          Feed problem
        </Text>
      ) : null}
    </Pressable>
  );
}
