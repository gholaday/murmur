"use client";

import { useRouter } from "next/navigation";
import { useLeave } from "../hidden";
import { useEffect, useState } from "react";
import { toast } from "../toast";
import {
  apiPaths,
  duration,
  errorText,
  fileDetailParts,
  type MovieDetail,
  pastStart,
  percentDone,
  resolutionLabel,
  timeLeft,
  type VideoFileInfo,
  type VideoQuality,
  versionLabel,
  type WatchPoster,
  FALLBACK_TINT,
} from "@murmur/shared/client";
import { ChevronIcon, PlayedIcon } from "../icons";
import { setFinished } from "../progress";
import { Sheet, SheetItem } from "../sheet";
import { Description, HeroActions, HeroBar, IconButton, RoundPlay, ScrollRow, SectionTitle, SettingsCard } from "../ui";
import { playHref, Poster, PosterCard } from "./cards";
import { useAdmin } from "../admin";
import { MenuSheet } from "../card-menu";
import { WatchEditDialog, type WatchEditTab } from "./edit-sheet";
import { WatchMenuItems } from "./poster-menu";
import { QualityRow, useQualityShown } from "./quality-pick";
import { SubtitleRow } from "./subtitle-pick";
import { readVersion, saveVersion } from "./version-memory";

/** Codecs, size and name of a file, for when something won't play. */
function FileDetails({ file }: { file: VideoFileInfo }) {
  const parts = fileDetailParts(file);
  return (
    <section className="section">
      <h2 className="section-title">File</h2>
      <div className="file-details">
        <span className="video-file-name">{file.fileName}</span>
        <div className="pills">
          {parts.map((p) => (
            <span key={p} className="pill">
              {p}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

/** A row of films on a movie's page: its collection, or ones like it. This film's card is marked. */
function MovieShelf({ id, title, items, current }: { id?: string; title: string; items: WatchPoster[]; current: string }) {
  return (
    <section className="section" id={id}>
      <SectionTitle title={title} />
      <ScrollRow>
        {items.map((p) => (
          <div key={p.id} className={p.id === current ? "card-current" : undefined}>
            <PosterCard kind="movie" id={p.id} title={p.title} year={p.year} posterHash={p.posterHash} color={p.color} watched={p.watched} />
          </div>
        ))}
      </ScrollRow>
    </section>
  );
}

/** A movie: poster, Play or Continue, Mark watched, the description, its versions, its shelves and the file. */
export function MovieView({ movie }: { movie: MovieDetail }) {
  const router = useRouter();
  const leave = useLeave();
  const { tmdb } = useAdmin();
  const [picking, setPicking] = useState(false);
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState<WatchEditTab | null>(null);
  const [versionId, setVersionId] = useState(movie.versionList[0]!.id);
  // Storage only exists in the browser, so this follows the first render.
  useEffect(() => {
    const saved = readVersion(movie.id);
    if (movie.versionList.some((v) => v.id === saved)) setVersionId(saved!);
  }, [movie.id, movie.versionList]);
  /** A converted-video quality picked for this viewing; null means your setting. */
  const [quality, setQuality] = useState<VideoQuality | null>(null);
  const version = movie.versionList.find((v) => v.id === versionId) ?? movie.versionList[0]!;
  const qualityShown = useQualityShown(version.file);
  const finished = !!movie.progress?.finished;
  const position = movie.progress && !finished ? movie.progress.positionSec : 0;
  const started = pastStart(position);
  const posterSrc = movie.posterHash ? apiPaths.movieArtUrl(movie.id, "poster", movie.posterHash) : null;
  const backdropSrc = movie.backdropHash ? apiPaths.movieArtUrl(movie.id, "backdrop", movie.backdropHash) : null;
  // The blurred colour behind the header: the backdrop, else the poster, else a frame from the film.
  const heroArt = backdropSrc ?? posterSrc ?? (version.stillHash ? apiPaths.videoStillUrl(version.id, version.stillHash, "small") : null);
  const res = resolutionLabel(version.file.width, version.file.height);
  const facts = [movie.year, duration(version.durationSec), res].filter(Boolean) as string[];
  const playLabel = started ? `Continue, ${timeLeft(version.durationSec, position)}` : `Play, ${duration(version.durationSec)}`;

  const mark = async (done: boolean) => {
    try {
      await setFinished("video", movie.id, version.durationSec, done);
      toast(done ? "Marked as watched" : "Marked as not watched");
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
            "--tint": movie.color ?? FALLBACK_TINT.page,
            "--art": heroArt ? `url("${heroArt}")` : "none",
          } as React.CSSProperties
        }
      >
        <HeroBar fallback="/watch" onMore={() => setMenu(true)} moreInRow mini={{ title: movie.title, art: posterSrc, artShape: "poster" }} />
        {/* Laid out like a book's page: the collection where a book has its series. */}
        <div className="book-hero">
          <Poster kind="movie" id={movie.id} hash={movie.posterHash} color={movie.color} title={movie.title} sub={movie.year} />
          <div className="book-hero-text">
            {movie.collection ? (
              <div className="book-series">
                <a href="#collection">{movie.collection.name}</a>
              </div>
            ) : null}
            <h1 className="book-title">{movie.title}</h1>
            <div className="book-meta">
              {started ? <span className="book-meta-left">{timeLeft(version.durationSec, position)}</span> : null}
              {facts.map((f) => (
                <span key={f}>{f}</span>
              ))}
            </div>
            <HeroActions
              play={
                <RoundPlay
                  playing={false}
                  label={playLabel}
                  onClick={() => router.push(playHref("movie", movie.id, versionId === movie.versionList[0]!.id ? undefined : versionId, quality))}
                  progress={started ? percentDone(position, version.durationSec) : null}
                />
              }
              end={
                <IconButton label={finished ? "Mark as not watched" : "Mark as watched"} on={finished} onClick={() => void mark(!finished)}>
                  <PlayedIcon played={finished} />
                </IconButton>
              }
              onMore={() => setMenu(true)}
            />
          </div>
        </div>
      </div>

      {movie.description ? <Description text={movie.description} /> : null}

      {movie.versionList.length > 1 || qualityShown || version.file.subtitleTracks.length ? (
        <div style={{ marginTop: 18 }}>
          <SettingsCard>
            {movie.versionList.length > 1 ? (
              <button type="button" className="setting setting-link" onClick={() => setPicking(true)}>
                <span className="setting-title">Version</span>
                <span className="setting-value">
                  <span>{versionLabel(version)}</span>
                  <ChevronIcon />
                </span>
              </button>
            ) : null}
            {qualityShown ? <QualityRow value={quality} onChange={setQuality} /> : null}
            {version.file.subtitleTracks.length ? <SubtitleRow file={version.file} memoryKey={movie.id} /> : null}
          </SettingsCard>
        </div>
      ) : null}

      {movie.collection ? <MovieShelf id="collection" title={movie.collection.name} items={movie.collection.items} current={movie.id} /> : null}
      {movie.similar?.length ? <MovieShelf title="More like this" items={movie.similar} current={movie.id} /> : null}

      <FileDetails file={version.file} />

      <Sheet open={picking} onClose={() => setPicking(false)} title="Version">
        {movie.versionList.map((v) => (
          <SheetItem
            key={v.id}
            active={v.id === versionId}
            onClick={() => {
              setVersionId(v.id);
              saveVersion(movie.id, v.id);
              setPicking(false);
            }}
          >
            <span style={{ flex: 1 }}>{versionLabel(v)}</span>
            <span className="muted small">{duration(v.durationSec)}</span>
          </SheetItem>
        ))}
      </Sheet>

      <MenuSheet
        open={menu}
        onClose={() => setMenu(false)}
        title={movie.title}
        items={(choose) => (
          <WatchMenuItems
            kind="movie"
            id={movie.id}
            title={movie.title}
            after={leave("/watch?tab=movies")}
            watched={finished}
            resume={started}
            playHref={playHref}
            load={async () => movie}
            edit={setEditing}
            choose={choose}
          />
        )}
      />
      {editing ? <WatchEditDialog kind="movie" item={movie} tab={editing} canMatch={tmdb} onClose={() => setEditing(null)} /> : null}
    </>
  );
}
