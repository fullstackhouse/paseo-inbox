import { describe, expect, it } from "vitest";
import { prMoved } from "../shared/review";

const at = (headSha: string, title = "T") => ({ headSha, title });

describe("prMoved", () => {
  it("waits until both the live and the loaded PR are known", () => {
    expect(prMoved(null, null, at("a"))).toEqual({ reload: false, seen: null });
    expect(prMoved(null, at("a"), null)).toEqual({ reload: false, seen: null });
  });

  it("reloads once when the host sees a new head or title", () => {
    const first = prMoved(null, at("a"), at("a"));
    expect(first.reload).toBe(false);
    const pushed = prMoved(first.seen, at("b"), at("a"));
    expect(pushed.reload).toBe(true);
    expect(prMoved(pushed.seen, at("b"), at("b")).reload).toBe(false);
    expect(prMoved(pushed.seen, at("b", "Renamed"), at("b")).reload).toBe(true);
  });

  it("doesn't loop when the host lags behind what was loaded", () => {
    const once = prMoved(null, at("old"), at("new"));
    expect(once.reload).toBe(true);
    expect(prMoved(once.seen, at("old"), at("new")).reload).toBe(false);
  });
});
