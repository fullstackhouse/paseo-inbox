import type { PluginTheme } from "@getpaseo/plugin";
import { useRpc } from "./rpc";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { cardBrief, verdictWords, type Brief, type CheckItem } from "../shared/deck";
import type { Run } from "../shared/inbox";
import { lookLabel, reviewRecap, STATUS_LABEL, type Recap } from "../shared/recap";
import { getReview, previewPrHead, type ReviewDraft, type Verdict } from "../shared/review";
import { Chip, MONO, Pill, severityColor, verdictColor } from "./ui";

/** A run's draft and its brief, read again whenever the run changes (the reviewer revised it). */
export function useBrief(run: Run | undefined): { draft: ReviewDraft | null; brief: Brief | null; loading: boolean; error: string | null } {
  const fetchDraft = useRpc(getReview);
  const query = useQuery({
    queryKey: ["inbox.review_get", run?.id, run?.updatedAt],
    queryFn: () => fetchDraft({ runId: run!.id }),
    enabled: Boolean(run),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const draft = query.data ?? null;
  return { draft, brief: draft ? cardBrief(draft) : null, loading: query.isPending && Boolean(run), error: query.error ? query.error.message : null };
}

export type RecapQuery = { recap: Recap | null; loading: boolean; error: string | null; retry: () => void };

/** On a re-review: what happened to your earlier comments (GitHub threads, no AI), for the card's Since your review. */
export function useRecap(run: Run | undefined, draft: ReviewDraft | null): RecapQuery {
  const fetchRecap = useRpc(reviewRecap);
  const query = useQuery({
    queryKey: ["inbox.review_recap", run?.id, draft?.version],
    queryFn: () => fetchRecap({ runId: run!.id }),
    // Only a re-review reads GitHub for it: the draft says so by carrying the reviewer's recap.
    enabled: Boolean(run && draft?.recap),
    retry: false,
    refetchOnWindowFocus: false,
  });
  return { recap: query.data ?? null, loading: query.isFetching, error: query.error ? query.error.message : null, retry: () => void query.refetch() };
}

/** "Request changes 71%". */
export function VerdictPill({ theme, verdict, confidence }: { theme: PluginTheme; verdict: Verdict; confidence: number | null }) {
  const words = verdictWords(verdict);
  return (
    <Pill theme={theme} color={verdictColor(theme, verdict)}>
      {words.charAt(0).toUpperCase()}
      {words.slice(1)}
      {confidence === null ? "" : ` ${confidence}%`}
    </Pill>
  );
}

/** What to check: one line per comment, blockers first; a tap opens the review at its file. */
export function CheckList({ theme, items, onOpen, compact }: { theme: PluginTheme; items: readonly CheckItem[]; onOpen?: (item: CheckItem) => void; compact?: boolean }) {
  const heading = <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, fontWeight: "700", letterSpacing: 0.6 }}>WHAT TO CHECK</Text>;
  if (!items.length) {
    return (
      <View style={{ gap: 6 }}>
        {heading}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Icon name="Check" size={14} color={theme.colors.statusSuccess} />
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>Nothing to check</Text>
        </View>
      </View>
    );
  }
  return (
    <View style={{ gap: compact ? 4 : 8 }}>
      {heading}
      {items.map((item) => (
        <Pressable key={item.commentId} accessibilityRole={onOpen ? "button" : undefined} disabled={!onOpen} onPress={() => onOpen?.(item)} style={({ pressed }) => ({ flexDirection: "row", gap: 8, opacity: pressed ? 0.6 : 1 })}>
          <View style={{ width: 7, height: 7, borderRadius: 4, marginTop: 6, backgroundColor: item.severity ? severityColor(theme, item.severity) : theme.colors.foregroundMuted }} />
          <Text style={{ flex: 1, color: theme.colors.foreground, fontSize: 13, lineHeight: 19 }} numberOfLines={compact ? 2 : 3}>
            <Text style={{ fontFamily: MONO, fontSize: 12, color: theme.colors.foregroundMuted }}>{item.where}</Text>
            {compact ? " " : "\n"}
            {item.text}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** On a re-review: the reviewer's call and what happened to your earlier comments. */
export function SinceYourReview({ theme, draft, recap: { recap, loading, error, retry } }: { theme: PluginTheme; draft: ReviewDraft; recap: RecapQuery }) {
  const ai = draft.recap;
  if (!ai) return null;
  const commits = recap?.since.kind === "changes" ? recap.since.commits.length : null;
  const tone = (status: string) => (status === "fixed" ? theme.colors.statusSuccess : status === "pushed-back" ? theme.colors.statusWarning : theme.colors.foregroundMuted);
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, fontWeight: "700", letterSpacing: 0.6 }}>
        SINCE YOUR REVIEW{commits ? `  ·  ${commits} commit${commits === 1 ? "" : "s"}` : ""}
      </Text>
      <Text style={{ color: theme.colors.foreground, fontSize: 14, fontWeight: "600" }}>{lookLabel(ai)}</Text>
      {/* Without these the card reads as if no earlier comment were left open: say they're coming, or that they won't. */}
      {loading ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <ActivityIndicator size="small" color={theme.colors.foregroundMuted} />
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>Checking your earlier comments…</Text>
        </View>
      ) : error ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Text style={{ flex: 1, minWidth: 160, color: theme.colors.statusDanger, fontSize: 13 }} numberOfLines={3}>Couldn't read your earlier comments: {error}</Text>
          <Chip theme={theme} label="Retry" onPress={retry} />
        </View>
      ) : recap?.error ? (
        <Text style={{ color: theme.colors.statusDanger, fontSize: 13 }}>{recap.error}</Text>
      ) : null}
      {(recap?.comments ?? []).slice(0, 4).map((comment) => (
        <View key={comment.thread} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Pill theme={theme} color={tone(comment.status)} outlined={comment.status !== "fixed" && comment.status !== "pushed-back"}>
            {STATUS_LABEL[comment.status].toLowerCase()}
          </Pill>
          <Text style={{ flex: 1, color: theme.colors.foreground, fontSize: 13 }} numberOfLines={1}>
            {comment.body.replace(/\s+/g, " ")}
          </Text>
        </View>
      ))}
    </View>
  );
}

/**
 * The brief at the top of the Summary tab: the verdict, the reviewer's deciding reason, how long ago it was
 * drafted, and What to check.
 */
export function BriefBand({ theme, verdict, draft, brief, drafted, onOpen }: { theme: PluginTheme; verdict: Verdict; draft: ReviewDraft; brief: Brief; drafted: string; onOpen?: (item: CheckItem) => void }) {
  return (
    <View style={{ gap: 8, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface1, borderRadius: 10, padding: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <VerdictPill theme={theme} verdict={verdict} confidence={draft.confidence} />
        {brief.reason ? <Text style={{ flex: 1, minWidth: 200, color: theme.colors.foreground, fontSize: 13 }}>{brief.reason}</Text> : null}
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>{drafted}</Text>
      </View>
      <CheckList theme={theme} items={brief.check} onOpen={onOpen} compact />
    </View>
  );
}

/** The PR's head as the host's PR service last read it (no `gh` call), so a card knows the draft is behind. Null on hosts without it. */
export function useLiveHead(pr: { repo: string; number: number } | undefined): string | null {
  const fetchHead = useRpc(previewPrHead);
  const query = useQuery({
    queryKey: ["inbox.pr_head", pr?.repo, pr?.number],
    queryFn: () => fetchHead({ ref: `${pr!.repo}#${pr!.number}` }),
    enabled: Boolean(pr),
    retry: false,
    refetchInterval: 30_000,
    refetchOnWindowFocus: false,
  });
  return query.data?.headSha ?? null;
}
