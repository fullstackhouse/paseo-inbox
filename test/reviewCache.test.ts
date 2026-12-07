import { describe, expect, it } from "vitest";
import { draftLoading, Lru, ReviewCache } from "../shared/reviewCache";

describe("Lru", () => {
  it("drops the least recently stored key past its limit, counting a re-store as recent", () => {
    const lru = new Lru<number>(2);
    lru.set("a", 1);
    lru.set("b", 2);
    lru.set("a", 3);
    lru.set("c", 4);
    expect([lru.has("a"), lru.has("b"), lru.has("c")]).toEqual([true, false, true]);
    expect(lru.get("a")).toBe(3);
  });
});

describe("ReviewCache", () => {
  const complete = (cache: ReviewCache<string, string, string>, key: string, stamp: string) => {
    cache.rememberDraft(key, "draft", stamp);
    cache.recaps.set(key, "recap");
  };

  it("reads a run ahead when nothing is stored, and not again while that read runs", () => {
    const cache = new ReviewCache<string, string, string>();
    expect(cache.beginRead("run", "t1")).toBe(true);
    expect(cache.beginRead("run", "t1")).toBe(false);
    cache.endRead("run");
    expect(cache.beginRead("run", "t1")).toBe(true);
  });

  it("skips a run already read at the same stamp, and reads it again once the run moved on", () => {
    const cache = new ReviewCache<string, string, string>();
    complete(cache, "run", "t1");
    expect(cache.beginRead("run", "t1")).toBe(false);
    expect(cache.beginRead("run", "t2")).toBe(true);
  });

  it("reads a run again when only its draft is stored", () => {
    const cache = new ReviewCache<string, string, string>();
    cache.rememberDraft("run", "draft", "t1");
    expect(cache.beginRead("run", "t1")).toBe(true);
  });

  it("keeps a run's stamp when a local edit stores the draft without one", () => {
    const cache = new ReviewCache<string, string, string>();
    complete(cache, "run", "t1");
    cache.rememberDraft("run", "edited");
    expect(cache.drafts.get("run")).toBe("edited");
    expect(cache.beginRead("run", "t1")).toBe(false);
  });

  it("forgets a posted run's draft, recap and stamp, and keeps the PR's details", () => {
    const cache = new ReviewCache<string, string, string>();
    complete(cache, "run", "t1");
    cache.details.set("pr", "details");
    cache.forget("run");
    expect([cache.drafts.has("run"), cache.recaps.has("run"), cache.details.has("pr")]).toEqual([false, false, true]);
    expect(cache.beginRead("run", "t1")).toBe(true);
  });

  it("keeps at most `limit` runs", () => {
    const cache = new ReviewCache<string, string, string>(2);
    for (const key of ["a", "b", "c"]) complete(cache, key, "t1");
    expect(["a", "b", "c"].map((key) => cache.drafts.has(key))).toEqual([false, true, true]);
  });
});

describe("draftLoading", () => {
  it("waits until the run's draft is read", () => {
    expect(draftLoading(false, "run", null, null)).toBe(true);
    expect(draftLoading(false, "run", "other", null)).toBe(true);
    expect(draftLoading(false, "run", "run", null)).toBe(false);
    expect(draftLoading(true, "run", null, null)).toBe(false);
  });

  it("stops waiting when the read failed, so the screen can offer Rerun next to the error", () => {
    expect(draftLoading(false, "run", null, "run")).toBe(false);
    expect(draftLoading(false, "run", null, "other")).toBe(true);
  });
});
