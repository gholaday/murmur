import { useMemo, useState } from "react";
import { type NativeScrollEvent, type NativeSyntheticEvent, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { albumCover, movedKey, type PlaylistDetail, ROW_PAGE, type TrackDto } from "@murmur/shared/client";
import { Facts, HERO_COVER, HeroBackdrop, HeroBones, ItemHero } from "@/components/hero";
import { CheckIcon, DownloadIcon, MoreIcon, PlusIcon } from "@/components/icons";
import { PAD } from "@/components/library";
import { MiniHeadBar, MiniHeadSource, useMiniHead } from "@/components/mini-head";
import { BottomMiniPlayer } from "@/components/mini-player";
import { ActionButton, PlayButton, ShuffleButton, SongRow, SongSheet } from "@/components/music";
import { BackRow, Empty, useBottomPad, useTopInset } from "@/components/page";
import { PlaylistActions, PlaylistCover, playlistFacts } from "@/components/playlists";
import { usePullRefresh } from "@/components/pull-refresh";
import { RemoveDownloadSheet, SheetItem } from "@/components/sheet";
import { Bone, FadeIn, ListRowBone, Skeleton, useJustLoaded } from "@/components/skeleton";
import { SortableList, SortableScrollView } from "@/components/sortable-list";
import { toast } from "@/components/toast";
import { ACTION_HEIGHT, IconButton, Text } from "@/components/ui";
import { keys, movePlaylistTrack, removePlaylistTrack, restorePlaylistTrack, usePlaylist } from "@/lib/data";
import { downloadingText, downloadPlaylist, removeDownload, usePlaylistDownload } from "@/lib/downloads";
import { jumpToSection } from "@/lib/library";
import { queryClient } from "@/lib/query";
import { type MusicSource, playMusic } from "@/player/engine";
import { fonts, useTheme } from "@/theme";

/** One of your playlists: play or shuffle it, drag songs to reorder, remove them, rename or delete it. */
export default function PlaylistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const top = useTopInset();
  const bottom = useBottomPad();
  const playlist = usePlaylist(id);
  const refresh = usePullRefresh(playlist.refetch);
  const fade = useJustLoaded(!playlist.isPending);
  const p = playlist.data;
  const [more, setMore] = useState(false);
  const [song, setSong] = useState<TrackDto | null>(null);
  const mini = useMiniHead();
  const source: MusicSource | null = p ? { kind: "playlist", refId: p.id, title: p.name, tracks: p.tracks } : null;
  const first = p?.covers[0];
  const firstCover = first ? albumCover(first.albumId, first.coverHash, 600) : null;

  // The playlist is whole on the phone, so it plays with no connection, but a long one draws a
  // page of rows at a time: more as the end comes near.
  const [shown, setShown] = useState(ROW_PAGE);
  const rows = useMemo(() => p?.tracks.slice(0, shown) ?? [], [p?.tracks, shown]);
  const nearEnd = ({ nativeEvent: e }: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (p && shown < p.tracks.length && e.contentOffset.y + e.layoutMeasurement.height * 2.5 > e.contentSize.height) setShown((n) => n + ROW_PAGE);
  };

  // Shown at once; only the change is sent, and a failure puts the old order back.
  const change = (tracks: TrackDto[], send: (order: TrackDto[]) => Promise<unknown>) => {
    const before = queryClient.getQueryData<PlaylistDetail>(keys.playlist(id));
    if (!before) return;
    queryClient.setQueryData<PlaylistDetail>(keys.playlist(id), { ...before, tracks });
    send(tracks).catch((err: unknown) => {
      queryClient.setQueryData(keys.playlist(id), before);
      toast.error(err instanceof Error ? err.message : "Couldn't save the playlist.");
    });
  };
  /** The rows on screen came back in a new order: the one song that moved goes after the one above it now. */
  const reorder = (ids: string[]) => {
    if (!p) return;
    const moved = movedKey(rows.map((tr) => tr.id), ids);
    if (!moved) return;
    const byId = new Map(p.tracks.map((tr) => [tr.id, tr]));
    const tracks = [...ids.flatMap((k) => byId.get(k) ?? []), ...p.tracks.slice(rows.length)];
    const afterId = ids[ids.indexOf(moved) - 1] ?? null;
    change(tracks, (order) => movePlaylistTrack(id, moved, afterId, order));
  };
  const addSongs = () => router.push({ pathname: "/add-songs", params: { id } });
  const remove = (track: TrackDto) => {
    if (!p) return;
    const before = p.tracks;
    const afterId = before[before.indexOf(track) - 1]?.id ?? null;
    change(
      before.filter((tr) => tr.id !== track.id),
      (order) => removePlaylistTrack(id, track.id, order),
    );
    toast.show("Removed from the playlist", {
      action: { label: "Undo", onPress: () => change(before, (order) => restorePlaylistTrack(id, track.id, afterId, order)) },
      duration: 5000,
    });
  };

  let body: React.ReactNode;
  if (p && source) {
    body = (
      <FadeIn when={fade} style={{ gap: 16 }}>
        <MiniHeadSource head={mini}>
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
        </MiniHeadSource>

        {p.tracks.length ? (
          <>
            <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
              <PlayButton from={source} opensPlayer onPress={() => playMusic(source, -1)} />
              <ShuffleButton from={source} onPlay={() => playMusic(source, -1, true)} />
              <ActionButton label="Add songs" round icon={<PlusIcon size={22} color={t.text} />} onPress={addSongs} />
              <PlaylistDownloadButton playlist={p} />
            </View>
            <View style={{ marginHorizontal: -8 }}>
              <SortableList
                items={rows}
                keyOf={(tr) => tr.id}
                onReorder={reorder}
                renderRow={(tr, i) => <SongRow track={tr} sortable onPlay={() => playMusic(source, i)} onMore={setSong} />}
              />
              {/* The rows still to draw, as placeholders the shape of a row. */}
              {shown < p.tracks.length ? (
                <Skeleton style={{ paddingHorizontal: 8 }}>
                  {[0, 1, 2].map((i) => (
                    <ListRowBone key={i} thumb={44} />
                  ))}
                </Skeleton>
              ) : null}
            </View>
          </>
        ) : (
          <View style={{ alignItems: "center", gap: 16 }}>
            <Empty title="No songs yet">Find songs and add them with one tap.</Empty>
            <View style={{ width: 180 }}>
              <ActionButton label="Add songs" primary icon={<PlusIcon size={20} color={t.onAccent} />} onPress={addSongs} />
            </View>
          </View>
        )}
      </FadeIn>
    );
  } else if (playlist.isError) {
    body = <Empty title="Couldn't load this playlist">{playlist.error.message}</Empty>;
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

  const moreButton = p ? (
    <IconButton label="Playlist options" onPress={() => setMore(true)} style={{ marginRight: -10 }}>
      <MoreIcon color={t.text} />
    </IconButton>
  ) : null;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SortableScrollView
        contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: top, paddingBottom: bottom }}
        refreshControl={refresh}
        onScroll={(e) => {
          nearEnd(e);
          mini.onScroll(e);
        }}
        scrollEventThrottle={16}
      >
        {/* Tinted from the first album, as the web's is. */}
        {p ? <HeroBackdrop path={firstCover} color={null} height={top + 460} /> : null}
        <BackRow right={moreButton} />
        {body}
      </SortableScrollView>
      {p ? <MiniHeadBar head={mini} title={p.name} art={firstCover} right={moreButton} /> : null}
      <BottomMiniPlayer />
      <SongSheet
        track={song}
        onClose={() => setSong(null)}
        extra={(track, close) => (
          <SheetItem
            label="Remove from this playlist"
            danger
            onPress={() => {
              close();
              remove(track);
            }}
          />
        )}
      />
      {p ? <PlaylistActions playlist={p} open={more} onClose={() => setMore(false)} onDeleted={() => {
        // Replaced, not gone back to, like the web: Library on Music.
        jumpToSection("music");
        router.replace("/");
      }} /> : null}
    </View>
  );
}

/**
 * The round download button, as on an album: download, progress (tap to cancel), or downloaded
 * (tap to remove). Songs added since it was downloaded make it Download again, for just those.
 */
function PlaylistDownloadButton({ playlist }: { playlist: PlaylistDetail }) {
  const t = useTheme();
  const { download: d, missing } = usePlaylistDownload(playlist);
  const [confirm, setConfirm] = useState(false);
  const pct = d ? Math.round(d.progress * 100) : 0;
  return (
    <>
      {d?.status === "downloading" ? (
        <ActionButton
          label={`${downloadingText(d)}, tap to cancel`}
          round
          icon={<Text style={{ fontFamily: fonts.bold, fontSize: 12, color: d.waiting ? t.muted : t.accent }}>{`${pct}%`}</Text>}
          onPress={() => removeDownload("playlist", playlist.id)}
        />
      ) : d?.status === "done" && !missing ? (
        <ActionButton label="Remove download" round icon={<CheckIcon size={20} color={t.accent} />} onPress={() => setConfirm(true)} />
      ) : (
        <ActionButton
          label={d?.status === "error" ? "Download failed, try again" : "Download playlist"}
          round
          icon={<DownloadIcon size={20} color={d?.status === "error" ? t.danger : t.text} />}
          onPress={() => downloadPlaylist(playlist)}
        />
      )}
      <RemoveDownloadSheet open={confirm} title={playlist.name} onConfirm={() => removeDownload("playlist", playlist.id)} onClose={() => setConfirm(false)} />
    </>
  );
}
