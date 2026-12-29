import type { PluginTheme } from "@getpaseo/plugin";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
// The host's ScrollView lets the GitHub tab scroll a linked comment into view; sticky tabs keep working on FSH Paseo.
import { ScrollView } from "@getpaseo/plugin/client/ui";
import { useRpc } from "./rpc";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, Text, View } from "react-native";
import { previewPr, previewPrHead, prState, type PrDetails } from "../shared/review";
import { deployRefetch, previewPrDeployments, previewPrUpstream } from "../shared/upstream";
import { reviewersOf, statusChips } from "../shared/prFacts";
import { Avatar } from "./Avatar";
import { Deployments, type OpenLink } from "./Deployments";
import { LinkedPage, type LinkedTarget } from "./LinkedPage";
import { BranchLine, COLUMN_MIN_WIDTH, PeopleColumn, PeopleLine, PrStateIcon, type StatusProps, PeopleRow, StatusRow } from "./PrFacts";
import { DiffWindowProvider, useDiffWindow } from "./DiffWindow";
import { FileDiff, type DiffActions } from "./FileDiff";
import { GitHubTab } from "./GitHubTab";
import { Markdown } from "./Markdown";
import { ActionBar, CopyLinkButton, IconButton, PaneTabs } from "./paneControls";
import { openUrl } from "./openUrl";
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
 * A PR opened by link that has no review yet: its description and diff, read-only, with Open on GitHub
 * in the header and Start review in the bottom bar, where the review screen keeps Post. Starting a review swaps this for the full review screen.
 */
export function PrPreview(props: {
  theme: PluginTheme;
  compact: boolean;
  prRef: string;
  prLabel: string;
  /** A comment or review URL: the preview opens on its GitHub tab at that comment. */
  comment?: string;
  setTitle: PluginScreenProps["setTitle"];
  starting: boolean;
  error: string | null;
  onStart(): void;
}) {
  const { theme, compact, prRef, prLabel } = props;
  const load = useRpc(previewPr);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(props.comment ? "github" : "description");
  useEffect(() => {
    if (props.comment) setTab("github");
  }, [props.comment]);
  const [openFiles, setOpenFiles] = useState<Set<string>>(new Set());
  const toggle = useCallback(
    (path: string) =>
      setOpenFiles((current) => {
        const next = new Set(current);
        if (next.has(path)) next.delete(path);
        else next.add(path);
        return next;
      }),
    [],
  );
  const diffWindow = useDiffWindow();
  const [paneWidth, setPaneWidth] = useState(0);
  // A link chip's page from the PR's own repo, shown over the preview until Back (SPEC-060 A2).
  const [linked, setLinked] = useState<LinkedTarget | null>(null);
  useEffect(() => setLinked(null), [prRef]);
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
  const lifecycle = details ? prState(details) : null;
  const closed = lifecycle && lifecycle.state !== "open" ? lifecycle : null;
  const column = Platform.OS === "web" && !compact && paneWidth >= COLUMN_MIN_WIDTH;
  const failedAt = upstream.error && upstream.data ? upstream.data.fetchedAt : null;
  const reviewers = upstream.data && details ? reviewersOf(upstream.data, details.author) : [];
  const openLink: OpenLink = (entry) => (entry.inline ? setLinked({ label: entry.label, link: entry.link }) : openUrl(entry.link));
  const status: StatusProps = {
    chips: statusChips(upstream.data, { checks: "none", isDraft: false }),
    onOpen: () => setTab("github"),
    previews: <Deployments theme={theme} entries={deployments.data} onOpen={openLink} />,
    failedAt,
    onRetry: () => void upstream.refetch(),
  };
  const people = { theme, facts: upstream.data?.facts, reviewers, stale: Boolean(failedAt), onOpenUrl: openUrl };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }} onLayout={(event) => setPaneWidth(Math.round(event.nativeEvent.layout.width))}>
      <View style={{ flex: 1, flexDirection: "row" }}>
      <ScrollView
        stickyHeaderIndices={[1]}
        contentContainerStyle={{ paddingBottom: 24 }}
        scrollEventThrottle={64}
        onScroll={(event) => diffWindow?.scrolled(event.nativeEvent.contentOffset.y)}
        onLayout={(event) => diffWindow?.resized(event.nativeEvent.layout.width - 2 * pad, event.nativeEvent.layout.height)}
        onContentSizeChange={() => diffWindow?.checkSoon()}
      >
        <View style={{ paddingHorizontal: pad, paddingTop: pad, paddingBottom: 10, gap: 8, ...width }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {lifecycle ? <PrStateIcon theme={theme} state={upstream.data?.state ?? lifecycle.state} /> : null}
            {details ? <Avatar theme={theme} login={details.author} size={24} /> : null}
            <Text style={{ ...muted, flex: 1 }} numberOfLines={1}>
              {details ? <Text style={{ color: theme.colors.foreground, fontWeight: "600" }}>{details.author}</Text> : null}
              {details ? `  ·  ${prLabel}  ·  opened ${agoText(details.createdAt)}` : prLabel}
              {details ? (
                <>
                  {"  ·  "}
                  <Text style={{ color: theme.colors.statusSuccess }}>+{details.additions}</Text> <Text style={{ color: theme.colors.statusDanger }}>−{details.deletions}</Text>
                  {`  ·  ${details.changedFiles} files`}
                </>
              ) : null}
            </Text>
            {preview ? <CopyLinkButton theme={theme} url={preview.url} /> : null}
            {preview ? <IconButton theme={theme} icon="ExternalLink" label="Open on GitHub" onPress={() => openUrl(preview.url)} /> : null}
          </View>
          <Text style={{ color: theme.colors.foreground, fontSize: compact ? 18 : 22, fontWeight: "700", lineHeight: compact ? 24 : 28 }}>
            {details?.title || prLabel}
          </Text>
          {details ? <BranchLine theme={theme} base={details.baseRef} head={details.headRef} /> : null}
          {column ? null : <StatusRow theme={theme} {...status} trailing={status.previews} />}
          {column ? null : compact && preview ? <PeopleLine {...people} loading url={preview.url} /> : <PeopleRow {...people} />}
          {props.error ? <Text style={{ color: theme.colors.statusDanger, fontSize: 13 }}>{props.error}</Text> : null}
        </View>

        <PaneTabs<Tab>
          theme={theme}
          tabs={[
            { id: "description", label: "Description" },
            { id: "files", label: details ? `Files ${files.length}` : "Files" },
            { id: "github", label: "Checks & activity" },
          ]}
          selected={tab}
          onSelect={setTab}
          pad={pad}
          maxWidth={width.maxWidth}
        />

        <DiffWindowProvider value={diffWindow}>
        <View
          ref={diffWindow?.content}
          collapsable={false}
          onLayout={(event) => {
            if (diffWindow) diffWindow.contentY = event.nativeEvent.layout.y;
          }}
          style={{ paddingHorizontal: pad, paddingTop: 14, gap: 12, ...width }}
        >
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
              focusUrl={props.comment}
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
                  onToggle={toggle}
                  actions={READ_ONLY}
                />
              ))}
            </>
          ) : null}
        </View>
        </DiffWindowProvider>
      </ScrollView>
      {column ? <PeopleColumn {...people} status={status} /> : null}
      </View>
      <ActionBar theme={theme} pad={pad} maxWidth={width.maxWidth}>
        <Text style={{ ...muted, flex: 1 }}>{closed ? `${closed.state === "merged" ? "Merged" : "Closed"} ${agoText(closed.at)}` : "No review yet"}</Text>
        {closed ? null : <Pressable
          accessibilityRole="button"
          disabled={props.starting}
          onPress={props.onStart}
          style={{ backgroundColor: theme.colors.accent, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, opacity: props.starting ? 0.5 : 1 }}
        >
          <Text style={{ color: theme.colors.accentForeground, fontWeight: "600", fontSize: 14 }}>{props.starting ? "Starting…" : "Start review"}</Text>
        </Pressable>}
      </ActionBar>
      {linked ? (
        <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}>
          <LinkedPage theme={theme} compact={compact} target={linked} pr={{ ref: prRef }} headSha={preview?.details.headSha} onBack={() => setLinked(null)} />
        </View>
      ) : null}
    </View>
  );
}
