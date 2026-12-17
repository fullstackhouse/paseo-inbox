import type { ForkUpstreams } from "../shared/categories";

/** How long an answer with failed lookups stands before the next look asks again. */
export const RETRY_FAILED_AFTER = 60_000;

export interface ForkAnswer {
  readonly upstreams: ForkUpstreams;
  /** Repos whose lookup failed this time; empty when the server checked every repo. */
  readonly failed: readonly string[];
}

type Ask = (repos: string[]) => Promise<{ upstreams: ForkUpstreams; failed?: readonly string[] }>;

/**
 * One question per set of repos, shared by everyone asking: the list, the sidebar count and the split view. A complete
 * answer stands for the page's lifetime (the server caches fork parents for a week). An answer with failed lookups
 * stands for `RETRY_FAILED_AFTER`, and a failed question is dropped at once, so a later look asks again.
 */
export class ForkUpstreamsCache {
  private readonly asked = new Map<string, { at: number; answer: Promise<ForkAnswer>; complete: boolean }>();

  get(repos: readonly string[], ask: Ask, now = Date.now()): Promise<ForkAnswer> {
    const key = repos.join("\n");
    const hit = this.asked.get(key);
    if (hit && (hit.complete || now - hit.at < RETRY_FAILED_AFTER)) return hit.answer;
    const answer = ask([...repos]).then(({ upstreams, failed = [] }) => {
      entry.complete = failed.length === 0;
      return { upstreams, failed };
    });
    // `complete` stays true while the question is in flight, so callers asking at once share it.
    const entry = { at: now, answer, complete: true };
    this.asked.set(key, entry);
    answer.catch(() => {
      if (this.asked.get(key) === entry) this.asked.delete(key);
    });
    return answer;
  }
}
