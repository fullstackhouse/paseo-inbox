import { describe, expect, it, vi } from "vitest";
import { loadAndPublish, publish, snapshot, subscribe } from "../client/useInbox";
import type { InboxView } from "../shared/inbox";
import { SharedTimer } from "../shared/hosts";

const view = (checks: string, lastPollAt = "2026-12-29T10:00:00Z") =>
  ({
    items: { "o/r#1": { key: "o/r#1", pr: { number: 1, files: ["a.ts"], checks: "passing" } }, "o/r#2": { key: "o/r#2", pr: { number: 2, files: ["b.ts"], checks } } },
    runs: [{ id: "run-1", state: "needs-decision" }],
    lastPollAt,
    errors: [],
  }) as unknown as InboxView;

describe("publish", () => {
  it("leaves the view and its listeners alone when a poll brings nothing new", async () => {
    publish(view("passing"), "same");
    const before = snapshot("same");
    const listener = vi.fn();
    const stop = subscribe(listener);
    await loadAndPublish(async () => view("passing"), "same");
    expect(snapshot("same")).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    stop();
  });

  it("keeps the runs and PRs that didn't change as the same objects", () => {
    publish(view("passing"), "one");
    const before = snapshot("one")!;
    publish(view("failing", "2026-12-29T10:05:00Z"), "one");
    const after = snapshot("one")!;
    expect(after.items["o/r#2"]!.pr.checks).toBe("failing");
    expect(after.lastPollAt).toBe("2026-12-29T10:05:00Z");
    expect(after.items["o/r#1"]).toBe(before.items["o/r#1"]);
    expect(after.runs).toBe(before.runs);
  });
});

describe("SharedTimer", () => {
  it("skips a turn when another timer just ran, per host, and never for longer than its period", () => {
    let now = 0;
    const timer = new SharedTimer(() => now);
    expect(timer.due("a", 10_000)).toBe(true);
    timer.ran("a");
    now = 4_000;
    expect(timer.due("a", 10_000)).toBe(false);
    expect(timer.due("b", 10_000)).toBe(true);
    now = 5_000;
    expect(timer.due("a", 10_000)).toBe(true);
  });
});
