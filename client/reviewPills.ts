import type { PluginButton, PluginButtonRegistration, PluginClientContext } from "@getpaseo/plugin/client";
import { isMine, listInbox, reviewPill } from "../shared/inbox";
import { getPrDetails, getReview, postReview, type PrFile, type Verdict } from "../shared/review";
import { openReview } from "./nav";
import { forgetReview } from "./reviewCache";
import { makePostPopover, type PostStore, type PostTarget } from "./PostReviewPopover";
import { listTimer, loadAndPublish, snapshot, subscribe } from "./useInbox";

const POLL_MS = 15_000;

/** What one agent's pill shows. `newer` is a later run of the same PR and rule whose draft waits on the human. */
type Wanted = { workspaceId: string; itemKey: string; runId: string; posted: boolean; postAs: Verdict | null; cantPost: string | null; newer: { runId: string; workspaceId: string | null } | null };

type Pill = {
  registration: PluginButtonRegistration;
  /** What the pill shows and does; a change replaces the face and behavior. */
  key: string;
  /** Set while the draft can be posted. */
  target: PostTarget | null;
};

/**
 * One composer pill on each inbox agent's chat (the composer holds one pill per plugin): a "Review" menu
 * with "Open review", and "Post as <verdict>…" while the draft can be posted, which confirms in a popover
 * first; otherwise that item is greyed out and says why (a new push, a newer review, dismissed), or, when a push
 * started a fresh reviewer whose draft waits, opens that newer draft. Once the review is posted it opens it in one tap ("Review posted"). It stays above the composer,
 * where the timeline card it replaces scrolled away, and follows the shared inbox view, so a Post or
 * Dismiss on another screen updates it at once.
 */
export function contributeReviewPills(client: PluginClientContext): () => void {
  const pills = new Map<string, Pill>();
  const listeners = new Set<() => void>();
  // By PR and commit: a draft that can be posted is at the PR's head, so its files don't change.
  const files = new Map<string, Promise<readonly PrFile[]>>();
  const refresh = () => loadAndPublish(() => client.rpc(listInbox, {}));

  const store: PostStore = {
    targetFor: (agentId) => pills.get(agentId)?.target ?? undefined,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    draft: (runId) => client.rpc(getReview, { runId }),
    files(itemKey, version) {
      const key = `${itemKey}@${version}`;
      const cached = files.get(key);
      if (cached) return cached;
      const loading = client.rpc(getPrDetails, { itemKey }).then((details) => details.files);
      files.set(key, loading);
      loading.catch(() => files.delete(key));
      return loading;
    },
    async post(runId, archive) {
      const { kept } = await client.rpc(postReview, { runId, archive });
      // The pills post on the rendering host, whose runs the cache keys untagged.
      forgetReview(runId);
      void refresh().catch(() => undefined);
      return kept ?? null;
    },
  };
  const postBehavior: PluginButton["behavior"] = { kind: "popover", Content: makePostPopover(store) };

  const button = ({ runId, workspaceId, posted, postAs, cantPost, newer }: Wanted): Pick<PluginButton, "title" | "label" | "behavior"> => {
    const open = { kind: "action" as const, onPress: () => openReview(runId, workspaceId) };
    if (posted) return { title: "Open the review", label: "Review posted", behavior: open };
    return {
      title: "Open or post the review",
      label: "Review",
      behavior: {
        kind: "menu",
        items: [
          { kind: "item", id: "open", title: "Open review", icon: "ClipboardCheck", behavior: open },
          newer
            ? // A push started a fresh reviewer: its draft is posted from its own review, in its own workspace.
              { kind: "item", id: "newer", title: "Open the newer draft to post it", icon: "Send", behavior: { kind: "action", onPress: () => openReview(newer.runId, newer.workspaceId) } }
            : // Shown greyed out with its reason when posting isn't possible, so it doesn't just disappear.
              { kind: "item", id: "post", title: postAs ? `Post as ${postAs}…` : `Can't post: ${cantPost ?? "not ready"}`, icon: "Send", disabled: postAs === null, behavior: postBehavior },
        ],
      },
    };
  };

  const sync = () => {
    const view = snapshot();
    if (!view) return;
    const wanted = new Map<string, Wanted>();
    for (const run of view.runs) {
      if (!run.agentId || !run.workspaceId || wanted.has(run.agentId)) continue;
      const pill = reviewPill(view.runs, view, run.agentId);
      if (!pill) continue;
      const { newer: newerId, ...rest } = pill;
      const newer = newerId ? { runId: newerId, workspaceId: view.runs.find((candidate) => candidate.id === newerId)?.workspaceId ?? null } : null;
      wanted.set(run.agentId, { workspaceId: run.workspaceId, itemKey: run.itemKey, ...rest, newer });
    }
    for (const [agentId, pill] of pills) {
      if (wanted.has(agentId)) continue;
      pill.registration.remove();
      pills.delete(agentId);
    }
    for (const [agentId, pill] of wanted) {
      const { workspaceId, itemKey, runId, posted, postAs, cantPost, newer } = pill;
      const key = `${runId}\0${posted}\0${postAs ?? ""}\0${cantPost ?? ""}\0${newer?.runId ?? ""}\0${newer?.workspaceId ?? ""}`;
      const existing = pills.get(agentId);
      if (existing?.key === key) continue;
      // Only on a real change: a new behavior closes the menu or popover the human has open.
      if (existing) existing.registration.update(button(pill));
      const registration = existing?.registration ?? client.addComposerPill({ id: "review", workspaceId, agentId, button: { icon: "ClipboardCheck", ...button(pill) } });
      pills.set(agentId, { registration, key, target: postAs ? { runId, itemKey, own: isMine(view.items[itemKey]?.pr, view.me) } : null });
    }
    for (const listener of listeners) listener();
  };

  const unsubscribe = subscribe(sync);
  const poll = () => void refresh().catch(() => undefined);
  poll();
  const timer = setInterval(() => listTimer.due("", POLL_MS) && poll(), POLL_MS);

  return () => {
    clearInterval(timer);
    unsubscribe();
    for (const pill of pills.values()) pill.registration.remove();
    pills.clear();
  };
}
