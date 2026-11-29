import type { LibraryAdminDto, ScanStatusDto } from "@murmur/shared";
import { bookCounts } from "./books";
import type { AppContext } from "./context";
import { env } from "./env";
import type { ScanState } from "./library/scan-loop";
import type { LibraryWatcher } from "./library/watcher";
import { albumCounts } from "./music/queries";
import { watchSummary } from "./watch/queries";

/** While the watcher is down, new files only show at the next periodic scan. It retries on its own. */
function watchProblem(w: LibraryWatcher): string | null {
  if (!w.problem()) return null;
  const hours = Math.max(1, Math.round(env.periodicScanMs / 3_600_000));
  return `Not watching for changes, so new files show within ${hours} ${hours === 1 ? "hour" : "hours"}`;
}

const scanOf = (s: ScanState, w: LibraryWatcher): ScanStatusDto => ({
  running: s.running,
  lastFinishedAt: s.lastFinishedAt,
  lastError: s.lastError,
  progress: s.progress && { ...s.progress },
  watchProblem: watchProblem(w),
});

/** You > Library for admins, the same on the web and in the app. Counts only, nothing per person. */
export function libraryAdmin(ctx: AppContext): LibraryAdminDto {
  const albums = albumCounts(ctx);
  const watch = watchSummary(ctx);
  return {
    books: { ...bookCounts(ctx), scan: scanOf(ctx.scanState, ctx.watcher) },
    music: { ...albums, scan: scanOf(ctx.music.state, ctx.music.watcher) },
    watch: { movies: watch.movies, shows: watch.shows, scan: scanOf(ctx.watch.state, ctx.watch.watcher) },
  };
}
