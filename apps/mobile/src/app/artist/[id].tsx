import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { apiPaths, type ArtistDetail, artistImage, artistSub, errorText, plural, type TrackDto } from "@murmur/shared/client";
import { Cover } from "@/components/cover";
import { HeroIcon, RoundPlay } from "@/components/hero";
import { MoreIcon, ProfileIcon, ShuffleIcon } from "@/components/icons";
import { toast } from "@/components/toast";
import { Grid, useGridWidth } from "@/components/library";
import { AlbumCard, ArtistActions, SongRow, SongSheet, useHasArtistActions } from "@/components/music";
import { MiniHeadBar, MiniHeadSource, useMiniHead } from "@/components/mini-head";
import { Empty, NestedScreen, PageTitle, SectionTitle, useBackIfFocused } from "@/components/page";
import { usePullRefresh } from "@/components/pull-refresh";
import { Bone, CoverGridBones, FadeIn, Skeleton, useJustLoaded } from "@/components/skeleton";
import { IconButton } from "@/components/ui";
import { api } from "@/lib/api";
import { useArtist } from "@/lib/data";
import { isPlayingFrom, playMusic, shuffleTo, toggle, usePlayerSelect } from "@/player/engine";
import { useTheme } from "@/theme";

const PHOTO = 96;

/**
 * Play plays everything of theirs, albums newest first then Appears on; Shuffle beside it turns
 * shuffle on and plays. Their songs are fetched when pressed: the page only lists their albums.
 * Like the web's.
 */
function ArtistPlay({ artist }: { artist: ArtistDetail }) {
  const from = usePlayerSelect((s) => isPlayingFrom(s, "artist", artist.id));
  const playing = usePlayerSelect((s) => from && s.playing);
  const shuffleOn = usePlayerSelect((s) => s.shuffle);
  const [loading, setLoading] = useState(false);
  const start = async (shuffle: boolean) => {
    if (from && !shuffle) return toggle();
    setLoading(true);
    try {
      const tracks = await api<TrackDto[]>(apiPaths.artistTracks(artist.id));
      if (shuffle) shuffleTo(true);
      playMusic({ kind: "artist", refId: artist.id, title: artist.name, tracks }, -1);
      router.push("/player");
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setLoading(false);
    }
  };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 8, marginLeft: -4 }}>
      <RoundPlay
        small
        playing={playing}
        loading={loading}
        label={from ? (playing ? "Pause" : "Continue") : `Play ${artist.name}`}
        onPress={() => void start(false)}
      />
      <HeroIcon label={`Shuffle ${artist.name}`} on={from && shuffleOn} onPress={() => void start(true)}>
        {(color) => <ShuffleIcon color={color} />}
      </HeroIcon>
    </View>
  );
}

/** All of an artist's albums, newest first, then songs of theirs on other albums. */
export default function ArtistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const width = useGridWidth();
  const artist = useArtist(id);
  const refresh = usePullRefresh(artist.refetch);
  const fade = useJustLoaded(!artist.isPending);
  const a = artist.data;
  const photo = a ? artistImage(a, 600) : null;
  const [song, setSong] = useState<TrackDto | null>(null);
  const [menu, setMenu] = useState(false);
  const hasMenu = useHasArtistActions();
  const backIfHere = useBackIfFocused();
  const mini = useMiniHead();

  let body: React.ReactNode;
  if (a) {
    body = (
      <FadeIn when={fade}>
        {/* Their photo beside the name, like the web; an album cover of theirs, else a person icon. */}
        <MiniHeadSource head={mini}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            {photo ? (
              <Cover path={photo} title={a.name} size={PHOTO} radius={PHOTO / 2} />
            ) : (
              <View style={{ width: PHOTO, height: PHOTO, borderRadius: PHOTO / 2, backgroundColor: t.surface, alignItems: "center", justifyContent: "center" }}>
                <ProfileIcon size={40} color={t.muted} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <PageTitle title={a.name} sub={artistSub(a)} />
              <ArtistPlay artist={a} />
            </View>
          </View>
        </MiniHeadSource>
        {a.albums.length ? (
          <View style={{ marginTop: 16 }}>
            <Grid>
              {a.albums.map((al) => (
                <AlbumCard key={al.id} album={al} width={width} sub={al.year ?? plural(al.trackCount, "song")} />
              ))}
            </Grid>
          </View>
        ) : null}
        {a.appearsOn.length ? (
          <>
            <SectionTitle title="Appears on" />
            {a.appearsOn.map((tr) => (
              <SongRow
                key={tr.id}
                track={tr}
                onPlay={() => playMusic({ kind: "artist", refId: a.id, title: a.name, tracks: a.appearsOn }, a.appearsOn.indexOf(tr))}
                onMore={() => setSong(tr)}
              />
            ))}
          </>
        ) : null}
      </FadeIn>
    );
  } else if (artist.isError) {
    body = <Empty title="Couldn't load this artist">{artist.error.message}</Empty>;
  } else {
    body = (
      <Skeleton style={{ gap: 16 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
          <Bone width={PHOTO} height={PHOTO} radius={PHOTO / 2} />
          <View style={{ flex: 1, gap: 10 }}>
            <Bone width="70%" height={30} />
            <Bone width="45%" height={14} />
          </View>
        </View>
        <CoverGridBones count={6} />
      </Skeleton>
    );
  }

  // The menu holds Change photo (admins) and Hide (servers that can), as the cards do.
  const menuButton =
    a && hasMenu ? (
      <IconButton label="Artist options" onPress={() => setMenu(true)}>
        <MoreIcon size={22} color={t.text} />
      </IconButton>
    ) : null;

  return (
    <NestedScreen
      refreshControl={refresh}
      right={menuButton}
      onScroll={mini.onScroll}
      bar={a ? <MiniHeadBar head={mini} title={a.name} art={photo} shape="round" right={menuButton} /> : null}
      after={
        <>
          <SongSheet track={song} onClose={() => setSong(null)} />
          {a ? <ArtistActions artist={a} open={menu} onClose={() => setMenu(false)} onHidden={backIfHere} /> : null}
        </>
      }
    >
      {body}
    </NestedScreen>
  );
}
