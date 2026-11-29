import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";

// A fake chokidar: each watch() is an emitter the test can send events and errors through.
const made: Array<EventEmitter & { close: () => Promise<void> }> = [];
vi.mock("chokidar", () => ({
  watch: () => {
    const w = Object.assign(new EventEmitter(), { close: async () => undefined });
    made.push(w);
    return w;
  },
}));

const { startWatcher } = await import("./library/watcher");

const log = { debug: () => {}, info: () => {}, warn: vi.fn(), error: () => {} };
const errno = (code: string, path: string) => Object.assign(new Error(`${code}: ${path}`), { code, path });
const options = { folders: ["/music"], polling: false, debounceMs: 10, periodicMs: 600_000, retryMs: 1_000, onChange: () => {}, log };

afterEach(() => {
  made.length = 0;
  log.warn.mockClear();
  vi.useRealTimers();
});

it("skips a file it may not read and keeps watching the rest", async () => {
  const w = startWatcher(options);
  made[0]!.emit("ready");
  made[0]!.emit("error", errno("EACCES", "/music/a.mp3"));
  expect(w.mode()).toBe("events");
  expect(w.problem()).toBeNull();
  await w.close();
});

it("warns about a folder it may not read, but not a file its folder still covers", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "murmur-watch-"));
  fs.writeFileSync(path.join(dir, "song.mp3"), "");
  const w = startWatcher(options);
  made[0]!.emit("ready");
  made[0]!.emit("error", errno("EACCES", path.join(dir, "song.mp3")));
  expect(log.warn).not.toHaveBeenCalled();
  made[0]!.emit("error", errno("EACCES", dir));
  expect(log.warn).toHaveBeenCalledTimes(1);
  await w.close();
  fs.rmSync(dir, { recursive: true });
});

it("counts a library folder it may not read as a failure", async () => {
  const w = startWatcher(options);
  made[0]!.emit("error", errno("EACCES", "/music"));
  expect(w.mode()).toBe("periodic-only");
  await w.close();
});

it("falls back on a real failure, and only counts as watching again once ready", async () => {
  vi.useFakeTimers();
  const w = startWatcher(options);
  made[0]!.emit("error", errno("ENOSPC", "/music"));
  expect(w.mode()).toBe("periodic-only");
  expect(w.problem()).toContain("ENOSPC");
  vi.advanceTimersByTime(1_000);
  expect(made).toHaveLength(2);
  // Started again, but not watching until chokidar says it's ready.
  expect(w.mode()).toBe("periodic-only");
  made[1]!.emit("ready");
  expect(w.mode()).toBe("events");
  expect(w.problem()).toBeNull();
  // An error from the replaced watcher changes nothing.
  made[0]!.emit("error", errno("ENOSPC", "/music"));
  expect(w.mode()).toBe("events");
  await w.close();
});

it("logs the same failure once and waits longer after each one in a row", async () => {
  vi.useFakeTimers();
  const w = startWatcher(options);
  made[0]!.emit("error", errno("ENOSPC", "/music"));
  vi.advanceTimersByTime(1_000);
  made[1]!.emit("error", errno("ENOSPC", "/music"));
  expect(log.warn).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(1_999);
  expect(made).toHaveLength(2);
  vi.advanceTimersByTime(1);
  expect(made).toHaveLength(3);
  await w.close();
});
