import { getContext } from "@/server/context";
import { hiddenFor, visibleAlbums, visibleArtists, visibleMusicHome } from "@/server/hidden";
import { musicHome } from "@/server/music/home";
import { listPlaylists } from "@/server/music/playlists";
import { likedAlbums, listAlbums, listArtists, musicSummary, pageLikedTracks } from "@/server/music/queries";
import { requirePageUser } from "@/server/session";
import { albumsByArtist, apiPaths, FIRST_CARDS, FIRST_GROUPS, MUSIC_TABS, pageOf, ROW_PAGE } from "@murmur/shared/client";
import { MusicView } from "@/web/music/music-view";

/** Library's Music section: Home's shelves, Liked, playlists, and every album and artist, less what you hid. */
export default async function MusicPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requirePageUser();
  const ctx = await getContext();
  const tab = (await searchParams).tab;
  const playlists = listPlaylists(ctx, user.id);
  const hidden = hiddenFor(ctx, user.id);
  const albums = visibleAlbums(await listAlbums(ctx, user.id, "added"), hidden);
  const artists = visibleArtists(listArtists(ctx), hidden);
  const byArtist = albumsByArtist(albums);
  return (
    <MusicView
      summary={musicSummary(ctx)}
      home={visibleMusicHome(await musicHome(ctx, user.id, playlists), hidden)}
      playlists={playlists}
      // The first screen of Albums and Artists, so each tab opens on its cards at once.
      albumFirsts={{ [apiPaths.albums("added")]: pageOf(albums, (a) => a.id, "", FIRST_CARDS) }}
      artistFirsts={{
        [apiPaths.artists]: pageOf(
          artists.map((a) => ({ ...a, albums: byArtist.get(a.id) ?? [] })),
          (a) => a.id,
          "",
          FIRST_GROUPS,
        ),
      }}
      likedAlbums={visibleAlbums(await likedAlbums(ctx, user.id), hidden)}
      likedSongs={pageLikedTracks(ctx, user.id, hidden, "", ROW_PAGE)}
      tab={MUSIC_TABS.find((t) => t.id === tab)?.id ?? "home"}
    />
  );
}
