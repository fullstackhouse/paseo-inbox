import type { PluginTheme } from "@getpaseo/plugin";
import type { PluginButtonContentProps } from "@getpaseo/plugin/client";
import { useEffect, useMemo, useState, useSyncExternalStore, type ComponentType } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { effectiveVerdict, postSummary, verdictMismatch, type PostSummary, type PrFile, type ReviewDraft } from "../shared/review";
import { Chip, verdictColor } from "./ui";

/** The run the agent's pill can post, while it has one. One object per change, so it is a stable snapshot. */
export type PostTarget = { runId: string; itemKey: string; /** Your own PR: it posts as a comment. */ own: boolean };

/** The pills module's state and actions, as the popover sees them. */
export interface PostStore {
  targetFor(agentId: string): PostTarget | undefined;
  subscribe(listener: () => void): () => void;
  draft(runId: string): Promise<ReviewDraft | null>;
  /** The PR's changed files at `version` with their patches, to tell which comments can sit on a line. */
  files(itemKey: string, version: string): Promise<readonly PrFile[]>;
  /** With `archive`, the run's workspace goes too; resolves to why it was kept, or null. */
  post(runId: string, archive: boolean): Promise<string | null>;
}

type Loaded = {
  draft: ReviewDraft;
  /** `folded` is null while the PR's files couldn't be read. */
  summary: PostSummary;
};

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function load(store: PostStore, target: PostTarget): Promise<Loaded | null> {
  const draft = await store.draft(target.runId);
  if (!draft) return null;
  const summary = postSummary(draft, null);
  if (!summary.posted) return { draft, summary: { ...summary, folded: 0 } };
  // Posting re-reads the files and refuses when it can't, so a failed read here only hides the count.
  const files = await store.files(target.itemKey, draft.version).catch(() => null);
  return { draft, summary: files ? postSummary(draft, files) : summary };
}

/**
 * The confirm behind the pill's Post item: what goes out (verdict, comments, which of them land in the
 * review body, the verdict-vs-findings warning), then Post & archive, Post (keeps the workspace) or Cancel. Changing the verdict or the
 * comments stays on the review screen.
 */
export function makePostPopover(store: PostStore): ComponentType<PluginButtonContentProps> {
  return function PostReviewPopover(props: PluginButtonContentProps) {
    const agentId = props.context === "agent" ? props.agentId : null;
    const target = useSyncExternalStore(store.subscribe, () => (agentId ? store.targetFor(agentId) : undefined));
    const styles = useMemo(() => makeStyles(props.theme, props.layout.compact), [props.theme, props.layout.compact]);
    const [loaded, setLoaded] = useState<Loaded | null>(null);
    const [error, setError] = useState<string | null>(null);
    /** Which button is posting: with `archive` the workspace goes too. */
    const [posting, setPosting] = useState<"post" | "archive" | null>(null);
    const [kept, setKept] = useState<string | null>(null);

    useEffect(() => {
      if (!target) return;
      let current = true;
      setLoaded(null);
      setError(null);
      load(store, target).then(
        (result) => {
          if (!current) return;
          if (result) setLoaded(result);
          else setError("This review has no draft any more.");
        },
        (caught: unknown) => current && setError(message(caught)),
      );
      return () => {
        current = false;
      };
    }, [target]);

    // Posted, but the workspace stayed: the pill no longer offers Post, so say it here before the target goes.
    if (kept) return <View style={styles.popover}><Text style={styles.warning}>Posted. Kept the workspace: {kept}.</Text></View>;
    if (!target) return <View style={styles.popover}><Text style={styles.muted}>Nothing to post.</Text></View>;
    if (error && !loaded) return <View style={styles.popover}><Text style={styles.danger}>{error}</Text></View>;
    if (!loaded) return <View style={styles.popover}><ActivityIndicator color={props.theme.colors.foregroundMuted} /></View>;

    const { draft, summary } = loaded;
    const { posted, folded, replies, held, dropped } = summary;
    const verdict = effectiveVerdict(draft, target.own);
    const mismatch = verdictMismatch(draft, target.own);
    const post = async (archive: boolean) => {
      setPosting(archive ? "archive" : "post");
      setError(null);
      try {
        const reason = await store.post(target.runId, archive);
        if (reason) setKept(reason);
        else props.close();
      } catch (caught) {
        setError(message(caught));
        setPosting(null);
      }
    };

    return (
      <View style={styles.popover}>
        <Text style={styles.title}>
          Post the review as <Text style={{ color: verdictColor(props.theme, verdict), fontWeight: "600" }}>{verdict}</Text>?
        </Text>
        <Text style={styles.muted}>
          {posted} comment{posted === 1 ? "" : "s"}
          {replies ? ` · ${replies} repl${replies === 1 ? "y" : "ies"} in existing threads` : ""}
          {held ? ` · ${held} already raised, held back` : ""}
          {dropped ? ` · ${dropped} dropped` : ""}
          {draft.bodyOverride !== undefined ? " · your edited body" : ""}
        </Text>
        {folded ? (
          <Text style={styles.warning}>
            {folded === posted ? (posted === 1 ? "It goes" : "They all go") : `${folded} of them go${folded === 1 ? "es" : ""}`} in the review body, not on a line of the diff.
          </Text>
        ) : null}
        {mismatch ? <Text style={styles.warning}>{mismatch}.</Text> : null}
        {error ? <Text style={styles.danger}>{error}</Text> : null}
        <Text style={styles.muted}>To change the verdict or the comments, open the review.</Text>
        <View style={styles.actions}>
          <Chip theme={props.theme} label="Cancel" disabled={posting !== null} onPress={props.close} />
          {/* Most reviews end with the post, so Post & archive leads; plain Post keeps the reviewer to talk to. */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Post the review to GitHub as ${verdict} and keep the workspace`}
            disabled={posting !== null}
            onPress={() => void post(false)}
            style={[styles.keep, { opacity: posting ? 0.5 : 1 }]}
          >
            <Text style={styles.keepText}>{posting === "post" ? "Posting…" : "Post"}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Post the review to GitHub as ${verdict} and archive the workspace`}
            disabled={posting !== null}
            onPress={() => void post(true)}
            style={[styles.post, { backgroundColor: verdictColor(props.theme, verdict), opacity: posting ? 0.5 : 1 }]}
          >
            <Text style={styles.postText}>{posting === "archive" ? "Posting…" : "Post & archive"}</Text>
          </Pressable>
        </View>
      </View>
    );
  };
}

function makeStyles(theme: PluginTheme, compact: boolean) {
  const { colors } = theme;
  return {
    // The host caps the popover's size but no longer pads it (Paseo hands plugins a raw canvas), so
    // the padding is ours; sizing it here again clips it.
    popover: { gap: 8, padding: 12, minWidth: compact ? undefined : 300 },
    title: { color: colors.foreground, fontSize: 14 },
    muted: { color: colors.foregroundMuted, fontSize: 12 },
    warning: { color: colors.statusWarning, fontSize: 12 },
    danger: { color: colors.statusDanger, fontSize: 12 },
    keep: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
    keepText: { color: colors.foreground, fontWeight: "600" as const, fontSize: 13 },
    actions: { flexDirection: "row" as const, justifyContent: "flex-end" as const, alignItems: "center" as const, gap: 8, marginTop: 4 },
    post: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
    postText: { color: colors.accentForeground, fontWeight: "600" as const, fontSize: 13 },
  };
}
