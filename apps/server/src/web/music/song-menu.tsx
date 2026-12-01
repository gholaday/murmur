"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { songArtists, type TrackDto } from "@murmur/shared/client";
import { MoreIcon } from "../icons";
import { Sheet, SheetItem } from "../sheet";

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
  // A right-click on the row opens the same sheet, as on a card, and so does a long press on a phone.
  useEffect(() => {
    const row = button.current?.closest(".list-row, .queue-row, .track-list > li");
    if (!row) return;
    const onContext = (e: Event) => {
      // Not a long press on a row dragged into order (it would open mid-reorder), and links keep
      // the browser's own menu.
      if (((e as PointerEvent).pointerType === "touch" && row.matches(".queue-row")) || (e.target as Element).closest("a, .drag-handle, dialog")) return;
      e.preventDefault();
      setUsed(true);
      setOpen(true);
    };
    row.addEventListener("contextmenu", onContext);
    return () => row.removeEventListener("contextmenu", onContext);
  }, []);
  return (
    <>
      <button ref={button} type="button" className="icon-btn dim" aria-label={`More for ${props.track.title}`} onClick={show}>
        <MoreIcon size={18} />
      </button>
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
