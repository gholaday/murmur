import { statSync } from "node:fs";
import path from "node:path";
import { watch, type FSWatcher } from "chokidar";
import { errorMessage, type Logger } from "../log";
import { isIgnoredName } from "./parse";

type WatchMode = "events" | "polling" | "periodic-only";

interface WatcherOptions {
  folders: string[];
  polling: boolean;
  debounceMs: number;
  periodicMs: number;
  /** The paths that changed, or null for a full rescan (periodic, or too many changes to track). */
  onChange: (paths: string[] | null) => void;
  log: Logger;
  /** How long after a failure it first tries watching again; each failure in a row doubles it. */
  retryMs?: number;
}

/** Beyond this many changed paths in one quiet period, rescanning everything is simpler. */
const MAX_TRACKED_PATHS = 500;
/** Files it may not read are logged one by one up to this many, then once more to say there are more. */
const MAX_LOGGED_UNREADABLE = 20;
const RETRY_MS = 5 * 60_000;
const MAX_RETRY_MS = 60 * 60_000;

export interface LibraryWatcher {
  mode: () => WatchMode;
  /** Why it isn't watching right now, or null while it is. */
  problem: () => string | null;
  close: () => Promise<void>;
}

const isPermissionError = (err: unknown) => {
  const code = (err as NodeJS.ErrnoException | null)?.code;
  return code === "EACCES" || code === "EPERM";
};

/** Whether a path is a folder. One that's gone isn't; one that can't be looked at counts as one, so it's still reported. */
const isFolder = (p: string) => {
  try {
    return statSync(p).isDirectory();
  } catch (err) {
    return (err as NodeJS.ErrnoException).code !== "ENOENT";
  }
};

/**
 * Watches the library and triggers a rescan after a quiet period. A file or folder inside it that
 * Murmur may not read is skipped, and the rest are still watched. If watching fails (a library
 * folder can't be read, or the system's watch limit is reached), it falls back to the periodic
 * rescan and tries again later, waiting longer after each failure in a row, rather than giving up
 * until a restart. It only counts as watching again once the new watcher is ready.
 */
export function startWatcher(opts: WatcherOptions): LibraryWatcher {
  const { log } = opts;
  const watching: WatchMode = opts.polling ? "polling" : "events";
  const roots = new Set(opts.folders.map((f) => path.resolve(f)));
  let mode: WatchMode = watching;
  let problem: string | null = null;
  /** What the last logged failure was, so a retry that fails the same way stays quiet. */
  let failedWith: string | null = null;
  let debounce: NodeJS.Timeout | null = null;
  let retry: NodeJS.Timeout | null = null;
  let watcher: FSWatcher | null = null;
  let changed: Set<string> | null = new Set();
  let closed = false;
  let failures = 0;
  const unreadable = new Set<string>();

  const schedule = (_event: string, p: string) => {
    if (changed && changed.size < MAX_TRACKED_PATHS) changed.add(p);
    else changed = null;
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(() => {
      debounce = null;
      const paths = changed ? [...changed] : null;
      changed = new Set();
      opts.onChange(paths);
    }, opts.debounceMs);
  };

  const fail = (err: unknown) => {
    const text = errorMessage(err);
    // The same failure again on a retry is logged once, not every few minutes. Matched by its code
    // where it has one, since the watch-limit message names whichever folder hit the limit.
    const kind = (err as NodeJS.ErrnoException)?.code ?? text;
    if (kind !== failedWith) log.warn("file watcher failed, falling back to periodic scans until it starts again", { error: text });
    failedWith = kind;
    mode = "periodic-only";
    problem = text;
    failures++;
    const old = watcher;
    watcher = null;
    void old?.close().catch(() => undefined);
    if (!closed && !retry) {
      const wait = Math.min(MAX_RETRY_MS, (opts.retryMs ?? RETRY_MS) * 2 ** (failures - 1));
      retry = setTimeout(() => {
        retry = null;
        start();
      }, wait);
      retry.unref();
    }
  };

  const skipUnreadable = (err: NodeJS.ErrnoException) => {
    const where = err.path ?? errorMessage(err);
    // A file its folder's watch still covers (one being copied in, say, before its permissions are
    // set): nothing is missed, and the scan says if it can't read the song.
    if (err.path && !isFolder(err.path)) return log.debug("can't watch this file, its folder still is", { path: where });
    if (unreadable.has(where)) return;
    unreadable.add(where);
    if (unreadable.size <= MAX_LOGGED_UNREADABLE) log.warn("can't read this folder to watch it, skipping it", { path: where });
    else if (unreadable.size === MAX_LOGGED_UNREADABLE + 1) log.warn("more folders can't be read to watch them; skipping those too without logging each");
  };

  const start = () => {
    if (closed) return;
    try {
      const w = watch(opts.folders, {
        ignoreInitial: true,
        persistent: true,
        usePolling: opts.polling,
        interval: 10_000,
        binaryInterval: 10_000,
        ignored: (p: string) => p.split(/[\\/]/).some((part) => part !== "" && isIgnoredName(part)),
        awaitWriteFinish: false,
      });
      w.on("all", schedule);
      w.on("error", (err) => {
        if (watcher !== w) return;
        const e = err as NodeJS.ErrnoException;
        // A library folder itself that can't be read means nothing in it is watched: a real failure.
        if (isPermissionError(e) && !(e.path && roots.has(path.resolve(e.path)))) skipUnreadable(e);
        else fail(err);
      });
      w.on("ready", () => {
        if (watcher !== w) return;
        if (mode === "periodic-only") log.info("watching for file changes again");
        mode = watching;
        problem = null;
        failedWith = null;
        failures = 0;
      });
      watcher = w;
    } catch (err) {
      fail(err);
    }
  };
  start();

  const periodic = setInterval(() => opts.onChange(null), opts.periodicMs);
  periodic.unref();

  return {
    mode: () => mode,
    problem: () => problem,
    close: async () => {
      closed = true;
      clearInterval(periodic);
      if (debounce) clearTimeout(debounce);
      if (retry) clearTimeout(retry);
      await watcher?.close();
    },
  };
}
