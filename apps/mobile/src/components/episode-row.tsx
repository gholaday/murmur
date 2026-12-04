import { memo, useState } from "react";
import { Pressable, type StyleProp, type TextStyle, View, type ViewStyle } from "react-native";
import { router } from "expo-router";
import { apiPaths, duration, type EpisodeWithShow, pastStart, shortDate, timeLeft } from "@murmur/shared/client";
import { useBookmarks } from "@/lib/bookmarks";
import { useEpisodeNotes } from "@/lib/data";
import { downloadEpisode, downloadingText, removeDownload, useDownload } from "@/lib/downloads";
import { addToUpNext, currentMarkTarget, episodeToPlayable, isCurrent, isWaiting, markProgress, play, removeWaiting, toggle, useItemPosition, usePlayerSelect } from "@/player/engine";
import { fonts, useTheme } from "@/theme";
import { BookmarkRows, openBookmark } from "./bookmarks";
import { Cover } from "./cover";
import { RoundPlay } from "./hero";
import { BookmarkIcon, DownloadIcon, EnhancedIcon, PlayedIcon, QueueAddIcon } from "./icons";
import { RemoveDownloadSheet } from "./sheet";
import { toast } from "./toast";
import { Caption, IconButton, NumberBadge, Text } from "./ui";

/**
 * One episode: artwork (in lists across podcasts), date and title, a line of description (tap the
 * text for all of it), and Play, the time and its actions always on show underneath. Matches the web's episode row.
 */
export const EpisodeRow = memo(function EpisodeRow({
  episode,
  showThumb = false,
  newCount = 0,
}: {
  episode: EpisodeWithShow;
  /** Lists across podcasts show the artwork and podcast name, which open the podcast. */
  showThumb?: boolean;
  /** When this row stands for a show's new episodes, how many there are; links to the show. */
  newCount?: number;
}) {
  const t = useTheme();
  const play = useEpisodePlay(episode);
  const { played } = play;
  const bookmarks = useBookmarks("episode", episode.id);
  const [open, setOpen] = useState(false);
  const notes = useEpisodeNotes(episode, open);

  const openShow = () => router.push(`/show/${episode.podcastId}`);

  return (
    <View
      style={{
        flexDirection: "row",
        gap: 14,
        alignItems: "flex-start",
        paddingTop: 14,
        paddingBottom: 10,
        borderBottomWidth: 1,
        borderBottomColor: t.line,
      }}
    >
      {showThumb ? (
        <Pressable accessibilityRole="link" accessibilityLabel={episode.podcastTitle} onPress={openShow}>
          <Cover
            path={episode.podcastCoverHash ? apiPaths.podcastCoverUrl(episode.podcastId, episode.podcastCoverHash, 200) : null}
            title={episode.podcastTitle}
            color={episode.podcastCoverColor}
            size={64}
            radius={8}
          />
        </Pressable>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center", columnGap: 10, marginBottom: 3 }}>
          {showThumb ? (
            <Pressable accessibilityRole="link" onPress={openShow} hitSlop={{ top: 8, bottom: 6 }} style={{ flexShrink: 1 }}>
              <Text numberOfLines={1} style={{ fontFamily: fonts.bold, fontSize: 13, color: t.text2 }}>
                {episode.podcastTitle}
              </Text>
            </Pressable>
          ) : null}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Text style={{ fontFamily: fonts.medium, fontSize: 13, color: t.muted }}>{shortDate(episode.publishedAt)}</Text>
            {episode.adsChecked ? (
              <View accessible accessibilityLabel="Checked for ads and chapters">
                <EnhancedIcon size={14} color={t.accent} />
              </View>
            ) : null}
            {bookmarks.length ? (
              <View accessible accessibilityLabel="Has bookmarks">
                <BookmarkIcon size={14} color={t.accent} />
              </View>
            ) : null}
          </View>
          {newCount > 1 ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={`${newCount} new episodes of ${episode.podcastTitle}`}
              onPress={openShow}
              hitSlop={8}
              style={({ pressed }) => ({ marginLeft: "auto", opacity: pressed ? 0.85 : 1 })}
            >
              <NumberBadge value={`${newCount} new`} />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityHint={open ? "Shows less of the description" : "Shows the whole description"}
          onPress={() => setOpen((o) => !o)}
          style={{ gap: 3 }}
        >
          <Text variant="bodyStrong" style={{ fontSize: 15, lineHeight: 20, color: played ? t.muted : t.text }}>
            {episode.title}
          </Text>
          {notes ? (
            <Text numberOfLines={open ? undefined : 1} style={{ fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: t.muted }}>
              {notes}
            </Text>
          ) : null}
        </Pressable>

        {open && bookmarks.length ? (
          <View style={{ paddingTop: 8 }}>
            <Caption style={{ letterSpacing: 0.6 }}>Bookmarks</Caption>
            <BookmarkRows bookmarks={bookmarks} onJump={openBookmark} />
          </View>
        ) : null}

        <EpisodeActions episode={episode} play={play} style={{ marginTop: 6 }} />
      </View>
    </View>
  );
});

/**
 * An episode's buttons: the small round Play with the time beside it, then queue, played and
 * download. Every episode row and Continue listening card shares them.
 */
export function EpisodeActions({
  episode,
  play,
  style,
}: {
  episode: EpisodeWithShow;
  play: ReturnType<typeof useEpisodePlay>;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const { current, finished, dur } = play;
  const queued = usePlayerSelect((s) => isWaiting(s.upNext, { itemType: "episode", itemId: episode.id }));
  const dl = useDownload("podcast", episode.id);
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const ref = { itemType: "episode" as const, itemId: episode.id };

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast.show(done);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const toggleQueue = () =>
    queued
      ? run(async () => removeWaiting(ref), "Removed from queue")
      : run(() => addToUpNext(ref, "last"), "Added to queue");

  // The loaded one is where the player has it, not where the list last heard. The toast, with
  // its Undo, comes from markProgress.
  const togglePlayed = async () => {
    const done = current ? true : !finished;
    const before = (current ? currentMarkTarget() : null) ?? {
      itemType: "episode" as const,
      itemId: episode.id,
      durationSec: dur,
      positionSec: episode.progress?.positionSec ?? 0,
      finished,
    };
    setBusy(true);
    try {
      await markProgress([before], done, done ? "Marked as played" : "Marked as unplayed");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const onDownload = () => {
    if (dl?.status === "done") setConfirmRemove(true);
    else if (dl?.status === "downloading") removeDownload("podcast", episode.id);
    else downloadEpisode(episode);
  };

  return (
    <View style={[{ flexDirection: "row", alignItems: "center", gap: 4 }, style]}>
      {/* The dot, not the ring's room around it, lines up with the text above. */}
      <View style={{ marginLeft: -4 }}>
        <EpisodePlay play={play} />
      </View>
      <EpisodeTime play={play} style={{ marginLeft: 6, marginRight: 10 }} />
      <IconButton small tone="dim" label={queued ? "Remove from queue" : "Add to queue"} on={queued} disabled={busy || current} onPress={() => void toggleQueue()}>
        {(c) => <QueueAddIcon size={20} queued={queued} color={c} />}
      </IconButton>
      <IconButton small tone="dim" label={finished ? "Mark unplayed" : "Mark played"} on={finished} disabled={busy} onPress={() => void togglePlayed()}>
        {(c) => <PlayedIcon size={20} played={finished} color={c} checkColor={t.onAccent} />}
      </IconButton>
      <IconButton
        small
        tone="dim"
        label={dl?.status === "error" ? "Download failed, try again" : dl ? (dl.status === "downloading" ? `${downloadingText(dl)}, tap to cancel` : "Remove download") : "Download"}
        on={dl?.status === "done"}
        onPress={onDownload}
      >
        {(c) =>
          dl?.status === "downloading" ? (
            <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: dl.waiting ? t.muted : t.accent }}>{Math.round(dl.progress * 100)}%</Text>
          ) : (
            <DownloadIcon size={20} color={dl?.status === "error" ? t.danger : c} />
          )
        }
      </IconButton>
      {confirmRemove ? (
        <RemoveDownloadSheet open title={episode.title} onConfirm={() => removeDownload("podcast", episode.id)} onClose={() => setConfirmRemove(false)} />
      ) : null}
    </View>
  );
}

/**
 * What an episode's Play and time show, following the player: only what it needs, so play and pause
 * elsewhere don't re-render every row.
 */
export function useEpisodePlay(episode: EpisodeWithShow) {
  const current = usePlayerSelect((s) => isCurrent(s, "episode", episode.id));
  const playing = usePlayerSelect((s) => current && s.playing);
  const loading = usePlayerSelect((s) => current && s.loading);
  const liveDur = usePlayerSelect((s) => (current ? s.item?.durationSec : null));
  const live = useItemPosition("episode", episode.id) ?? 0;
  const played = !!episode.progress?.finished && !current;
  const dur = liveDur || episode.durationSec || 0;
  const position = current ? live : episode.progress && !episode.progress.finished ? episode.progress.positionSec : 0;
  const started = pastStart(position) && !played && dur > 0;
  return {
    current,
    playing,
    loading,
    played,
    finished: !!episode.progress?.finished,
    dur,
    /** Partway through: how far (0 to 100) for Play's ring, and the time is what's left. */
    pct: started ? Math.min(100, (position / dur) * 100) : null,
    time: dur ? (started ? timeLeft(dur, position) : duration(dur)) : null,
    started,
    // Starting the episode opens the full player; pausing and resuming stay here.
    onPlay: () => {
      if (current) return toggle();
      play(episodeToPlayable(episode), played ? 0 : undefined);
      router.push("/player");
    },
  };
}

/** An episode's small round Play, ringed with how far you are once it's started, like a book's. */
function EpisodePlay({ play: p }: { play: ReturnType<typeof useEpisodePlay> }) {
  return <RoundPlay small playing={p.playing} loading={p.loading} label={p.playing ? "Pause" : p.played ? "Play again" : "Play"} onPress={p.onPlay} progress={p.pct} />;
}

/** How long an episode is, or how long is left (in accent) once it's started, beside Play. */
function EpisodeTime({ play: p, style }: { play: ReturnType<typeof useEpisodePlay>; style?: StyleProp<TextStyle> }) {
  const t = useTheme();
  if (!p.time) return null;
  return (
    <Text numberOfLines={1} style={[{ fontFamily: fonts.bold, fontSize: 12, color: p.started ? t.accent : t.muted }, style]}>
      {p.time}
    </Text>
  );
}
