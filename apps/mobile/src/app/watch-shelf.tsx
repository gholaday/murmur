import { useMemo } from "react";
import { useWindowDimensions, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { GAP, Grid, PAD, useGridWidth } from "@/components/library";
import { Empty, NestedScreen } from "@/components/page";
import { usePullRefresh } from "@/components/pull-refresh";
import { CoverGridBones, Skeleton } from "@/components/skeleton";
import { PosterCard, StillCard } from "@/components/watch";
import { useMovies, useShows, useWatchHome } from "@/lib/watch";
import { movieItem, openPoster, showItem, watchShelves } from "@/sections/watch";

/** Everything on one of Watch Home's shelves, opened from its heading: stills two across, posters in the grid. */
export default function WatchShelfScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { width: screen } = useWindowDimensions();
  const width = useGridWidth();
  const home = useWatchHome();
  const movies = useMovies();
  const shows = useShows();
  const refresh = usePullRefresh(() => Promise.all([home.refetch(), movies.refetch(), shows.refetch()]));
  const shelf = useMemo(() => {
    if (!home.data) return null;
    const all = [...(movies.data ?? []).map(movieItem), ...(shows.data ?? []).map(showItem)];
    // Continue watching has no full list.
    return watchShelves(home.data, all).find((s) => s.id !== "continue" && s.id === id) ?? null;
  }, [home.data, movies.data, shows.data, id]);
  const stillWidth = Math.floor((screen - PAD * 2 - GAP) / 2);
  const loading = home.isPending || movies.isPending || shows.isPending;

  return (
    <NestedScreen title={shelf?.title} refreshControl={refresh}>
      <View style={{ marginTop: 8 }}>
        {shelf ? (
          <Grid>
            {shelf.cards
              ? shelf.cards.map((c) => <StillCard key={c.id} card={c} width={stillWidth} />)
              : shelf.items.map((i) => <PosterCard key={`${i.kind}-${i.id}`} item={i} width={width} onPress={() => openPoster(i)} />)}
          </Grid>
        ) : loading ? (
          <Skeleton>
            <CoverGridBones count={6} aspect={1.5} />
          </Skeleton>
        ) : (
          <Empty>Nothing here right now.</Empty>
        )}
      </View>
    </NestedScreen>
  );
}
