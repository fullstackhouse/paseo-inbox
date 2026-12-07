import { useCallback } from "react";
import { tag } from "../shared/hosts";
import { reviewRecap, type Recap } from "../shared/recap";
import { getPrDetails, getReview, type PrDetails, type ReviewDraft } from "../shared/review";
import { useHostScope, useRpc } from "./rpc";

/**
 * What the review screen last read per run and PR, so moving to the next review shows it at once instead of an
 * empty screen that fills in piece by piece. The screen still re-reads everything; these only seed it. Keys are
 * the ids the split view's queue uses: tagged with the host for another host's runs.
 */
const LIMIT = 30;
const drafts = new Map<string, ReviewDraft | null>();
const details = new Map<string, PrDetails>();
const recaps = new Map<string, Recap>();
const inFlight = new Set<string>();

function remember<Value>(map: Map<string, Value>, key: string, value: Value) {
  map.delete(key);
  map.set(key, value);
  if (map.size > LIMIT) map.delete(map.keys().next().value!);
}

/** The cache key for an id as this subtree's RPCs know it: tagged when a `HostScopeProvider` names another host. */
export function useCacheKey() {
  const scope = useHostScope();
  return useCallback((id: string) => (scope ? tag(scope, id) : id), [scope]);
}

export const cachedDraft = (key: string): ReviewDraft | null | undefined => drafts.get(key);
export const hasCachedDraft = (key: string) => drafts.has(key);
export const rememberDraft = (key: string, draft: ReviewDraft | null) => remember(drafts, key, draft);
/** Drops a run's draft and recap, e.g. once it's posted, so a reopened review never seeds an unposted draft. */
export function forgetReview(key: string) {
  drafts.delete(key);
  recaps.delete(key);
}
export const cachedDetails = (key: string) => details.get(key);
export const rememberDetails = (key: string, value: PrDetails) => remember(details, key, value);
export const cachedRecap = (key: string) => recaps.get(key);
export const rememberRecap = (key: string, value: Recap) => remember(recaps, key, value);

/** Reads a review's draft, PR details and recap ahead of time, once per run, so it opens complete. */
export function usePrefetchReview() {
  const keyOf = useCacheKey();
  const fetchDraft = useRpc(getReview);
  const fetchDetails = useRpc(getPrDetails);
  const fetchRecap = useRpc(reviewRecap);
  return useCallback(
    (runId: string, itemKey: string) => {
      const runKey = keyOf(runId);
      if (inFlight.has(runKey) || (drafts.has(runKey) && recaps.has(runKey))) return;
      inFlight.add(runKey);
      const itemCacheKey = keyOf(itemKey);
      // The recap waits for the details, as the screen's does: it compares against the PR's live head.
      void Promise.all([
        fetchDraft({ runId }).then((draft) => rememberDraft(runKey, draft)),
        (details.has(itemCacheKey) ? Promise.resolve() : fetchDetails({ itemKey }).then((value) => rememberDetails(itemCacheKey, value))).then(() =>
          fetchRecap({ runId }).then((value) => rememberRecap(runKey, value)),
        ),
      ])
        // A failed read ahead costs nothing: the screen reads it again and shows its own error.
        .catch(() => undefined)
        .finally(() => inFlight.delete(runKey));
    },
    [keyOf, fetchDraft, fetchDetails, fetchRecap],
  );
}
