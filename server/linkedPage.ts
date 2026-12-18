import { z } from "zod";
import { FOLDER_PAGES, imageMime, imagePaths, pageCandidates, pageTitle, repoPage, unsafeSegment, type LinkedPage } from "../shared/linkedPage";
import { gh, type Gh } from "./github";

const FileSchema = z.object({ type: z.literal("file"), path: z.string(), sha: z.string(), size: z.number().optional(), content: z.string().optional(), encoding: z.string().optional() });
const ContentsSchema = z.union([FileSchema, z.array(z.object({ type: z.string(), name: z.string(), path: z.string() }))]);

const notFound = (error: unknown) => /HTTP 404|Not Found/i.test(error instanceof Error ? error.message : String(error));

/** `gh api …/contents/<path>?ref=`; null when GitHub has nothing there. */
async function contents(run: Gh, repo: string, path: string, ref: string) {
  const parts = path.split("/").filter(Boolean);
  if (parts.some(unsafeSegment)) throw new Error(`Not a path inside ${repo}: ${path}`);
  const encoded = parts.map(encodeURIComponent).join("/");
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

/** What one page may carry inline: images go back as base64 in one RPC answer, which a phone has to hold. */
export const PAGE_LIMITS = { images: 100, imageBytes: 5 * 1024 * 1024, totalBytes: 25 * 1024 * 1024 };

/**
 * A markdown page (or a folder's README / index page) in the PR's own repo, with the images it shows from that repo as
 * data URIs. Refuses links outside `repo`. An image the branch doesn't have is left out (the page shows "Image not found");
 * one over `limits` is listed in `tooLarge`.
 */
export async function fetchLinkedPage(repo: string, url: string, run: Gh = gh, limits = PAGE_LIMITS): Promise<LinkedPage> {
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
    const wanted = imagePaths(markdown, found.path).filter((image) => imageMime(image));
    const tooLarge = wanted.slice(limits.images);
    const files = await pooled(wanted.slice(0, limits.images), 6, async (image) => {
      const file = await contents(run, repo, image, ref).catch(() => null);
      return file && !Array.isArray(file) ? { image, file } : null;
    });
    // Sizes come with the listing, so images over the limits are never downloaded; the page keeps them in order.
    let budget = limits.totalBytes;
    const kept: { image: string; file: z.infer<typeof FileSchema> }[] = [];
    for (const entry of files) {
      if (!entry) continue;
      const size = entry.file.size ?? 0;
      if (size > limits.imageBytes || size > budget) tooLarge.push(entry.image);
      else {
        budget -= size;
        kept.push(entry);
      }
    }
    const images = await pooled(kept, 6, async ({ image, file }) => {
      const data = await base64Of(run, repo, file).catch(() => null);
      return data ? { path: image, dataUri: `data:${imageMime(image)};base64,${data}` } : null;
    });
    return { title: pageTitle(markdown, found.path), path: found.path, ref, markdown, images: images.filter((image) => image !== null), tooLarge };
  }
  throw new Error(`GitHub has no such page in ${repo}: ${url}`);
}
