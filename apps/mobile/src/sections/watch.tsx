import { useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { router } from "expo-router";
import {
  type MovieSummary,
  percentDone,
  type ShowSummary,
  sortWatch,
  type WatchCard,
  type WatchHomeDto,
  type WatchPoster,
  WATCH_SORTS,
} from "@murmur/shared/client";
import { FilterIcon } from "@/components/icons";
import { GAP, gridRows, PAD, SectionHead, Shelf, useGridWidth, useShelfWidth } from "@/components/library";
import { Empty, LibraryTitle, OfflineNote, useTopInset } from "@/components/page";
import { usePullRefresh } from "@/components/pull-refresh";
import { CoverGridBones, ShelfBones, Skeleton } from "@/components/skeleton";
import Animated from "react-native-reanimated";
import { TextTabs, useTabFade } from "@/components/text-tabs";
import { IconButton } from "@/components/ui";
import { type PosterItem, PosterCard, STILL_CARD_WIDTH, StillCard, useWatchSort, WatchSortSheet } from "@/components/watch";
import { useDownloads } from "@/lib/downloads";
import { useSectionJumps } from "@/lib/library";
import { useOnline } from "@/lib/query";
import { useIsAdmin } from "@/lib/session";
import { openMovie, openTvShow, useMovies, useShows, useWatchHome } from "@/lib/watch";
import { useTheme } from "@/theme";

type Tab = "home" | "movies" | "shows" | "watched";

const TABS: { id: Tab; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "movies", label: "Movies" },
  { id: "shows", label: "Shows" },
  { id: "watched", label: "Watched" },
];

type Row =
  | { kind: "stills"; key: WatchShelfId; title: string; cards: WatchCard[] }
  | { kind: "shelf"; key: WatchShelfId; title: string; items: PosterItem[] }
  | { kind: "grid"; key: string; items: PosterItem[] };

export type WatchShelfId = "continue" | "next-episodes" | "collection" | "more-like" | "surprise" | "recent-movies" | "recent-shows";

/** One of Home's shelves: stills (Continue watching, Next episodes) or posters. */
export type WatchShelf = { id: WatchShelfId; title: string; cards?: WatchCard[]; items: PosterItem[] };

/**
 * Home's shelves in order, the same as the web's, each heading but Continue watching's opening its full list (/watch-shelf);
 * one with nothing to show is left out. `all` are the movies and shows the posters are matched to.
 */
export function watchShelves(h: WatchHomeDto, all: PosterItem[]): WatchShelf[] {
  const byKey = new Map(all.map((i) => [`${i.kind}-${i.id}`, i]));
  const items = (posters: WatchPoster[]) => posters.flatMap((p) => byKey.get(`${p.kind}-${p.id}`) ?? []);
  const recent = items(h.recentlyAdded);
  // Older servers don't send these; a shelf the server couldn't build comes back empty.
  const shelves: WatchShelf[] = [
    { id: "continue", title: "Continue watching", cards: h.continueWatching, items: [] },
    { id: "next-episodes", title: "Next episodes", cards: h.nextEpisodes, items: [] },
    { id: "collection", title: "Next in the collection", items: items(h.nextInCollection ?? []) },
    { id: "more-like", title: h.moreLike?.title ?? "", items: items(h.moreLike?.items ?? []) },
    // Unwatched movies picked at random; the server picks again each hour.
    { id: "surprise", title: "Surprise me", items: items(h.surprise ?? []) },
    { id: "recent-movies", title: "Recently added movies", items: recent.filter((i) => i.kind === "movie") },
    { id: "recent-shows", title: "Recently added shows", items: recent.filter((i) => i.kind === "show") },
  ];
  return shelves.filter((s) => (s.cards ?? s.items).length > 0);
}

/** Continue watching has no full list. */
export const openWatchShelf = (id: Exclude<WatchShelfId, "continue">) => router.push({ pathname: "/watch-shelf", params: { id } });

export const movieItem = (m: MovieSummary): PosterItem => ({
  kind: "movie",
  id: m.id,
  title: m.title,
  year: m.year,
  posterHash: m.posterHash,
  color: m.color,
  watched: !!m.progress?.finished,
  percent: m.progress && !m.progress.finished ? percentDone(m.progress.positionSec, m.durationSec) : 0,
  addedAt: m.addedAt,
});

export const showItem = (s: ShowSummary): PosterItem => ({
  kind: "show",
  id: s.id,
  title: s.title,
  year: s.year,
  posterHash: s.posterHash,
  color: s.color,
  watched: s.episodes > 0 && s.watched === s.episodes,
  addedAt: s.addedAt,
});

export const openPoster = (i: PosterItem) => (i.kind === "movie" ? openMovie(i.id) : openTvShow(i.id));

const RowGap = () => <View style={{ height: 18 }} />;

/** Movies and shows: Continue watching, Next episodes and what's new, then every movie, show and what you've watched. */
export function WatchSection() {
  const t = useTheme();
  const top = useTopInset();
  const width = useGridWidth();
  const shelfWidth = useShelfWidth();
  const admin = useIsAdmin();
  const [tab, setTab] = useState<Tab>("home");
  // A new tab, or a tap on Watch in the title row, fades the content in.
  const jumps = useSectionJumps("watch");
  const tabFade = useTabFade(`${tab}:${jumps}`, jumps > 0);
  const [sortOpen, setSortOpen] = useState(false);
  const sort = useWatchSort();
  const home = useWatchHome();
  const movies = useMovies();
  const shows = useShows();
  const refresh = usePullRefresh(() => Promise.all([home.refetch(), movies.refetch(), shows.refetch()]));

  // Offline, only what's downloaded: movies, and shows with an episode saved.
  const online = useOnline();
  const downloads = useDownloads();
  const all = useMemo(() => {
    const saved = new Set(
      Object.values(downloads).flatMap((d) => (d.status !== "done" ? [] : d.type === "movie" ? [`movie-${d.id}`] : d.type === "show" ? [`show-${d.show.id}`] : [])),
    );
    const list = [...(movies.data ?? []).map(movieItem), ...(shows.data ?? []).map(showItem)].filter((i) => online || saved.has(`${i.kind}-${i.id}`));
    return sortWatch(list, sort, (i) => i);
  }, [movies.data, shows.data, online, downloads, sort]);

  const rows = useMemo((): Row[] => {
    const grid = (list: PosterItem[]): Row[] => gridRows(list).map((r) => ({ kind: "grid", key: `${r[0]!.kind}-${r[0]!.id}`, items: r }));
    if (tab !== "home") return grid(all.filter(inTab(tab)));
    // Home's shelves are the server's; offline it's just the downloads.
    if (!online) return grid(all);
    const h = home.data;
    if (!h) return [];
    return watchShelves(h, all).map((s): Row =>
      s.cards ? { kind: "stills", key: s.id, title: s.title, cards: s.cards } : { kind: "shelf", key: s.id, title: s.title, items: s.items },
    );
  }, [all, home.data, tab, online]);

  // No movies or shows folder on the server yet: just the title and a note.
  const noFolder = home.data?.enabled === false;
  const loading = movies.isPending || shows.isPending || (tab === "home" && home.isPending);
  const failed = movies.error ?? shows.error ?? (tab === "home" ? home.error : null);
  const gridView = tab !== "home" || !online;

  // The title row and tabs stay put above the list.
  const header = (
    <View style={{ paddingTop: top, paddingHorizontal: PAD }}>
      <LibraryTitle
        current="watch"
        right={
          // Home's shelves are in the server's order; the other views have a sort.
          !noFolder && tab !== "home" ? (
            <IconButton label={`Sort, ${WATCH_SORTS.find((s) => s.id === sort)?.label}`} onPress={() => setSortOpen(true)}>
              <FilterIcon color={t.text} />
            </IconButton>
          ) : null
        }
      />
      {noFolder ? null : <TextTabs options={TABS} value={tab} onPick={setTab} />}
      <OfflineNote />
    </View>
  );

  const empty = noFolder ? (
    <Empty title="Nothing to watch yet">
      {admin ? "Mount your movies at /movies and shows at /shows, and they show up here." : "Movies and shows show up here once they're added."}
    </Empty>
  ) : loading ? (
    <Skeleton>
      {gridView ? (
        <CoverGridBones count={6} aspect={1.5} />
      ) : (
        <View style={{ marginTop: -28 }}>
          <ShelfBones titleWidth={170} cardWidth={STILL_CARD_WIDTH} aspect={9 / 16} />
          <ShelfBones titleWidth={190} aspect={1.5} />
        </View>
      )}
    </Skeleton>
  ) : failed ? (
    <Empty title="Couldn't load Watch">{failed.message}</Empty>
  ) : !online && all.length === 0 ? // The offline note above says it.
  null : all.length === 0 ? (
    <Empty title="Nothing to watch yet">Movies and shows show up here once the scan finds them.</Empty>
  ) : tab === "watched" ? (
    <Empty title="Nothing watched yet">{"Movies you finish, and shows you've seen every episode of, go here."}</Empty>
  ) : tab === "home" ? (
    <Empty>Nothing here yet.</Empty>
  ) : (
    <Empty title={tab === "movies" ? "No movies yet" : "No shows yet"}>They show up here once the scan finds them.</Empty>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {header}
      <FlatList
        data={noFolder ? [] : rows}
        keyExtractor={(r) => r.key}
        contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: 18, paddingBottom: 24, flexGrow: 1 }}
        refreshControl={refresh}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Animated.View style={tabFade}>{empty}</Animated.View>}
        ItemSeparatorComponent={gridView ? RowGap : undefined}
        windowSize={7}
        maxToRenderPerBatch={8}
        renderItem={({ item: row, index }) => (
          <Animated.View style={tabFade}>
          {
          row.kind === "grid" ? (
            <View style={{ flexDirection: "row", columnGap: GAP }}>
              {row.items.map((i) => (
                <PosterCard key={`${i.kind}-${i.id}`} item={i} width={width} onPress={() => openPoster(i)} />
              ))}
            </View>
          ) : (
            <View style={{ marginTop: index === 0 ? 6 : 24 }}>
              <SectionHead title={row.title} onOpen={row.key === "continue" ? undefined : () => openWatchShelf(row.key as Exclude<WatchShelfId, "continue">)} />
              <Shelf>
                {row.kind === "stills"
                  ? row.cards.map((c) => <StillCard key={c.id} card={c} />)
                  : row.items.map((i) => <PosterCard key={i.id} item={i} width={shelfWidth} onPress={() => openPoster(i)} />)}
              </Shelf>
            </View>
          )}
          </Animated.View>
        )}
      />
      <WatchSortSheet open={sortOpen} onClose={() => setSortOpen(false)} />
    </View>
  );
}

const inTab = (tab: Exclude<Tab, "home">) => (i: PosterItem) => (tab === "watched" ? i.watched : tab === "movies" ? i.kind === "movie" : i.kind === "show");
