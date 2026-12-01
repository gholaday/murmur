"use client";

import { SPEEDS, speedText } from "@murmur/shared/client";
import { Sheet, SheetItem } from "../sheet";
import { usePlayerControls, usePlayerSelect } from "./engine";

/** Playback speed in a sheet, like the app's; the player bar shows the same list in a popover. */
export function SpeedSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Playback speed">
      <SpeedChoices onDone={onClose} />
    </Sheet>
  );
}

/** The speeds as a list, like the sleep timer's, the one playing in `accent`. Picking one calls `onDone`. */
export function SpeedChoices({ onDone }: { onDone: () => void }) {
  const speed = usePlayerSelect((p) => p.speed);
  const { setSpeed } = usePlayerControls();
  return (
    <>
      {SPEEDS.map((s) => (
        <SheetItem
          key={s}
          active={s === speed}
          onClick={() => {
            setSpeed(s);
            onDone();
          }}
        >
          {speedText(s)}
        </SheetItem>
      ))}
    </>
  );
}
