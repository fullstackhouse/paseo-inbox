import { useCallback } from "react";
import { tag } from "../shared/hosts";
import { reviewRecap, type Recap } from "../shared/recap";
import { getPrDetails, getReview, postReview, type PrDetails, type ReviewDraft } from "../shared/review";
import { ReviewCache } from "../shared/reviewCache";
import { useHostScope, useRpc } from "./rpc";

/**
 * What the review screen last read per run and PR, so moving to the next review shows it at once instead of an
 * empty screen that fills in piece by piece. The screen still re-reads everything; these only seed it. Keys are
 * the ids the split view's queue uses: tagged with the host for another host's runs.
 */
const cache = new ReviewCache<ReviewDraft, PrDetails, Recap>();

/** The cache key for an id as this subtree's RPCs know it: tagged when a `HostScopeProvider` names another host. */
export function useCacheKey() {
  const scope = useHostScope();
  return useCallback((id: string) => (scope ? tag(scope, id) : id), [scope]);
}

export const cachedDraft = (key: string): ReviewDraft | null | undefined => cache.drafts.get(key);
export const hasCachedDraft = (key: string) => cache.drafts.has(key);
export const rememberDraft = (key: string, draft: ReviewDraft | null, stamp?: string) => cache.rememberDraft(key, draft, stamp);
export const forgetReview = (key: string) => cache.forget(key);
export const cachedDetails = (key: string) => cache.details.get(key);
export const rememberDetails = (key: string, value: PrDetails) => cache.details.set(key, value);
export const cachedRecap = (key: string) => cache.recaps.get(key);
export const rememberRecap = (key: string, value: Recap) => cache.recaps.set(key, value);

/** `inbox.review_post` that also drops the run from the cache once the post went through. Every post goes through this. */
export function usePostReview() {
  const keyOf = useCacheKey();
  const post = useRpc(postReview);
  return useCallback(
    async (input: Parameters<typeof post>[0]) => {
      const result = await post(input);
      forgetReview(keyOf(input.runId));
      return result;
    },
    [keyOf, post],
  );
}

/**
 * Reads a review's draft, PR details and recap ahead of time so it opens complete. `stamp` is the run's
 * `updatedAt`: a run already read at that stamp isn't read again, one that moved on since is.
 */
export function usePrefetchReview() {
  const keyOf = useCacheKey();
  const fetchDraft = useRpc(getReview);
  const fetchDetails = useRpc(getPrDetails);
  const fetchRecap = useRpc(reviewRecap);
  return useCallback(
    (runId: string, itemKey: string, stamp: string) => {
      const runKey = keyOf(runId);
      if (!cache.beginRead(runKey, stamp)) return;
      const itemCacheKey = keyOf(itemKey);
      // The recap waits for the details, as the screen's does: it compares against the PR's live head.
      void Promise.all([
        fetchDraft({ runId }).then((draft) => rememberDraft(runKey, draft, stamp)),
        fetchDetails({ itemKey })
          .then((value) => rememberDetails(itemCacheKey, value))
          .then(() => fetchRecap({ runId }).then((value) => rememberRecap(runKey, value))),
      ])
        // A failed read ahead costs nothing: the screen reads it again and shows its own error.
        .catch(() => undefined)
        .finally(() => cache.endRead(runKey));
    },
    [keyOf, fetchDraft, fetchDetails, fetchRecap],
  );
}
