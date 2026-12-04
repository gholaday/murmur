"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { songArtists, type TrackDto } from "@murmur/shared/client";
import { MoreIcon } from "../icons";
import { Sheet, SheetItem } from "../sheet";
import { IconButton } from "../ui";

interface SongMenuProps {
  track: TrackDto;
  /** On the album's own page, where "Go to album" goes nowhere. */
  hideAlbum?: boolean;
  /** More items at the end, given a function that closes the menu. */
  extra?: (close: () => void) => React.ReactNode;
}

/** A song's ⋯ button. Its sheets mount the first time it's pressed, since a long list has one per song. */
export function SongMenuButton(props: SongMenuProps) {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const show = () => {
    setUsed(true);
    setOpen(true);
  };
  // A right-click on the row opens the same sheet, as on a card, and so does a long press on a touch
  // screen, where the ⋯ is hidden (music.css). The long press is timed here, since iPhone Safari never
  // sends contextmenu. Rows dragged into order drag from their handle, which it leaves alone.
  useEffect(() => {
    const row = button.current?.closest<HTMLElement>(".list-row, .queue-row, .track-list > li");
    if (!row) return;
    // Links keep the browser's own menu, except the row's own link on a touch screen.
    const skip = (t: EventTarget | null, touch: boolean) =>
      (t as Element).closest(touch ? "a:not(.list-row-link), .drag-handle, .icon-btn, dialog" : "a, .drag-handle, dialog");
    let timer: ReturnType<typeof setTimeout> | undefined;
    let from = { x: 0, y: 0 };
    let fired = false;
    const cancel = () => clearTimeout(timer);
    const onDown = (e: PointerEvent) => {
      fired = false;
      if (e.pointerType !== "touch" || skip(e.target, true)) return;
      from = { x: e.clientX, y: e.clientY };
      timer = setTimeout(() => {
        fired = true;
        show();
      }, 450);
    };
    const onMove = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > 10) cancel();
    };
    // The tap that ends a long press doesn't also play the song or open its album.
    const onClick = (e: MouseEvent) => {
      if (!fired) return;
      fired = false;
      e.preventDefault();
      e.stopPropagation();
    };
    const onContext = (e: MouseEvent) => {
      const touch = (e as PointerEvent).pointerType === "touch";
      if (skip(e.target, touch)) return;
      e.preventDefault();
      if (!touch) show();
    };
    row.addEventListener("pointerdown", onDown);
    row.addEventListener("pointermove", onMove);
    row.addEventListener("pointerup", cancel);
    row.addEventListener("pointercancel", cancel);
    row.addEventListener("click", onClick, true);
    row.addEventListener("contextmenu", onContext);
    return () => {
      cancel();
      row.removeEventListener("pointerdown", onDown);
      row.removeEventListener("pointermove", onMove);
      row.removeEventListener("pointerup", cancel);
      row.removeEventListener("pointercancel", cancel);
      row.removeEventListener("click", onClick, true);
      row.removeEventListener("contextmenu", onContext);
    };
  }, []);
  return (
    <>
      <IconButton ref={button} label={`More for ${props.track.title}`} tone="dim" className="song-more" onClick={show}>
        <MoreIcon size={18} />
      </IconButton>
      {used ? <SongSheets {...props} open={open} close={() => setOpen(false)} /> : null}
    </>
  );
}

/** Where the song leads (its album, its artist) and any `extra` items; liking, queueing and playlists are on its +. */
function SongSheets({ track, hideAlbum, extra, open, close }: SongMenuProps & { open: boolean; close: () => void }) {
  const router = useRouter();
  const go = (href: string) => () => {
    close();
    router.push(href);
  };
  const artist = songArtists(track)[0];
  return (
    <Sheet open={open} onClose={close} title={track.title}>
      {hideAlbum ? null : <SheetItem onClick={go(`/music/album/${track.albumId}`)}>Go to album</SheetItem>}
      {artist ? <SheetItem onClick={go(`/music/artist/${artist.id}`)}>Go to {artist.name}</SheetItem> : null}
      {extra?.(close)}
    </Sheet>
  );
}
