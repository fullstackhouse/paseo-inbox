import { refreshAllRemotes } from "./hosts";
import { useHostScope, useRpc } from "./rpc";
import { useToast } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { usePostReview } from "./reviewCache";
import { DelayedPosts, failureText, POST_DELAY_MS, postingText, type DeckCursor } from "../shared/deck";
import { listInbox, putOffRun, type Run } from "../shared/inbox";
import { setReviewVerdict, type Verdict } from "../shared/review";
import { loadAndPublish } from "./useInbox";

/**
 * A toast button; FSH hosts from fullstackhouse/paseo#311 draw it and return a close function, older ones
 * show the message alone (the deck's header Undo still works there).
 * COMPAT(toastAction): typed locally until the npm SDK has it. Remove after 2027-05-01.
 */
type ToastWithAction = {
  show(message: string, options?: { variant?: "default" | "warning"; durationMs?: number; action?: { label: string; onPress(): void } }): (() => void) | void;
  error(message: string): void;
};

/** The deck's last move, for the header's Undo: a Later brings the card back, a post still waiting is taken back. */
type LastMove = { kind: "later"; run: Run } | { kind: "post"; runId: string; close?: () => void };

// Shared by the cards, the split view and a review opened from a card: one post queue per client.
const posts = new DelayedPosts();
/** Later and its Undo before the server shows them (`isPutOff` reads these first). */
let overrides: ReadonlyMap<string, boolean> = new Map();
/** A run whose post failed: back at the front of the deck. */
let front: string | null = null;
/**
 * The card on screen, moved by Back and Next. This device only, and back at the first card when the
 * app restarts: a lasting move is what Later is for.
 */
let cursor: DeckCursor = { id: null, index: 0 };
let lastMove: LastMove | null = null;
let version = 0;
const listeners = new Set<() => void>();

function changed() {
  version += 1;
  for (const listener of listeners) listener();
}
posts.subscribe(changed);
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function setOverride(runId: string, putOff: boolean | null) {
  const next = new Map(overrides);
  if (putOff === null) next.delete(runId);
  else next.set(runId, putOff);
  overrides = next;
  changed();
}

/**
 * What the queues leave out or reorder right now: posts waiting, on their way or not yet shown settled in
 * `runs`, Later not yet saved, a failed post.
 */
export function useDeckState(runs: readonly Run[] | undefined) {
  const at = useSyncExternalStore(subscribe, () => version);
  useEffect(() => {
    if (!runs) return;
    const waiting = new Set(runs.filter((run) => run.state === "needs-decision").map((run) => run.id));
    posts.settle((runId) => waiting.has(runId));
    // `at` too: `runs` stays the same object while nothing changes, and a post can finish after the list showed it settled.
  }, [runs, at]);
  const hidden = posts.hidden();
  const canUndo = lastMove?.kind === "later" || (lastMove?.kind === "post" && posts.isWaiting(lastMove.runId));
  return { hidden, overrides, front, cursor, canUndo };
}

/** Post (after 6 seconds, with Undo), Later and Undo, as the cards, the split view and a review opened from a card do them. */
export function useDeckActions() {
  const post = usePostReview();
  const setVerdict = useRpc(setReviewVerdict);
  const putOff = useRpc(putOffRun);
  const list = useRpc(listInbox);
  const toast = useToast() as ToastWithAction;
  const scope = useHostScope();
  // The scope's host (a review from another host in the split view) or the rendering host, then every other host.
  const refresh = useCallback(async () => {
    await loadAndPublish(() => list({}), scope ?? "");
    await refreshAllRemotes();
  }, [list, scope]);

  const undoPost = useCallback((runId: string) => {
    if (!posts.undo(runId)) return false;
    cursor = { id: runId, index: 0 };
    if (lastMove?.kind === "post" && lastMove.runId === runId) {
      lastMove.close?.();
      lastMove = null;
    }
    changed();
    return true;
  }, []);

  /**
   * Posts `run`'s draft as `verdict` once the wait is over. `as` posts it as another verdict (the ⋯ menu): the
   * verdict is set only when the post goes, so an Undo leaves the draft as it was. Posting archives the
   * reviewer's workspace, as Post & archive does; a failure brings the card back to the front.
   */
  const postLater = useCallback(
    (run: Run, number: number, verdict: Verdict, as?: Verdict) => {
      const scheduled = posts.schedule(
        run.id,
        async () => {
          if (as) await setVerdict({ runId: run.id, verdict: as });
          await post({ runId: run.id, archive: true });
          await refresh().catch(() => undefined);
        },
        (error) => {
          front = run.id;
          cursor = { id: run.id, index: 0 };
          changed();
          toast.error(`Couldn't post on #${number}: ${failureText(error)}`);
        },
      );
      if (!scheduled) return;
      if (front === run.id) front = null;
      const close = toast.show(postingText(verdict, number), { durationMs: POST_DELAY_MS, action: { label: "Undo", onPress: () => undoPost(run.id) } });
      lastMove = { kind: "post", runId: run.id, close: typeof close === "function" ? close : undefined };
      changed();
    },
    [post, setVerdict, refresh, toast, undoPost],
  );

  /** Later (`true`) or its Undo (`false`): the card moves at once; the server keeps it for every device. */
  const later = useCallback(
    (run: Run, value = true) => {
      setOverride(run.id, value);
      if (!value) cursor = { id: run.id, index: 0 };
      if (value) lastMove = { kind: "later", run };
      else if (lastMove?.kind === "later" && lastMove.run.id === run.id) lastMove = null;
      changed();
      void putOff({ runId: run.id, putOff: value })
        .then(refresh)
        .then(
          () => setOverride(run.id, null),
          (error: unknown) => {
            setOverride(run.id, null);
            toast.error(`Couldn't ${value ? "put off" : "bring back"} ${run.itemKey.replace(/^[^/]+\//, "")}: ${failureText(error)}`);
          },
        );
    },
    [putOff, refresh, toast],
  );

  /** Puts `next` on screen: Back and Next, and the card that took a posted or put-off one's place. */
  const show = useCallback((next: DeckCursor) => {
    if (next.id === cursor.id && next.index === cursor.index) return;
    cursor = next;
    changed();
  }, []);

  /** The header's Undo: the last Later, or a post still inside its wait. */
  const undoLast = useCallback(() => {
    const move = lastMove;
    lastMove = null;
    if (move?.kind === "later") later(move.run, false);
    else if (move?.kind === "post") {
      move.close?.();
      if (posts.undo(move.runId)) cursor = { id: move.runId, index: 0 };
    }
    changed();
  }, [later]);

  return useMemo(() => ({ postLater, later, show, undoPost, undoLast, refresh }), [postLater, later, show, undoPost, undoLast, refresh]);
}
