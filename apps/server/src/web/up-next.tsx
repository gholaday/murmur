"use client";

import { toast } from "./toast";
import { useEffect, useRef } from "react";
import { queueEntryView, type UpNextEntry } from "@murmur/shared/client";
import { Cover } from "./cover";
import { CloseIcon, PauseIcon, PlayIcon } from "./icons";
import { Marquee } from "./marquee";
import { Mixer } from "./mixer";
import { usePlayerControls, usePlayerSelect } from "./player/engine";
import { Sheet } from "./sheet";
import { QueueRowsSkeleton } from "./skeletons";
import { DragHandle, useSortable } from "./sortable";
import { EmptyState } from "./ui";

/** Clear, with Undo: shown while anything waits in the queue. */
export function ClearQueueButton() {
  const player = usePlayerControls();
  const upNext = usePlayerSelect((p) => p.upNext);
  if (upNext.items.length - upNext.index - 1 <= 0) return null;
  const clear = () => {
    const before = upNext;
    player.clearUpNext();
    toast("Queue cleared", { action: { label: "Undo", onClick: () => player.restoreUpNext(before) } });
  };
  return (
    <button type="button" className="btn" style={{ background: "none", color: "var(--accent)", padding: 0, minHeight: 0 }} onClick={clear}>
      Clear
    </button>
  );
}

/** The queue in a sheet, over the full player on a phone or a narrow window. */
export function UpNextSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const upNext = usePlayerSelect((p) => p.upNext);
  const waiting = upNext.items.length - upNext.index - 1;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Queue"
      count={Math.max(0, waiting)}
      sub={upNext.source ? `From ${upNext.source.title}` : null}
      action={<ClearQueueButton />}
    >
      <UpNextList active={open} />
    </Sheet>
  );
}

/**
 * Up Next as one running list, like YouTube Music's: what played stays above the item playing and
 * what's next follows it. Any row plays when tapped (the playing one pauses), and moves or comes out.
 * In the queue sheet, and in the player's side panel on a wide window.
 */
export function UpNextList({ active }: { /** Showing now: it scrolls to the item playing. */ active: boolean }) {
  const player = usePlayerControls();
  const upNext = usePlayerSelect((p) => p.upNext);
  const upNextLoaded = usePlayerSelect((p) => p.upNextLoaded);
  const { items, index } = upNext;
  const sortable = useSortable(player.moveItem);

  // Opens on the item playing, with a little of what played above it.
  const playingRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (active) playingRow.current?.scrollIntoView({ block: "center" });
  }, [active]);

  return (
    <>
      {!upNextLoaded ? (
        <QueueRowsSkeleton />
      ) : items.length === 0 ? (
        <EmptyState title="The queue is empty" />
      ) : (
        <div ref={sortable.listRef} className={`list ${sortable.sorting ? "sorting" : ""}`}>
          {items.map((e, i) => (
            <UpNextRow
              key={`${e.itemType}:${e.itemId}:${i}`}
              entry={e}
              index={i}
              state={i < index ? "played" : i === index ? "playing" : "next"}
              rowRef={i === index ? playingRow : undefined}
              sortable={sortable}
            />
          ))}
        </div>
      )}
    </>
  );
}

function UpNextRow({
  entry,
  index,
  state,
  rowRef,
  sortable,
}: {
  entry: UpNextEntry;
  index: number;
  state: "played" | "playing" | "next";
  rowRef?: React.Ref<HTMLDivElement>;
  sortable: ReturnType<typeof useSortable>;
}) {
  const player = usePlayerControls();
  const v = queueEntryView(entry);
  const row = sortable.rowProps(index);
  const playingNow = state === "playing";
  const playing = usePlayerSelect((p) => playingNow && p.playing);
  return (
    <div ref={rowRef} data-row className={`queue-row ${state === "next" ? "" : state} ${row.className}`} style={row.style}>
      <button
        type="button"
        className="list-row-play now-row"
        onClick={() => (playingNow ? player.toggle() : player.playAt(index))}
        aria-label={`${playing ? "Pause" : "Play"} ${v.title}`}
      >
        <span className="thumb-wrap">
          <Cover className="thumb" src={v.cover} color={v.color} title={v.title} />
          {playingNow ? <Mixer playing={playing} thumb resume /> : null}
          {/* Under a mouse (library.css): play over the cover, or pause on the item playing. */}
          <span className="thumb-play" aria-hidden="true">{playing ? <PauseIcon size={20} /> : <PlayIcon size={20} />}</span>
        </span>
        <span className="list-row-main">
          <Marquee className="list-row-title" text={v.title} />
          <span className="list-row-sub up-next-sub">
            <span>{v.kind}</span>
            <span>{v.length}</span>
          </span>
        </span>
      </button>
      <button type="button" className="icon-btn dim" aria-label={`Remove ${v.title}`} onClick={() => player.removeAt(index)}>
        <CloseIcon size={18} />
      </button>
      <DragHandle label={v.title} {...sortable.handleProps(index)} />
    </div>
  );
}
