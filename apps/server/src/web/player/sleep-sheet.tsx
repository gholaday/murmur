"use client";

import { chapterAt, SLEEP_MINUTES } from "@murmur/shared/client";
import { Sheet, SheetItem } from "../sheet";
import { usePlayerControls, usePlayerSelect, usePosition } from "./engine";

/** The sleep timer in a sheet, like the app's; the player bar shows the same choices in a popover. */
export function SleepSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Sleep timer">
      <SleepChoices open={open} onDone={onClose} />
    </Sheet>
  );
}

/** Off, a few lengths, or the end of what's playing (its chapter, if it has them). Picking one calls `onDone`. */
export function SleepChoices({ open, onDone }: { open: boolean; onDone: () => void }) {
  const item = usePlayerSelect((p) => p.item);
  const sleep = usePlayerSelect((p) => p.sleep);
  const { setSleep } = usePlayerControls();
  const position = usePosition(open);
  if (!item) return null;
  const multiChapter = item.chapters.length > 1;
  const chapter = item.chapters[chapterAt(item.chapters, position)];
  const choose = (fn: () => void) => () => {
    fn();
    onDone();
  };
  const what = item.type === "track" ? "song" : multiChapter ? "chapter" : item.type === "book" ? "book" : "episode";
  return (
    <>
      <SheetItem active={sleep.mode === "off"} onClick={choose(() => setSleep({ mode: "off" }))}>
        Off
      </SheetItem>
      {SLEEP_MINUTES.map((m) => (
        <SheetItem key={m} onClick={choose(() => setSleep({ mode: "timer", endsAt: Date.now() + m * 60_000 }))}>
          {m} minutes
        </SheetItem>
      ))}
      <SheetItem
        active={sleep.mode === "chapter"}
        disabled={!(multiChapter && chapter) && !item.durationSec}
        onClick={choose(() => setSleep({ mode: "chapter", endSec: multiChapter && chapter ? chapter.endSec : item.durationSec }))}
      >
        End of {what}
      </SheetItem>
    </>
  );
}
