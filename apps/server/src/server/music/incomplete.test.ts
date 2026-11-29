import { missingText } from "@murmur/shared";
import { describe, expect, it } from "vitest";
import { missingFrom, type NumberedSong } from "./incomplete";

const range = (n: number, from = 1) => Array.from({ length: n }, (_, i) => from + i);
const songs = (tracks: number[], extra: Partial<NumberedSong> = {}): NumberedSong[] =>
  tracks.map((track) => ({ disc: null, track, trackTotal: null, discTotal: null, ...extra }));

describe("missingFrom", () => {
  it("finds gaps in the track numbers", () => {
    expect(missingFrom(songs([1, 2, 4, 5]))).toEqual({ have: 4, expected: 5, missingDiscs: [], missingSongs: [{ disc: null, track: 3 }] });
  });

  it("finds songs past the last one from the tagged total", () => {
    expect(missingFrom(songs([1, 2, 3], { trackTotal: 5 }))?.missingSongs.map((s) => s.track)).toEqual([4, 5]);
  });

  it("finds a missing disc from the disc total, and then doesn't guess the count", () => {
    const m = missingFrom(songs([1, 2], { disc: 1, discTotal: 2, trackTotal: 2 }));
    expect(m).toMatchObject({ have: 2, expected: null, missingDiscs: [2], missingSongs: [] });
  });

  it("numbers songs by disc on a multi-disc album", () => {
    const m = missingFrom([...songs([1, 2], { disc: 1 }), ...songs([1, 3], { disc: 2 })]);
    expect(m?.missingSongs).toEqual([{ disc: 2, track: 2 }]);
  });

  it("reads a total that covers every disc as the album's, not each disc's", () => {
    // "x/22" on every file, numbered 1-12 and 1-10.
    expect(missingFrom([...songs(range(12), { disc: 1, trackTotal: 22 }), ...songs(range(10), { disc: 2, trackTotal: 22 })])).toBeNull();
    // Numbering runs on: disc 2 is 13-22.
    expect(missingFrom([...songs(range(12), { disc: 1, trackTotal: 22 }), ...songs(range(10, 13), { disc: 2, trackTotal: 22 })])).toBeNull();
    // Run-on, with a gap on disc 2 and the last song missing.
    const m = missingFrom([...songs(range(12), { disc: 1, trackTotal: 22 }), ...songs([13, 15, 16, 17, 18, 19, 20, 21], { disc: 2, trackTotal: 22 })]);
    expect(m?.missingSongs).toEqual([
      { disc: 2, track: 14 },
      { disc: 2, track: 22 },
    ]);
  });

  it("counts songs, not numbers, and skips numbers that can't be a track", () => {
    expect(missingFrom(songs([1, 1, 3]))).toMatchObject({ have: 3, expected: 4 });
    expect(missingFrom(songs([1, 2], { trackTotal: 20190512 }))).toBeNull();
    expect(missingFrom(songs([1, 2], { discTotal: 5000 }))).toBeNull();
  });

  it("leaves out complete albums, bonus tracks past the total, and numbers it can't trust", () => {
    expect(missingFrom(songs([1, 2, 3]))).toBeNull();
    expect(missingFrom(songs([1, 2, 3, 4], { trackTotal: 3 }))).toBeNull();
    expect(missingFrom([...songs([1, 2]), { disc: null, track: null, trackTotal: null, discTotal: null }])).toBeNull();
    expect(missingFrom(songs([101, 102, 103]))).toBeNull();
  });
});

describe("missingText", () => {
  const text = (tracks: number[], discs: number[] = [], disc: number | null = null) =>
    missingText({ missingDiscs: discs, missingSongs: tracks.map((track) => ({ disc, track })) });

  it("lists songs, joins runs of three or more, and counts past a few", () => {
    expect(text([7, 22])).toBe("Missing 7 and 22");
    expect(text([3, 4, 5, 6, 9])).toBe("Missing 3 to 6 and 9");
    expect(text([1, 3, 5, 7, 9, 11])).toBe("Missing 1, 3, 5 and 3 more");
    expect(text([], [2])).toBe("Missing disc 2");
    expect(text([4], [], 2)).toBe("Missing 2-4");
  });
});
