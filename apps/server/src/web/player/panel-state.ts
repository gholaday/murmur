import { storageKeys } from "@murmur/shared/client";

/** How the side panel was last left on a wide window: "open", "closed", or null if never. */
export function readPanel(): string | null {
  try {
    return localStorage.getItem(storageKeys.playerPanel);
  } catch {
    return null;
  }
}

export function savePanel(state: "open" | "closed") {
  try {
    localStorage.setItem(storageKeys.playerPanel, state);
  } catch {
    // Blocked storage: the panel just starts closed.
  }
}
