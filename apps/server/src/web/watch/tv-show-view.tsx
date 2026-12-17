"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLeave } from "../hidden";
import { useState } from "react";
import { toast } from "../toast";
import {
  apiPaths,
  duration,
  episodeLabel,
  errorText,
  percentDone,
  plural,
  seasonName,
  showResumes,
  type ShowDetail,
  timeLeft,
  type VideoEpisode,
  type VideoQuality,
  FALLBACK_TINT,
} from "@murmur/shared/client";
import { PlayedIcon } from "../icons";
import { setManyFinished } from "../progress";
import { Chip, Chips, Description, HeroActions, HeroBar, IconButton, RoundPlay, SettingsCard } from "../ui";
import { playHref, Poster, Still } from "./cards";
import { useAdmin } from "../admin";
import { MenuSheet } from "../card-menu";
import { WatchEditDialog, type WatchEditTab } from "./edit-sheet";
import { WatchMenuItems } from "./poster-menu";
import { QualityRow, useQualityShown } from "./quality-pick";
import { SubtitleRow } from "./subtitle-pick";

/** An episode row: still with how far you are, title, "S1 E2" with the time, and a watched toggle. */
function EpisodeRow({ e, onMark }: { e: VideoEpisode; onMark: (e: VideoEpisode, done: boolean) => void }) {
  const finished = !!e.progress?.finished;
  const position = e.progress && !finished ? e.progress.positionSec : 0;
  return (
    <div className={`episode-row ${finished ? "watched" : ""}`}>
      <Link className="episode-row-main" href={playHref("episode", e.id)}>
        <div className="card-cover episode-still">
          <Still videoId={e.id} hash={e.stillHash} title={e.title} />
          {position > 0 ? (
            <div className="bar still-bar">
              <div style={{ width: `${percentDone(position, e.durationSec)}%` }} />
            </div>
          ) : null}
        </div>
        <div className="list-row-main">
          <span className="list-row-title">{e.title}</span>
          <span className="list-row-sub">
            {episodeLabel(e.season, e.episode)}, {position > 0 ? timeLeft(e.durationSec, position) : duration(e.durationSec)}
          </span>
        </div>
      </Link>
      <IconButton
        label={finished ? "Mark as not watched" : "Mark as watched"}
        on={finished}
        onClick={() => onMark(e, !finished)}
      >
        <PlayedIcon played={finished} />
      </IconButton>
    </div>
  );
}

/** A show: poster, Continue on the next episode, a tab per season and its episodes. */
export function TvShowView({ show }: { show: ShowDetail }) {
  const router = useRouter();
  const leave = useLeave();
  const { tmdb } = useAdmin();
  const params = useSearchParams();
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState<WatchEditTab | null>(null);
  /** A converted-video quality picked for this viewing; null means your setting. */
  const [quality, setQuality] = useState<VideoQuality | null>(null);
  const all = show.seasonList.flatMap((s) => s.episodes);
  const watchedAll = all.length > 0 && all.every((e) => e.progress?.finished);
  const upNext = all.find((e) => e.id === show.upNextId) ?? null;
  // Opens on the season you're in, or the one asked for.
  const asked = Number(params.get("season"));
  const [season, setSeason] = useState(
    show.seasonList.some((s) => s.season === asked) ? asked : (upNext?.season ?? show.seasonList[0]?.season ?? 1),
  );
  const episodes = show.seasonList.find((s) => s.season === season)?.episodes ?? [];
  const seasonDone = episodes.length > 0 && episodes.every((e) => e.progress?.finished);
  const posterSrc = show.posterHash ? apiPaths.showArtUrl(show.id, "poster", show.posterHash) : null;
  const backdropSrc = show.backdropHash ? apiPaths.showArtUrl(show.id, "backdrop", show.backdropHash) : null;
  const firstStill = all.find((e) => e.stillHash);
  // The blurred colour behind the header: the backdrop, else the poster, else a frame from an episode.
  const heroArt = backdropSrc ?? posterSrc ?? (firstStill ? apiPaths.videoStillUrl(firstStill.id, firstStill.stillHash!, "small") : null);
  const facts = [show.year, plural(show.seasons, "season"), plural(show.episodes, "episode")].filter(Boolean) as string[];
  const upNextPosition = upNext?.progress && !upNext.progress.finished ? upNext.progress.positionSec : 0;
  const resuming = showResumes(show);
  // Play is always there: with everything watched it starts the show again from its first episode.
  const toPlay = upNext ?? all[0] ?? null;
  const qualityShown = useQualityShown(toPlay?.file ?? null);

  const mark = async (list: VideoEpisode[], done: boolean, what: string) => {
    try {
      await setManyFinished(
        list.map((e) => ({ itemType: "video" as const, itemId: e.id, durationSec: e.durationSec })),
        done,
      );
      toast(done ? `Marked ${what} as watched` : `Marked ${what} as not watched`);
      router.refresh();
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  return (
    <>
      <div
        className="hero"
        style={
          {
            "--tint": show.color ?? FALLBACK_TINT.page,
            "--art": heroArt ? `url("${heroArt}")` : "none",
          } as React.CSSProperties
        }
      >
        <HeroBar fallback="/watch" onMore={() => setMenu(true)} moreInRow mini={{ title: show.title, art: posterSrc, artShape: "poster" }} />
        {/* Laid out like a book's page. */}
        <div className="book-hero">
          <Poster kind="show" id={show.id} hash={show.posterHash} color={show.color} title={show.title} sub={show.year} />
          <div className="book-hero-text">
            <h1 className="book-title">{show.title}</h1>
            <div className="book-meta">
              {/* What Play starts, once you're into the show. */}
              {upNext && (upNextPosition > 0 || upNext.id !== all[0]?.id) ? (
                <span className="book-meta-left">
                  {episodeLabel(upNext.season, upNext.episode)}
                  {upNextPosition > 0 ? `, ${timeLeft(upNext.durationSec, upNextPosition)}` : ""}
                </span>
              ) : null}
              {facts.map((f) => (
                <span key={f}>{f}</span>
              ))}
            </div>
            <HeroActions
              play={
                toPlay ? (
                  <RoundPlay
                    playing={false}
                    label={`${resuming ? "Continue" : "Play"} ${episodeLabel(toPlay.season, toPlay.episode)}`}
                    onClick={() => router.push(playHref("episode", toPlay.id, undefined, quality))}
                    progress={upNextPosition > 0 ? percentDone(upNextPosition, toPlay.durationSec) : null}
                  />
                ) : null
              }
              end={
                <IconButton
                  label={seasonDone ? `Mark ${seasonName(season)} as not watched` : `Mark ${seasonName(season)} as watched`}
                  on={seasonDone}
                  onClick={() => void mark(episodes, !seasonDone, seasonName(season))}
                >
                  <PlayedIcon played={seasonDone} />
                </IconButton>
              }
              onMore={() => setMenu(true)}
            />
          </div>
        </div>
      </div>

      {show.description ? <Description text={show.description} /> : null}

      {toPlay && (qualityShown || toPlay.file.subtitleTracks.length) ? (
        <div style={{ marginTop: 18 }}>
          <SettingsCard>
            {qualityShown ? <QualityRow value={quality} onChange={setQuality} /> : null}
            {toPlay.file.subtitleTracks.length ? <SubtitleRow file={toPlay.file} memoryKey={show.id} /> : null}
          </SettingsCard>
        </div>
      ) : null}

      <section className="section">
        {show.seasonList.length > 1 ? (
          <Chips kind="tabs" label="Seasons">
            {show.seasonList.map((s) => (
              <Chip key={s.season} selected={s.season === season} onClick={() => setSeason(s.season)}>
                {seasonName(s.season)}
              </Chip>
            ))}
          </Chips>
        ) : (
          <h2 className="section-title">{seasonName(season)}</h2>
        )}
        <div key={season} className="view-fade">
          {episodes.map((e) => (
            <EpisodeRow key={e.id} e={e} onMark={(ep, done) => mark([ep], done, episodeLabel(ep.season, ep.episode))} />
          ))}
        </div>
      </section>

      <MenuSheet
        open={menu}
        onClose={() => setMenu(false)}
        title={show.title}
        items={(choose) => (
          <WatchMenuItems
            kind="show"
            id={show.id}
            title={show.title}
            after={leave("/watch?tab=shows")}
            watched={watchedAll}
            resume={resuming}
            playHref={playHref}
            load={async () => show}
            edit={setEditing}
            choose={choose}
          />
        )}
      />
      {editing ? <WatchEditDialog kind="show" item={show} tab={editing} canMatch={tmdb} onClose={() => setEditing(null)} /> : null}
    </>
  );
}
