import { useMemo, useState } from "react";
import { type NativeScrollEvent, type NativeSyntheticEvent, ScrollView, View } from "react-native";
import { albumCover, LIKED_SONGS, ROW_PAGE, type TrackDto } from "@murmur/shared/client";
import { Facts, HERO_COVER, HeroBackdrop, HeroBones, ItemHero } from "@/components/hero";
import { MoreIcon } from "@/components/icons";
import { PAD } from "@/components/library";
import { BottomMiniPlayer } from "@/components/mini-player";
import { PlayButton, ShuffleButton, SongRow, SongSheet } from "@/components/music";
import { BackRow, Empty, useBottomPad, useTopInset } from "@/components/page";
import { PlaylistActions, PlaylistCover, playlistFacts } from "@/components/playlists";
import { usePullRefresh } from "@/components/pull-refresh";
import { Bone, FadeIn, ListRowBone, Skeleton, useJustLoaded } from "@/components/skeleton";
import { ACTION_HEIGHT, IconButton, Text } from "@/components/ui";
import { likedSongsSummary, useLikedMusic } from "@/lib/data";
import { type MusicSource, playMusic } from "@/player/engine";
import { useTheme } from "@/theme";

/**
 * Liked songs, laid out as a playlist: newest like first. No adding, reordering, renaming or
 * deleting; unliking a song takes it out.
 */
export default function LikedSongsScreen() {
  const t = useTheme();
  const top = useTopInset();
  const bottom = useBottomPad();
  // Every liked song is here, so the count, length and covers come from them: an unlike shows at once.
  const liked = useLikedMusic();
  const refresh = usePullRefresh(liked.refetch);
  // Null is a server from before likes: nothing liked. Offline with nothing saved, the query waits rather than fails.
  const settled = liked.data !== undefined;
  const fade = useJustLoaded(settled);
  const [more, setMore] = useState(false);
  const [song, setSong] = useState<TrackDto | null>(null);
  const tracks = useMemo(() => liked.data?.tracks ?? [], [liked.data]);
  const p = useMemo(() => likedSongsSummary({ albums: [], tracks }), [tracks]);
  const source: MusicSource = { ...LIKED_SONGS, tracks };
  const first = p.covers[0];
  const firstCover = first ? albumCover(first.albumId, first.coverHash, 600) : null;

  // The songs are whole on the phone, but a long list draws a page of rows at a time.
  const [shown, setShown] = useState(ROW_PAGE);
  const rows = useMemo(() => tracks.slice(0, shown), [tracks, shown]);
  const nearEnd = ({ nativeEvent: e }: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (shown < tracks.length && e.contentOffset.y + e.layoutMeasurement.height * 2.5 > e.contentSize.height) setShown((n) => n + ROW_PAGE);
  };

  let body: React.ReactNode;
  if (settled) {
    body = (
      <FadeIn when={fade} style={{ gap: 16 }}>
        <ItemHero
          cover={null}
          color={null}
          title={p.name}
          art={<PlaylistCover playlist={p} size={HERO_COVER} radius={12} />}
          above={
            <Text variant="small" style={{ marginTop: 14, color: t.text2 }}>
              Playlist
            </Text>
          }
        >
          <Facts items={playlistFacts(p)} />
        </ItemHero>

        {tracks.length ? (
          <>
            <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
              <PlayButton from={source} opensPlayer onPress={() => playMusic(source, -1)} />
              <ShuffleButton from={source} onPlay={() => playMusic(source, -1, true)} />
            </View>
            <View style={{ marginHorizontal: -8 }}>
              {rows.map((tr, i) => (
                <SongRow key={tr.id} track={tr} onPlay={() => playMusic(source, i)} onMore={setSong} />
              ))}
              {shown < tracks.length ? (
                <Skeleton style={{ paddingHorizontal: 8 }}>
                  {[0, 1, 2].map((i) => (
                    <ListRowBone key={i} thumb={44} />
                  ))}
                </Skeleton>
              ) : null}
            </View>
          </>
        ) : (
          <Empty title="No likes yet">Tap the heart on any song to find it here.</Empty>
        )}
      </FadeIn>
    );
  } else if (liked.isError) {
    body = <Empty title="Couldn't load your liked songs">{liked.error.message}</Empty>;
  } else if (liked.isPaused) {
    body = <Empty title="Couldn't load your liked songs">{"You're offline."}</Empty>;
  } else {
    body = (
      <Skeleton style={{ gap: 16 }}>
        <HeroBones />
        <Bone height={ACTION_HEIGHT} radius={ACTION_HEIGHT / 2} style={{ marginTop: 6 }} />
        {[0, 1, 2, 3, 4].map((i) => (
          <ListRowBone key={i} thumb={44} />
        ))}
      </Skeleton>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: top, paddingBottom: bottom }}
        refreshControl={refresh}
        onScroll={nearEnd}
        scrollEventThrottle={100}
      >
        {/* Tinted from the first album, as a playlist's is. */}
        {settled ? <HeroBackdrop path={firstCover} color={null} height={top + 460} /> : null}
        <BackRow
          right={
            tracks.length ? (
              <IconButton label="Liked songs options" onPress={() => setMore(true)} style={{ marginRight: -10 }}>
                <MoreIcon color={t.text} />
              </IconButton>
            ) : null
          }
        />
        {body}
      </ScrollView>
      <BottomMiniPlayer />
      <SongSheet track={song} onClose={() => setSong(null)} />
      <PlaylistActions playlist={p} open={more} onClose={() => setMore(false)} />
    </View>
  );
}
