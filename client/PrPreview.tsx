import type { PluginTheme } from "@getpaseo/plugin";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, ScrollView, Text, View } from "react-native";
import { previewPr, previewPrHead, type PrDetails } from "../shared/review";
import { deployRefetch, previewPrDeployments, previewPrUpstream } from "../shared/upstream";
import { reviewersOf, statusChips } from "../shared/prFacts";
import { Avatar } from "./Avatar";
import { Deployments } from "./Deployments";
import { COLUMN_MIN_WIDTH, PeopleColumn, PeopleRow, StatusRow } from "./PrFacts";
import { FileDiff, type DiffActions } from "./FileDiff";
import { GitHubTab } from "./GitHubTab";
import { Markdown } from "./Markdown";
import { useOpenUrl } from "./openUrl";
import { usePrTabTitle } from "./prTabTitle";
import { useReloadWhenPrMoves } from "./useReloadWhenPrMoves";
import { agoText, Chip } from "./ui";

type Preview = { repo: string; number: number; url: string; details: PrDetails };
type Tab = "description" | "files" | "github";

// Nothing to edit or ask about without a review run: lines aren't tappable and no composer opens.
const READ_ONLY: DiffActions = {
  editable: false,
  onChange: async () => undefined,
  onDelete: async () => undefined,
  onAdd: async () => undefined,
  onAsk: async () => false,
};

/**
 * A PR opened by link that has no review yet: its description and diff, read-only, with Start review
 * and Open on GitHub. Starting a review swaps this for the full review screen.
 */
export function PrPreview(props: {
  theme: PluginTheme;
  compact: boolean;
  prRef: string;
  prLabel: string;
  setTitle: PluginScreenProps["setTitle"];
  starting: boolean;
  error: string | null;
  onStart(): void;
}) {
  const { theme, compact, prRef, prLabel } = props;
  const load = useRpc(previewPr);
  const openUrl = useOpenUrl();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("description");
  const [openFiles, setOpenFiles] = useState<Set<string>>(new Set());
  const [paneWidth, setPaneWidth] = useState(0);
  const loadUpstream = useRpc(previewPrUpstream);
  const upstream = useQuery({
    queryKey: ["inbox.pr_upstream_preview", prRef],
    queryFn: () => loadUpstream({ ref: prRef }),
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const loadDeployments = useRpc(previewPrDeployments);
  const deployments = useQuery({
    queryKey: ["inbox.pr_deployments_preview", prRef, preview?.details.headSha],
    queryFn: () => loadDeployments({ ref: prRef }),
    enabled: Boolean(preview),
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: (query) => deployRefetch(query.state.data),
  });

  const [reloads, setReloads] = useState(0);
  const reload = () => setReloads((count) => count + 1);
  useEffect(() => {
    setPreview(null);
  }, [prRef]);
  useEffect(() => {
    let live = true;
    setLoadError(null);
    void load({ ref: prRef })
      .then((value) => live && setPreview(value))
      .catch((caught) => live && setLoadError(caught instanceof Error ? caught.message : String(caught)));
    return () => {
      live = false;
    };
  }, [load, prRef, reloads]);

  // A tab stays open across pushes: re-read the PR when the host's PR service sees a new head or title.
  const loadHead = useRpc(previewPrHead);
  const head = useQuery({
    queryKey: ["inbox.pr_head", prRef],
    queryFn: () => loadHead({ ref: prRef }),
    retry: false,
    refetchInterval: 15_000,
  });
  useReloadWhenPrMoves(head.data, preview?.details, reload);
  usePrTabTitle(props.setTitle, preview?.details.title ? { ...preview, title: preview.details.title } : null);

  const muted = { color: theme.colors.foregroundMuted, fontSize: 13 };
  const pad = compact ? 14 : 24;
  const width = { width: "100%" as const, maxWidth: 980, alignSelf: "center" as const };
  const details = preview?.details;
  const files = details?.files ?? [];
  const column = Platform.OS === "web" && !compact && paneWidth >= COLUMN_MIN_WIDTH;
  const failedAt = upstream.error && upstream.data ? upstream.data.fetchedAt : null;
  const reviewers = upstream.data && details ? reviewersOf(upstream.data, details.author) : [];
  const people = { theme, facts: upstream.data?.facts, reviewers, stale: Boolean(failedAt), onOpenUrl: openUrl };
  const toggle = (path: string) =>
    setOpenFiles((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  return (
    <View style={{ flex: 1, flexDirection: "row", backgroundColor: theme.colors.surface0 }} onLayout={(event) => setPaneWidth(Math.round(event.nativeEvent.layout.width))}>
      <ScrollView stickyHeaderIndices={[1]} contentContainerStyle={{ paddingBottom: 24 }}>
        <View style={{ paddingHorizontal: pad, paddingTop: pad, paddingBottom: 10, gap: 8, ...width }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {details ? <Avatar theme={theme} login={details.author} size={24} /> : null}
            <Text style={{ ...muted, flex: 1 }} numberOfLines={1}>
              {details ? <Text style={{ color: theme.colors.foreground, fontWeight: "600" }}>{details.author}</Text> : null}
              {details ? `  ·  ${prLabel}  ·  opened ${agoText(details.createdAt)}` : prLabel}
              {details && !compact ? `  ·  ${details.headRef} → ${details.baseRef}` : ""}
              {details ? (
                <>
                  {"  ·  "}
                  <Text style={{ color: theme.colors.statusSuccess }}>+{details.additions}</Text> <Text style={{ color: theme.colors.statusDanger }}>−{details.deletions}</Text>
                  {`  ·  ${details.changedFiles} files`}
                </>
              ) : null}
            </Text>
          </View>
          <Text style={{ color: theme.colors.foreground, fontSize: compact ? 18 : 22, fontWeight: "700", lineHeight: compact ? 24 : 28 }}>
            {details?.title || prLabel}
          </Text>
          <StatusRow
            theme={theme}
            leading={<Text style={{ ...muted, fontSize: 12 }}>No review yet</Text>}
            chips={statusChips(upstream.data, { checks: "none", isDraft: false })}
            onOpen={() => setTab("github")}
            trailing={<Deployments theme={theme} entries={deployments.data} onOpen={openUrl} />}
            failedAt={failedAt}
            onRetry={() => void upstream.refetch()}
          />
          {column ? null : <PeopleRow {...people} />}
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            <Chip theme={theme} active label={props.starting ? "Starting…" : "Start review"} disabled={props.starting} onPress={props.onStart} />
            {preview ? <Chip theme={theme} label="Open on GitHub ↗" onPress={() => openUrl(preview.url)} /> : null}
          </View>
          {props.error ? <Text style={{ color: theme.colors.statusDanger, fontSize: 13 }}>{props.error}</Text> : null}
        </View>

        <View style={{ backgroundColor: theme.colors.surface0, borderBottomWidth: 1, borderBottomColor: theme.colors.border }}>
          <View style={{ flexDirection: "row", gap: 6, paddingHorizontal: pad, paddingVertical: 8, justifyContent: compact ? "flex-start" : "center" }}>
            <Chip theme={theme} label="Description" active={tab === "description"} onPress={() => setTab("description")} />
            <Chip theme={theme} label={details ? `Files ${files.length}` : "Files"} active={tab === "files"} onPress={() => setTab("files")} />
            <Chip theme={theme} label="Checks & activity" active={tab === "github"} onPress={() => setTab("github")} />
          </View>
        </View>

        <View style={{ paddingHorizontal: pad, paddingTop: 14, gap: 12, ...width }}>
          {loadError ? <Text style={{ color: theme.colors.statusDanger, fontSize: 13 }}>{loadError}</Text> : null}
          {!details && !loadError ? <ActivityIndicator color={theme.colors.foregroundMuted} /> : null}
          {details && tab === "description" ? <Markdown text={details.body} theme={theme} /> : null}
          {preview && tab === "github" ? (
            <GitHubTab
              data={upstream.data}
              error={upstream.error}
              loading={upstream.isFetching}
              onRefresh={() => {
                reload();
                void upstream.refetch();
                void deployments.refetch();
              }}
              pr={{ ...preview, title: preview.details.title || prLabel }}
              theme={theme}
            />
          ) : null}
          {details && tab === "files" ? (
            <>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                <Chip theme={theme} label="Expand all" onPress={() => setOpenFiles(new Set(files.map((file) => file.path)))} />
                <Chip theme={theme} label="Collapse all" onPress={() => setOpenFiles(new Set())} />
              </View>
              {files.map((file) => (
                <FileDiff
                  key={file.path}
                  file={file}
                  comments={[]}
                  threads={details.threads.filter((thread) => thread.path === file.path)}
                  theme={theme}
                  compact={compact}
                  open={openFiles.has(file.path)}
                  onToggle={() => toggle(file.path)}
                  actions={READ_ONLY}
                />
              ))}
            </>
          ) : null}
        </View>
      </ScrollView>
      {column ? <PeopleColumn {...people} /> : null}
    </View>
  );
}
