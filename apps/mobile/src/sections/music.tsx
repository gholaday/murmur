import { useCallback, useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import Animated from "react-native-reanimated";
import { router } from "expo-router";
import {
  ALBUM_SORTS,
  albumsByArtist,
  type AlbumSummary,
  type ArtistSummary,
  type JumpBackItem,
  MUSIC_TABS,
  type MusicTab,
  type PlaylistSummary,
  sortAlbums,
  type TrackDto,
} from "@murmur/shared/client";
import { FilterIcon, MusicIcon } from "@/components/icons";
import { GAP, gridRows, Group, PAD, SectionHead, Shelf, useGridWidth, useShelfWidth } from "@/components/library";
import { AlbumCard, AlbumsSheet, ArtistCard, openArtist, SongRow, SongSheet, useAlbumShow, useAlbumSort } from "@/components/music";
import { Empty, LibraryTitle, OfflineNote, SectionTitle, useTopInset } from "@/components/page";
import { NamePlaylistSheet, NewPlaylistTile, openPlaylist, PlaylistCard } from "@/components/playlists";
import { usePullRefresh } from "@/components/pull-refresh";
import { CoverGridBones, ListRowBone, SectionBone, ShelfBones, Skeleton } from "@/components/skeleton";
import { TextTabs, useTabFade } from "@/components/text-tabs";
import { IconButton, Text } from "@/components/ui";
import { createPlaylist, useAlbums, useArtists, useLikedSongs, useMusicHome, useMusicSummary, usePlaylists } from "@/lib/data";
import { useCanHideAndLike } from "@/lib/hidden";
import { useSectionJumps } from "@/lib/library";
import { useIsAdmin } from "@/lib/session";
import { playMusic } from "@/player/engine";
import { fonts, useTheme } from "@/theme";

type Item =
  | { kind: "albums"; key: string; albums: AlbumSummary[] }
  // Null is the New playlist tile, first in the grid; Liked songs comes next.
  | { kind: "playlists"; key: string; playlists: (PlaylistSummary | null)[] }
  | { kind: "artist"; key: string; artist: ArtistSummary; albums: AlbumSummary[] }
  // Home's shelves. A title with `list` opens its full list; Jump back in has none, as on the web.
  | { kind: "shelfTitle"; key: string; title: string; count?: number; list?: MusicShelfId }
  | { kind: "jump"; key: string; items: JumpBackItem[] }
  | { kind: "repeat"; key: string; track: TrackDto }
  | { kind: "albumShelf"; key: string; albums: AlbumSummary[] }
  | { kind: "artistShelf"; key: string; artists: ArtistSummary[] };

/** How many On repeat songs Home lists. */
const ON_REPEAT_ROWS = 5;

/** Music Home's shelves that open their whole list (/music-shelf). */
export type MusicShelfId = "repeat" | "like-album" | "like-artist" | "new";

const openMusicShelf = (id: MusicShelfId) => router.push({ pathname: "/music-shelf", params: { id } });

// Defined once: an inline component here would be a new type each render.
const RowGap = () => <View style={{ height: 18 }} />;

/** Library's Music section: Home's shelves, your playlists with Liked songs first, then every album and artist. */
export function MusicSection() {
  const t = useTheme();
  const top = useTopInset();
  const width = useGridWidth();
  const shelfWidth = useShelfWidth();
  const [picked, setPicked] = useState<MusicTab>("home");
  const [sortOpen, setSortOpen] = useState(false);
  const [song, setSong] = useState<TrackDto | null>(null);
  const [naming, setNaming] = useState(false);
  const sort = useAlbumSort();
  const show = useAlbumShow();
  const summary = useMusicSummary();
  const playlists = usePlaylists();
  // No music folder on the server yet: just the title and a note.
  const noFolder = summary.data?.enabled === false;
  const albums = useAlbums();
  const home = useMusicHome();
  // A server from before Home has no Home tab; the first one left opens.
  const noHome = home.data === null;
  // One from before likes has no Liked songs or liked filter.
  const canLike = useCanHideAndLike();
  const likedOnly = canLike && show === "liked";
  const views = MUSIC_TABS.filter((v) => !(noHome && v.id === "home"));
  const view: MusicTab = views.some((v) => v.id === picked) ? picked : views[0]!.id;
  // A new tab, or a tap on Music in the title row, fades the content in.
  const jumps = useSectionJumps("music");
  const tabFade = useTabFade(`${view}:${view === "albums" ? show : ""}:${jumps}`, jumps > 0);
  // Home lists the first few; a tap queues the whole list from that song.
  const repeatAll = useMemo(() => home.data?.onRepeat ?? [], [home.data]);
  const onRepeat = useMemo(() => repeatAll.slice(0, ON_REPEAT_ROWS), [repeatAll]);
  // Artists and Liked songs load the first time their tab is picked.
  const [seen, setSeen] = useState<Set<MusicTab>>(() => new Set([view]));
  const artists = useArtists(seen.has("artists"));
  const likedSongs = useLikedSongs(canLike && seen.has("playlists"));

  // One function for every row keeps the rows' memo.
  const playRepeat = useCallback(
    (track: TrackDto) => playMusic({ kind: "songs", refId: null, title: "On repeat", tracks: repeatAll }, repeatAll.indexOf(track)),
    [repeatAll],
  );

  const current = view === "home" ? home : view === "albums" ? albums : view === "artists" ? artists : playlists;
  // Playlists waits for Liked songs too, so its card doesn't push the others along when it comes.
  // Only while it's actually loading: offline it waits paused, and the playlists show without it.
  const pending = current.isPending || (view === "playlists" && canLike && likedSongs.isLoading);
  const refresh = usePullRefresh(() => Promise.all([summary.refetch(), current.refetch(), view === "playlists" && canLike ? likedSongs.refetch() : null]));

  const items = useMemo((): Item[] => {
    const out: Item[] = [];
    if (view === "playlists") {
      // New playlist leads the grid, then Liked songs (left out on a server without it).
      const tiles = playlists.data && !pending ? [null, ...(likedSongs.data ? [likedSongs.data] : []), ...playlists.data] : [];
      for (const row of gridRows(tiles)) out.push({ kind: "playlists", key: row[0]?.id ?? "new", playlists: row });
      return out;
    }
    if (view === "home") {
      // Each shelf is left out when it has nothing.
      const h = home.data;
      if (!h) return out;
      // A field the server didn't send reads as an empty shelf.
      const jumpBackIn = h.jumpBackIn ?? [];
      const newAlbums = h.newAlbums ?? [];
      if (jumpBackIn.length) out.push({ kind: "shelfTitle", key: "t:jump", title: "Jump back in" }, { kind: "jump", key: "jump", items: jumpBackIn });
      if (onRepeat.length) {
        out.push({ kind: "shelfTitle", key: "t:repeat", title: "On repeat", list: "repeat" });
        for (const s of onRepeat) out.push({ kind: "repeat", key: `repeat:${s.id}`, track: s });
      }
      if (h.moreLikeAlbum?.items.length) {
        out.push(
          { kind: "shelfTitle", key: "t:likeAlbum", title: h.moreLikeAlbum.title, list: "like-album" },
          { kind: "albumShelf", key: "likeAlbum", albums: h.moreLikeAlbum.items },
        );
      }
      if (h.moreLikeArtist?.items.length) {
        out.push(
          { kind: "shelfTitle", key: "t:likeArtist", title: h.moreLikeArtist.title, list: "like-artist" },
          { kind: "artistShelf", key: "likeArtist", artists: h.moreLikeArtist.items },
        );
      }
      if (newAlbums.length) {
        out.push(
          { kind: "shelfTitle", key: "t:new", title: "New albums", count: newAlbums.length, list: "new" },
          { kind: "albumShelf", key: "new", albums: newAlbums },
        );
      }
      return out;
    }
    if (view === "albums") {
      // Liked is a filter on the albums already here, so a like shows in it at once.
      const list = likedOnly ? (albums.data ?? []).filter((a) => a.liked) : (albums.data ?? []);
      for (const row of gridRows(sortAlbums(list, sort))) out.push({ kind: "albums", key: row[0]!.id, albums: row });
    } else {
      // Each artist's albums come from the album list already loaded.
      const byArtist = albumsByArtist(albums.data ?? []);
      for (const a of artists.data ?? []) out.push({ kind: "artist", key: a.id, artist: a, albums: byArtist.get(a.id) ?? [] });
    }
    return out;
  }, [view, albums.data, artists.data, playlists.data, likedSongs.data, pending, home.data, onRepeat, sort, likedOnly]);

  const pick = (next: MusicTab) => {
    setPicked(next);
    setSeen((s) => (s.has(next) ? s : new Set(s).add(next)));
  };

  // The title row and tabs stay put above the list.
  const header = (
    <View style={{ paddingTop: top, paddingHorizontal: PAD }}>
      <LibraryTitle
        current="music"
        right={
          // Only albums have a filter and sort; artists are A to Z. Accent while it shows only liked ones.
          !noFolder && view === "albums" ? (
            <IconButton
              label={`Filter albums: ${likedOnly ? "liked, " : ""}${ALBUM_SORTS.find((s) => s.id === sort)?.label}`}
              onPress={() => setSortOpen(true)}
            >
              <FilterIcon color={likedOnly ? t.accent : t.text} />
            </IconButton>
          ) : null
        }
      />
      {noFolder ? null : <TextTabs options={views} value={view} onPick={pick} />}
      <OfflineNote />
    </View>
  );

  const noPlaylists = <Empty title="No playlists yet">Make a playlist, then add songs to it from the + on any song.</Empty>;
  const empty = noFolder ? (
    <NoMusic />
  ) : pending ? (
    <Skeleton>
      {view === "home" ? (
        <View style={{ marginTop: -28 }}>
          <ShelfBones titleWidth={120} />
          <SectionBone width={100} />
          {[0, 1, 2].map((i) => (
            <ListRowBone key={i} thumb={44} />
          ))}
        </View>
      ) : view === "albums" || view === "playlists" ? (
        <CoverGridBones count={6} />
      ) : (
        [0, 1].map((i) => (
          <View key={i}>
            <SectionBone />
            <CoverGridBones count={3} />
          </View>
        ))
      )}
    </Skeleton>
  ) : current.isError ? (
    <Empty title="Couldn't load your music">{current.error.message}</Empty>
  ) : view === "playlists" ? (
    noPlaylists
  ) : view === "home" ? (
    <Empty title="Nothing played yet">Play something and it shows up here.</Empty>
  ) : view === "albums" && likedOnly ? (
    <Empty title="No liked albums">Like an album from its + to find it here.</Empty>
  ) : view === "albums" ? (
    <Empty title="No albums yet">Albums show up here once the scan finds them.</Empty>
  ) : (
    <Empty title="No artists yet">Artists show up here once the scan finds them.</Empty>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {header}
      <FlatList
        data={noFolder ? [] : items}
        keyExtractor={(i) => i.key}
        contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: 18, paddingBottom: 24, flexGrow: 1 }}
        refreshControl={refresh}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Animated.View style={tabFade}>{empty}</Animated.View>}
        // With no playlists, the grid is just the New playlist tile, with the note under it.
        ListFooterComponent={
          view === "playlists" && playlists.data?.length === 0 ? noPlaylists : undefined
        }
        ItemSeparatorComponent={view === "albums" || view === "playlists" ? RowGap : undefined}
        windowSize={7}
        maxToRenderPerBatch={8}
        renderItem={({ item, index }) => (
          <Animated.View style={tabFade}>
            {item.kind === "albums" ? (
              <View style={{ flexDirection: "row", columnGap: GAP }}>
                {item.albums.map((a) => (
                  <AlbumCard key={a.id} album={a} width={width} />
                ))}
              </View>
            ) : item.kind === "playlists" ? (
              <View style={{ flexDirection: "row", columnGap: GAP }}>
                {item.playlists.map((p) =>
                  p ? <PlaylistCard key={p.id} playlist={p} width={width} /> : <NewPlaylistTile key="new" width={width} onPress={() => setNaming(true)} />,
                )}
              </View>
            ) : item.kind === "artist" ? (
              // Like the Books section's authors: the name opens the artist, then a row of their albums.
              <Group title={item.artist.name} onOpen={() => openArtist(item.artist.id)}>
                {item.albums.map((a) => (
                  <AlbumCard key={a.id} album={a} width={shelfWidth} sub={a.year} />
                ))}
              </Group>
            ) : item.kind === "shelfTitle" ? (
              <View style={{ marginTop: index === 0 ? -12 : 0 }}>
                {item.list ? (
                  <View style={{ marginTop: 24 }}>
                    <SectionHead title={item.title} count={item.count} onOpen={() => openMusicShelf(item.list!)} />
                  </View>
                ) : (
                  <SectionTitle title={item.title} count={item.count} />
                )}
              </View>
            ) : item.kind === "jump" ? (
              <Shelf>
                {item.items.map((i) =>
                  i.kind === "album" ? (
                    <AlbumCard key={`a-${i.album.id}`} album={i.album} width={shelfWidth} />
                  ) : (
                    <PlaylistCard key={`p-${i.playlist.id}`} playlist={i.playlist} width={shelfWidth} />
                  ),
                )}
              </Shelf>
            ) : item.kind === "albumShelf" ? (
              <Shelf>
                {item.albums.map((a) => (
                  <AlbumCard key={a.id} album={a} width={shelfWidth} />
                ))}
              </Shelf>
            ) : item.kind === "artistShelf" ? (
              <Shelf>
                {item.artists.map((a) => (
                  <ArtistCard key={a.id} artist={a} width={shelfWidth} />
                ))}
              </Shelf>
            ) : (
              <SongRow track={item.track} onPlay={playRepeat} onMore={setSong} />
            )}
          </Animated.View>
        )}
      />
      <AlbumsSheet open={sortOpen} onClose={() => setSortOpen(false)} />
      <SongSheet track={song} onClose={() => setSong(null)} />
      <NamePlaylistSheet
        open={naming}
        onClose={() => setNaming(false)}
        title="New playlist"
        action="Make playlist"
        busyLabel="Making…"
        onSubmit={async (name) => openPlaylist((await createPlaylist(name)).id)}
      />
    </View>
  );
}

/** No music folder on the server yet: the music icon, a title and a line, centred. */
function NoMusic() {
  const t = useTheme();
  const admin = useIsAdmin();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 14, paddingHorizontal: 12, paddingVertical: 40 }}>
      <View style={{ width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center", backgroundColor: t.surface }}>
        <MusicIcon size={34} color={t.accent} />
      </View>
      <Text style={{ fontFamily: fonts.extrabold, fontSize: 20, color: t.text, textAlign: "center" }}>No music yet</Text>
      <Text variant="body" style={{ textAlign: "center", maxWidth: 290, color: t.muted }}>
        {admin ? "Mount your music at /music, and your albums show up here." : "Albums show up here once they're added."}
      </Text>
    </View>
  );
}
