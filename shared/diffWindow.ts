import type { DiffLine } from "./diff";

/** Lines per lazily mounted part of a diff: small enough to mount within a frame or two on a phone. */
export const CHUNK_LINES = 40;
/** A diff line's height and the width of its gutters and of one 12px monospace character, as `FileDiff`'s `Line` draws them. */
const LINE_HEIGHT = 18;
const GUTTER = 54;
const CHAR_WIDTH = 7.2;

/** Splits a hunk's lines into parts of `size`, each with the index of its first line. */
export function chunkLines<Line>(lines: readonly Line[], size = CHUNK_LINES): { start: number; lines: readonly Line[] }[] {
  const chunks: { start: number; lines: readonly Line[] }[] = [];
  for (let start = 0; start < lines.length; start += size) chunks.push({ start, lines: lines.slice(start, start + size) });
  return chunks;
}

/** About how tall `lines` draw in `width`, long lines wrapped: the room an unmounted part holds. */
export function estimateHeight(lines: readonly Pick<DiffLine, "text">[], width: number): number {
  const perRow = Math.max(10, Math.floor((width - GUTTER) / CHAR_WIDTH));
  return lines.reduce((sum, line) => sum + Math.max(1, Math.ceil(line.text.length / perRow)) * LINE_HEIGHT, 0);
}

/**
 * Whether a part of the diff at `top` should be mounted: from 1.5 screens away, until it is 3 screens away. The gap
 * between the two keeps a part at the edge from mounting and unmounting on every small scroll.
 */
export function inWindow(part: { top: number; height: number }, viewport: { y: number; height: number }, mounted: boolean): boolean {
  const margin = viewport.height * (mounted ? 3 : 1.5);
  return part.top + part.height >= viewport.y - margin && part.top <= viewport.y + viewport.height + margin;
}
