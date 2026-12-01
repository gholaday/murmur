"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  ALBUM_SHOWS,
  ALBUM_SORTS,
  type AlbumShow,
  type AlbumSort,
  type AlbumSummary,
  albumCover,
  apiPaths,
  type ArtistDetail,
  type ArtistSummary,
  type ArtistWithAlbums,
  artistImage,
  GRID_PAGE,
  GROUP_PAGE,
  type MusicHomeDto,
  type MusicSummaryDto,
  type PlaylistSummary,
  plural,
  MUSIC_TABS,
  type MusicTab,
  musicTabFrom,
  storageKeys,
} from "@murmur/shared/client";
import { type Firsts, More, usePaged } from "../paged";
import { CardsSkeleton, GroupsSkeleton } from "../skeletons";
import { useAdmin } from "../admin";
import { api } from "../api";
import { CardMenu, MenuItem } from "../card-menu";
import { Cover } from "../cover";
import { HideMenuItem } from "../hidden";
import { ArtistPhotoDialog } from "./match";
import { Mixer } from "../mixer";
import { FilterIcon, MusicIcon, ProfileIcon } from "../icons";
import { type MusicSource, usePlayerControls, usePlayerSelect } from "../player/engine";
import { GroupGrid } from "../library/library";
import { LibraryTitle } from "../library/library-title";
import { Sheet, SheetItem } from "../sheet";
import { Chip, Chips, EmptyState, ScrollRow, SectionTitle, useSavedChoice } from "../ui";
import { AlbumCardMenu } from "./album-menu";
import { NewPlaylistButton, PlaylistCard } from "./playlist-view";
import { SongRow } from "./song-row";

const TABS = MUSIC_TABS;

/** The album sort and filter, kept in this browser. */
const useAlbumSort = () => useSavedChoice<AlbumSort>(storageKeys.albumSort, "added", ALBUM_SORTS);
const useAlbumShow = () => useSavedChoice<AlbumShow>(storageKeys.albumShow, "all", ALBUM_SHOWS);

/** Cover with title and a sub line. */
export function AlbumCard({ album, sub }: { album: AlbumSummary; sub?: string | null }) {
  // Any of its songs, from the album itself or from a playlist or Up Next.
  const current = usePlayerSelect((s) => s.item?.type === "track" && s.item.album?.id === album.id);
  const playing = usePlayerSelect((s) => current && s.playing);
  return (
    <div className={`card${current ? " playing" : ""}`}>
      <div className="card-cover">
        <Link href={`/music/album/${album.id}`} aria-label={`${album.title}, ${album.artist}`} tabIndex={-1}>
          <Cover src={albumCover(album.id, album.coverHash)} color={album.coverColor} title={album.title} subtitle={album.artist} />
        </Link>
        {current ? <Mixer playing={playing} /> : null}
      </div>
      <AlbumCardMenu album={album} />
      <Link href={`/music/album/${album.id}`} className="card-link">
        <div className="card-title">{album.title}</div>
        <div className="card-sub">{sub === undefined ? album.artist : (sub ?? " ")}</div>
      </Link>
    </div>
  );
}

/** No music folder set up yet. */
function NoMusic() {
  const { isAdmin } = useAdmin();
  return (
    <div className="music-empty">
      <span className="music-empty-icon">
        <MusicIcon size={34} />
      </span>
      <h2>No music yet</h2>
      <p>{isAdmin ? "Mount your music at /music, and your albums show up here." : "Albums show up here once they're added."}</p>
    </div>
  );
}

/** How many On repeat songs Home lists. */
const ON_REPEAT_ROWS = 5;

/** A round artist photo (else one of their covers, else a person icon) with the name and album count under it; opens the artist. */
export function ArtistCard({ artist }: { artist: ArtistSummary }) {
  const src = artistImage(artist);
  const router = useRouter();
  const { isAdmin } = useAdmin();
  // Change photo needs the artist's details, loaded when it's picked.
  const [photo, setPhoto] = useState<ArtistDetail | null>(null);
  return (
    <div className="card artist-card">
      <Link href={`/music/artist/${artist.id}`} className="card-link">
        {src ? (
          <Cover src={src} color={null} title={artist.name} />
        ) : (
          <span className="cover artist-card-empty" aria-hidden="true">
            <ProfileIcon size={40} />
          </span>
        )}
        <div className="card-title">{artist.name}</div>
        <div className="card-sub">{plural(artist.albumCount, "album")}</div>
      </Link>
      {/* The same items as the artist page's ⋯. */}
      <CardMenu
        label={artist.name}
        items={(choose) => (
          <>
            {isAdmin ? <MenuItem onClick={choose(async () => setPhoto(await api<ArtistDetail>(apiPaths.artist(artist.id))))}>Change photo…</MenuItem> : null}
            <HideMenuItem change={{ kind: "artist", id: artist.id }} title={artist.name} choose={choose} divider={isAdmin} />
          </>
        )}
      />
      {photo ? <ArtistPhotoDialog artist={photo} onClose={() => setPhoto(null)} onChanged={() => router.refresh()} /> : null}
    </div>
  );
}

/** The Home chip: Jump back in, On repeat, More like the last album and its artist, and New albums. A shelf with nothing to show is left out. */
function MusicHome({ home }: { home: MusicHomeDto }) {
  const player = usePlayerControls();
  // Five rows show; picking one queues all of them (up to 25) from that song on.
  const onRepeat = home.onRepeat.slice(0, ON_REPEAT_ROWS);
  const onRepeatSource: MusicSource = { kind: "songs", refId: null, title: "On repeat", tracks: home.onRepeat };
  const likeAlbum = home.moreLikeAlbum?.items.length ? home.moreLikeAlbum : null;
  const likeArtist = home.moreLikeArtist?.items.length ? home.moreLikeArtist : null;
  if (!home.jumpBackIn.length && !onRepeat.length && !likeAlbum && !likeArtist && !home.newAlbums.length) {
    return <EmptyState>Play something and it shows up here.</EmptyState>;
  }
  return (
    <>
      {home.jumpBackIn.length ? (
        <section className="section" style={{ marginTop: 0 }}>
          <SectionTitle title="Jump back in" />
          <ScrollRow>
            {home.jumpBackIn.map((i) =>
              i.kind === "album" ? <AlbumCard key={`a-${i.album.id}`} album={i.album} /> : <PlaylistCard key={`p-${i.playlist.id}`} playlist={i.playlist} />,
            )}
          </ScrollRow>
        </section>
      ) : null}
      {onRepeat.length ? (
        <section className="section">
          <SectionTitle title="On repeat" />
          <div className="list">
            {onRepeat.map((t, i) => (
              <SongRow key={t.id} track={t} onPlay={() => player.playMusic(onRepeatSource, i)} />
            ))}
          </div>
        </section>
      ) : null}
      {likeAlbum ? (
        <section className="section">
          <SectionTitle title={likeAlbum.title} />
          <ScrollRow>
            {likeAlbum.items.map((a) => (
              <AlbumCard key={a.id} album={a} />
            ))}
          </ScrollRow>
        </section>
      ) : null}
      {likeArtist ? (
        <section className="section">
          <SectionTitle title={likeArtist.title} />
          <ScrollRow>
            {likeArtist.items.map((a) => (
              <ArtistCard key={a.id} artist={a} />
            ))}
          </ScrollRow>
        </section>
      ) : null}
      {home.newAlbums.length ? (
        <section className="section">
          <SectionTitle title="New albums" count={home.newAlbums.length} noun="new album" />
          <ScrollRow>
            {home.newAlbums.map((a) => (
              <AlbumCard key={a.id} album={a} />
            ))}
          </ScrollRow>
        </section>
      ) : null}
    </>
  );
}

const albumId = (a: AlbumSummary) => a.id;
const artistId = (a: ArtistWithAlbums) => a.id;

/** Library's Music section: Home's shelves, your playlists with Liked songs first, and every album and artist. */
export function MusicView({
  summary,
  home,
  playlists,
  likedSongs,
  albumFirsts,
  artistFirsts,
}: {
  summary: MusicSummaryDto;
  home: MusicHomeDto;
  playlists: PlaylistSummary[];
  /** Liked songs as a playlist, pinned first on Playlists. */
  likedSongs: PlaylistSummary;
  /** The first screen of Albums (newest added) and Artists, so each tab opens at once. */
  albumFirsts: Firsts<AlbumSummary>;
  artistFirsts: Firsts<ArtistWithAlbums>;
}) {
  const pathname = usePathname();
  const router = useRouter();
  // The tab is the address's, not state: Back restores a page as it was first loaded, so a page
  // opened on Playlists and switched to Home would come back on Playlists.
  const tab = musicTabFrom(useSearchParams().get("tab") ?? undefined);
  const [sort, setSort] = useAlbumSort();
  const [show, setShow] = useAlbumShow();
  const [filterOpen, setFilterOpen] = useState(false);

  const switchTab = (next: MusicTab) => {
    // Next keeps useSearchParams in step with replaceState, without asking the server again.
    window.history.replaceState(null, "", next === "home" ? pathname : `${pathname}?tab=${next}`);
  };

  // The server sorts and groups; each tab's list loads a page at a time once it's opened.
  const albums = usePaged<AlbumSummary>(tab === "albums" ? apiPaths.albums(sort, show === "liked") : null, albumId, GRID_PAGE, albumFirsts);
  const artists = usePaged<ArtistWithAlbums>(tab === "artists" ? apiPaths.artists : null, artistId, GROUP_PAGE, artistFirsts);
  const sortLabel = ALBUM_SORTS.find((s) => s.id === sort)?.label;

  if (!summary.enabled) {
    return (
      <>
        <div className="page-head">
          <LibraryTitle current="music" />
        </div>
        <NoMusic />
      </>
    );
  }

  return (
    <>
      <div className="library-head">
      <div className="page-head">
        <LibraryTitle current="music" />
        <div className="head-actions">
          {tab === "albums" ? (
            <button
              type="button"
              className={`icon-btn${show === "liked" ? " accent-icon" : ""}`}
              aria-label={`Filter albums: ${show === "liked" ? "liked, " : ""}${sortLabel}`}
              onClick={() => setFilterOpen(true)}
            >
              <FilterIcon />
            </button>
          ) : null}
        </div>
      </div>

      <Chips kind="tabs" label="Music view">
        {TABS.map((t) => (
          <Chip key={t.id} selected={tab === t.id} onClick={() => switchTab(t.id)}>
            {t.label}
          </Chip>
        ))}
      </Chips>
      </div>

      <div key={tab} className="view-fade" style={{ marginTop: 16 }}>
        {tab === "home" ? (
          <MusicHome home={home} />
        ) : tab === "albums" ? (
          show === "liked" && albums.total === 0 ? (
            <EmptyState title="No liked albums">Like an album from its + to find it here.</EmptyState>
          ) : (
            <div key={show} className="grid view-fade">
              {albums.items.map((a) => (
                <AlbumCard key={a.id} album={a} />
              ))}
              <More grid more={albums.more} failed={albums.failed} loadMore={albums.loadMore} loaded={albums.items.length}>
                <CardsSkeleton />
              </More>
            </div>
          )
        ) : tab === "artists" ? (
          artists.total === 0 ? (
            <EmptyState>Nothing here yet.</EmptyState>
          ) : (
            <>
              {artists.items.map((a) => (
                // Like the Books tab's authors: the name opens the artist, then a row of their albums.
                <GroupGrid key={a.id} title={a.name} onOpen={() => router.push(`/music/artist/${a.id}`)}>
                  {a.albums.map((al) => (
                    <AlbumCard key={al.id} album={al} sub={al.year} />
                  ))}
                </GroupGrid>
              ))}
              <More more={artists.more} failed={artists.failed} loadMore={artists.loadMore} loaded={artists.items.length}>
                <GroupsSkeleton />
              </More>
            </>
          )
        ) : (
          <>
            {/* New playlist is the first tile, then Liked songs. */}
            <div className="grid">
              <NewPlaylistButton />
              <PlaylistCard playlist={likedSongs} liked />
              {playlists.map((p) => (
                <PlaylistCard key={p.id} playlist={p} />
              ))}
            </div>
            {playlists.length ? null : <EmptyState>Make a playlist, then add songs to it from the + on any song.</EmptyState>}
          </>
        )}
      </div>

      <Sheet open={filterOpen} onClose={() => setFilterOpen(false)} title="Albums">
        <div className="sheet-group-title">Show</div>
        {ALBUM_SHOWS.map((c) => (
          <SheetItem key={c.id} active={show === c.id} onClick={() => setShow(c.id)}>
            {c.label}
          </SheetItem>
        ))}
        <div className="sheet-group-title">
          Sort
        </div>
        {ALBUM_SORTS.map((c) => (
          <SheetItem key={c.id} active={sort === c.id} onClick={() => setSort(c.id)}>
            {c.label}
          </SheetItem>
        ))}
      </Sheet>
    </>
  );
}
