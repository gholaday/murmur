// Numbers the code shares with the stylesheet live in base.css's :root and are read from there.

import { useSyncExternalStore } from "react";

function rootVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** A duration custom property such as `--player-close`, in milliseconds. */
export function cssMs(name: string): number {
  const value = rootVar(name);
  const n = Number.parseFloat(value) || 0;
  return value.endsWith("ms") ? n : value.endsWith("s") ? n * 1000 : n;
}

/** The narrow layout (bottom tabs) is showing: base.css sets `--narrow` below its breakpoint. */
export const isNarrow = (): boolean => rootVar("--narrow") === "1";

/** Wide enough for the player to open as a panel beside the page; player.css uses the same width. */
const DOCKED = "(min-width: 1200px)";
const subscribeDocked = (onChange: () => void) => {
  const mq = window.matchMedia(DOCKED);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
};

export const isDocked = (): boolean => window.matchMedia(DOCKED).matches;

/** Whether the player opens as a side panel (wide windows) rather than over the page. */
export const useDocked = (): boolean =>
  useSyncExternalStore(subscribeDocked, () => window.matchMedia(DOCKED).matches, () => false);
