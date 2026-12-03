"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { albumCover, apiPaths, artistImage, plural, type SearchResultsDto } from "@murmur/shared/client";
import { api } from "../api";
import { Cover } from "../cover";
import { CloseIcon, LibraryIcon, ProfileIcon, SearchIcon } from "../icons";
import { usePlayerControls } from "../player/engine";
import { useTabPrefs } from "../shell";
import { readRecent, RECENT_CHANGED, rememberSearch, searchQuery, useSearchQuery, writeRecent } from "./query";

/** One line in the dropdown: a result, with where it goes. */
interface Hit {
  key: string;
  title: string;
  sub: string | null;
  /** What it is, in grey on the right. */
  kind: string;
  /** A cover; an author or series has an icon instead. */
  art: { src: string | null; color: string | null; shape?: "round" | "poster" | "person" | "series" };
  go: () => void;
}

/** The best few of each kind, in Search's order: books, podcasts, music, Watch. Each kind shows at most three. */
function hitsOf(r: SearchResultsDto, tabs: ReturnType<typeof useTabPrefs>, open: (href: string) => void, playSong: (i: number) => void): Array<{ group: string; hits: Hit[] }> {
  const groups: Array<{ group: string; hits: Hit[] }> = [];
  const add = (group: string, hits: Hit[]) => {
    if (hits.length) groups.push({ group, hits: hits.slice(0, 3) });
  };
  if (tabs.books !== false)
    add("Books", [
      ...r.authors.slice(0, 1).map((a) => ({ key: `a${a.name}`, title: a.name, sub: plural(a.books, "book"), kind: "Author", art: { src: null, color: null, shape: "person" as const }, go: () => open(`/?author=${encodeURIComponent(a.name)}`) })),
      ...r.books.map((b) => ({ key: `b${b.id}`, title: b.title, sub: b.author, kind: "Book", art: { src: b.coverHash ? apiPaths.coverUrl(b.id, b.coverHash, 200) : null, color: b.coverColor }, go: () => open(`/book/${b.id}`) })),
      ...r.series.slice(0, 1).map((s) => ({ key: `s${s.name}`, title: s.name, sub: plural(s.books, "book"), kind: "Series", art: { src: null, color: null, shape: "series" as const }, go: () => open(`/?series=${encodeURIComponent(s.name)}`) })),
    ]);
  if (tabs.podcasts)
    add("Podcasts", [
      ...r.podcasts.map((p) => ({ key: `p${p.id}`, title: p.title, sub: p.author, kind: "Podcast", art: { src: p.coverHash ? apiPaths.podcastCoverUrl(p.id, p.coverHash, 200) : null, color: p.coverColor }, go: () => open(`/podcasts/${p.id}`) })),
      ...r.episodes.slice(0, 2).map((e) => ({ key: `e${e.id}`, title: e.title, sub: e.podcastTitle, kind: "Episode", art: { src: e.podcastCoverHash ? apiPaths.podcastCoverUrl(e.podcastId, e.podcastCoverHash, 200) : null, color: e.podcastCoverColor }, go: () => open(`/podcasts/${e.podcastId}`) })),
    ]);
  if (tabs.music)
    add("Music", [
      ...r.artists.slice(0, 1).map((a) => ({ key: `r${a.id}`, title: a.name, sub: plural(a.albumCount, "album"), kind: "Artist", art: { src: artistImage(a), color: null, shape: "round" as const }, go: () => open(`/music/artist/${a.id}`) })),
      ...r.albums.slice(0, 1).map((a) => ({ key: `l${a.id}`, title: a.title, sub: a.artist, kind: "Album", art: { src: albumCover(a.id, a.coverHash), color: a.coverColor }, go: () => open(`/music/album/${a.id}`) })),
      ...r.songs.slice(0, 2).map((t, i) => ({ key: `t${t.id}`, title: t.title, sub: t.artist, kind: "Song", art: { src: albumCover(t.albumId, t.coverHash), color: null }, go: () => playSong(i) })),
    ]);
  if (tabs.watch)
    add(
      "Watch",
      r.watch.map((w) => ({
        key: `w${w.kind}${w.id}`,
        title: w.title,
        sub: w.year,
        kind: w.kind === "movie" ? "Movie" : "Show",
        art: { src: w.posterHash ? (w.kind === "movie" ? apiPaths.movieArtUrl : apiPaths.showArtUrl)(w.id, "poster", w.posterHash, "small") : null, color: w.color, shape: "poster" as const },
        go: () => open(`/watch/${w.kind}/${w.id}`),
      })),
    );
  return groups;
}

/**
 * Wide screens: Search's box, always in the top bar. With the box open, a dropdown under it shows
 * your recent searches, or as you type the best few of each kind and a last row for all results,
 * which opens the Search page. On the Search page itself the box types the page's search and
 * there's no dropdown. Arrow keys move through the rows, Enter opens one (or all results), and Esc
 * or a click outside closes it.
 */
export function TopSearch() {
  const router = useRouter();
  const pathname = usePathname();
  const onPage = pathname.startsWith("/search");
  const tabs = useTabPrefs();
  const player = usePlayerControls();
  const query = useSearchQuery();
  const q = query.trim();
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [results, setResults] = useState<SearchResultsDto | null>(null);
  const [failed, setFailed] = useState(false);
  const [pick, setPick] = useState(-1);
  const box = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const read = () => setRecent(readRecent());
    read();
    window.addEventListener(RECENT_CHANGED, read);
    return () => window.removeEventListener(RECENT_CHANGED, read);
  }, []);

  // Going somewhere closes the dropdown; leaving Search empties the box.
  useEffect(() => {
    setOpen(false);
    if (!pathname.startsWith("/search")) searchQuery.set("");
  }, [pathname]);

  // A click anywhere outside the box closes it.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  // Asks once typing pauses; an answer for an older search is dropped. The last answer stays until the next comes.
  useEffect(() => {
    setPick(-1);
    if (onPage || !q) {
      setResults(null);
      setFailed(false);
      return;
    }
    let stale = false;
    const timer = setTimeout(() => {
      api<SearchResultsDto>(apiPaths.search(q, "all")).then(
        (r) => {
          if (stale) return;
          setResults(r);
          setFailed(false);
        },
        () => {
          if (!stale) setFailed(true);
        },
      );
    }, 200);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [q, onPage]);

  const leave = () => {
    setOpen(false);
    input.current?.blur();
  };
  const openHref = (href: string) => {
    rememberSearch(q);
    leave();
    router.push(href);
  };
  const all = () => {
    rememberSearch(q);
    leave();
    router.push(`/search?q=${encodeURIComponent(q)}`);
  };
  const shown = results;
  const groups = shown && q ? hitsOf(shown, tabs, openHref, (i) => {
    rememberSearch(q);
    leave();
    player.playMusic({ kind: "songs", refId: null, title: `"${shown.q}"`, tracks: shown.songs }, i);
  }) : [];
  const hits = groups.flatMap((g) => g.hits);

  // The rows the arrow keys move through: recent searches, or the results then All results.
  const rows = q ? hits.length + 1 : recent.length;
  const choose = (i: number) => {
    if (!q) return searchQuery.set(recent[i] ?? "");
    if (i < hits.length) hits[i]!.go();
    else all();
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      // Not the browser's own Esc in a search box, which clears it (and so would open it again).
      e.preventDefault();
      leave();
      return;
    }
    if (onPage || !open || !rows) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      // Around the rows and back to the box (-1), either way.
      const step = e.key === "ArrowDown" ? 1 : -1;
      setPick((p) => ((p + 1 + step + rows + 1) % (rows + 1)) - 1);
    }
  };

  const showDrop = open && !onPage && (q ? !!shown || failed : recent.length > 0);
  let row = -1;
  return (
    <form
      ref={box}
      className="topbar-search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (onPage) {
          rememberSearch(q);
          input.current?.blur();
        } else if (pick >= 0 && pick < rows) choose(pick);
        else if (q) all();
      }}
    >
      <label className="search-field">
        <SearchIcon size={20} />
        <input
          ref={input}
          type="search"
          enterKeyHint="search"
          aria-label="Search"
          placeholder="Search"
          autoComplete="off"
          aria-expanded={showDrop}
          aria-controls="topbar-search-drop"
          value={query}
          onChange={(e) => {
            searchQuery.set(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKey}
        />
        {query ? (
          <button
            type="button"
            className="icon-btn"
            aria-label="Clear"
            onClick={() => {
              searchQuery.set("");
              input.current?.focus();
            }}
          >
            <CloseIcon size={20} />
          </button>
        ) : null}
      </label>
      {showDrop ? (
        <div className="topbar-search-drop" id="topbar-search-drop" role="listbox" aria-label="Search results">
          {!q ? (
            <>
              <div className="eyebrow topbar-search-label">Recent</div>
              {recent.map((r, i) => (
                <div key={r} className={`topbar-search-recent${pick === i ? " on" : ""}`}>
                  <button type="button" className="topbar-search-row" role="option" aria-selected={pick === i} onClick={() => choose(i)}>
                    <SearchIcon size={18} />
                    <span className="topbar-search-title">{r}</span>
                  </button>
                  <button type="button" className="icon-btn" aria-label={`Remove ${r}`} onClick={() => writeRecent(recent.filter((x) => x !== r))}>
                    <CloseIcon size={18} />
                  </button>
                </div>
              ))}
            </>
          ) : failed && !shown ? (
            <p className="topbar-search-note">Couldn&apos;t search the server.</p>
          ) : (
            <>
              {hits.length ? null : <p className="topbar-search-note">{`Nothing matches "${q}".`}</p>}
              {groups.map((g) => (
                <div key={g.group}>
                  <div className="eyebrow topbar-search-label">{g.group}</div>
                  {g.hits.map((h) => {
                    row += 1;
                    const i = row;
                    return (
                      <button key={h.key} type="button" className={`topbar-search-row${pick === i ? " on" : ""}`} role="option" aria-selected={pick === i} onClick={h.go} onMouseEnter={() => setPick(i)}>
                        {h.art.shape === "person" || h.art.shape === "series" ? (
                          <span className={`topbar-search-art ${h.art.shape}`} aria-hidden="true">
                            {h.art.shape === "person" ? <ProfileIcon size={20} /> : <LibraryIcon size={20} />}
                          </span>
                        ) : (
                          <Cover src={h.art.src} color={h.art.color} title={h.title} className={`topbar-search-art${h.art.shape ? ` ${h.art.shape}` : ""}`} />
                        )}
                        <span className="topbar-search-text">
                          <span className="topbar-search-title">{h.title}</span>
                          {h.sub ? <span className="topbar-search-sub">{h.sub}</span> : null}
                        </span>
                        <span className="topbar-search-kind">{h.kind}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
              <button type="button" className={`topbar-search-all${pick === hits.length ? " on" : ""}`} role="option" aria-selected={pick === hits.length} onClick={all} onMouseEnter={() => setPick(hits.length)}>
                {`All results for "${q}"`}
              </button>
            </>
          )}
        </div>
      ) : null}
    </form>
  );
}
