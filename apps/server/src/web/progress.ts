import { apiPaths, type ItemType, type ProgressItem } from "@murmur/shared/client";
import { api } from "./api";

/** Marks a book or episode finished, or resets it to the start; "video" is a movie or TV episode. */
export function setFinished(itemType: ItemType | "video", itemId: string, durationSec: number, finished: boolean) {
  return setManyFinished([{ itemType, itemId, durationSec }], finished);
}

/** Puts a book or episode back at a place, unfinished: Undo after Start over. */
export function setPosition(itemType: ItemType, itemId: string, durationSec: number, positionSec: number) {
  return api(apiPaths.progress, {
    method: "PUT",
    body: { items: [{ itemType, itemId, durationSec, positionSec, finished: false, updatedAt: Date.now() }] },
  });
}

/** Undo for a bulk mark: puts each item back as it was, newer than the mark, in batches the server takes. */
export async function putBack(previous: ProgressItem[]) {
  // `previous` carries the server's time of the mark; past it, so a browser clock behind the server's still wins.
  const now = Date.now();
  for (let i = 0; i < previous.length; i += 500) {
    await api(apiPaths.progress, { method: "PUT", body: { items: previous.slice(i, i + 500).map((p) => ({ ...p, updatedAt: Math.max(now, p.updatedAt + 1) })) } });
  }
}

/** The same for several at once, like a whole season. */
export function setManyFinished(items: Array<{ itemType: ItemType | "video"; itemId: string; durationSec: number }>, finished: boolean) {
  const updatedAt = Date.now();
  return api(apiPaths.progress, {
    method: "PUT",
    body: {
      items: items.map((i) => ({ ...i, positionSec: finished ? i.durationSec : 0, finished, updatedAt })),
    },
  });
}
