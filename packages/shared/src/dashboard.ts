import type { StatsPeriod, StatsSplit, StatsTop } from "./stats";
import { shortDate } from "./format";
import type { IncompleteAlbum } from "./music";

// The admin dashboard on the web: who's using the server and how it's doing.

export interface DashboardPlaying {
  username: string;
  kind: "book" | "episode" | "video" | "song";
  title: string;
  /** The show, album or author. */
  sub: string | null;
  cover: string | null;
  /** 0 to 1, or null for a song. */
  progress: number | null;
  device: string;
}

export interface DashboardPerson {
  id: number;
  username: string;
  sec: number;
  playing: boolean;
  /** The last time any of their devices reached the server. */
  lastSeenAt: number | null;
}

export interface DashboardDisk {
  /** What lives on it, as the listener knows it: "Books, music, movies and shows". */
  label: string;
  usedBytes: number;
  totalBytes: number;
  /** Murmur's own files on it: the episode cache, and the database, covers and backups. */
  murmurBytes: number;
}

export type DashboardAds = "off" | "working" | "paused" | "error" | "missing";

export interface DashboardDto {
  period: StatsPeriod;
  totalSec: number;
  split: StatsSplit;
  /** Everyone's top things, added up; shaped for statsTopItems. */
  top: StatsTop[];
  peopleActive: number;
  people: DashboardPerson[];
  playing: DashboardPlaying[];
  library: { books: number; albums: number; movies: number; shows: number; podcasts: number };
  cache: { usedBytes: number; maxBytes: number } | null;
  disks: DashboardDisk[];
  server: {
    version: string;
    upSec: number;
    dbBytes: number;
    scansRunning: boolean;
    scanError: string | null;
    ads: DashboardAds;
    adsQueued: number;
    /** The add-on's state in words, and whether it's working; null when there's nothing to watch. */
    video: { text: string; ok: boolean } | null;
  };
  activity: Array<{ at: number; text: string }>;
  /** Albums with songs missing: how many, and the first few; the rest are at incompleteAlbums. */
  incomplete: { count: number; albums: IncompleteAlbum[] };
}

/** How many incomplete albums the dashboard lists before its title leads to the rest. */
export const DASHBOARD_INCOMPLETE_COUNT = 5;

/** A disk this full or more says "Almost full". */
export const DISK_ALMOST_FULL = 0.9;

/** "Just now", "12m ago", "3h ago" today, then "Yesterday" or the date by the calendar, as the backup line says it. */
export function timeAgo(at: number, now: number): string {
  const min = Math.floor((now - at) / 60_000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min}m ago`;
  const day = shortDate(at, now);
  return day === "Today" ? `${Math.floor(min / 60)}h ago` : day;
}

/** How long the server has been up: "40 minutes", "5 hours", "6 days, 4 hours". */
export function upFor(sec: number): string {
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const min = Math.floor(sec / 60);
  if (min < 60) return unit(Math.max(1, min), "minute");
  const hours = Math.floor(min / 60);
  if (hours < 24) return unit(hours, "hour");
  const days = Math.floor(hours / 24);
  return hours % 24 ? `${unit(days, "day")}, ${unit(hours % 24, "hour")}` : unit(days, "day");
}

/** The ad detection row's words. */
export function adsLine(ads: DashboardAds, queued: number): string {
  if (ads === "off") return "Off";
  if (ads === "paused") return "Paused";
  if (ads === "missing") return "Not connected";
  if (ads === "error") return "Not working";
  return queued ? `Working, ${queued} queued` : "Working";
}
