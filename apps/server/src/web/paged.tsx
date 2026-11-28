"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { asPage, errorText, MAX_PAGE, mergePages, type Page, pagedPath } from "@murmur/shared/client";
import { api } from "./api";

/** Sent on window when the page's server data was fetched again (`router.refresh()`), so paged lists reload too. */
export const REFRESHED = "murmur:refreshed";

/** Lists opened lately keep their pages, so Back lands where you were instead of at the top. */
const KEPT = 12;
const kept = new Map<string, Array<Page<unknown>>>();
function keep(path: string, pages: Array<Page<unknown>>) {
  kept.delete(path);
  kept.set(path, pages);
  if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
}

/**
 * First pages the server drew the page with, by list path: a list opens on real rows, not on
 * placeholders, and the rest loads as you scroll. A list with no entry here loads its own.
 */
export type Firsts<T> = Record<string, Page<T> | undefined>;

export interface Paged<T> {
  items: T[];
  /** How many the whole list has; null until the first page is in. */
  total: number | null;
  /** More to load: the tail shows its placeholders. */
  more: boolean;
  /** What went wrong loading a page, with `loadMore` to try again. */
  failed: string | null;
  loadMore: () => void;
  /** Loads the rest in one go and returns the whole list, for Select all and Play all. */
  loadAll: () => Promise<T[]>;
  /** Fetches again what's loaded, keeping the place. */
  reload: () => void;
}

/**
 * A list that loads a page at a time as its end comes near (see `More`). `path` is the list's
 * endpoint with its sort and filters; a new path is a new list. Null loads nothing.
 */
export function usePaged<T>(path: string | null, idOf: (item: T) => string, limit: number, firsts?: Firsts<T>): Paged<T> {
  // What's kept for the path, else the first page the server sent along with the page.
  const start = (): { path: string | null; pages: Array<Page<T>>; failed: string | null; fresh: boolean } => {
    const saved = path ? (kept.get(path) as Array<Page<T>> | undefined) : undefined;
    const first = path ? firsts?.[path] : undefined;
    if (saved || !path || !first) return { path, pages: saved ?? [], failed: null, fresh: false };
    return { path, pages: [first], failed: null, fresh: true };
  };
  const [state, setState] = useState(start);
  // A new path starts over, in the same render so the old list never shows under the new title.
  let current = state;
  if (state.path !== path) {
    current = start();
    setState(current);
  }
  const live = useRef(current);
  live.current = current;
  const busy = useRef<string | null>(null);

  const fetchPage = useCallback(
    async (cursor: string | null, size: number, replace: boolean) => {
      if (!path || busy.current === path) return;
      busy.current = path;
      try {
        const page = asPage(await api<Page<T> | T[]>(pagedPath(path, cursor, size)));
        if (live.current.path !== path) return;
        const pages = replace ? [page] : [...live.current.pages, page];
        keep(path, pages);
        setState({ path, pages, failed: null, fresh: false });
      } catch (err) {
        if (live.current.path === path) setState({ ...live.current, failed: errorText(err, "Couldn't load more.") });
      } finally {
        if (busy.current === path) busy.current = null;
      }
    },
    [path],
  );

  const pages = current.pages;
  const next = pages.length ? pages[pages.length - 1]!.next : null;
  const loadMore = useCallback(() => {
    const p = live.current.pages;
    if (!p.length) return void fetchPage(null, limit, true);
    const cursor = p[p.length - 1]!.next;
    if (cursor) void fetchPage(cursor, limit, false);
  }, [fetchPage, limit]);
  const reload = useCallback(() => {
    const loaded = live.current.pages.reduce((n, p) => n + p.items.length, 0);
    void fetchPage(null, Math.min(MAX_PAGE, Math.max(limit, loaded)), true);
  }, [fetchPage, limit]);
  const loadAll = useCallback(async () => {
    // A page at a time at the largest size, until the server says that's all.
    while (live.current.path === path && (!live.current.pages.length || live.current.pages[live.current.pages.length - 1]!.next)) {
      const p = live.current.pages;
      const before = p.length;
      await fetchPage(p.length ? p[p.length - 1]!.next : null, MAX_PAGE, !p.length);
      if (live.current.pages.length === before) break;
    }
    return mergePages(live.current.pages, idOf);
  }, [fetchPage, idOf, path]);

  // The first page, or a fresh copy of what was kept: it may have changed while you were away.
  useEffect(() => {
    if (!path || live.current.fresh) return;
    if (live.current.pages.length) reload();
    else void fetchPage(null, limit, true);
  }, [path, fetchPage, reload, limit]);
  useEffect(() => {
    window.addEventListener(REFRESHED, reload);
    return () => window.removeEventListener(REFRESHED, reload);
  }, [reload]);

  // The same array until a page comes or goes, so a list can tell its rows haven't changed.
  const items = useMemo(() => mergePages(pages, idOf), [pages, idOf]);
  return {
    items,
    total: pages.length ? pages[pages.length - 1]!.total : null,
    more: !!path && (!pages.length || !!next),
    failed: current.failed,
    loadMore,
    loadAll,
    reload,
  };
}

/** A value that follows `value` once it has stopped changing for `ms`: a search box's text, so each pause asks once. */
export function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** A whole list already in memory, shown a page at a time so a long one doesn't draw at once. */
export function useShown<T>(items: T[], step: number, list = ""): { shown: T[]; more: boolean; loadMore: () => void } {
  const [state, setState] = useState({ list, count: step });
  // Another list (a tab, a filter) starts from its top.
  const count = state.list === list ? state.count : step;
  if (state.list !== list) setState({ list, count: step });
  return {
    shown: items.slice(0, count),
    more: count < items.length,
    loadMore: useCallback(() => setState((s) => ({ list: s.list, count: s.count + step })), [step]),
  };
}

/**
 * The tail of a paged list: placeholders the shape of what's coming, and the next page asked for
 * a screen and a half before they scroll into view. Nothing to tap, unless a page failed.
 * Inside a grid, pass `grid` so the placeholders carry on its rows.
 */
export function More({
  more,
  failed,
  loadMore,
  loaded,
  grid,
  children,
}: {
  more: boolean;
  failed?: string | null;
  loadMore: () => void;
  /** How many are in so far. */
  loaded: number;
  grid?: boolean;
  /** The placeholders. */
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // In a grid the wrapper has no box of its own (its cards sit in the grid's rows), so the first card is watched.
    const el = grid ? ref.current?.firstElementChild : ref.current;
    if (!el || !more || failed) return;
    const seen = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && loadMore(), { rootMargin: "150% 0px" });
    seen.observe(el);
    return () => seen.disconnect();
    // Watching again once a page is in asks for the next if the tail is still in reach.
  }, [more, failed, loadMore, loaded, grid]);
  if (failed) {
    return (
      <p className="more-failed muted small" style={grid ? { gridColumn: "1 / -1" } : undefined}>
        {failed}{" "}
        <button type="button" className="link-btn" onClick={loadMore}>
          Retry
        </button>
      </p>
    );
  }
  if (!more) return null;
  return (
    <div ref={ref} className={grid ? "more-grid skeleton" : "skeleton"} aria-busy="true" aria-label="Loading more">
      {children}
    </div>
  );
}
