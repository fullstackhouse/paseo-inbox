/** A map that keeps only the `limit` most recently stored keys. */
export class Lru<Value> {
  private readonly map = new Map<string, Value>();
  constructor(private readonly limit: number) {}

  get(key: string): Value | undefined {
    return this.map.get(key);
  }

  has(key: string): boolean {
    return this.map.has(key);
  }

  set(key: string, value: Value) {
    this.map.delete(key);
    this.map.set(key, value);
    if (this.map.size > this.limit) this.map.delete(this.map.keys().next().value!);
  }

  delete(key: string) {
    this.map.delete(key);
  }
}

/**
 * What the review screen last read per run and PR. Each run's entry carries the run's `updatedAt` as of the read
 * (its stamp): once the run moves on (the reviewer revised the draft, the PR got new commits), the entry is stale
 * and is read again ahead of time instead of seeding the screen with old content.
 */
export class ReviewCache<Draft, Details, Recap> {
  readonly drafts: Lru<Draft | null>;
  readonly details: Lru<Details>;
  readonly recaps: Lru<Recap>;
  private readonly stamps: Lru<string>;
  private readonly inFlight = new Set<string>();

  constructor(limit = 30) {
    this.drafts = new Lru(limit);
    this.details = new Lru(limit);
    this.recaps = new Lru(limit);
    this.stamps = new Lru(limit);
  }

  /** Stores a run's draft. A `stamp` marks it read at that `updatedAt`; without one (a local edit) the old stamp stays. */
  rememberDraft(key: string, draft: Draft | null, stamp?: string) {
    this.drafts.set(key, draft);
    if (stamp !== undefined) this.stamps.set(key, stamp);
  }

  /** Drops a run's draft and recap, e.g. once it's posted, so a reopened review never seeds an unposted draft. */
  forget(key: string) {
    this.drafts.delete(key);
    this.recaps.delete(key);
    this.stamps.delete(key);
  }

  /** Starts a read ahead of a run, unless one is running or what's stored is complete and as of `stamp`. */
  beginRead(key: string, stamp: string): boolean {
    if (this.inFlight.has(key)) return false;
    if (this.drafts.has(key) && this.recaps.has(key) && this.stamps.get(key) === stamp) return false;
    this.inFlight.add(key);
    return true;
  }

  endRead(key: string) {
    this.inFlight.delete(key);
  }
}

/**
 * Whether the review screen is still waiting for `runId`'s draft: nothing shown yet, the draft not read for this
 * run, and the read hasn't failed. A failed read stops waiting, so the screen offers Rerun next to the error.
 */
export function draftLoading(hasDraft: boolean, runId: string, readFor: string | null, failedFor: string | null): boolean {
  return !hasDraft && readFor !== runId && failedFor !== runId;
}
