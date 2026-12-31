import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ReviewDraftSchema, type ReviewDraft } from "../shared/review";

/** Review drafts, one JSON file per run (`<owner>__<repo>__<number>@<sha>__<rule>.json`). */
export class ReviewStore {
  private readonly dir: string;

  constructor(dataDir: string) {
    this.dir = join(dataDir, "reviews");
    mkdirSync(this.dir, { recursive: true });
  }

  get(runId: string): ReviewDraft | null {
    const path = this.path(runId);
    return existsSync(path) ? this.read(path) : null;
  }

  /** Whether the author already got one of this PR's drafts. A handoff that kept the draft back has a `postedUrl` but no `postedVerdict`. */
  hasPosted(itemKey: string): boolean {
    const prefix = `${itemFile(itemKey)}@`;
    return readdirSync(this.dir).some((name) => name.startsWith(prefix) && name.endsWith(".json") && this.read(join(this.dir, name))?.postedVerdict !== undefined);
  }

  has(runId: string): boolean {
    return existsSync(this.path(runId));
  }

  save(draft: ReviewDraft): void {
    const path = this.path(draft.runId);
    writeFileSync(`${path}.tmp`, JSON.stringify(draft, null, 2));
    renameSync(`${path}.tmp`, path);
  }

  private read(path: string): ReviewDraft | null {
    const parsed = ReviewDraftSchema.safeParse(JSON.parse(readFileSync(path, "utf8")));
    return parsed.success ? parsed.data : null;
  }

  private path(runId: string): string {
    // runId is `owner/repo#123|rule|sha`, plus `|r2` for a later round at the same head.
    const [item = "", rule = "", sha = "", round] = runId.split("|");
    return join(this.dir, `${itemFile(item)}@${fileSafe(`${sha}__${rule}${round ? `__${round}` : ""}`)}.json`);
  }
}

const fileSafe = (part: string) => part.replace(/[^\w@.-]/g, "_");
const itemFile = (itemKey: string) => fileSafe(itemKey.replace(/[/#]/g, "__"));
