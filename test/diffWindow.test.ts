import { describe, expect, it } from "vitest";
import { chunkLines, estimateHeight, inWindow } from "../shared/diffWindow";

describe("chunkLines", () => {
  it("covers every line once, each part knowing where it starts", () => {
    const lines = Array.from({ length: 95 }, (_, index) => index);
    const chunks = chunkLines(lines, 40);
    expect(chunks.map((chunk) => [chunk.start, chunk.lines.length])).toEqual([[0, 40], [40, 40], [80, 15]]);
    expect(chunks.flatMap((chunk) => chunk.lines)).toEqual(lines);
    expect(chunkLines([])).toEqual([]);
  });
});

describe("estimateHeight", () => {
  it("counts a row per line and more for a long line that wraps", () => {
    expect(estimateHeight([{ text: "" }, { text: "short" }], 360)).toBe(36);
    expect(estimateHeight([{ text: "x".repeat(100) }], 360)).toBe(54);
    // Before the pane is measured, a width of nothing still gives a finite height.
    expect(estimateHeight([{ text: "x".repeat(20) }], 0)).toBe(36);
  });
});

describe("inWindow", () => {
  const viewport = { y: 10_000, height: 800 };
  it("mounts what is on screen or within 1.5 screens of it", () => {
    expect(inWindow({ top: 10_100, height: 720 }, viewport, false)).toBe(true);
    expect(inWindow({ top: 11_900, height: 720 }, viewport, false)).toBe(true);
    expect(inWindow({ top: 12_100, height: 720 }, viewport, false)).toBe(false);
    expect(inWindow({ top: 8_000, height: 720 }, viewport, false)).toBe(false);
  });
  it("mounts a part taller than the screen while the screen is inside it", () => {
    expect(inWindow({ top: 0, height: 50_000 }, viewport, false)).toBe(true);
  });
  it("keeps a mounted part until it is 3 screens away", () => {
    expect(inWindow({ top: 12_100, height: 720 }, viewport, true)).toBe(true);
    expect(inWindow({ top: 13_300, height: 720 }, viewport, true)).toBe(false);
  });
});
