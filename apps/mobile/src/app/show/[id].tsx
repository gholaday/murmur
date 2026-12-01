import { useMemo, useState } from "react";
import { Animated, Pressable, TextInput, View } from "react-native";
import Reanimated from "react-native-reanimated";
import { router, useLocalSearchParams } from "expo-router";
import { apiPaths, type BookmarkDto, type EpisodeWithShow, SHOW_TABS, type ShowTab } from "@murmur/shared/client";
import { BookmarkRows, openBookmark } from "@/components/bookmarks";
import { MoreLikeList } from "@/components/browse";
import { MiniHeadBar, MiniHeadSource, useMiniHead, useMiniHeadHeight } from "@/components/mini-head";
import { BottomMiniPlayer } from "@/components/mini-player";
import { EpisodeRow } from "@/components/episode-row";
import { HeroBackdrop } from "@/components/hero";
import { CloseIcon, FilterIcon, MoreIcon, SearchIcon } from "@/components/icons";
import { PAD } from "@/components/library";
import { BackRow, Empty, NestedFallback, useBottomPad, useTopInset } from "@/components/page";
import { Sheet, SheetItem } from "@/components/sheet";
import { FadeIn, Skeleton } from "@/components/skeleton";
import { usePullRefresh } from "@/components/pull-refresh";
import { EpisodeRowBones, ShowActions, ShowHero, ShowHeroBones, UnsubscribeSheet } from "@/components/podcasts";
import { StickyHeading, useStickyHeading } from "@/components/sticky-heading";
import { TextTabs, useTabFade } from "@/components/text-tabs";
import { IconButton, Text } from "@/components/ui";
import { usePodcastBookmarks } from "@/lib/bookmarks";
import { type EpisodeListOptions, localEpisodeList, useEpisodeList, usePodcast } from "@/lib/data";
import { useHasDirectory } from "@/lib/directory";
import { useDebounced } from "@/lib/search";
import { fonts, useTheme } from "@/theme";

type Item = "top" | "heading" | "loading" | "empty" | "bookmarks" | "morelike" | EpisodeWithShow;

/** A podcast's bookmarks by episode, the most recently bookmarked first. */
function byEpisode(bookmarks: BookmarkDto[]): BookmarkDto[][] {
  const groups = new Map<string, BookmarkDto[]>();
  for (const b of bookmarks) groups.set(b.itemId, [...(groups.get(b.itemId) ?? []), b]);
  const newest = (group: BookmarkDto[]) => Math.max(...group.map((b) => b.createdAt));
  return [...groups.values()].sort((a, b) => newest(b) - newest(a));
}

/** The list a show opens on, and the one saved for when there's no connection. */
const NEWEST: EpisodeListOptions = { oldest: false, unplayed: false, q: "" };

/** After unsubscribing: the Podcasts tab in place of this page, like the web. */
const toPodcasts = () => router.replace("/podcasts");

export default function ShowScreen() {
  const t = useTheme();
  const top = useTopInset();
  const bottomPad = useBottomPad();
  // `tab` opens a tab other than Episodes, e.g. More like from a Browse shelf.
  const { id, tab: openOn } = useLocalSearchParams<{ id: string; tab?: string }>();
  const hasDirectory = useHasDirectory();
  const podcast = usePodcast(id);
  const [oldestFirst, setOldestFirst] = useState(false);
  const [sheet, setSheet] = useState<null | "menu" | "unsubscribe" | "sort">(null);
  const bookmarks = usePodcastBookmarks(id);
  const bookmarkGroups = useMemo(() => byEpisode(bookmarks), [bookmarks]);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [aboutOpen, setAboutOpen] = useState(false);
  // Only what had to wait fades in; anything already cached shows at once.
  const [showWaited] = useState(!podcast.data);

  const show = podcast.data;
  const [tab, setTab] = useState<ShowTab>(openOn === "morelike" ? "morelike" : "episodes");
  // Bookmarks is only a tab while there are some; deleting the last one goes back to Episodes.
  // More like needs a server with the podcast directory.
  const shownTab: ShowTab = (tab === "bookmarks" && !bookmarks.length) || (tab === "morelike" && !hasDirectory) ? "episodes" : tab;
  // Kept there, so a bookmark added later doesn't switch tabs by itself. More like stays asked
  // for, in case prefs are still loading.
  if (shownTab !== tab && tab === "bookmarks") setTab(shownTab);
  const tabs = useMemo(
    () => SHOW_TABS.filter((s) => (s.id !== "bookmarks" || bookmarks.length) && (s.id !== "morelike" || hasDirectory)),
    [bookmarks.length, hasDirectory],
  );
  // Search and sort are for episodes; bookmarks and similar shows are as they are.
  const episodeTab = shownTab === "episodes" || shownTab === "unplayed";
  const tabFade = useTabFade(shownTab);

  // The server orders, narrows and searches the list (titles and the start of the notes), a page
  // at a time: the newest episodes are one list, Unplayed, Oldest first and each search another.
  const q = useDebounced(query.trim().toLowerCase(), 250);
  const newest = useEpisodeList(id, NEWEST);
  const listed = useMemo(() => ({ oldest: oldestFirst, unplayed: shownTab === "unplayed", q }), [oldestFirst, shownTab, q]);
  const picked = useEpisodeList(id, listed);
  // With no connection a list never asked for can't load; what's saved of the newest stands in.
  const offline = picked.failed && newest.items.length > 0;
  const episodes = useMemo(() => (offline ? localEpisodeList(newest.items, listed) : picked.items), [offline, newest.items, picked.items, listed]);
  const [episodesWaited] = useState(!newest.items.length);
  const visible: EpisodeWithShow[] = useMemo(
    () =>
      show
        ? episodes.map((e) => ({
            ...e,
            podcastTitle: show.title,
            podcastCoverHash: show.coverHash,
            podcastCoverColor: show.coverColor,
            speed: show.speed,
          }))
        : [],
    [episodes, show],
  );
  const more = !offline && picked.more;
  const mini = useMiniHead();
  // The tabs stop under the slim bar, which shows by the time they reach it.
  const sticky = useStickyHeading(useMiniHeadHeight(), mini.onY);
  const refresh = usePullRefresh(() => Promise.all([podcast.refetch(), picked.refetch()]));
  // The list's items: the top of the page, the heading (which sticks), then the tab's content.
  const items: Item[] = useMemo(() => {
    if (shownTab === "bookmarks") return ["top", "heading", "bookmarks"];
    if (shownTab === "morelike") return ["top", "heading", "morelike"];
    if (!visible.length && picked.loading) return ["top", "heading", "loading"];
    return visible.length ? ["top", "heading", ...visible] : ["top", "heading", "empty"];
  }, [picked.loading, visible, shownTab]);

  if (!show) {
    return (
      <NestedFallback>{podcast.isError ? <Empty title="Couldn't load this podcast">{podcast.error.message}</Empty> : <ShowHeroBones />}</NestedFallback>
    );
  }

  const cover600 = show.coverHash ? apiPaths.podcastCoverUrl(show.id, show.coverHash, 600) : null;

  const moreButton = (
    <IconButton label="More options" onPress={() => setSheet("menu")} style={{ marginRight: -10 }}>
      <MoreIcon color={t.text} />
    </IconButton>
  );

  const topBlock = (
    <View>
      <HeroBackdrop path={cover600} color={show.coverColor} height={top + 400} />
      <View {...sticky.topProps} style={[sticky.topProps.style, { paddingTop: top, paddingHorizontal: PAD }]}>
        <BackRow right={moreButton} />
        <MiniHeadSource head={mini}>
          <ShowHero
            cover={cover600}
            color={show.coverColor}
            title={show.title}
            author={show.author}
            episodeCount={show.episodeCount}
            latestPublishedAt={show.latestPublishedAt}
            privateFeed={show.privateFeed}
            onUnsubscribe={() => setSheet("unsubscribe")}
          />
        </MiniHeadSource>

        {show.lastError ? (
          <Text variant="small" style={{ color: t.danger, marginTop: 14 }}>
            Last feed check failed: {show.lastError}
          </Text>
        ) : null}

        {show.description ? (
          <Pressable onPress={() => setAboutOpen((o) => !o)} style={{ marginTop: 18, gap: 4 }}>
            <Text numberOfLines={aboutOpen ? undefined : 2}>{show.description}</Text>
            {show.description.length > 120 ? (
              <Text variant="small" style={{ color: t.accent, fontFamily: fonts.bold }}>
                {aboutOpen ? "Less" : "More"}
              </Text>
            ) : null}
          </Pressable>
        ) : null}
      </View>
    </View>
  );

  const heading = (
    <StickyHeading sticky={sticky.sticky}>
      <TextTabs
        options={tabs}
        value={shownTab}
        onPick={setTab}
        gap={20}
        trailing={
          !episodeTab ? null : (
            <>
              <IconButton
                label={searching ? "Close search" : "Search episodes"}
                onPress={() => {
                  setSearching((s) => !s);
                  setQuery("");
                }}
              >
                {searching ? <CloseIcon color={t.text} /> : <SearchIcon color={t.text} />}
              </IconButton>
              <IconButton label="Sort episodes" onPress={() => setSheet("sort")}>
                <FilterIcon color={t.text} />
              </IconButton>
            </>
          )
        }
      />
      {searching && episodeTab ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              height: 48,
              paddingHorizontal: 14,
              borderRadius: 14,
              backgroundColor: t.surface,
              marginTop: 10,
            }}
          >
            <SearchIcon size={20} color={t.muted} />
            <TextInput
              autoFocus
              value={query}
              onChangeText={setQuery}
              placeholder="Search episodes"
              placeholderTextColor={t.faint}
              selectionColor={t.accent}
              style={{ flex: 1, color: t.text, fontFamily: fonts.medium, fontSize: 15 }}
            />
          </View>
        ) : null}
    </StickyHeading>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <FadeIn when={showWaited} style={{ flex: 1 }}>
        <Animated.FlatList
          data={items}
          keyExtractor={(item) => (typeof item === "string" ? item : item.id)}
          contentContainerStyle={{ paddingBottom: bottomPad }}
          keyboardShouldPersistTaps="handled"
          {...sticky.scrollProps}
          stickyHeaderIndices={[1]}
          // Fewer offscreen rows kept than the default 10 screens each way.
          windowSize={7}
          maxToRenderPerBatch={8}
          // Nearing the end loads the next page.
          onEndReached={episodeTab && more ? picked.loadMore : undefined}
          onEndReachedThreshold={1.5}
          refreshControl={refresh}
          renderItem={({ item }) =>
            item === "top" ? (
              topBlock
            ) : item === "heading" ? (
              heading
            ) : item === "loading" ? (
              <Skeleton style={{ paddingHorizontal: PAD }}>
                <EpisodeRowBones />
              </Skeleton>
            ) : item === "empty" ? (
              <Reanimated.View style={tabFade}>
                {q ? (
                  <Empty>No episodes match.</Empty>
                ) : shownTab === "unplayed" ? (
                  <Empty title="No unplayed episodes">You&apos;re all caught up.</Empty>
                ) : (
                  <Empty>No episodes.</Empty>
                )}
              </Reanimated.View>
            ) : item === "morelike" ? (
              <Reanimated.View style={[{ paddingHorizontal: PAD }, tabFade]}>
                <MoreLikeList feedUrl={show.feedUrl} />
              </Reanimated.View>
            ) : item === "bookmarks" ? (
              <Reanimated.View style={[{ paddingHorizontal: PAD - 12, paddingTop: 8, gap: 12 }, tabFade]}>
                {bookmarkGroups.map((group) => (
                  <View key={group[0]!.itemId} style={{ gap: 2 }}>
                    <Text variant="bodyStrong" numberOfLines={2} style={{ paddingHorizontal: 12 }}>
                      {group[0]!.title}
                    </Text>
                    <BookmarkRows bookmarks={group} onJump={openBookmark} />
                  </View>
                ))}
              </Reanimated.View>
            ) : (
              <Reanimated.View style={tabFade}>
                <FadeIn when={episodesWaited} style={{ paddingHorizontal: PAD }}>
                  <EpisodeRow episode={item} />
                </FadeIn>
              </Reanimated.View>
            )
          }
          // The rows still to come, as placeholders the shape of a row.
          ListFooterComponent={
            episodeTab && more && visible.length ? (
              <Skeleton style={{ paddingHorizontal: PAD }}>
                <EpisodeRowBones count={3} />
              </Skeleton>
            ) : undefined
          }
        />
      </FadeIn>
      <MiniHeadBar head={mini} title={show.title} art={cover600} right={moreButton} />

      <BottomMiniPlayer />
      <ShowActions show={show} open={sheet === "menu"} onClose={() => setSheet(null)} onUnsubscribed={toPodcasts} />

      <Sheet open={sheet === "sort"} onClose={() => setSheet(null)} title="Sort episodes">
        {[false, true].map((oldest) => (
          <SheetItem
            key={String(oldest)}
            label={oldest ? "Oldest first" : "Newest first"}
            active={oldestFirst === oldest}
            onPress={() => {
              setOldestFirst(oldest);
              setSheet(null);
            }}
          />
        ))}
      </Sheet>

      <UnsubscribeSheet show={show} open={sheet === "unsubscribe"} onClose={() => setSheet(null)} after={toPodcasts} />
    </View>
  );
}
