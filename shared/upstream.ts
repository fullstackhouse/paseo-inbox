import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { repoPage } from "./linkedPage";

export const MergeStateSchema = z.enum(["clean", "conflicts", "behind", "blocked", "unstable", "draft", "unknown"]);
export type MergeState = z.infer<typeof MergeStateSchema>;

const MERGE_STATES = ["clean", "behind", "blocked", "unstable", "draft"] as const;

/** GitHub's `mergeStateStatus`, lower-cased; `conflicts` also when `mergeable` is CONFLICTING. */
export function mergeStateOf(status: string | null | undefined, mergeable?: string | null): MergeState {
  const merge = status?.toLowerCase();
  if (mergeable === "CONFLICTING" || merge === "dirty") return "conflicts";
  return (MERGE_STATES as readonly string[]).includes(merge ?? "") ? (merge as (typeof MERGE_STATES)[number]) : "unknown";
}

const CommentSchema = z.object({
  id: z.string(),
  author: z.string(),
  body: z.string(),
  url: z.string(),
  at: z.string(),
});

export const PrUpstreamSchema = z.object({
  fetchedAt: z.string(),
  headSha: z.string(),
  state: z.enum(["open", "draft", "merged", "closed"]),
  checks: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      status: z.enum(["failure", "pending", "success", "skipped"]),
      url: z.string().nullable(),
      workflow: z.string().nullable(),
    }),
  ),
  /** `commit` is the head the review was written at, for "before last push". */
  reviews: z.array(CommentSchema.extend({ state: z.string(), commit: z.string().optional() })),
  comments: z.array(CommentSchema),
  /** The header's facts (status row, people column). Optional: older plugin builds didn't send them. */
  facts: z
    .object({
      baseRef: z.string(),
      reviewDecision: z.enum(["approved", "changes_requested", "review_required"]).nullable(),
      mergeState: MergeStateSchema,
      requested: z.array(z.object({ kind: z.enum(["user", "team"]), name: z.string() })),
      assignees: z.array(z.string()),
      labels: z.array(z.object({ name: z.string(), color: z.string() })),
      /** The tracker task (from its integration's PR comment) first, then the issues the PR closes. */
      linked: z.array(z.object({ label: z.string(), url: z.string(), kind: z.enum(["task", "issue"]) })),
    })
    .optional(),
  threads: z.array(
    z.object({
      id: z.string(),
      path: z.string(),
      line: z.number().nullable(),
      resolved: z.boolean(),
      outdated: z.boolean(),
      /** Where the first comment was written: its commit, and the line (range) there. */
      commit: z.string().optional(),
      originalLine: z.number().nullable().optional(),
      originalStartLine: z.number().nullable().optional(),
      /** The first line of a multi-line comment at the head (`line` is the last). */
      startLine: z.number().nullable().optional(),
      side: z.enum(["LEFT", "RIGHT"]).optional(),
      comments: z.array(CommentSchema.extend({ reviewId: z.string().nullable() })),
    }),
  ),
});

export type PrUpstream = z.infer<typeof PrUpstreamSchema>;

export const getPrUpstream = defineRpc({
  name: "inbox.pr_upstream",
  input: z.object({ itemKey: z.string() }),
  output: PrUpstreamSchema,
});
/** The same, for a PR read by link (URL or owner/repo#n) that isn't in the inbox. */
export const previewPrUpstream = defineRpc({
  name: "inbox.pr_upstream_preview",
  input: z.object({ ref: z.string().min(1) }),
  output: PrUpstreamSchema,
});

/** One GitHub deployment of the PR; `url` is the first environment URL among its statuses. */
export type Deployment = {
  environment: string;
  /** The deployment's own description: the repo's name for the link. */
  description: string | null;
  createdAt: string;
  state: string | null;
  logUrl: string | null;
  url: string | null;
  /**
   * Set on a deployment of an earlier commit of the PR: how many commits before the head that commit is, null when
   * it's no longer in the PR (force-pushed away) or beyond the commits read. Unset for the head commit's.
   */
  commitsAgo?: number | null;
};

export const DeployEntrySchema = z.object({
  state: z.enum(["ready", "deploying", "failed", "inactive"]),
  label: z.string(),
  link: z.string().nullable(),
  /** The label is the deployment's description, not its host. Older plugin builds didn't send it. */
  described: z.boolean().default(false),
  /** The link is a markdown page or folder in the PR's own repo on GitHub, which opens inside the review. */
  inline: z.boolean().default(false),
  /** A described link the head lacks, from an earlier commit of the PR (SPEC-060 decision 4); `commitsAgo` as on `Deployment`. */
  earlier: z.object({ commitsAgo: z.number().int().positive().nullable() }).optional(),
});
export type DeployEntry = z.infer<typeof DeployEntrySchema>;

export const deployState = (state: string | null): DeployEntry["state"] | null =>
  state === "SUCCESS"
    ? "ready"
    : state && ["IN_PROGRESS", "QUEUED", "PENDING", "WAITING"].includes(state)
      ? "deploying"
      : state === "FAILURE" || state === "ERROR"
        ? "failed"
        : state === "INACTIVE" || state === null
          ? "inactive"
          : null;

const hostOf = (url: string) => /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i.exec(url)?.[1] ?? url;
const descriptionOf = (deployment: Deployment) => deployment.description?.trim() || null;

/**
 * The header's links: a deployment with a description is labelled by it (one entry per environment, its newest
 * deployment winning), one without by its URL's host (one entry per URL). Inactive ones show only when nothing else
 * does. Undescribed deployments without a URL (teardowns, a CD job that doesn't report one) show as a single
 * "deploying" entry while any of them runs; a described one shows while it deploys or once it failed, opening its log. `repo` (the PR's
 * `owner/name`) marks links to its own markdown pages `inline`. Undescribed entries come first, then the rest by label.
 *
 * Deployments of earlier commits (`commitsAgo` set) only fill in described links the head lacks: per label the newest
 * ready one with a URL, marked `earlier`. A head deployment with the same label wins; undescribed ones (previews
 * redeploy every push), and earlier ones not ready (a closed PR's retired links are inactive), never fall back.
 */
export function deployEntries(deployments: Deployment[], repo?: string): DeployEntry[] {
  const newest = [...deployments].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const head = newest.filter((deployment) => deployment.commitsAgo === undefined);
  const byKey = new Map<string, Deployment>();
  for (const deployment of head) {
    // A described deployment without a URL only counts while it deploys or once it failed (its log is the link):
    // one GitHub just created, with no status yet, must not hide the environment's ready link.
    const state = deployState(deployment.state);
    const key = descriptionOf(deployment)
      ? deployment.url || state === "deploying" || state === "failed"
        ? `environment:${deployment.environment}`
        : null
      : deployment.url
        ? `url:${deployment.url}`
        : null;
    if (key && !byKey.has(key)) byKey.set(key, deployment);
  }
  const inlineIn = (url: string) => Boolean(repo && repoPage(url, repo));
  const entries: DeployEntry[] = [];
  for (const deployment of byKey.values()) {
    const state = deployState(deployment.state);
    if (!state) continue;
    const description = descriptionOf(deployment);
    const url = deployment.url;
    if (!url && state !== "deploying" && state !== "failed") continue;
    const settled = state === "ready" || state === "inactive";
    const link = url && settled ? url : (deployment.logUrl ?? url);
    entries.push({ state, label: description ?? hostOf(url!), link, described: Boolean(description), inline: Boolean(settled && url && inlineIn(url)) });
  }
  const labels = new Set(entries.filter((entry) => entry.described).map((entry) => entry.label));
  for (const deployment of newest) {
    const description = descriptionOf(deployment);
    if (deployment.commitsAgo === undefined || !description || !deployment.url || deployState(deployment.state) !== "ready" || labels.has(description)) continue;
    labels.add(description);
    entries.push({ state: "ready", label: description, link: deployment.url, described: true, inline: inlineIn(deployment.url), earlier: { commitsAgo: deployment.commitsAgo } });
  }
  const running = head.find((deployment) => !deployment.url && !descriptionOf(deployment) && deployState(deployment.state) === "deploying");
  if (running) entries.push({ state: "deploying", label: running.environment, link: running.logUrl, described: false, inline: false });
  const live = entries.filter((entry) => entry.state !== "inactive");
  return (live.length ? live : entries).sort((a, b) => Number(a.described) - Number(b.described) || a.label.localeCompare(b.label));
}

/** Where an `earlier` link comes from: `2 commits ago`, `1 commit ago`, or `earlier commit` when the count is unknown. */
export const earlierText = ({ commitsAgo }: NonNullable<DeployEntry["earlier"]>): string =>
  commitsAgo === null ? "earlier commit" : `${commitsAgo} commit${commitsAgo === 1 ? "" : "s"} ago`;

/**
 * How far back each of the PR's commits is from its head, from its commit list (oldest first, as GitHub lists it):
 * the head 0, its parent 1. A commit not in the list (force-pushed away) gets null.
 */
export function commitsAgo(commits: readonly string[], headSha: string): (oid: string) => number | null {
  const end = commits.lastIndexOf(headSha);
  const at = new Map(commits.map((oid, index) => [oid, index] as const));
  return (oid) => {
    const index = at.get(oid);
    return end < 0 || index === undefined || index > end ? null : end - index;
  };
}

/** A header chip: one link, or the links whose labels share the part before " · " (`Docs · API`, `Docs · Guide`). */
export type DeployChip = { kind: "link"; entry: DeployEntry } | { kind: "group"; label: string; entries: DeployEntry[] };

const SEPARATOR = " · ";
/** The group a described link folds into, by the part of its label before " · "; null for one that doesn't fold. */
export const groupLabel = (entry: DeployEntry): string | null => (entry.described && entry.label.includes(SEPARATOR) ? entry.label.slice(0, entry.label.indexOf(SEPARATOR)) : null);
/** A grouped link's name in its group's menu: the part of the label after " · ". */
export const memberLabel = (entry: DeployEntry): string => (groupLabel(entry) === null ? entry.label : entry.label.slice(entry.label.indexOf(SEPARATOR) + SEPARATOR.length));

/**
 * `deployEntries` as chips: links without a description (the preview) first, then single links by label, then groups
 * by label, each group's links by name. A group of one stays a plain chip with its full label.
 */
export function deployChips(entries: readonly DeployEntry[]): DeployChip[] {
  const groups = new Map<string, DeployEntry[]>();
  for (const entry of entries) {
    const group = groupLabel(entry);
    if (group !== null) groups.set(group, [...(groups.get(group) ?? []), entry]);
  }
  const byLabel = (a: DeployEntry, b: DeployEntry) => a.label.localeCompare(b.label);
  const undescribed = entries.filter((entry) => !entry.described);
  const singles = entries.filter((entry) => entry.described && (groups.get(groupLabel(entry) ?? "")?.length ?? 1) === 1).sort(byLabel);
  const folded = [...groups].filter(([, members]) => members.length > 1).sort(([a], [b]) => a.localeCompare(b));
  return [
    ...[...undescribed, ...singles].map((entry) => ({ kind: "link" as const, entry })),
    ...folded.map(([label, members]) => ({ kind: "group" as const, label, entries: [...members].sort((a, b) => memberLabel(a).localeCompare(memberLabel(b))) })),
  ];
}

export const getPrDeployments = defineRpc({
  name: "inbox.pr_deployments",
  input: z.object({ itemKey: z.string() }),
  output: z.array(DeployEntrySchema),
});
/** The same, for a PR read by link. */
export const previewPrDeployments = defineRpc({
  name: "inbox.pr_deployments_preview",
  input: z.object({ ref: z.string().min(1) }),
  output: z.array(DeployEntrySchema),
});

/** Poll interval for the header's deployments: 30s while one is deploying, otherwise none. */
export const deployRefetch = (entries: DeployEntry[] | undefined): number | false =>
  entries?.some((entry) => entry.state === "deploying") ? 30_000 : false;
