import type { PluginClientContext } from "@getpaseo/plugin/client";
import { useSyncExternalStore } from "react";
import { applyWorkspaceChange, idsWhere, isShown, isSnoozed, isWorking, type WorkspaceChange } from "../shared/workspaces";

let snoozed: ReadonlySet<string> = new Set();
let shown: ReadonlySet<string> = new Set();
let working: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

function publish(nextSnoozed: ReadonlySet<string>, nextShown: ReadonlySet<string>, nextWorking: ReadonlySet<string>) {
  if (nextSnoozed === snoozed && nextShown === shown && nextWorking === working) return;
  snoozed = nextSnoozed;
  shown = nextShown;
  working = nextWorking;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Ids of workspaces the user has snoozed, kept live while the plugin runs. Empty on hosts without snooze. */
export function useSnoozedWorkspaceIds(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, () => snoozed);
}

/** Ids of workspaces in the sidebar, kept live while the plugin runs. */
export function useShownWorkspaceIds(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, () => shown);
}

/** Ids of workspaces where an agent is working, kept live while the plugin runs. */
export function useWorkingWorkspaceIds(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, () => working);
}

export type WorkspaceIds = { snoozed: ReadonlySet<string>; shown: ReadonlySet<string>; working: ReadonlySet<string> };

/** Observes workspaces: counters leave snoozed ones out, and the list tells reviews with a chat in the sidebar apart. Call from `contribute`; returns the cleanup. */
export function observeWorkspaces(client: PluginClientContext, tag: string): () => void {
  const stop = observeWorkspaceIds(client.paseo, tag, (ids) => publish(ids.snoozed, ids.shown, ids.working));
  return () => {
    stop();
    publish(new Set(), new Set(), new Set());
  };
}

/** Sends `onIds` a host's snoozed, shown and working workspace ids on every change; returns the cleanup. */
export function observeWorkspaceIds(paseo: Pick<PluginClientContext["paseo"], "workspaces">, tag: string, onIds: (ids: WorkspaceIds) => void): () => void {
  let stopped = false;
  let release: (() => void) | undefined;
  let ids: WorkspaceIds = { snoozed: new Set(), shown: new Set(), working: new Set() };
  const send = (next: WorkspaceIds) => {
    ids = next;
    onIds(next);
  };
  void paseo.workspaces
    .list({ subscribe: {} })
    .then(({ subscription }) => {
      const unsubscribe = subscription.subscribe({
        snapshot: ({ entries }) => send({ snoozed: idsWhere(entries, isSnoozed), shown: idsWhere(entries, isShown), working: idsWhere(entries, isWorking) }),
        update: (message) => {
          if (message.type !== "workspace_update") return;
          const update = message.payload;
          const change: WorkspaceChange = update.kind === "upsert" ? { kind: "upsert", workspace: update.workspace } : { kind: "remove", id: update.id };
          send({ snoozed: applyWorkspaceChange(ids.snoozed, change, isSnoozed), shown: applyWorkspaceChange(ids.shown, change, isShown), working: applyWorkspaceChange(ids.working, change, isWorking) });
        },
      });
      release = () => {
        unsubscribe();
        void subscription.release().catch(() => undefined);
      };
      if (stopped) release();
      return undefined;
    })
    .catch((error) => {
      if (!stopped) console.error(`[${tag}] workspace observation failed`, error);
    });
  return () => {
    stopped = true;
    release?.();
  };
}
