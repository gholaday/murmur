"use client";

import { useSyncExternalStore } from "react";
import { parseRecent, storageKeys, withRecent } from "@murmur/shared/client";

// ---------- What's typed: one query for the top bar's box and the Search page ----------

let typed = "";
const listeners = new Set<() => void>();

/** The search being typed, shared by the wide top bar's box and the Search page, so either can type it. */
export const searchQuery = {
  get: () => typed,
  set(value: string) {
    if (value === typed) return;
    typed = value;
    for (const l of listeners) l();
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};

export const useSearchQuery = () => useSyncExternalStore(searchQuery.subscribe, searchQuery.get, () => "");

// ---------- Recent searches, kept in this browser ----------

/** Sent when the recent searches change, so the other box shows them too. */
export const RECENT_CHANGED = "murmur:recent-searches";

export function readRecent(): string[] {
  try {
    return parseRecent(JSON.parse(localStorage.getItem(storageKeys.recentSearches) ?? "[]"));
  } catch {
    return [];
  }
}

export function writeRecent(list: string[]) {
  try {
    localStorage.setItem(storageKeys.recentSearches, JSON.stringify(list));
  } catch {
    // Private windows and blocked storage: recent searches just aren't kept.
  }
  window.dispatchEvent(new Event(RECENT_CHANGED));
}

/** Keeps `term` first among the recent searches. */
export const rememberSearch = (term: string) => {
  if (term.trim()) writeRecent(withRecent(readRecent(), term));
};
