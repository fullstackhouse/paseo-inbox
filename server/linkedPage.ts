import { z } from "zod";
import { FOLDER_PAGES, imageMime, imagePaths, pageCandidates, pageTitle, repoPage, type LinkedPage } from "../shared/linkedPage";
import { gh, type Gh } from "./github";

const FileSchema = z.object({ type: z.literal("file"), path: z.string(), sha: z.string(), content: z.string().optional(), encoding: z.string().optional() });
const ContentsSchema = z.union([FileSchema, z.array(z.object({ type: z.string(), name: z.string(), path: z.string() }))]);

const notFound = (error: unknown) => /HTTP 404|Not Found/i.test(error instanceof Error ? error.message : String(error));

/** `gh api …/contents/<path>?ref=`; null when GitHub has nothing there. */
async function contents(run: Gh, repo: string, path: string, ref: string) {
  const encoded = path.split("/").filter(Boolean).map(encodeURIComponent).join("/");
  try {
    return ContentsSchema.parse(JSON.parse(await run(["api", `repos/${repo}/contents/${encoded}?ref=${encodeURIComponent(ref)}`])));
  } catch (error) {
    if (notFound(error)) return null;
    throw error;
  }
}

/** A file's bytes as base64: inline up to 1 MB, through its blob beyond that. */
async function base64Of(run: Gh, repo: string, file: z.infer<typeof FileSchema>): Promise<string> {
  if (file.encoding === "base64" && file.content) return file.content.replace(/\s/g, "");
  const blob = z.object({ content: z.string() }).parse(JSON.parse(await run(["api", `repos/${repo}/git/blobs/${file.sha}`])));
  return blob.content.replace(/\s/g, "");
}

/** Runs `work` over `items`, `limit` at a time. */
async function pooled<T, R>(items: readonly T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const at = next++;
      out[at] = await work(items[at]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  return out;
}

/**
 * A markdown page (or a folder's README / index page) in the PR's own repo, with the images it shows from that repo as
 * data URIs. Refuses links outside `repo`. An image the branch doesn't have is left out (the page shows "Image not found").
 */
export async function fetchLinkedPage(repo: string, url: string, run: Gh = gh, maxImages = 100): Promise<LinkedPage> {
  const page = repoPage(url, repo);
  if (!page) throw new Error(`Not a markdown page in ${repo}: ${url}`);
  for (const { ref, path } of pageCandidates(page)) {
    let found = await contents(run, repo, path, ref);
    if (!found) continue;
    if (Array.isArray(found)) {
      const index = FOLDER_PAGES.map((name) => found && Array.isArray(found) && found.find((entry) => entry.type === "file" && entry.name.toLowerCase() === name)).find(Boolean);
      if (!index) throw new Error(`No README.md or index.md in ${path || "the repo root"} at ${ref}`);
      found = await contents(run, repo, index.path, ref);
      if (!found || Array.isArray(found)) throw new Error(`Couldn't read ${index.path} at ${ref}`);
    }
    if (!/\.(md|markdown)$/i.test(found.path)) throw new Error(`Not a markdown page: ${found.path}`);
    const markdown = Buffer.from(await base64Of(run, repo, found), "base64").toString("utf8");
    const wanted = imagePaths(markdown, found.path).filter((image) => imageMime(image)).slice(0, maxImages);
    const images = await pooled(wanted, 6, async (image) => {
      const file = await contents(run, repo, image, ref).catch(() => null);
      if (!file || Array.isArray(file)) return null;
      const data = await base64Of(run, repo, file).catch(() => null);
      return data ? { path: image, dataUri: `data:${imageMime(image)};base64,${data}` } : null;
    });
    return { title: pageTitle(markdown, found.path), path: found.path, ref, markdown, images: images.filter((image) => image !== null) };
  }
  throw new Error(`GitHub has no such page in ${repo}: ${url}`);
}
