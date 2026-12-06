"use client";

import { useEffect, useState } from "react";
import { playbackPlan, QUALITY_LABEL, qualityMatters, type VideoFileInfo, type VideoQuality } from "@murmur/shared/client";
import { ChevronIcon } from "../icons";
import { Sheet, SheetItem } from "../sheet";
import { useQualityPref } from "./quality-pref";
import { browserSupport } from "./support";

// The quality a converted picture is made at, picked per viewing like Plex: a row above Subtitles
// on the movie and show pages, and Quality in the player's More sheet. Your setting under You >
// Playback is the starting point; a pick here is for this video only.

/** The sheet with the two qualities. */
export function QualitySheet({ open, value, onClose, onPick }: { open: boolean; value: VideoQuality; onClose: () => void; onPick: (q: VideoQuality) => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Quality">
      {(["full", "light"] as const).map((q) => (
        <SheetItem key={q} active={q === value} onClick={() => onPick(q)}>
          {QUALITY_LABEL[q]}
        </SheetItem>
      ))}
    </Sheet>
  );
}

/** Whether this browser would have the server convert the file's picture; false until it's checked (it needs the browser). */
function useConverts(file: VideoFileInfo | null): boolean {
  const [converts, setConverts] = useState(false);
  useEffect(() => {
    setConverts(!!file && playbackPlan(file, browserSupport(file)).kind === "transcode");
  }, [file]);
  return converts;
}

/**
 * Whether the page offers Quality: only when the picture will be converted and is big enough for
 * the two to differ, since otherwise it changes nothing.
 */
export function useQualityShown(file: VideoFileInfo | null): boolean {
  const converts = useConverts(file);
  return converts && !!file && qualityMatters(file);
}

/** The Quality row on a movie or show page, above Subtitles and like it. `value` null means your setting. */
export function QualityRow({ value, onChange }: { value: VideoQuality | null; onChange: (q: VideoQuality) => void }) {
  const [open, setOpen] = useState(false);
  const fallback = useQualityPref().quality;
  const current = value ?? fallback;
  return (
    <>
      <button type="button" className="setting setting-link" onClick={() => setOpen(true)}>
        <span className="setting-title">Quality</span>
        <span className="setting-value">
          <span>{QUALITY_LABEL[current]}</span>
          <ChevronIcon />
        </span>
      </button>
      <QualitySheet
        open={open}
        value={current}
        onClose={() => setOpen(false)}
        onPick={(q) => {
          onChange(q);
          setOpen(false);
        }}
      />
    </>
  );
}
