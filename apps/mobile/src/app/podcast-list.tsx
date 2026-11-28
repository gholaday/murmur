import { FlatList, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { PODCAST_LIST_IDS, PODCAST_LIST_TITLES, type PodcastListId } from "@murmur/shared/client";
import { EpisodeRow } from "@/components/episode-row";
import { PAD } from "@/components/library";
import { BottomMiniPlayer } from "@/components/mini-player";
import { BackRow, Empty, useBottomPad, useTopInset } from "@/components/page";
import { EpisodeRowBones } from "@/components/podcasts";
import { usePullRefresh } from "@/components/pull-refresh";
import { Skeleton } from "@/components/skeleton";
import { useContinueEpisodes, useNewEpisodeList } from "@/lib/data";
import { useTheme } from "@/theme";

/**
 * Everything in one of the Podcasts tab's episode sections, opened from its heading. New episodes
 * go as far back as they go, a page at a time as you scroll.
 */
export default function PodcastListScreen() {
  const t = useTheme();
  const top = useTopInset();
  const bottom = useBottomPad();
  const params = useLocalSearchParams<{ id?: string }>();
  const id: PodcastListId = PODCAST_LIST_IDS.find((s) => s === params.id) ?? "new";

  const fresh = useNewEpisodeList();
  const started = useContinueEpisodes();
  const isNew = id === "new";
  const episodes = isNew ? fresh.items : (started.data ?? []);
  const loading = isNew ? fresh.loading : started.isPending;
  const more = isNew && fresh.more;
  const refresh = usePullRefresh(isNew ? fresh.refetch : started.refetch);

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
        onEndReached={more ? fresh.loadMore : undefined}
        onEndReachedThreshold={1.5}
        ListHeaderComponent={<BackRow title={PODCAST_LIST_TITLES[id]} />}
        renderItem={({ item }) => <EpisodeRow episode={item} showThumb />}
        ListEmptyComponent={
          loading ? (
            <Skeleton>
              <EpisodeRowBones />
            </Skeleton>
          ) : (
            <Empty>Nothing here right now.</Empty>
          )
        }
        // The rows still to come, as placeholders the shape of a row.
        ListFooterComponent={
          more && episodes.length ? (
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
