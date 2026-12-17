"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  albumCover,
  apiPaths,
  errorText,
  type TrackDto,
  albumDiscs,
  type AlbumDetail,
  albumFacts,
  type ArtistDetail,
  FALLBACK_TINT,
  artistImage,
  artistSub,
  guestArtist,
  plural,
  songLength,
  songNumber,
  songArtists,
} from "@murmur/shared/client";
import { useAdmin } from "../admin";
import { Cover } from "../cover";
import { MoreIcon, PauseIcon, PlayIcon, ShuffleIcon } from "../icons";
import { api } from "../api";
import { toast } from "../toast";
import { Credit } from "./credit";
import { MixerBars } from "../mixer";
import { BackRow, HeroActions, HeroBar, IconButton, RoundPlay, SectionTitle } from "../ui";
import { type MusicSource, usePlayerControls, usePlayerSelect } from "../player/engine";
import { MenuItem, MenuSheet } from "../card-menu";
import { HideMenuItem, useLeave } from "../hidden";
import { AlbumMenuItems, useAlbumMenuSheets } from "./album-menu";
import { ArtistPhotoDialog } from "./match";
import { AddButton } from "./add-button";
import { SongMenuButton } from "./song-menu";
import { AlbumCard } from "./music-view";
import { SongRow } from "./song-row";

export function AlbumView({ album }: { album: AlbumDetail }) {
  const leave = useLeave();
  const [menu, setMenu] = useState(false);
  const menuSheets = useAlbumMenuSheets(album);
  const p = usePlayerControls();
  const coverSrc = albumCover(album.id, album.coverHash, 600);
  const source: MusicSource = { kind: "album", refId: album.id, title: album.title, tracks: album.tracks };
  const from = usePlayerSelect((s) => s.isPlayingFrom("album", album.id));
  const nowId = usePlayerSelect((s) => (s.item?.type === "track" ? s.item.id : null));
  const nowHere = nowId !== null && album.tracks.some((t) => t.id === nowId);
  // Only while this album's song is loaded, so other music playing doesn't re-render the list.
  const playing = usePlayerSelect((s) => (from || nowHere) && s.playing);
  // Starting the album opens the full player; pausing and resuming leave it as it is.
  const onPlay = () => {
    if (from) return p.toggle();
    p.playMusic(source, -1);
    p.openPlayer();
  };

  return (
    <>
      {/* Laid out like a book's page: the cover over its title, artist and facts. */}
      <div
        className="hero"
        style={
          {
            "--tint": album.coverColor ?? FALLBACK_TINT.page,
            "--art": coverSrc ? `url("${coverSrc}")` : "none",
          } as React.CSSProperties
        }
      >
        <HeroBar fallback="/music" onMore={() => setMenu(true)} moreInRow mini={{ title: album.title, art: coverSrc }} />
        <div className="book-hero">
          <Cover src={coverSrc} color={album.coverColor} title={album.title} subtitle={album.artist} large />
          <div className="book-hero-text">
            <h1 className="book-title">{album.title}</h1>
            <div className="book-by">
              <Link className="book-author" href={`/music/artist/${album.artistId}`}>
                {album.artist}
              </Link>
            </div>
            <div className="book-meta">
              {albumFacts(album).map((f) => (
                <span key={f}>{f}</span>
              ))}
            </div>
            <HeroActions
              play={<RoundPlay playing={from && playing} label={from ? (playing ? "Pause" : "Continue") : `Play ${album.title}`} onClick={onPlay} />}
              end={<AddButton size={24} target={{ kind: "album", album, tracks: album.tracks }} />}
              onMore={() => setMenu(true)}
            />
          </div>
        </div>
      </div>

      {albumDiscs(album.tracks).map((d) => (
        <section key={d.disc ?? 0} className="section">
          {d.disc !== null ? <h2 className="section-title">Disc {d.disc}</h2> : null}
          <ol className="track-list">
            {d.tracks.map((t, i) => (
              <li key={t.id} className={nowId === t.id ? "playing" : undefined}>
                {/* The number turns into play (or pause, on the song that's on) under the pointer. */}
                <button
                  type="button"
                  className="track-num"
                  aria-label={nowId === t.id && playing ? "Pause" : `Play ${t.title}`}
                  onClick={() => (nowId === t.id ? p.toggle() : p.playMusic(source, album.tracks.indexOf(t)))}
                >
                  <span className="track-num-label">{nowId === t.id ? <MixerBars playing={playing} /> : songNumber(t, i)}</span>
                  <span className="track-num-play">{nowId === t.id && playing ? <PauseIcon size={18} /> : <PlayIcon size={18} />}</span>
                </button>
                <span className="track-main">
                  <button type="button" className="track-title" onClick={() => (nowId === t.id ? p.toggle() : p.playMusic(source, album.tracks.indexOf(t)))}>
                    {t.title}
                  </button>
                  {guestArtist(t, album.artistId) ? (
                    <span className="track-artist">
                      <Credit credit={t.artist} artists={songArtists(t)} />
                    </span>
                  ) : null}
                </span>
                <span className="muted small">{songLength(t)}</span>
                <AddButton target={{ kind: "track", track: t }} />
                <SongMenuButton track={t} hideAlbum />
              </li>
            ))}
          </ol>
        </section>
      ))}

      <MenuSheet
        open={menu}
        onClose={() => setMenu(false)}
        title={album.title}
        items={(choose) => (
          <AlbumMenuItems album={album} choose={choose} onAddToPlaylist={menuSheets.onAddToPlaylist} onMatch={menuSheets.onMatch} after={leave("/music?tab=albums")} />
        )}
      />
      {menuSheets.sheets}
    </>
  );
}

export function ArtistView({ artist }: { artist: ArtistDetail }) {
  const router = useRouter();
  const leave = useLeave();
  const { isAdmin } = useAdmin();
  const p = usePlayerControls();
  const [menu, setMenu] = useState(false);
  const [photo, setPhoto] = useState(false);
  const [loading, setLoading] = useState(false);
  const from = usePlayerSelect((s) => s.isPlayingFrom("artist", artist.id));
  const playing = usePlayerSelect((s) => from && s.playing);
  const shuffleOn = usePlayerSelect((s) => s.shuffle);
  // Every song of theirs is fetched when pressed: the page itself only lists their albums.
  const start = async (shuffle: boolean) => {
    if (from && !shuffle) return p.toggle();
    setLoading(true);
    try {
      const tracks = await api<TrackDto[]>(apiPaths.artistTracks(artist.id));
      if (shuffle) p.shuffleTo(true);
      p.playMusic({ kind: "artist", refId: artist.id, title: artist.name, tracks }, -1);
      p.openPlayer();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <BackRow fallback="/music" mini={{ title: artist.name, art: artistImage(artist, 600), artShape: "round" }}>
        <IconButton label="Artist options" onClick={() => setMenu(true)}>
          <MoreIcon />
        </IconButton>
      </BackRow>
      <div className="artist-head">
        <Cover className="artist-photo" src={artistImage(artist, 600)} color={null} title={artist.name} />
        <div style={{ minWidth: 0 }}>
          <h1 className="page-title">{artist.name}</h1>
          <div className="page-sub">{artistSub(artist)}</div>
          {/* Play plays everything of theirs; Shuffle beside it turns shuffle on and plays. */}
          <div className="artist-actions">
            <RoundPlay
              playing={playing}
              loading={loading}
              label={from ? (playing ? "Pause" : "Continue") : `Play ${artist.name}`}
              onClick={() => void start(false)}
            />
            <IconButton label={`Shuffle ${artist.name}`} tone="dim" on={from && shuffleOn} onClick={() => void start(true)}>
              <ShuffleIcon />
            </IconButton>
          </div>
        </div>
      </div>
      <MenuSheet
        open={menu}
        onClose={() => setMenu(false)}
        title={artist.name}
        items={(choose) => (
          <>
            {isAdmin ? <MenuItem onClick={choose(() => setPhoto(true))}>Change photo…</MenuItem> : null}
            <HideMenuItem change={{ kind: "artist", id: artist.id }} title={artist.name} choose={choose} after={leave("/music?tab=artists")} divider={isAdmin} />
          </>
        )}
      />
      {isAdmin && photo ? <ArtistPhotoDialog artist={artist} onClose={() => setPhoto(false)} onChanged={() => router.refresh()} /> : null}
      {artist.albums.length ? (
        <div className="grid" style={{ marginTop: 16 }}>
          {artist.albums.map((a) => (
            <AlbumCard key={a.id} album={a} sub={a.year ?? plural(a.trackCount, "song")} />
          ))}
        </div>
      ) : null}
      {artist.appearsOn.length ? (
        <section className="section">
          <SectionTitle title="Appears on" />
          <div className="list">
            {artist.appearsOn.map((t) => (
              <SongRow
                key={t.id}
                track={t}
                onPlay={() => p.playMusic({ kind: "artist", refId: artist.id, title: artist.name, tracks: artist.appearsOn }, artist.appearsOn.indexOf(t))}
              />
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
