"use client";

import { VolumeIcon } from "../icons";
import { effectiveVolume, useVolume, volumeStore } from "./volume";

/**
 * The audio player's volume: the mute button, its speaker following the level, then a slider.
 * Hidden on phones, which use their own buttons (see .vol-row).
 */
export function VolumeRow() {
  const volume = useVolume();
  const level = effectiveVolume(volume);
  return (
    <div className="vol-row">
      {/* The speaker fills less of its box than the moon beside it, so it's drawn larger to match. */}
      <MuteButton size={22} />
      <input
        type="range"
        className="scrubber hover-thumb"
        aria-label="Volume"
        min={0}
        max={1}
        step={0.01}
        value={level}
        style={{ "--pct": `${level * 100}%` } as React.CSSProperties}
        onChange={(e) => volumeStore.set({ level: Number(e.target.value), muted: false })}
      />
    </div>
  );
}

/** Mutes and unmutes; its speaker shows the level, from muted up to full. */
function MuteButton({ size }: { size?: number }) {
  const volume = useVolume();
  const level = effectiveVolume(volume);
  return (
    <button
      type="button"
      className="icon-btn"
      aria-label={volume.muted ? "Unmute" : "Mute"}
      // Unmuting from zero would stay silent, so it comes back at half.
      onClick={() => volumeStore.set(volume.muted || volume.level === 0 ? { level: volume.level || 0.5, muted: false } : { ...volume, muted: true })}
    >
      <VolumeIcon level={level} size={size} />
    </button>
  );
}

/**
 * The video player's: a speaker button that slides a short volume slider out beside it on hover. It's this device's
 * volume, shared by the audio and video players; phones set volume with their own buttons, so
 * they don't get one (see .vol in watch/watch.css).
 */
export function VolumeControl({ size }: { size?: number }) {
  const volume = useVolume();
  const level = effectiveVolume(volume);
  return (
    <div className="vol">
      <input
        type="range"
        className="scrubber vol-slider hover-thumb"
        aria-label="Volume"
        min={0}
        max={1}
        step={0.01}
        value={level}
        style={{ "--pct": `${level * 100}%` } as React.CSSProperties}
        onChange={(e) => volumeStore.set({ level: Number(e.target.value), muted: false })}
      />
      <MuteButton size={size} />
    </div>
  );
}
