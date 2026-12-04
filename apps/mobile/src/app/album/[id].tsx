import { useState } from "react";
import { Pressable, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { albumCover, type AlbumDetail, albumDiscs, albumFacts, songNumber, type TrackDto } from "@murmur/shared/client";
import { Facts, HERO_BLEED, HeroActions, HeroBackdrop, HeroBones, HeroDownload, HeroIcon, ItemHero } from "@/components/hero";
import { AddCircleIcon, MoreIcon } from "@/components/icons";
import { AlbumActions, AlbumAddSheet, openArtist, PlayButton, ShuffleButton, SongSheet, TrackRow } from "@/components/music";
import { MiniHeadBar, MiniHeadSource, useMiniHead } from "@/components/mini-head";
import { Empty, NestedScreen, SectionTitle, useBackIfFocused, useTopInset } from "@/components/page";
import { usePullRefresh } from "@/components/pull-refresh";
import { RemoveDownloadSheet } from "@/components/sheet";
import { Bone, FadeIn, Skeleton, useJustLoaded } from "@/components/skeleton";
import { IconButton, Text } from "@/components/ui";
import { useAlbum } from "@/lib/data";
import { downloadAlbum, removeDownload, useDownload } from "@/lib/downloads";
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
            <HeroActions
              play={<PlayButton label={`Play ${a.title}`} from={{ kind: "album", refId: a.id }} opensPlayer onPress={() => playAlbum(a, -1)} />}
              start={
                <>
                  <ShuffleButton from={{ kind: "album", refId: a.id }} onPlay={() => playAlbum(a, -1, true)} />
                  <AlbumDownloadButton album={a} />
                </>
              }
              // Like, Add to queue and your playlists, for the whole album.
              end={
                <HeroIcon label={`Add ${a.title}`} onPress={() => setAdding(true)}>
                  {(c) => <AddCircleIcon size={24} color={c} checkColor={t.onAccent} />}
                </HeroIcon>
              }
            />
          </ItemHero>
        </MiniHeadSource>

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
        <HeroBones play />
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
      backdrop={a ? <HeroBackdrop path={albumCover(a.id, a.coverHash, 600)} color={a.coverColor} height={top + HERO_BLEED} /> : null}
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

/** The download icon: download, progress (tap to cancel), or downloaded (tap to remove). */
function AlbumDownloadButton({ album }: { album: AlbumDetail }) {
  const d = useDownload("album", album.id);
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <HeroDownload
        download={d}
        label="Download album"
        onDownload={() => downloadAlbum(album)}
        onCancel={() => removeDownload("album", album.id)}
        onRemove={() => setConfirm(true)}
      />
      <RemoveDownloadSheet open={confirm} title={album.title} onConfirm={() => removeDownload("album", album.id)} onClose={() => setConfirm(false)} />
    </>
  );
}
