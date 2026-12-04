"use client";

import { ShuffleIcon } from "../icons";
import { type MusicSource, usePlayerControls, usePlayerSelect } from "../player/engine";
import { IconButton } from "../ui";

/**
 * Shuffle beside Play, a plain icon that turns accent while shuffle is on. Off, it turns shuffle on and plays; on, or
 * while this music is already playing, it just toggles shuffle.
 */
export function ShuffleButton({
  source,
  load,
  size,
}: {
  /** What plays; with `load`, just where it's from, and `load` fetches the songs when it's pressed. */
  source: MusicSource | Pick<MusicSource, "kind" | "refId">;
  load?: () => Promise<MusicSource>;
  size?: number;
}) {
  const p = usePlayerControls();
  const from = usePlayerSelect((s) => s.isPlayingFrom(source.kind, source.refId));
  const shuffle = usePlayerSelect((s) => s.shuffle);
  const play = () => (load ? void load().then((s) => p.playMusic(s, -1, true)) : p.playMusic(source as MusicSource, -1, true));
  return (
    <IconButton label="Shuffle" on={shuffle} onClick={() => (from || shuffle ? p.toggleShuffle() : play())}>
      <ShuffleIcon size={size} />
    </IconButton>
  );
}
