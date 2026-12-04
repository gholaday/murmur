"use client";

import { CastIcon } from "../icons";
import { IconButton } from "../ui";
import { pickCastDevice, useCast } from "./cast";

/** The cast button in a player's top row. Only there when a Chromecast is found; accent while casting. */
export function CastButton() {
  const { available, device } = useCast();
  if (!available) return null;
  return (
    <IconButton
      label={device ? `Casting to ${device}` : "Cast"}
      on={!!device}
      onClick={pickCastDevice}
    >
      <CastIcon size={22} connected={!!device} />
    </IconButton>
  );
}
