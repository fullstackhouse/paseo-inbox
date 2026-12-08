import type { Chat, InboxView, Run } from "./inbox";

/**
 * The Inbox screen lists every host's runs in one view. A run, item, agent or workspace id from another host carries
 * that host's id in front (`tag`), so ids from two hosts never collide and every call made with one can find its
 * host again (`untag`). Ids from the host that renders the screen stay as they are.
 */
const SEP = "\u001f";

export const tag = (serverId: string, id: string) => `${serverId}${SEP}${id}`;

/** The host a tagged id belongs to (null: the rendering host) and the id that host knows. */
export function untag(id: string): { serverId: string | null; id: string } {
  const at = id.indexOf(SEP);
  return at === -1 ? { serverId: null, id } : { serverId: id.slice(0, at), id: id.slice(at + 1) };
}

/** RPC input with its tagged `runId`/`itemKey` turned back into the ids their host knows, and that host. */
export function untagInput<Input>(input: Input): { serverId: string | null; input: Input } {
  if (!input || typeof input !== "object") return { serverId: null, input };
  let serverId: string | null = null;
  const out: Record<string, unknown> = { ...(input as Record<string, unknown>) };
  for (const key of ["runId", "itemKey"] as const) {
    const value = out[key];
    if (typeof value !== "string") continue;
    const parsed = untag(value);
    if (parsed.serverId) {
      serverId = parsed.serverId;
      out[key] = parsed.id;
    }
  }
  return { serverId, input: out as Input };
}

/**
 * Where an RPC goes and with what input: the scope's host (a review from another host in the split view, whose
 * ids are already that host's), else the host a tagged `runId`/`itemKey` names, else the rendering host (null).
 */
export function rpcTarget<Input>(scope: string | null, raw: Input): { serverId: string | null; input: Input } {
  const { serverId, input } = untagInput(raw);
  return { serverId: scope ?? serverId, input };
}

const tagChat = (serverId: string, chat: Chat): Chat => ({ agentId: tag(serverId, chat.agentId), workspaceId: tag(serverId, chat.workspaceId) });

function tagRun(serverId: string, run: Run): Run {
  const t = (id: string) => tag(serverId, id);
  return {
    ...run,
    id: t(run.id),
    itemKey: t(run.itemKey),
    ...(run.agentId ? { agentId: t(run.agentId) } : {}),
    ...(run.workspaceId ? { workspaceId: t(run.workspaceId) } : {}),
    ...(run.earlierChats ? { earlierChats: run.earlierChats.map((chat) => tagChat(serverId, chat)) } : {}),
  };
}

const tagKeys = <Value>(serverId: string, record: Record<string, Value> | undefined) =>
  Object.fromEntries(Object.entries(record ?? {}).map(([key, value]) => [tag(serverId, key), value]));

export type HostView = { serverId: string; label: string; view: InboxView };

/**
 * One view of the rendering host's inbox (`local`, ids as they are) and other hosts' (`remotes`, ids tagged).
 * Settings-like fields (`me`, `reviewLocation`, `lastPollAt`) are the rendering host's when it has an inbox.
 * Another host's errors name that host.
 */
export function mergeViews(local: InboxView | null, remotes: readonly HostView[]): InboxView | null {
  if (!remotes.length) return local;
  const base = local ?? remotes[0]!.view;
  return {
    items: { ...local?.items, ...Object.assign({}, ...remotes.map((remote) => tagKeys(remote.serverId, remote.view.items))) },
    runs: [...(local?.runs ?? []), ...remotes.flatMap((remote) => remote.view.runs.map((run) => tagRun(remote.serverId, run)))],
    lastPollAt: base.lastPollAt,
    errors: [...(local?.errors ?? []), ...remotes.flatMap((remote) => remote.view.errors.map((error) => `${remote.label}: ${error}`))],
    reviewRules: [...new Set([...(local?.reviewRules ?? []), ...remotes.flatMap((remote) => remote.view.reviewRules ?? [])])],
    drafts: [...(local?.drafts ?? []), ...remotes.flatMap((remote) => (remote.view.drafts ?? []).map((id) => tag(remote.serverId, id)))],
    postable: { ...local?.postable, ...Object.assign({}, ...remotes.map((remote) => tagKeys(remote.serverId, remote.view.postable))) },
    ...(base.me ? { me: base.me } : {}),
    ...(base.reviewLocation ? { reviewLocation: base.reviewLocation } : {}),
  };
}

/** Workspace ids from every host, another host's tagged, so they match tagged runs' `workspaceId`. */
export function mergeIds(local: ReadonlySet<string>, remotes: ReadonlyMap<string, ReadonlySet<string>>): ReadonlySet<string> {
  if (!remotes.size) return local;
  const out = new Set(local);
  for (const [serverId, ids] of remotes) for (const id of ids) out.add(tag(serverId, id));
  return out;
}

/**
 * Keeps answers to repeated requests in the order they were asked, per key (a host). Several screens list the
 * inbox on their own timers, so an answer can arrive after one asked for later: publishing it would bring back a
 * run settled in between, such as a review just posted from a card. `ask` before the request; the function it
 * returns says, once the answer is in, whether to use it (false: a later-asked answer was already used).
 */
export class AnswerOrder {
  private readonly asked = new Map<string, number>();
  private readonly used = new Map<string, number>();

  ask(key: string): () => boolean {
    const ticket = (this.asked.get(key) ?? 0) + 1;
    this.asked.set(key, ticket);
    return () => {
      if ((this.used.get(key) ?? 0) > ticket) return false;
      this.used.set(key, ticket);
      return true;
    };
  }

  /**
   * Runs `load` for `key` and returns its answer, or `undefined` when a later-asked answer was already used. A poll
   * (Poll now) answers with state newer than any list asked while it ran, so with `poll` its ticket is taken when the
   * answer arrives: it is always used, and lists still in flight are dropped.
   */
  async load<T>(key: string, load: () => Promise<T>, poll = false): Promise<T | undefined> {
    const asked = poll ? undefined : this.ask(key);
    const answer = await load();
    return (asked ?? this.ask(key))() ? answer : undefined;
  }
}
