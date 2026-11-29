import { expect, it } from "vitest";
import { changedFields, changedRows, clock, duration, formatSize, saveLabel, shortDate, timeAgo, timeLeft, upFor } from "@murmur/shared/client";

it("counts an edit sheet's changes, one per added, removed or changed row", () => {
  const same = (a: string, b: string) => a === b;
  const saved = ["a", "b", "c", "d", "e"];
  expect(changedRows(saved, saved, same)).toBe(0);
  expect(changedRows(["a", "c", "d", "e"], saved, same)).toBe(1);
  expect(changedRows(["x", "a", "b", "c", "d", "e"], saved, same)).toBe(1);
  expect(changedRows(["a", "B", "c", "d", "e"], saved, same)).toBe(1);
  expect(changedRows([], saved, same)).toBe(5);
  expect(changedRows(["a", "X", "d", "Y", "e", "f"], saved, same)).toBe(4);
  expect(changedRows(["a", "a", "a"], ["a", "a"], same)).toBe(1);
  expect(changedFields({ title: "A", year: "2020" }, { title: "B", year: "2020" })).toBe(1);
  expect(saveLabel(0)).toBe("Save");
  expect(saveLabel(1)).toBe("Save 1 change");
  expect(saveLabel(3)).toBe("Save 3 changes");
});

it("shows positions as a clock", () => {
  expect(clock(0)).toBe("0:00");
  expect(clock(65.9)).toBe("1:05");
  expect(clock(3723)).toBe("1:02:03");
  expect(clock(-5)).toBe("0:00");
});

it("shows lengths in hours and minutes", () => {
  expect(duration(null)).toBe("");
  expect(duration(25)).toBe("25s");
  expect(duration(42 * 60)).toBe("42m");
  expect(duration(2 * 3600)).toBe("2h");
  expect(duration(16 * 3600 + 10 * 60)).toBe("16h 10m");
  expect(timeLeft(3600, 3600)).toBe("0m left");
  expect(timeLeft(3600, 600)).toBe("50m left");
});

it("says Today and Yesterday by calendar day, across a daylight saving change", () => {
  const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
  expect(shortDate(at(2026, 10, 20, 1), at(2026, 10, 20, 23))).toBe("Today");
  expect(shortDate(at(2026, 10, 19, 23), at(2026, 10, 20, 1))).toBe("Yesterday");
  // Clocks go back on 1 November in the US and 25 October in Europe; both days are covered.
  expect(shortDate(at(2026, 10, 31), at(2026, 11, 1, 23))).toBe("Yesterday");
  expect(shortDate(at(2026, 11, 1), at(2026, 11, 2, 0))).toBe("Yesterday");
  expect(shortDate(at(2026, 10, 24), at(2026, 10, 25, 23))).toBe("Yesterday");
  expect(shortDate(at(2026, 10, 25), at(2026, 10, 26, 0))).toBe("Yesterday");
});

it("says how long ago and how long up in plain words", () => {
  const now = Date.UTC(2026, 10, 28, 12);
  expect(timeAgo(now - 20_000, now)).toBe("Just now");
  expect(timeAgo(now - 12 * 60_000, now)).toBe("12m ago");
  expect(timeAgo(now - 3 * 3_600_000, now)).toBe("3h ago");
  // By the calendar, like the backup line: two days back is never Yesterday.
  const noon = new Date(2026, 10, 28, 12).getTime();
  expect(timeAgo(new Date(2026, 10, 27, 1).getTime(), noon)).toBe("Yesterday");
  expect(timeAgo(new Date(2026, 10, 26, 23).getTime(), noon)).not.toBe("Yesterday");
  expect(upFor(30)).toBe("1 minute");
  expect(upFor(40 * 60)).toBe("40 minutes");
  expect(upFor(5 * 3600 + 120)).toBe("5 hours");
  expect(upFor(6 * 86_400 + 4 * 3600)).toBe("6 days, 4 hours");
  expect(upFor(86_400)).toBe("1 day");
});

it("sizes files in KB, MB, GB and TB", () => {
  expect(formatSize(340 * 1024 ** 2)).toBe("340 MB");
  expect(formatSize(1.2 * 1024 ** 3)).toBe("1.2 GB");
  expect(formatSize(1.8 * 1024 ** 4)).toBe("1.8 TB");
});
