import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import type { TrackDto } from "@murmur/shared/client";
import { Grid, useGridWidth } from "@/components/library";
import { AlbumCard, ArtistCard, SongRow, SongSheet } from "@/components/music";
import { Empty, NestedScreen } from "@/components/page";
import { usePullRefresh } from "@/components/pull-refresh";
import { CoverGridBones, Skeleton } from "@/components/skeleton";
import { useMusicHome } from "@/lib/data";
import { playMusic } from "@/player/engine";
import type { MusicShelfId } from "@/sections/music";

/** Everything on one of Music Home's shelves, opened from its heading: On repeat as songs, the rest as a grid. */
export default function MusicShelfScreen() {
  const { id } = useLocalSearchParams<{ id?: MusicShelfId }>();
  const width = useGridWidth();
  const home = useMusicHome();
  const refresh = usePullRefresh(home.refetch);
  const [song, setSong] = useState<TrackDto | null>(null);
  const h = home.data;

  let title: string | undefined;
  let body: React.ReactNode = null;
  if (h && id === "repeat" && h.onRepeat.length) {
    title = "On repeat";
    // Picking one queues the whole list from that song on, as on Home.
    body = h.onRepeat.map((tr, i) => (
      <SongRow key={tr.id} track={tr} onPlay={() => playMusic({ kind: "songs", refId: null, title: "On repeat", tracks: h.onRepeat }, i)} onMore={setSong} />
    ));
  } else if (h && id === "like-artist" && h.moreLikeArtist?.items.length) {
    title = h.moreLikeArtist.title;
    body = (
      <Grid>
        {h.moreLikeArtist.items.map((a) => (
          <ArtistCard key={a.id} artist={a} width={width} />
        ))}
      </Grid>
    );
  } else if (h) {
    const albums = id === "like-album" ? h.moreLikeAlbum : id === "new" ? { title: "New albums", items: h.newAlbums ?? [] } : null;
    if (albums?.items.length) {
      title = albums.title;
      body = (
        <Grid>
          {albums.items.map((a) => (
            <AlbumCard key={a.id} album={a} width={width} />
          ))}
        </Grid>
      );
    }
  }

  return (
    <NestedScreen title={title} refreshControl={refresh} after={<SongSheet track={song} onClose={() => setSong(null)} />}>
      <View style={{ marginTop: 8 }}>
        {body ??
          (home.isPending ? (
            <Skeleton>
              <CoverGridBones count={6} />
            </Skeleton>
          ) : (
            <Empty>Nothing here right now.</Empty>
          ))}
      </View>
    </NestedScreen>
  );
}
