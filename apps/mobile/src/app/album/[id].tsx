import { useState } from "react";
import { Pressable, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { albumCover, type AlbumDetail, albumDiscs, albumFacts, songNumber, type TrackDto } from "@murmur/shared/client";
import { Facts, HeroBackdrop, HeroBones, ItemHero } from "@/components/hero";
import { CheckIcon, DownloadIcon, MoreIcon, PlusIcon } from "@/components/icons";
import { ActionButton, AlbumActions, AlbumAddSheet, openArtist, PlayButton, ShuffleButton, SongSheet, TrackRow } from "@/components/music";
import { MiniHeadBar, MiniHeadSource, useMiniHead } from "@/components/mini-head";
import { Empty, NestedScreen, SectionTitle, useBackIfFocused, useTopInset } from "@/components/page";
import { usePullRefresh } from "@/components/pull-refresh";
import { RemoveDownloadSheet } from "@/components/sheet";
import { Bone, FadeIn, Skeleton, useJustLoaded } from "@/components/skeleton";
import { ACTION_HEIGHT, IconButton, Text } from "@/components/ui";
import { useAlbum } from "@/lib/data";
import { downloadAlbum, downloadingText, removeDownload, useDownload } from "@/lib/downloads";
import { playMusic } from "@/player/engine";
import { fonts, useTheme } from "@/theme";

const playAlbum = (a: AlbumDetail, index: number, shuffle = false) =>
  playMusic({ kind: "album", refId: a.id, title: a.title, tracks: a.tracks }, index, shuffle);

/** One album: cover, title, artist, year and length, then its songs in order. */
export default function AlbumScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const top = useTopInset();
  const album = useAlbum(id);
  const refresh = usePullRefresh(album.refetch);
  const fade = useJustLoaded(!album.isPending);
  const a = album.data;
  const [more, setMore] = useState(false);
  const [adding, setAdding] = useState(false);
  const [song, setSong] = useState<TrackDto | null>(null);
  const backIfHere = useBackIfFocused();
  const mini = useMiniHead();

  let body: React.ReactNode;
  if (a) {
    body = (
      <FadeIn when={fade} style={{ gap: 16 }}>
        <MiniHeadSource head={mini}>
          <ItemHero cover={albumCover(a.id, a.coverHash, 600)} color={a.coverColor} title={a.title}>
            <Pressable accessibilityRole="link" onPress={() => openArtist(a.artistId)} hitSlop={6} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
              <Text numberOfLines={2} style={{ fontFamily: fonts.bold, fontSize: 15, color: t.accent, textAlign: "center" }}>
                {a.artist}
              </Text>
            </Pressable>
            <Facts items={albumFacts(a)} />
          </ItemHero>
        </MiniHeadSource>

        <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
          <PlayButton from={{ kind: "album", refId: a.id }} opensPlayer onPress={() => playAlbum(a, -1)} />
          <ShuffleButton from={{ kind: "album", refId: a.id }} onPlay={() => playAlbum(a, -1, true)} />
          {/* Like, Add to queue and your playlists, for the whole album. */}
          <ActionButton label={`Add ${a.title}`} round icon={<PlusIcon size={22} color={t.text} />} onPress={() => setAdding(true)} />
          <AlbumDownloadButton album={a} />
        </View>

        {/* One group without a heading for a single disc; "Disc N" above each otherwise. */}
        {albumDiscs(a.tracks).map((d) => (
          <View key={d.disc ?? "all"}>
            {d.disc !== null ? <SectionTitle title={`Disc ${d.disc}`} /> : null}
            {d.tracks.map((tr, i) => (
              <TrackRow
                key={tr.id}
                track={tr}
                n={songNumber(tr, i)}
                albumArtistId={a.artistId}
                onPlay={() => playAlbum(a, a.tracks.indexOf(tr))}
                onMore={() => setSong(tr)}
              />
            ))}
          </View>
        ))}
      </FadeIn>
    );
  } else if (album.isError) {
    body = <Empty title="Couldn't load this album">{album.error.message}</Empty>;
  } else {
    body = (
      <Skeleton style={{ gap: 16 }}>
        <HeroBones />
        <Bone height={ACTION_HEIGHT} radius={ACTION_HEIGHT / 2} style={{ marginTop: 6 }} />
        {[0, 1, 2, 3, 4].map((i) => (
          <Bone key={i} height={18} style={{ marginVertical: 19 }} />
        ))}
      </Skeleton>
    );
  }

  const moreButton = a ? (
    <IconButton label="More options" onPress={() => setMore(true)} style={{ marginRight: -10 }}>
      <MoreIcon color={t.text} />
    </IconButton>
  ) : null;

  return (
    <NestedScreen
      refreshControl={refresh}
      backdrop={a ? <HeroBackdrop path={albumCover(a.id, a.coverHash, 600)} color={a.coverColor} height={top + 460} /> : null}
      right={moreButton}
      onScroll={mini.onScroll}
      bar={a ? <MiniHeadBar head={mini} title={a.title} art={albumCover(a.id, a.coverHash, 600)} right={moreButton} /> : null}
      after={
        <>
          {a ? <AlbumActions album={a} open={more} onClose={() => setMore(false)} onHidden={backIfHere} /> : null}
          {a ? <AlbumAddSheet album={a} open={adding} onClose={() => setAdding(false)} /> : null}
          <SongSheet track={song} onClose={() => setSong(null)} hideAlbum />
        </>
      }
    >
      {body}
    </NestedScreen>
  );
}

/** The round download button: download, progress (tap to cancel), or downloaded (tap to remove). */
function AlbumDownloadButton({ album }: { album: AlbumDetail }) {
  const t = useTheme();
  const d = useDownload("album", album.id);
  const [confirm, setConfirm] = useState(false);
  const pct = d ? Math.round(d.progress * 100) : 0;
  return (
    <>
      {d?.status === "done" ? (
        <ActionButton label="Remove download" round icon={<CheckIcon size={20} color={t.accent} />} onPress={() => setConfirm(true)} />
      ) : d?.status === "downloading" ? (
        <ActionButton
          label={`${downloadingText(d)}, tap to cancel`}
          round
          icon={<Text style={{ fontFamily: fonts.bold, fontSize: 12, color: d.waiting ? t.muted : t.accent }}>{`${pct}%`}</Text>}
          onPress={() => removeDownload("album", album.id)}
        />
      ) : (
        <ActionButton
          label={d?.status === "error" ? "Download failed, try again" : "Download album"}
          round
          icon={<DownloadIcon size={20} color={d?.status === "error" ? t.danger : t.text} />}
          onPress={() => downloadAlbum(album)}
        />
      )}
      <RemoveDownloadSheet open={confirm} title={album.title} onConfirm={() => removeDownload("album", album.id)} onClose={() => setConfirm(false)} />
    </>
  );
}
