import type { PaseoApi } from "@getpaseo/client";
import type { Checks } from "../shared/inbox";
import { parsePrRef } from "../shared/inbox";
import { deployEntries, deployState, type DeployEntry, type Deployment } from "../shared/upstream";
import type { HostChangeRequestRead, HostSubscription } from "./host-sdk";

type Subscribe = NonNullable<NonNullable<PaseoApi["changeRequests"]>["subscribe"]>;
type Read = Extract<HostChangeRequestRead, { ok: true }>;

/** A review screen's PR nobody looked at for this long is unfollowed. */
export const VISIBLE_UNUSED_MS = 10 * 60_000;
/** How long an earlier-commits read holding a described deployment still deploying is reused. */
export const EARLIER_PENDING_MS = 30_000;

interface Entry {
  subscription: Promise<HostSubscription | null>;
  usedAt: number;
  read: Read | null;
  priority: "visible" | "background";
  withDeployments: boolean;
}

/** What the host's PR service last said about a PR. */
export interface LivePr {
  checks: Checks;
  isDraft: boolean;
  headSha: string;
  state: Read["state"];
}

/**
 * Live state of the PRs the Inbox shows, from the host's PR service (`paseo.changeRequests.subscribe`,
 * fullstackhouse/paseo#285): the host reads each PR once for every subscriber in the daemon, at the pace it needs, and
 * pushes changes. Open runs' PRs are followed in the background for their checks; the review screen follows its PR as
 * visible with deployments. Search, files, threads and the timeline stay `gh` calls of the plugin's own.
 */
export class PrFollows {
  private readonly entries = new Map<string, Entry>();
  /** Per PR, each deployment's description by `deploymentKey`, for hosts whose PR service doesn't send them. */
  private readonly descriptions = new Map<string, Map<string, string | null>>();
  /** Per PR, its earlier commits' deployments, read once per head (`earlierOf`). */
  private readonly earlierRead = new Map<string, { head: string; at: number; deployments: Deployment[] }>();

  constructor(
    private readonly paseo: () => PaseoApi | null,
    private readonly now: () => number = Date.now,
    /** Reads the PR's head deployments from GitHub, descriptions included (`fetchHeadDeployments`). */
    private readonly describe?: (url: string) => Promise<Deployment[]>,
    /** Reads the deployments of the PR's earlier commits from GitHub (`fetchEarlierDeployments`). */
    private readonly earlier?: (url: string) => Promise<Deployment[]>,
  ) {}

  /** True on hosts that follow PRs for plugins. */
  get available(): boolean {
    return Boolean(this.subscriber());
  }

  /** Each URL's live state, following any not followed yet; null for a PR the host hasn't read. */
  async live(urls: readonly string[]): Promise<Map<string, LivePr | null>> {
    await Promise.all(urls.map((url) => this.follow(url, "background", false)));
    return new Map(urls.map((url) => [url, liveOf(this.entries.get(url)?.read ?? null)]));
  }

  /** The PR's preview deployments as header entries, following it as visible; null on hosts without the service. */
  async deployments(url: string): Promise<DeployEntry[] | null> {
    if (!(await this.follow(url, "visible", true))) return null;
    const read = this.entries.get(url)?.read;
    const deployments: Deployment[] = (read?.deployments ?? []).map((deployment) => ({
      environment: deployment.environment ?? "deployment",
      description: deployment.description ?? null,
      createdAt: deployment.createdAt,
      state: deployment.state,
      logUrl: deployment.logUrl ?? null,
      url: deployment.url ?? null,
    }));
    // COMPAT(deploymentDescriptions): the host's PR service sends no description (fullstackhouse/paseo `fsh`, 2026-12);
    // read them from GitHub once per new deployment, and use the host's own once it sends them.
    if (deployments.length && !(read?.deployments ?? []).some((deployment) => "description" in deployment)) {
      const known = await this.describedBy(url, deployments);
      for (const deployment of deployments) deployment.description = known.get(deploymentKey(deployment)) ?? null;
    }
    // A closed or merged PR's links are being retired: none from earlier commits (`took` drops what was read before).
    const earlier = read?.state === "open" ? await this.earlierOf(url, read.headSha) : [];
    return deployEntries([...deployments, ...earlier], parsePrRef(url)?.repo);
  }

  /**
   * The PR's earlier commits' deployments, from GitHub once per head; none when that fails. While a described one is
   * still deploying (its commit's job outlived the push), read again after `EARLIER_PENDING_MS`, so it shows once ready.
   */
  private async earlierOf(url: string, head: string): Promise<Deployment[]> {
    const cached = this.earlierRead.get(url);
    if (!this.earlier) return [];
    const pending = cached?.deployments.some((deployment) => deployment.description?.trim() && deployState(deployment.state) === "deploying");
    if (cached?.head === head && !(pending && this.now() - cached.at >= EARLIER_PENDING_MS)) return cached.deployments;
    try {
      const deployments = await this.earlier(url);
      this.earlierRead.set(url, { head, at: this.now(), deployments });
      return deployments;
    } catch (error) {
      console.error(`[inbox] earlier deployments of ${url}: ${error instanceof Error ? error.message : String(error)}`);
      return [];
    }
  }

  /** The PR's deployment descriptions, read again from GitHub only when a deployment it hasn't seen shows up. */
  private async describedBy(url: string, deployments: readonly Deployment[]): Promise<Map<string, string | null>> {
    const cached = this.descriptions.get(url);
    if (!this.describe || (cached && deployments.every((deployment) => cached.has(deploymentKey(deployment))))) return cached ?? new Map();
    try {
      const known = new Map((await this.describe(url)).map((deployment) => [deploymentKey(deployment), deployment.description] as const));
      // GitHub returns the newest 20: one it didn't return stays undescribed rather than asked for on every read.
      for (const deployment of deployments) if (!known.has(deploymentKey(deployment))) known.set(deploymentKey(deployment), null);
      this.descriptions.set(url, known);
      return known;
    } catch (error) {
      console.error(`[inbox] deployment descriptions of ${url}: ${error instanceof Error ? error.message : String(error)}`);
      return cached ?? new Map();
    }
  }

  /** The PR's head and title, following it as visible; null on hosts without the service or before its first read. */
  async head(url: string): Promise<{ headSha: string; title: string } | null> {
    if (!(await this.follow(url, "visible", false))) return null;
    const read = this.entries.get(url)?.read;
    return read ? { headSha: read.headSha, title: read.title } : null;
  }

  /** Stops following PRs outside `urls`, except a review screen's PR looked at in the last `VISIBLE_UNUSED_MS`. */
  async retain(urls: Iterable<string>): Promise<void> {
    const keep = new Set(urls);
    const done: Promise<unknown>[] = [];
    for (const [url, entry] of this.entries) {
      if (keep.has(url) || (entry.priority === "visible" && this.now() - entry.usedAt < VISIBLE_UNUSED_MS)) continue;
      this.entries.delete(url);
      this.descriptions.delete(url);
      this.earlierRead.delete(url);
      done.push(entry.subscription.then((subscription) => subscription?.unsubscribe()).catch(() => undefined));
    }
    await Promise.all(done);
  }

  async close(): Promise<void> {
    const entries = [...this.entries.values()];
    this.entries.clear();
    this.descriptions.clear();
    this.earlierRead.clear();
    await Promise.all(entries.map((entry) => entry.subscription.then((subscription) => subscription?.unsubscribe()).catch(() => undefined)));
  }

  /** Follows `url`, upgrading an existing subscription that lacks the priority or deployments asked for. */
  private async follow(url: string, priority: Entry["priority"], withDeployments: boolean): Promise<boolean> {
    const subscribe = this.subscriber();
    if (!subscribe) return false;
    const existing = this.entries.get(url);
    if (existing && (existing.priority === "visible" || priority === "background") && (existing.withDeployments || !withDeployments)) {
      if (priority === "visible") existing.usedAt = this.now();
      await existing.subscription;
      return true;
    }
    const entry: Entry = { subscription: Promise.resolve(null), usedAt: this.now(), read: existing?.read ?? null, priority, withDeployments };
    entry.subscription = subscribe(
      { urls: [url], priority, ...(withDeployments ? { include: ["deployments" as const] } : {}) },
      (update) => {
        const read = update.results.find((result) => result.url === url);
        if (read?.ok) this.took(url, entry, read);
      },
    ).then(
      (subscription) => {
        const read = subscription.initial.results[0];
        if (read?.ok) this.took(url, entry, read);
        return subscription;
      },
      (error: unknown) => {
        if (this.entries.get(url) === entry) this.entries.delete(url);
        console.error(`[inbox] following ${url}: ${error instanceof Error ? error.message : String(error)}`);
        return null;
      },
    );
    this.entries.set(url, entry);
    const followed = Boolean(await entry.subscription);
    // The new subscription replaces the old one once it's in place.
    if (existing) await existing.subscription.then((subscription) => subscription?.unsubscribe()).catch(() => undefined);
    return followed;
  }

  /** Keeps what the host read; once it reads the PR closed or merged, forgets its earlier links so a reopen reads again. */
  private took(url: string, entry: Entry, read: Read): void {
    entry.read = read;
    if (read.state !== "open") this.earlierRead.delete(url);
  }

  private subscriber(): Subscribe | null {
    const changeRequests = this.paseo()?.changeRequests;
    // COMPAT(changeRequestSubscriptions): hosts before fullstackhouse/paseo#285 have no subscribe.
    return changeRequests?.subscribe ? changeRequests.subscribe.bind(changeRequests) : null;
  }
}

const deploymentKey = (deployment: Pick<Deployment, "environment" | "createdAt">) => `${deployment.environment}@${deployment.createdAt}`;

function liveOf(read: Read | null): LivePr | null {
  return read ? { checks: read.checksState, isDraft: read.isDraft, headSha: read.headSha, state: read.state } : null;
}
