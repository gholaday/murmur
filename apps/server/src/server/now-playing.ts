import { SAVE_EVERY_MS, type StatsType } from "@murmur/shared";

/**
 * Who is playing what right now, for the dashboard. The players send their listening every few
 * seconds while something plays and nothing while paused, so an item whose time grew lately is
 * playing. Timed by the server's clock, not the device's, and kept in memory: a restart forgets it.
 * On globalThis, since Next gives each route its own copy of this module.
 */
type Playing = Map<number, { itemType: StatsType; itemId: string; device: string; at: number }>;
declare global {
  var __murmurPlaying: Playing | undefined;
}
const playing: Playing = (globalThis.__murmurPlaying ??= new Map());

/** Two missed saves and it has stopped. */
const PLAYING_MS = 2.5 * SAVE_EVERY_MS;

/** Notes the item that grew most in a listening report, if any did. */
export function notePlaying(userId: number, grew: { itemType: StatsType; itemId: string } | null, device: string, now = Date.now()) {
  if (grew) playing.set(userId, { ...grew, device, at: now });
}

/** Each person's playing item, for those still playing. */
export function playingNow(now = Date.now()): Map<number, { itemType: StatsType; itemId: string; device: string }> {
  for (const [userId, p] of playing) if (now - p.at > PLAYING_MS) playing.delete(userId);
  return new Map(playing);
}
