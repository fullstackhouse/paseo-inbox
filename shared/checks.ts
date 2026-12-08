/** A check run as far as superseding goes: its workflow (null for status contexts and app checks), job name and run. */
export interface CheckIdentity {
  workflow: string | null;
  /**
   * The event that started the run (`push`, `pull_request`…). Runs of one workflow that different events started are
   * separate checks, as on GitHub's PR page. Null when the reader can't tell: then only a cancelled job is dropped,
   * since a newer run of another event never cancels it but can sit beside its real failure.
   */
  event: string | null;
  name: string;
  /** The workflow run's id; a later run of the same workflow has a larger one. Null when unknown. */
  run: number | null;
  cancelled: boolean;
}

/**
 * Drops jobs a newer run of the same workflow replaced, as GitHub's PR page does. A commit's rollup keeps every run:
 * a workflow with `cancel-in-progress` that two PR events start leaves the first run's job `CANCELLED` beside the
 * second's result, and counting it would say "1 failing" on a PR whose checks all passed.
 */
export function latestRuns<T>(checks: readonly T[], identify: (check: T) => CheckIdentity): T[] {
  const keyOf = ({ workflow, event, name }: CheckIdentity) => JSON.stringify([workflow, event, name]);
  const newest = new Map<string, number>();
  for (const check of checks) {
    const identity = identify(check);
    if (identity.workflow === null || identity.run === null) continue;
    const key = keyOf(identity);
    newest.set(key, Math.max(newest.get(key) ?? identity.run, identity.run));
  }
  return checks.filter((check) => {
    const identity = identify(check);
    if (identity.workflow === null || identity.run === null) return true;
    if (identity.event === null && !identity.cancelled) return true;
    return newest.get(keyOf(identity)) === identity.run;
  });
}

/** The workflow run id in a job's Actions URL (`…/actions/runs/<id>/job/<id>`), or null. */
export function runIdOf(url: string | null | undefined): number | null {
  const match = url?.match(/\/actions\/runs\/(\d+)/);
  return match ? Number(match[1]) : null;
}
