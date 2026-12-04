/** A workspace as the daemon sends it. Older hosts omit the optional fields. */
export interface ObservedWorkspace {
  readonly id: string;
  readonly snoozedAt?: string | null;
  readonly background?: boolean;
  readonly archivingAt?: string | null;
  /** The workspace's state bucket: `running` while an agent there works. */
  readonly status?: string;
}

/** One change from the workspace subscription. */
export type WorkspaceChange =
  | { readonly kind: "upsert"; readonly workspace: ObservedWorkspace }
  | { readonly kind: "remove"; readonly id: string };

/** The daemon clears `snoozedAt` when a snooze ends, so a set `snoozedAt` means snoozed now. */
export function isSnoozed(workspace: ObservedWorkspace): boolean {
  return workspace.snoozedAt != null;
}

/** In the sidebar: not in the background and not being archived. Archived workspaces aren't sent at all. */
export function isShown(workspace: ObservedWorkspace): boolean {
  return !workspace.background && workspace.archivingAt == null;
}

/** An agent there is working: on an inbox run's workspace, the reviewer is revising its draft. */
export function isWorking(workspace: ObservedWorkspace): boolean {
  return workspace.status === "running";
}

/** Ids of the workspaces `matches` keeps. */
export function idsWhere(workspaces: readonly ObservedWorkspace[], matches: (workspace: ObservedWorkspace) => boolean): ReadonlySet<string> {
  return new Set(workspaces.filter(matches).map((workspace) => workspace.id));
}

/** Returns `ids` itself when the change leaves the set as it was. */
export function applyWorkspaceChange(ids: ReadonlySet<string>, change: WorkspaceChange, matches: (workspace: ObservedWorkspace) => boolean): ReadonlySet<string> {
  const id = change.kind === "upsert" ? change.workspace.id : change.id;
  const matched = change.kind === "upsert" && matches(change.workspace);
  if (matched === ids.has(id)) return ids;
  const next = new Set(ids);
  if (matched) next.add(id);
  else next.delete(id);
  return next;
}
