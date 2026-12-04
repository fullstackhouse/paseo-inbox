import { DEFAULT_QUEUE_WIDTH } from "../shared/deck";

const KEY = "paseo-inbox.queueWidth";

interface Storage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Web's localStorage, so the width survives a restart of the desktop app; absent elsewhere. */
function storage(): Storage | undefined {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage;
  } catch {
    return undefined;
  }
}

let remembered: number | undefined;

/** The width you last dragged the split view's queue to, else the default. */
export function rememberedQueueWidth(): number {
  if (remembered === undefined) {
    const stored = Number(storage()?.getItem(KEY));
    remembered = Number.isFinite(stored) && stored > 0 ? stored : DEFAULT_QUEUE_WIDTH;
  }
  return remembered;
}

export function rememberQueueWidth(width: number): void {
  remembered = width;
  try {
    storage()?.setItem(KEY, String(width));
  } catch {
    // Storage full or blocked: the width still holds while the app runs.
  }
}
