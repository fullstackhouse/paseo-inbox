import { replaceEqualDeep } from "@tanstack/react-query";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { AnswerOrder, SharedTimer } from "../shared/hosts";
import { listInbox, pollNow, type InboxView } from "../shared/inbox";
import { useHostScope, useRpc } from "./rpc";

// One view per host shared by every useInbox caller, so an action on one screen updates the sidebar count at once.
// The rendering host's is under "" (`snapshot`, `publish`); a `HostScopeProvider` host's under its server id.
const views = new Map<string, InboxView>();
const listeners = new Set<() => void>();
/** Keeps what didn't change as the same objects, so a poll with no news re-renders nothing and one with news only its rows. */
export const publish = (view: InboxView, host = "") => {
  const before = views.get(host);
  const next = before ? replaceEqualDeep(before, view) : view;
  if (next === before) return;
  views.set(host, next);
  for (const listener of listeners) listener();
};
export const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const snapshot = (host = "") => views.get(host) ?? null;

const order = new AnswerOrder();
/** The sidebar, the pills and every mounted screen poll on their own timers; one that just polled covers the others. */
export const listTimer = new SharedTimer();
/** Lists `host`'s inbox with `load` and publishes it, unless a list asked for later already came back (a poll always publishes). */
export async function loadAndPublish(load: () => Promise<InboxView>, host = "", poll = false): Promise<void> {
  listTimer.ran(host);
  const view = await order.load(host, load, poll);
  if (view) publish(view, host);
}

/** The daemon's inbox view (the scope's host's, else the rendering host's), refreshed every `everyMs` and whenever any other caller refreshes it. */
export function useInbox(everyMs = 15_000) {
  const host = useHostScope() ?? "";
  const list = useRpc(listInbox);
  const poll = useRpc(pollNow);
  const view = useSyncExternalStore(subscribe, () => snapshot(host));
  const [error, setError] = useState<string | null>(null);
  const [polling, setPolling] = useState(false);

  const refresh = useCallback(async () => {
    try {
      await loadAndPublish(() => list({}), host);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }, [list, host]);

  const pollNowAndRefresh = useCallback(async () => {
    setPolling(true);
    try {
      await loadAndPublish(() => poll({}), host, true);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setPolling(false);
    }
  }, [poll, host]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => listTimer.due(host, everyMs) && void refresh(), everyMs);
    return () => clearInterval(timer);
  }, [refresh, host, everyMs]);

  return { view, error, polling, refresh, pollNow: pollNowAndRefresh };
}
