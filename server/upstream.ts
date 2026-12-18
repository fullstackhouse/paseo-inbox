import { z } from "zod";
import { latestRuns } from "../shared/checks";
import { trackerTasks } from "../shared/prFacts";
import { commitsAgo, deployEntries, mergeStateOf, type DeployEntry, type Deployment, type PrUpstream } from "../shared/upstream";
import { gh, type Gh } from "./github";

const Actor = z.object({ login: z.string() }).nullable();
const PageInfo = z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() });
const connection = <T extends z.ZodType>(node: T) =>
  z.object({ nodes: z.array(node), pageInfo: PageInfo });
const RestComment = z.object({
  id: z.number(),
  user: Actor,
  body: z.string(),
  html_url: z.string(),
  created_at: z.string(),
});
const RestReview = z.object({
  id: z.number(),
  user: Actor,
  body: z.string(),
  html_url: z.string(),
  state: z.string(),
  submitted_at: z.string().nullable(),
  commit_id: z.string().nullish(),
});
const ThreadComment = z.object({
  id: z.string(),
  author: Actor,
  body: z.string(),
  url: z.string(),
  createdAt: z.string(),
  pullRequestReview: z.object({ state: z.string(), databaseId: z.number().nullable() }).nullable(),
  originalCommit: z.object({ oid: z.string() }).nullish(),
});
const Thread = z.object({
  id: z.string(),
  path: z.string(),
  line: z.number().nullable(),
  isResolved: z.boolean(),
  isOutdated: z.boolean(),
  originalLine: z.number().nullish(),
  originalStartLine: z.number().nullish(),
  startLine: z.number().nullish(),
  diffSide: z.enum(["LEFT", "RIGHT"]).nullish(),
  comments: connection(ThreadComment),
});
const Check = z.discriminatedUnion("__typename", [
  z.object({
    __typename: z.literal("CheckRun"),
    id: z.string(),
    name: z.string(),
    status: z.string(),
    conclusion: z.string().nullable(),
    detailsUrl: z.string().nullable(),
    checkSuite: z
      .object({ workflowRun: z.object({ databaseId: z.number().nullish(), event: z.string().nullish(), workflow: z.object({ name: z.string() }) }).nullable() })
      .nullable(),
  }),
  z.object({
    __typename: z.literal("StatusContext"),
    id: z.string(),
    context: z.string(),
    state: z.string(),
    targetUrl: z.string().nullable(),
  }),
]);

const CHECKS_QUERY = `query InboxChecks($owner: String!, $name: String!, $sha: GitObjectID!, $cursor: String) {
  repository(owner: $owner, name: $name) { object(oid: $sha) { ... on Commit {
    statusCheckRollup { contexts(first: 100, after: $cursor) {
      pageInfo { hasNextPage endCursor }
      nodes { __typename
        ... on CheckRun { id name status conclusion detailsUrl checkSuite { workflowRun { databaseId event workflow { name } } } }
        ... on StatusContext { id context state targetUrl }
      }
    } }
  } } }
}`;
const COMMENT_FIELDS =
  "id author { login } body url createdAt pullRequestReview { state databaseId } originalCommit { oid }";
const THREADS_QUERY = `query InboxThreads($owner: String!, $name: String!, $number: Int!, $cursor: String) {
  repository(owner: $owner, name: $name) { pullRequest(number: $number) {
    reviewThreads(first: 100, after: $cursor) {
      pageInfo { hasNextPage endCursor }
      nodes { id path line isResolved isOutdated originalLine originalStartLine startLine diffSide
        comments(first: 100) { pageInfo { hasNextPage endCursor } nodes { ${COMMENT_FIELDS} } }
      }
    }
  } }
}`;
const COMMENTS_QUERY = `query InboxThreadComments($id: ID!, $cursor: String) {
  node(id: $id) { ... on PullRequestReviewThread {
    comments(first: 100, after: $cursor) { pageInfo { hasNextPage endCursor } nodes { ${COMMENT_FIELDS} } }
  } }
}`;

async function graphql(
  run: Gh,
  query: string,
  variables: Record<string, string | number>,
): Promise<unknown> {
  const args = ["api", "graphql", "-f", `query=${query}`];
  for (const [key, value] of Object.entries(variables))
    args.push(typeof value === "number" ? "-F" : "-f", `${key}=${value}`);
  const response: unknown = JSON.parse(await run(args));
  const errors = z
    .object({ errors: z.array(z.object({ message: z.string() })).optional() })
    .parse(response).errors;
  if (errors?.length) throw new Error(errors.map((error) => error.message).join("; "));
  return response;
}

async function allPages<T>(
  read: (cursor?: string) => Promise<{ nodes: T[]; pageInfo: z.infer<typeof PageInfo> }>,
): Promise<T[]> {
  const nodes: T[] = [];
  let cursor: string | undefined;
  const seen = new Set<string>();
  for (;;) {
    const page = await read(cursor);
    nodes.push(...page.nodes);
    if (!page.pageInfo.hasNextPage) return nodes;
    const next = page.pageInfo.endCursor;
    if (!next || seen.has(next)) throw new Error("GitHub returned an invalid pagination cursor");
    seen.add(next);
    cursor = next;
  }
}

function toCheck(check: z.infer<typeof Check>): PrUpstream["checks"][number] {
  if (check.__typename === "StatusContext") {
    return {
      id: check.id,
      name: check.context,
      status:
        check.state === "SUCCESS"
          ? "success"
          : ["FAILURE", "ERROR"].includes(check.state)
            ? "failure"
            : "pending",
      url: check.targetUrl,
      workflow: null,
    };
  }
  const status =
    check.status !== "COMPLETED" || !check.conclusion
      ? "pending"
      : check.conclusion === "SUCCESS"
        ? "success"
        : ["SKIPPED", "NEUTRAL"].includes(check.conclusion)
          ? "skipped"
          : "failure";
  return {
    id: check.id,
    name: check.name,
    status,
    url: check.detailsUrl,
    workflow: check.checkSuite?.workflowRun?.workflow.name ?? null,
  };
}

async function checksFor(repo: string, sha: string, run: Gh): Promise<PrUpstream["checks"]> {
  const [owner, name] = repo.split("/");
  const schema = z.object({
    data: z.object({
      repository: z.object({
        object: z.object({
          statusCheckRollup: z.object({ contexts: connection(Check) }).nullable(),
        }),
      }),
    }),
  });
  const checks = await allPages(async (cursor) => {
    const value = schema.parse(
      await graphql(run, CHECKS_QUERY, { owner, name, sha, ...(cursor ? { cursor } : {}) }),
    );
    return (
      value.data.repository.object.statusCheckRollup?.contexts ?? {
        nodes: [],
        pageInfo: { hasNextPage: false, endCursor: null },
      }
    );
  });
  return latestRuns(checks, (check) =>
    check.__typename === "CheckRun"
      ? {
          workflow: check.checkSuite?.workflowRun?.workflow.name ?? null,
          event: check.checkSuite?.workflowRun?.event ?? null,
          name: check.name,
          run: check.checkSuite?.workflowRun?.databaseId ?? null,
          cancelled: check.conclusion === "CANCELLED",
        }
      : { workflow: null, event: null, name: check.context, run: null, cancelled: false },
  ).map(toCheck);
}

/** Every review thread on the PR with its published comments, and where each was written. */
export async function fetchThreads(repo: string, number: number, run: Gh = gh): Promise<PrUpstream["threads"]> {
  const [owner, name] = repo.split("/");
  const schema = z.object({
    data: z.object({
      repository: z.object({ pullRequest: z.object({ reviewThreads: connection(Thread) }) }),
    }),
  });
  const threads = await allPages(
    async (cursor) =>
      schema.parse(
        await graphql(run, THREADS_QUERY, { owner, name, number, ...(cursor ? { cursor } : {}) }),
      ).data.repository.pullRequest.reviewThreads,
  );
  const result: PrUpstream["threads"] = [];
  // Fetch long discussions sequentially rather than starting one request per thread at once.
  for (const thread of threads) {
    const comments = await allPages(async (cursor) => {
      if (!cursor) return thread.comments;
      return z
        .object({ data: z.object({ node: z.object({ comments: connection(ThreadComment) }) }) })
        .parse(await graphql(run, COMMENTS_QUERY, { id: thread.id, cursor })).data.node.comments;
    });
    const published = comments
      .filter((comment) => comment.pullRequestReview?.state !== "PENDING")
      .map((comment) => ({
        id: comment.id,
        author: comment.author?.login ?? "Deleted user",
        body: comment.body,
        url: comment.url,
        at: comment.createdAt,
        reviewId:
          comment.pullRequestReview?.databaseId == null
            ? null
            : String(comment.pullRequestReview.databaseId),
      }));
    const commit = comments.find((comment) => comment.pullRequestReview?.state !== "PENDING")?.originalCommit?.oid;
    if (published.length)
      result.push({
        id: thread.id,
        path: thread.path,
        line: thread.line,
        resolved: thread.isResolved,
        outdated: thread.isOutdated,
        ...(commit ? { commit } : {}),
        ...(thread.originalLine !== undefined ? { originalLine: thread.originalLine } : {}),
        ...(thread.originalStartLine !== undefined ? { originalStartLine: thread.originalStartLine } : {}),
        ...(thread.startLine !== undefined ? { startLine: thread.startLine } : {}),
        ...(thread.diffSide ? { side: thread.diffSide } : {}),
        comments: published,
      });
  }
  return result;
}

const PR_VIEW_FIELDS =
  "headRefOid,state,isDraft,baseRefName,reviewDecision,mergeStateStatus,mergeable,reviewRequests,assignees,labels,closingIssuesReferences";
const PrView = z.object({
  headRefOid: z.string(),
  state: z.enum(["OPEN", "CLOSED", "MERGED"]),
  isDraft: z.boolean(),
  baseRefName: z.string().default(""),
  reviewDecision: z.string().nullish(),
  mergeStateStatus: z.string().nullish(),
  mergeable: z.string().nullish(),
  reviewRequests: z
    .array(z.object({ __typename: z.string().optional(), login: z.string().nullish(), name: z.string().nullish(), slug: z.string().nullish() }))
    .default([]),
  assignees: z.array(z.object({ login: z.string() })).default([]),
  labels: z.array(z.object({ name: z.string(), color: z.string().default("") })).default([]),
  closingIssuesReferences: z
    .array(z.object({ number: z.number(), url: z.string(), repository: z.object({ name: z.string(), owner: z.object({ login: z.string() }) }).nullish() }))
    .default([]),
});

function factsOf(view: z.infer<typeof PrView>, repo: string, comments: PrUpstream["comments"]): NonNullable<PrUpstream["facts"]> {
  const decision = view.reviewDecision?.toLowerCase();
  return {
    baseRef: view.baseRefName,
    reviewDecision: decision === "approved" || decision === "changes_requested" || decision === "review_required" ? decision : null,
    mergeState: mergeStateOf(view.mergeStateStatus, view.mergeable),
    requested: view.reviewRequests.flatMap((request): NonNullable<PrUpstream["facts"]>["requested"] =>
      request.login
        ? [{ kind: "user" as const, name: request.login }]
        : request.slug || request.name
          ? [{ kind: "team" as const, name: request.slug ?? request.name! }]
          : [],
    ),
    assignees: view.assignees.map((assignee) => assignee.login),
    labels: view.labels.map(({ name, color }) => ({ name, color })),
    linked: [
      ...trackerTasks(comments),
      ...view.closingIssuesReferences.map((issue) => {
        const issueRepo = issue.repository ? `${issue.repository.owner.login}/${issue.repository.name}` : repo;
        return { kind: "issue" as const, url: issue.url, label: issueRepo === repo ? `#${issue.number}` : `${issueRepo}#${issue.number}` };
      }),
    ],
  };
}

/** Current published GitHub data; comments and checks can change without a new commit. */
export async function fetchPrUpstream(
  repo: string,
  number: number,
  run: Gh = gh,
): Promise<PrUpstream> {
  const view = PrView.parse(
    JSON.parse(await run(["pr", "view", String(number), "--repo", repo, "--json", PR_VIEW_FIELDS])),
  );
  const { headRefOid: headSha, state, isDraft } = view;
  const [checks, threads, reviewPages, commentPages] = await Promise.all([
    checksFor(repo, headSha, run),
    fetchThreads(repo, number, run),
    run(["api", "--paginate", "--slurp", `repos/${repo}/pulls/${number}/reviews?per_page=100`]),
    run(["api", "--paginate", "--slurp", `repos/${repo}/issues/${number}/comments?per_page=100`]),
  ]);
  const comments = z
    .array(z.array(RestComment))
    .parse(JSON.parse(commentPages))
    .flat()
    .map((comment) => ({
      id: String(comment.id),
      author: comment.user?.login ?? "Deleted user",
      body: comment.body,
      url: comment.html_url,
      at: comment.created_at,
    }));
  return {
    fetchedAt: new Date().toISOString(),
    headSha,
    facts: factsOf(view, repo, comments),
    state:
      state === "MERGED" ? "merged" : state === "CLOSED" ? "closed" : isDraft ? "draft" : "open",
    checks,
    threads,
    reviews: z
      .array(z.array(RestReview))
      .parse(JSON.parse(reviewPages))
      .flat()
      .flatMap((review) =>
        review.state === "PENDING" || !review.submitted_at
          ? []
          : [
              {
                id: String(review.id),
                author: review.user?.login ?? "Deleted user",
                state: review.state,
                body: review.body,
                url: review.html_url,
                at: review.submitted_at,
                ...(review.commit_id ? { commit: review.commit_id } : {}),
              },
            ],
      ),
    comments,
  };
}

const DEPLOYMENTS_QUERY = `query InboxDeployments($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) { pullRequest(number: $number) {
    commits(last: 1) { nodes { commit { deployments(last: 20) { nodes {
      environment description createdAt latestStatus { state logUrl } statuses(first: 10) { nodes { environmentUrl } }
    } } } } }
  } }
}`;
const DeploymentNode = z.object({
  environment: z.string().nullable(),
  description: z.string().nullish(),
  createdAt: z.string(),
  latestStatus: z.object({ state: z.string(), logUrl: z.string().nullable() }).nullable(),
  statuses: z.object({ nodes: z.array(z.object({ environmentUrl: z.string().nullable() })) }),
});

/** The deployments on the PR's head commit, newest 20; one GraphQL call. */
export async function fetchHeadDeployments(repo: string, number: number, run: Gh = gh): Promise<Deployment[]> {
  const [owner, name] = repo.split("/");
  const value = z
    .object({
      data: z.object({
        repository: z.object({
          pullRequest: z.object({
            commits: z.object({
              nodes: z.array(z.object({ commit: z.object({ deployments: z.object({ nodes: z.array(DeploymentNode) }) }) })),
            }),
          }),
        }),
      }),
    })
    .parse(await graphql(run, DEPLOYMENTS_QUERY, { owner, name, number }));
  const nodes = value.data.repository.pullRequest.commits.nodes[0]?.commit.deployments.nodes ?? [];
  return nodes.map(toDeployment);
}

const toDeployment = (node: z.infer<typeof DeploymentNode>): Deployment => ({
  environment: node.environment ?? "deployment",
  description: node.description ?? null,
  createdAt: node.createdAt,
  state: node.latestStatus?.state ?? null,
  logUrl: node.latestStatus?.logUrl ?? null,
  url: node.statuses.nodes.find((status) => status.environmentUrl)?.environmentUrl ?? null,
});

const EARLIER_QUERY = `query InboxEarlierDeployments($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) { pullRequest(number: $number) {
    state headRefOid
    commits(last: 100) { nodes { commit { oid } } }
    timelineItems(itemTypes: [DEPLOYED_EVENT], last: 100) { nodes { ... on DeployedEvent { deployment {
      commitOid environment description createdAt latestStatus { state logUrl } statuses(first: 10) { nodes { environmentUrl } }
    } } } }
  } }
}`;

/**
 * The deployments of the PR's earlier commits, each with how many commits before the head it is (`commitsAgo`). Read
 * from the PR's `DeployedEvent` timeline items, which keep deployments on commits a force-push replaced; the newest
 * 100 events and the last 100 commits, one GraphQL call. The head commit's are left out: they come from the head read.
 * None for a closed or merged PR: its links are being retired, and a read just before that lands would keep them.
 */
export async function fetchEarlierDeployments(repo: string, number: number, run: Gh = gh): Promise<Deployment[]> {
  const [owner, name] = repo.split("/");
  const pr = z
    .object({
      data: z.object({
        repository: z.object({
          pullRequest: z.object({
            state: z.string(),
            headRefOid: z.string(),
            commits: z.object({ nodes: z.array(z.object({ commit: z.object({ oid: z.string() }) })) }),
            timelineItems: z.object({ nodes: z.array(z.object({ deployment: DeploymentNode.extend({ commitOid: z.string() }).nullish() }).nullable()) }),
          }),
        }),
      }),
    })
    .parse(await graphql(run, EARLIER_QUERY, { owner, name, number })).data.repository.pullRequest;
  if (pr.state !== "OPEN") return [];
  const ago = commitsAgo(pr.commits.nodes.map((node) => node.commit.oid), pr.headRefOid);
  return pr.timelineItems.nodes.flatMap((item) => {
    const node = item?.deployment;
    if (!node || node.commitOid === pr.headRefOid) return [];
    return [{ ...toDeployment(node), commitsAgo: ago(node.commitOid) }];
  });
}

/**
 * The PR's links as header entries: its head commit's deployments, and described ones from earlier commits (two
 * GraphQL calls). The head's still show when the earlier read fails.
 */
export async function fetchPrDeployments(repo: string, number: number, run: Gh = gh): Promise<DeployEntry[]> {
  const [head, earlier] = await Promise.all([
    fetchHeadDeployments(repo, number, run),
    fetchEarlierDeployments(repo, number, run).catch((error: unknown) => {
      console.error(`[inbox] earlier deployments of ${repo}#${number}: ${error instanceof Error ? error.message : String(error)}`);
      return [];
    }),
  ]);
  return deployEntries([...head, ...earlier], repo);
}
