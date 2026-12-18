import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

/**
 * A link to a markdown page or folder in the PR's own repo on GitHub
 * (`https://github.com/<repo>/blob/<ref>/<path>.md` or `.../tree/<ref>/<path>`): the only links that open inside
 * the review, read with the developer's own `gh` login. A ref may hold slashes, so `segments` is ref + path unsplit.
 */
export type RepoPage = { kind: "blob" | "tree"; segments: string[] };

const MARKDOWN = /\.(md|markdown)$/i;

export function repoPage(url: string, repo: string): RepoPage | null {
  const match = /^https:\/\/github\.com\/([^/?#]+)\/([^/?#]+)\/(blob|tree)\/([^?#]+)/i.exec(url);
  if (!match || `${match[1]}/${match[2]}`.toLowerCase() !== repo.toLowerCase()) return null;
  let segments: string[];
  try {
    segments = match[4]!.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
  const kind = match[3]!.toLowerCase() as RepoPage["kind"];
  // GitHub's API resolves dot segments, so `blob/main/../../../other/repo/…` would read another repo.
  if (!segments.length || segments.some(unsafeSegment)) return null;
  if (kind === "blob" && (segments.length < 2 || !MARKDOWN.test(segments[segments.length - 1]!))) return null;
  return { kind, segments };
}

/** A path part that could step out of its folder (or repo): `.`, `..`, or one hiding a separator. */
export const unsafeSegment = (segment: string) => segment === "." || segment === ".." || /[\\/]/.test(segment);

/** The (ref, path) splits to try, shortest ref first: `feat/x/docs/a.md` may be ref `feat/x` or `feat`. */
export function pageCandidates(page: RepoPage, limit = 6): { ref: string; path: string }[] {
  const last = page.kind === "blob" ? page.segments.length - 1 : page.segments.length;
  const out: { ref: string; path: string }[] = [];
  for (let at = 1; at <= last && out.length < limit; at++) out.push({ ref: page.segments.slice(0, at).join("/"), path: page.segments.slice(at).join("/") });
  return out;
}

/** The file a folder link opens: its README or index page. */
export const FOLDER_PAGES = ["readme.md", "index.md", "readme.markdown", "index.markdown"];

/**
 * A markdown image source as a path in the repo, relative to the page's folder (`/x` from the repo root); null for
 * anything else (other sites, data URIs, anchors) or a path climbing out of the repo.
 */
export function resolveImagePath(pagePath: string, src: string): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith("//") || src.startsWith("#")) return null;
  let clean = src.split(/[?#]/)[0]!;
  try {
    clean = decodeURI(clean);
  } catch {
    return null;
  }
  const parts = clean.startsWith("/") ? [] : pagePath.split("/").slice(0, -1);
  for (const part of clean.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!parts.length) return null;
      parts.pop();
    } else parts.push(part);
  }
  return parts.length ? parts.join("/") : null;
}

const IMAGE = /!\[([^\]]*)\]\(\s*<?([^\s)>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g;

/** The repo paths of the page's markdown images, once each. */
export function imagePaths(markdown: string, pagePath: string): string[] {
  const paths = new Set<string>();
  for (const match of markdown.matchAll(IMAGE)) {
    const path = resolveImagePath(pagePath, match[2]!);
    if (path) paths.add(path);
  }
  return [...paths];
}

/**
 * The page with its repo images as data URIs; an image the branch lacks becomes its caption and "Image not found", one
 * left out for its size its caption and "Image too large to show here".
 */
export function withImages(markdown: string, pagePath: string, images: readonly { path: string; dataUri: string }[], tooLarge: readonly string[] = []): string {
  const byPath = new Map(images.map((image) => [image.path, image.dataUri]));
  const large = new Set(tooLarge);
  return markdown.replace(IMAGE, (whole, caption: string, src: string) => {
    const path = resolveImagePath(pagePath, src);
    if (!path) return whole;
    const dataUri = byPath.get(path);
    if (dataUri) return `![${caption}](${dataUri})`;
    if (large.has(path)) return `*${caption.trim() || path}* · Image too large to show here`;
    return `*${caption.trim() || path}* · Image not found`;
  });
}

/** The page's first `# heading`, else its file name. */
export function pageTitle(markdown: string, pagePath: string): string {
  const heading = /^#[ \t]+(.+?)[ \t#]*$/m.exec(markdown)?.[1]?.trim();
  return heading || pagePath.split("/").pop() || pagePath;
}

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml" };
/** The image type by extension; null for files that aren't images. */
export const imageMime = (path: string): string | null => MIME[/\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() ?? ""] ?? null;

export const LinkedPageSchema = z.object({
  title: z.string(),
  /** The page's file in the repo, and the ref it was read at. */
  path: z.string(),
  ref: z.string(),
  markdown: z.string(),
  images: z.array(z.object({ path: z.string(), dataUri: z.string() })),
  /** Images on the branch left out because they, or the page's images together, are over the size limits. */
  tooLarge: z.array(z.string()).default([]),
});
export type LinkedPage = z.infer<typeof LinkedPageSchema>;

/** A same-repo page (`DeployEntry.inline`) of an inbox PR (`itemKey`) or of a PR read by link (`ref`). */
export const getLinkedPage = defineRpc({
  name: "inbox.linked_page",
  input: z.object({ itemKey: z.string().optional(), ref: z.string().optional(), url: z.string().min(1) }),
  output: LinkedPageSchema,
});
