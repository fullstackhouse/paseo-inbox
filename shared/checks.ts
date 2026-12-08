/** A check run as far as superseding goes: its workflow (null for status contexts and app checks), job name and run. */
export interface CheckIdentity {
  workflow: string | null;
  name: string;
  /** The workflow run's id; a later run of the same workflow has a larger one. Null when unknown. */
  run: number | null;
}

/**
 * Drops jobs a newer run of the same workflow replaced, as GitHub's PR page does. A commit's rollup keeps every run:
 * a workflow with `cancel-in-progress` that two PR events start leaves the first run's job `CANCELLED` beside the
 * second's result, and counting it would say "1 failing" on a PR whose checks all passed.
 */
export function latestRuns<T>(checks: readonly T[], identify: (check: T) => CheckIdentity): T[] {
  const newest = new Map<string, number>();
  for (const check of checks) {
    const { workflow, name, run } = identify(check);
    if (workflow === null || run === null) continue;
    const key = JSON.stringify([workflow, name]);
    newest.set(key, Math.max(newest.get(key) ?? run, run));
  }
  return checks.filter((check) => {
    const { workflow, name, run } = identify(check);
    if (workflow === null || run === null) return true;
    return newest.get(JSON.stringify([workflow, name])) === run;
  });
}

/** The workflow run id in a job's Actions URL (`…/actions/runs/<id>/job/<id>`), or null. */
export function runIdOf(url: string | null | undefined): number | null {
  const match = url?.match(/\/actions\/runs\/(\d+)/);
  return match ? Number(match[1]) : null;
}
