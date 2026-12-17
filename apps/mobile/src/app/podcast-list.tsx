import { FlatList, View } from "react-native";
import { PODCAST_LIST_TITLES } from "@murmur/shared/client";
import { EpisodeRow } from "@/components/episode-row";
import { PAD } from "@/components/library";
import { BottomMiniPlayer } from "@/components/mini-player";
import { BackRow, Empty, OfflineNote, useBottomPad, useTopInset } from "@/components/page";
import { EpisodeRowBones } from "@/components/podcasts";
import { usePullRefresh } from "@/components/pull-refresh";
import { Skeleton } from "@/components/skeleton";
import { useNewEpisodeList } from "@/lib/data";
import { useTheme } from "@/theme";

/**
 * Every new episode, opened from the Podcasts tab's New episodes heading: as far back as they go,
 * a page at a time as you scroll. Continue listening has no full list.
 */
export default function PodcastListScreen() {
  const t = useTheme();
  const top = useTopInset();
  const bottom = useBottomPad();
  const fresh = useNewEpisodeList();
  const episodes = fresh.items;
  const refresh = usePullRefresh(fresh.refetch);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList
        data={episodes}
        keyExtractor={(e) => e.id}
        contentContainerStyle={{ paddingTop: top, paddingHorizontal: PAD, paddingBottom: bottom }}
        // Fewer offscreen rows kept than the default 10 screens each way.
        windowSize={7}
        maxToRenderPerBatch={8}
        refreshControl={refresh}
        onEndReached={fresh.more ? fresh.loadMore : undefined}
        onEndReachedThreshold={1.5}
        ListHeaderComponent={
          <>
            <BackRow title={PODCAST_LIST_TITLES.new} />
            <OfflineNote />
          </>
        }
        renderItem={({ item }) => <EpisodeRow episode={item} showThumb />}
        ListEmptyComponent={
          fresh.loading ? (
            <Skeleton>
              <EpisodeRowBones />
            </Skeleton>
          ) : (
            <Empty title="Nothing new">New episodes from your shows will show here.</Empty>
          )
        }
        // The rows still to come, as placeholders the shape of a row.
        ListFooterComponent={
          fresh.more && episodes.length ? (
            <Skeleton>
              <EpisodeRowBones count={3} />
            </Skeleton>
          ) : undefined
        }
      />
      <BottomMiniPlayer />
    </View>
  );
}
