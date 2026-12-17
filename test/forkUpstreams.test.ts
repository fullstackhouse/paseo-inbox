import { describe, expect, it, vi } from "vitest";
import { ForkUpstreamsCache, RETRY_FAILED_AFTER } from "../client/forkUpstreams";
import { forkUpstreams } from "../shared/inbox";

const AT = 1_000_000;

describe("ForkUpstreamsCache", () => {
  it("asks once for a set of repos, sharing the question between callers asking at once", async () => {
    const ask = vi.fn(async () => ({ upstreams: { "me/shop": ["acme/shop"] } }));
    const cache = new ForkUpstreamsCache();
    const [first, second] = await Promise.all([cache.get(["me/shop"], ask, AT), cache.get(["me/shop"], ask, AT)]);
    expect(first).toEqual({ upstreams: { "me/shop": ["acme/shop"] }, failed: [] });
    expect(second).toBe(first);
    await cache.get(["me/shop"], ask, AT + 10 * RETRY_FAILED_AFTER);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("asks again once an answer with failed lookups has stood for a while", async () => {
    const ask = vi
      .fn()
      .mockResolvedValueOnce({ upstreams: {}, failed: ["me/shop"] })
      .mockResolvedValueOnce({ upstreams: { "me/shop": ["acme/shop"] }, failed: [] });
    const cache = new ForkUpstreamsCache();
    expect(await cache.get(["me/shop"], ask, AT)).toEqual({ upstreams: {}, failed: ["me/shop"] });
    await cache.get(["me/shop"], ask, AT + RETRY_FAILED_AFTER - 1);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(await cache.get(["me/shop"], ask, AT + RETRY_FAILED_AFTER)).toEqual({ upstreams: { "me/shop": ["acme/shop"] }, failed: [] });
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("drops a failed question, so the next look asks again", async () => {
    const ask = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ upstreams: {} });
    const cache = new ForkUpstreamsCache();
    await expect(cache.get(["me/shop"], ask, AT)).rejects.toThrow("offline");
    expect(await cache.get(["me/shop"], ask, AT)).toEqual({ upstreams: {}, failed: [] });
    expect(ask).toHaveBeenCalledTimes(2);
  });
});

describe("inbox.fork_upstreams input", () => {
  it("takes owner/repo names only", () => {
    expect(forkUpstreams.input.safeParse({ repos: ["acme/shop", "me/my.repo-2_x"] }).success).toBe(true);
    expect(forkUpstreams.input.safeParse({ repos: ["../user"] }).success).toBe(false);
    expect(forkUpstreams.input.safeParse({ repos: ["acme/.."] }).success).toBe(false);
    expect(forkUpstreams.input.safeParse({ repos: ["acme/shop/pulls"] }).success).toBe(false);
    expect(forkUpstreams.input.safeParse({ repos: ["acme/shop?x=1"] }).success).toBe(false);
  });
});
