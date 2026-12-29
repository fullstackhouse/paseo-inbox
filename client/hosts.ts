import * as sdk from "@getpaseo/plugin/client";
import { replaceEqualDeep } from "@tanstack/react-query";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { AnswerOrder, mergeIds, mergeViews, untag } from "../shared/hosts";
import { listInbox, pollNow, type InboxView } from "../shared/inbox";
import { useCategoryFilter } from "./categories";
import { canReachHosts, onHost } from "./rpc";
import { useInbox } from "./useInbox";
import { observeWorkspaceIds, useShownWorkspaceIds, useSnoozedWorkspaceIds, useWorkingWorkspaceIds, type WorkspaceIds } from "./workspaces";

/** Other hosts' inboxes that answered, by server id, and their workspace ids once observed. */
let remotes: ReadonlyMap<string, { label: string; view: InboxView }> = new Map();
let remoteIds: ReadonlyMap<string, WorkspaceIds> = new Map();
let version = 0;
const listeners = new Set<() => void>();
const changed = () => {
  version += 1;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
function update<Value>(map: ReadonlyMap<string, Value>, serverId: string, value: Value | null): ReadonlyMap<string, Value> {
  const next = new Map(map);
  if (value === null) next.delete(serverId);
  else next.set(serverId, value);
  return next;
}

/** A host without the plugin, or one that went away: no Inbox to show, and nothing to report. */
const absent = (error: unknown) => {
  const code = (error as { code?: string } | null)?.code;
  return code === "plugin_unavailable" || code === "host_unknown" || code === "host_disconnected" || code === "connection_changed";
};

const order = new AnswerOrder();

async function fetchRemote(serverId: string, label: string, poll = false) {
  try {
    const view = await order.load(serverId, () => onHost(serverId).rpc(poll ? pollNow : listInbox, {}), poll);
    if (!view) return;
    const before = remotes.get(serverId);
    const next = replaceEqualDeep(before, { label, view });
    if (next === before) return;
    remotes = update(remotes, serverId, next);
  } catch (error) {
    if (!absent(error)) console.error(`[inbox] ${label}: listing the inbox failed`, error);
    else if (remotes.has(serverId)) remotes = update(remotes, serverId, null);
    else return;
  }
  changed();
}

/** Each observed host's workspace subscription, shared by every mounted caller. */
const watchers = new Map<string, { count: number; stop: () => void }>();
function watchWorkspaces(serverId: string): () => void {
  let watcher = watchers.get(serverId);
  if (!watcher) {
    const stop = observeWorkspaceIds(sdk.getPaseoClient(serverId), `inbox:${serverId}`, (ids) => {
      remoteIds = update(remoteIds, serverId, ids);
      changed();
    });
    watcher = { count: 0, stop };
    watchers.set(serverId, watcher);
  }
  const current = watcher;
  current.count += 1;
  return () => {
    current.count -= 1;
    if (current.count > 0) return;
    current.stop();
    watchers.delete(serverId);
    remoteIds = update(remoteIds, serverId, null);
    changed();
  };
}

/** The latest `useAllInboxes` caller's refetch of every other host's inbox. */
let refreshRemotes: () => Promise<void> = async () => {};
/** Refetches every other host's inbox now, e.g. after an action on one of its runs. */
export const refreshAllRemotes = () => refreshRemotes();

/**
 * Every online host's inbox in one view, refreshed every `everyMs`: the rendering host's (`selfId`) as `useInbox`
 * has it, other hosts' with tagged ids (`shared/hosts.ts`). `hostCount` counts the hosts with an inbox, `labelOf`
 * names a run's host, and the workspace id sets cover every host. `view` holds only the runs in the picked project
 * category (`useCategoryFilter`); `category` says which one. `everyRun` is the same view before the category narrows
 * it, for a search, which must find a PR whatever category is picked (`listedRuns`).
 */
export function useAllInboxes(selfId: string, everyMs = 15_000) {
  const local = useInbox(everyMs);
  const hosts = sdk.useHosts();
  const at = useSyncExternalStore(subscribe, () => version);
  const others = useMemo(() => (canReachHosts ? hosts.filter((host) => host.serverId !== selfId && host.status === "online") : []), [hosts, selfId]);
  // `others` changes identity on every host status tick; these keys change only when the hosts do.
  const othersKey = others.map((host) => `${host.serverId}\n${host.label}`).join("\n\n");
  const answeredKey = others.filter((host) => remotes.has(host.serverId)).map((host) => host.serverId).join("\n");

  useEffect(() => {
    const online = new Set(others.map((host) => host.serverId));
    const gone = [...remotes.keys()].filter((serverId) => !online.has(serverId));
    if (gone.length) {
      for (const serverId of gone) remotes = update(remotes, serverId, null);
      changed();
    }
    const fetchAll = async () => {
      await Promise.all(others.map((host) => fetchRemote(host.serverId, host.label)));
    };
    refreshRemotes = fetchAll;
    void fetchAll();
    const timer = setInterval(() => void fetchAll(), everyMs);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- othersKey stands for others
  }, [othersKey, everyMs]);

  useEffect(() => {
    const stops = answeredKey ? answeredKey.split("\n").map(watchWorkspaces) : [];
    return () => {
      for (const stop of stops) stop();
    };
  }, [answeredKey]);

  const snoozed = useSnoozedWorkspaceIds();
  const shown = useShownWorkspaceIds();
  const working = useWorkingWorkspaceIds();
  const merged = useMemo(() => {
    const live = others.filter((host) => remotes.has(host.serverId)).map((host) => ({ serverId: host.serverId, label: host.label, view: remotes.get(host.serverId)!.view }));
    const ids = (pick: (ids: WorkspaceIds) => ReadonlySet<string>) =>
      new Map(live.flatMap((host) => (remoteIds.has(host.serverId) ? [[host.serverId, pick(remoteIds.get(host.serverId)!)] as const] : [])));
    const labels = new Map(live.map((host) => [host.serverId, host.label]));
    const selfLabel = hosts.find((host) => host.serverId === selfId)?.label ?? "This host";
    return {
      view: mergeViews(local.view, live),
      hostCount: live.length + (local.view ? 1 : 0),
      labelOf: (id: string) => {
        const { serverId } = untag(id);
        return serverId ? (labels.get(serverId) ?? serverId) : selfLabel;
      },
      snoozed: mergeIds(snoozed, ids((each) => each.snoozed)),
      shown: mergeIds(shown, ids((each) => each.shown)),
      working: mergeIds(working, ids((each) => each.working)),
    };
    // `at` changes whenever another host's inbox or workspaces do.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, others, local.view, snoozed, shown, working, hosts, selfId]);

  const category = useCategoryFilter();
  const view = useMemo(() => category.narrow(merged.view), [category, merged.view]);

  const { refresh: refreshLocal, pollNow: pollLocal } = local;
  const refresh = async () => {
    await Promise.all([refreshLocal(), refreshRemotes()]);
  };
  const pollAll = async () => {
    await Promise.all([pollLocal(), ...others.map((host) => fetchRemote(host.serverId, host.label, true))]);
  };
  return { ...merged, view, everyRun: merged.view, category, error: local.error, polling: local.polling, refresh, pollNow: pollAll };
}
