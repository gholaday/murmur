import { memo, useCallback, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { apiPaths, episodeLabel, percentDone, plural, resumes, seasonName, showEpisodes, type ShowDetail, timeLeft, type VideoEpisode, type VideoQuality } from "@murmur/shared/client";
import { DownloadIcon, MoreIcon, PlayedIcon } from "@/components/icons";
import { PAD } from "@/components/library";
import { MiniHeadBar, MiniHeadSource, useMiniHead } from "@/components/mini-head";
import { BottomMiniPlayer } from "@/components/mini-player";
import { Empty, NestedFallback, SectionTitle, useBackIfFocused, useBottomPad } from "@/components/page";
import { usePullRefresh } from "@/components/pull-refresh";
import { Card } from "@/components/settings";
import { RemoveDownloadSheet } from "@/components/sheet";
import { HeroActions, HeroBones, HeroIcon, RoundPlay } from "@/components/hero";
import { FadeIn, Skeleton } from "@/components/skeleton";
import { toast } from "@/components/toast";
import { TextTabs } from "@/components/text-tabs";
import { Description, IconButton, Text } from "@/components/ui";
import { ArtBar, QualityRow, qualityShows, startEpisodeDownload, startEpisodesDownload, Still, SubtitleRow, VideoDownloadButton, WatchHero } from "@/components/watch";
import { WatchActions } from "@/components/watch-edit";
import { removeDownload, useDownloads } from "@/lib/downloads";
import { useOnline } from "@/lib/query";
import { episodeSub, markWatched, openVideoPlayer, subtitleTracks, useShow } from "@/lib/watch";
import { fonts, useTheme } from "@/theme";

export default function TvShowScreen() {
  const { id, season } = useLocalSearchParams<{ id: string; season?: string }>();
  const query = useShow(id);
  const [waited] = useState(!query.data);
  if (!query.data) {
    return (
      <NestedFallback>
        {query.isError ? (
          <Empty title="Couldn't load this show">{query.error.message}</Empty>
        ) : (
          <Skeleton>
            <HeroBones poster play />
          </Skeleton>
        )}
      </NestedFallback>
    );
  }
  return (
    <FadeIn when={waited} style={{ flex: 1 }}>
      <ShowView show={query.data} askedSeason={season ? Number(season) : null} refetch={query.refetch} />
    </FadeIn>
  );
}

function mark(list: VideoEpisode[], done: boolean, what: string) {
  markWatched(
    list.map((e) => ({ id: e.id, durationSec: e.durationSec, progress: e.progress })),
    done,
    done ? `Marked ${what} as watched` : `Marked ${what} as not watched`,
  );
}

const markEpisode = (e: VideoEpisode, done: boolean) => mark([e], done, episodeLabel(e.season, e.episode));

/** A show: poster, Continue on the next episode, a tab per season and its episodes. */
function ShowView({ show, askedSeason, refetch }: { show: ShowDetail; askedSeason: number | null; refetch: () => Promise<unknown> }) {
  const t = useTheme();
  const refresh = usePullRefresh(refetch);
  const bottomPad = useBottomPad();
  const [sheet, setSheet] = useState<null | "menu">(null);
  const backIfHere = useBackIfFocused();
  const mini = useMiniHead();
  /** A converted-video quality picked for this viewing; null means your setting. */
  const [quality, setQuality] = useState<VideoQuality | null>(null);
  const online = useOnline();
  const downloads = useDownloads();
  const isSaved = (e: VideoEpisode) => downloads[`show:${e.id}`]?.status === "done";
  const all = showEpisodes(show);
  // Offline, Continue goes to the next downloaded episode from there.
  const upNextAt = all.findIndex((e) => e.id === show.upNextId);
  const upNext = (upNextAt < 0 ? null : online ? all[upNextAt] : all.slice(upNextAt).find(isSaved)) ?? null;
  // What Play starts: the next episode, or with everything watched the show again from the top.
  const toPlay = upNext ?? (online ? all[0] : all.find(isSaved)) ?? null;
  // Quality and subtitles are for the episode Play starts.
  const hasQuality = qualityShows(toPlay?.file);
  const subtitleFile = toPlay && subtitleTracks(toPlay.file).length ? toPlay.file : null;
  const hasSubtitles = !!subtitleFile;
  // Opens on the season you're in, or the one asked for.
  const [season, setSeason] = useState(
    show.seasonList.some((s) => s.season === askedSeason) ? askedSeason! : (upNext?.season ?? show.seasonList[0]?.season ?? 1),
  );
  // Offline, only what's downloaded.
  const episodes = (show.seasonList.find((s) => s.season === season)?.episodes ?? []).filter((e) => online || isSaved(e));

  /** Every episode of the season not downloaded yet, one after another. */
  const downloadSeason = () => {
    const todo = episodes.filter((e) => !downloads[`show:${e.id}`] || downloads[`show:${e.id}`]!.status === "error");
    if (!todo.length) {
      toast.show(`${seasonName(season)} is already downloaded`);
      return;
    }
    toast.show(`Downloading ${plural(todo.length, "episode")}`);
    void startEpisodesDownload(show, todo, quality);
  };
  const seasonDone = episodes.length > 0 && episodes.every((e) => e.progress?.finished);
  const posterPath = show.posterHash ? apiPaths.showArtUrl(show.id, "poster", show.posterHash) : null;
  const backdropPath = show.backdropHash ? apiPaths.showArtUrl(show.id, "backdrop", show.backdropHash) : null;
  const firstStill = all.find((e) => e.stillHash);
  // The blurred colour behind the header: the backdrop, else the poster, else a frame from an episode.
  const art = backdropPath ?? posterPath ?? (firstStill ? apiPaths.videoStillUrl(firstStill.id, firstStill.stillHash!, "small") : null);
  const facts = [show.year, plural(show.seasons, "season"), plural(show.episodes, "episode")].filter((p): p is string => !!p);
  const playPosition = toPlay?.progress && !toPlay.progress.finished ? toPlay.progress.positionSec : 0;
  const playLabel = toPlay ? episodeLabel(toPlay.season, toPlay.episode) : "";
  const resume = resumes(toPlay?.progress);

  // The same function between renders, so the memoised rows don't all redraw.
  const downloadEpisode = useCallback((ep: VideoEpisode) => void startEpisodeDownload(show, ep, quality), [show, quality]);

  const moreButton = (
    <IconButton label="More options" onPress={() => setSheet("menu")} style={{ marginRight: -10 }}>
      <MoreIcon color={t.text} />
    </IconButton>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: PAD, paddingBottom: bottomPad }}
        keyboardShouldPersistTaps="handled"
        onScroll={mini.onScroll}
        scrollEventThrottle={16}
        refreshControl={refresh}
      >
        <MiniHeadSource head={mini}>
          <WatchHero
            kind="show"
            id={show.id}
            title={show.title}
            posterHash={show.posterHash}
            color={show.color}
            art={art}
            facts={facts}
            // What Play starts, once you're into the show.
            lead={upNext && (playPosition > 0 || upNext.id !== all[0]?.id) ? `${playLabel}${playPosition > 0 ? `, ${timeLeft(upNext.durationSec, playPosition)}` : ""}` : null}
            right={moreButton}
          >
            <HeroActions
              play={
                toPlay ? (
                  <RoundPlay
                    playing={false}
                    label={`${resume ? "Continue" : "Play"} ${playLabel}`}
                    onPress={() => openVideoPlayer({ kind: "episode", id: toPlay.id, showId: show.id, quality: quality ?? undefined })}
                    progress={resume ? percentDone(playPosition, toPlay.durationSec) : null}
                  />
                ) : null
              }
              start={
                <SeasonDownload
                  episodes={episodes}
                  title={`${seasonName(season)} of ${show.title}`}
                  onDownload={downloadSeason}
                  onCancel={() => episodes.forEach((e) => downloads[`show:${e.id}`]?.status === "downloading" && removeDownload("show", e.id))}
                  onRemove={() => episodes.forEach((e) => downloads[`show:${e.id}`] && removeDownload("show", e.id))}
                />
              }
              end={
                <HeroIcon
                  label={seasonDone ? `Mark ${seasonName(season)} as not watched` : `Mark ${seasonName(season)} as watched`}
                  on={seasonDone}
                  onPress={() => mark(episodes, !seasonDone, seasonName(season))}
                >
                  {(c) => <PlayedIcon size={24} played={seasonDone} color={c} checkColor={t.onAccent} />}
                </HeroIcon>
              }
            />
          </WatchHero>
        </MiniHeadSource>

        {show.description ? (
          <Description text={show.description} lines={3} longerThan={220} />
        ) : null}

        {hasQuality || hasSubtitles ? (
          <View style={{ marginTop: 18 }}>
            <Card>
              {hasQuality ? <QualityRow value={quality} last={!hasSubtitles} onChange={setQuality} /> : null}
              {subtitleFile ? <SubtitleRow file={subtitleFile} memoryKey={show.id} /> : null}
            </Card>
          </View>
        ) : null}

        {show.seasonList.length > 1 ? (
          <TextTabs
            label="Seasons"
            options={show.seasonList.map((s) => ({ id: s.season, label: seasonName(s.season) }))}
            value={season}
            onPick={setSeason}
            style={{ marginTop: 24, marginBottom: 8 }}
          />
        ) : (
          <SectionTitle title={seasonName(season)} />
        )}
        {episodes.map((e) => (
          <EpisodeRow key={e.id} e={e} quality={quality} onMark={markEpisode} onDownload={downloadEpisode} />
        ))}
      </ScrollView>
      <MiniHeadBar head={mini} title={show.title} art={posterPath} shape="poster" right={moreButton} />

      <BottomMiniPlayer />
      <WatchActions
        kind="show"
        id={show.id}
        title={show.title}
        open={sheet === "menu"}
        onClose={() => setSheet(null)}
        onHidden={backIfHere}
      />
    </View>
  );
}

/**
 * The season's download, beside Play like a movie's: download the rest of the season, its
 * progress across the season (tap to cancel), or all downloaded in accent (tap to remove, asking first).
 */
function SeasonDownload({
  episodes,
  title,
  onDownload,
  onCancel,
  onRemove,
}: {
  episodes: VideoEpisode[];
  title: string;
  onDownload: () => void;
  onCancel: () => void;
  onRemove: () => void;
}) {
  const t = useTheme();
  const downloads = useDownloads();
  const [confirm, setConfirm] = useState(false);
  const list = episodes.map((e) => downloads[`show:${e.id}`]);
  const done = list.length > 0 && list.every((d) => d?.status === "done");
  const going = list.filter((d) => d?.status === "downloading");
  const failed = list.some((d) => d?.status === "error");
  if (going.length) {
    const pct = Math.round((list.reduce((sum, d) => sum + (d?.status === "done" ? 1 : d?.status === "downloading" ? d.progress : 0), 0) / list.length) * 100);
    const waiting = going.every((d) => d?.status === "downloading" && d.waiting);
    return (
      <HeroIcon label={`Downloading, ${pct}%, tap to cancel`} onPress={onCancel}>
        {() => <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: waiting ? t.muted : t.accent }}>{`${pct}%`}</Text>}
      </HeroIcon>
    );
  }
  return (
    <>
      <HeroIcon
        label={done ? "Remove season download" : failed ? "Download failed, try again" : "Download season"}
        on={done}
        onPress={done ? () => setConfirm(true) : onDownload}
      >
        {(c) => <DownloadIcon size={24} color={failed && !done ? t.danger : c} />}
      </HeroIcon>
      <RemoveDownloadSheet open={confirm} title={title} onConfirm={onRemove} onClose={() => setConfirm(false)} />
    </>
  );
}

/** An episode: still with how far you are, number and title, time, and a watched toggle. */
const EpisodeRow = memo(function EpisodeRow({
  e,
  quality,
  onMark,
  onDownload,
}: {
  e: VideoEpisode;
  /** The quality picked on the page, which Play passes on too. */
  quality: VideoQuality | null;
  onMark: (e: VideoEpisode, done: boolean) => void;
  onDownload: (e: VideoEpisode) => void;
}) {
  const t = useTheme();
  const finished = !!e.progress?.finished;
  const position = e.progress && !finished ? e.progress.positionSec : 0;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 8 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Play ${e.title}`}
        onPress={() => openVideoPlayer({ kind: "episode", id: e.id, showId: e.showId, quality: quality ?? undefined })}
        style={({ pressed }) => ({ flex: 1, flexDirection: "row", alignItems: "center", gap: 12, opacity: pressed ? 0.7 : 1 })}
      >
        <View style={{ width: 128, opacity: finished ? 0.6 : 1 }}>
          <Still videoId={e.id} hash={e.stillHash} title={e.title} width={128} />
          {position > 0 ? <ArtBar pct={percentDone(position, e.durationSec)} /> : null}
        </View>
        {/* The text sits along the still's bottom edge. */}
        <View style={{ flex: 1, gap: 2, alignSelf: "stretch", justifyContent: "flex-end" }}>
          <Text variant="bodyStrong" numberOfLines={2} style={{ fontSize: 14, color: finished ? t.muted : t.text }}>
            {e.title}
          </Text>
          <Text variant="small">{episodeSub(e)}</Text>
        </View>
      </Pressable>
      <VideoDownloadButton id={e.id} title={e.title} onDownload={() => onDownload(e)} />
      <IconButton label={finished ? "Mark as not watched" : "Mark as watched"} on={finished} onPress={() => onMark(e, !finished)} style={{ marginRight: -10 }}>
        <PlayedIcon played={finished} color={finished ? t.accent : t.muted} checkColor={t.onAccent} />
      </IconButton>
    </View>
  );
});
