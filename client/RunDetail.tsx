import type { PluginTheme } from "@getpaseo/plugin";
import { useSettings, type PluginScreenProps } from "@getpaseo/plugin/client";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { failureText, runDetailText } from "../shared/deck";
import { untag } from "../shared/hosts";
import { addCheckout, chatFor, findCheckout, isUnconfigured, opensReview, runNow, skipRun, type InboxView, type Pr, type Run } from "../shared/inbox";
import { prRefLabel } from "../shared/pane";
import { inboxSettings } from "../shared/settings";
import { Avatar } from "./Avatar";
import { RunPill } from "./InboxQueue";
import { openAgentChat, openInboxSettings, openReviewerChat } from "./nav";
import { openUrl } from "./openUrl";
import { useRpc } from "./rpc";
import { ago, HostTag, tint } from "./ui";

type Busy = "run" | "dismiss" | "clone" | null;

/**
 * A run without a review (A2 in the split view's right pane, B3 full screen on a phone): the PR's author
 * line and title, the run's state and whole reason, and Run now or Rerun, Use clone, Dismiss, Open chat
 * and Open on GitHub. Another host's run calls that host (`useRpc` reads the tagged ids); clone lookup
 * covers this host's runs only. Key it by run id, so a start error doesn't carry over to another run.
 */
export function RunDetail(props: {
  run: Run;
  view: InboxView;
  theme: PluginTheme;
  navigation: PluginScreenProps["navigation"];
  compact: boolean;
  /** Workspaces in the sidebar, to find a chat about the PR. */
  shown: ReadonlySet<string>;
  /** The run's host label, for a run from another host. */
  hostLabel: string | null;
  refresh(): Promise<void>;
  pollNow(): Promise<void>;
  /** Called when Run now or Rerun is pressed; what it returns gets the run once it started (the queue follows it). */
  startFollow?(): (itemKey: string, rule?: string) => void;
  /** Full screen on a phone: the back arrow. */
  onBack?(): void;
  /** Called before Open settings or Open chat leaves for another screen: the phone closes the detail, so Android back there isn't taken by it. */
  onLeave?(): void;
}) {
  const { run, view, theme, navigation, compact } = props;
  const rerun = useRpc(runNow);
  const dismiss = useRpc(skipRun);
  const find = useRpc(findCheckout);
  const addToFile = useRpc(addCheckout);
  const settings = useSettings(inboxSettings);
  const pr = view.items[run.itemKey]?.pr;
  const remote = Boolean(untag(run.id).serverId);
  // undefined while the lookup runs; null when it found none.
  const [clone, setClone] = useState<string | null | undefined>(undefined);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const repo = pr?.repo;
  const lookUp = run.state === "no-checkout" && !remote && repo ? repo : null;
  useEffect(() => {
    if (!lookUp) return;
    let live = true;
    find({ repo: lookUp })
      .then((found) => live && setClone(found.path))
      .catch((caught) => {
        if (!live) return;
        setClone(null);
        setLookupError(failureText(caught));
      });
    return () => {
      live = false;
    };
  }, [lookUp, find]);

  const act = async (kind: Busy, action: () => Promise<unknown>) => {
    setBusy(kind);
    setError(null);
    try {
      await action();
      await props.refresh();
      return true;
    } catch (caught) {
      setError(kind === "run" ? `Couldn't start: ${failureText(caught)}` : failureText(caught));
      return false;
    } finally {
      setBusy(null);
    }
  };
  const start = async () => {
    const follow = props.startFollow?.();
    if (await act("run", () => rerun({ itemKey: run.itemKey, rule: run.rule }))) follow?.(run.itemKey, run.rule);
  };
  // Settings win once they hold sources or rules (the server's rule too); otherwise the legacy inbox.json applies.
  const adoptClone = (repo: string, path: string) =>
    act("clone", async () => {
      if (settings.status === "ready" && !isUnconfigured(settings.values)) {
        if (!(await settings.save({ ...settings.values, checkouts: { ...settings.values.checkouts, [repo]: path } }, settings.revision))) throw new Error(settings.saveError ?? "Couldn't save settings");
        await props.pollNow();
      } else await addToFile({ repo, path });
    });

  const chat = navigation ? chatFor(run, view.runs, props.shown) : null;
  const leaving = (go: () => void) => () => {
    props.onLeave?.();
    go();
  };
  const openChat = !navigation
    ? undefined
    : chat
      ? // This run's review beside the chat, which may be an older run's.
        () => (opensReview(run, view) ? openReviewerChat(navigation, { id: run.id, agentId: chat.agentId, workspaceId: chat.workspaceId }, compact) : openAgentChat(navigation, chat.agentId))
      : run.agentId
        ? () => openAgentChat(navigation, run.agentId!)
        : undefined;
  const canRun = run.state !== "running" && run.state !== "queued" && run.state !== "no-checkout";
  const canDismiss = run.state !== "running" && run.state !== "done";
  const cloneLookup = !lookUp ? undefined : clone === undefined ? ("pending" as const) : lookupError ? { error: lookupError } : undefined;
  const detail = runDetailText(run, { repo, clone: clone ?? null, cloneLookup, host: remote ? props.hostLabel : null, reviewRules: view.reviewRules });

  const buttons: { id: string; label: string; icon?: string; primary?: boolean; onPress(): void }[] = [
    ...(canRun ? [{ id: "run", label: busy === "run" ? "Starting…" : run.agentId ? "Rerun" : "Run now", icon: "Play", primary: true, onPress: () => void start() }] : []),
    ...(run.state === "no-checkout" && !remote && repo && clone ? [{ id: "clone", label: busy === "clone" ? "Saving…" : "Use clone", icon: "Folder", primary: true, onPress: () => void adoptClone(repo, clone) }] : []),
    ...(run.state === "no-checkout" && !remote && clone === null ? [{ id: "settings", label: "Open settings", icon: "Settings", primary: true, onPress: leaving(openInboxSettings) }] : []),
    ...(canDismiss ? [{ id: "dismiss", label: busy === "dismiss" ? "Dismissing…" : "Dismiss", onPress: () => void act("dismiss", () => dismiss({ itemKey: run.itemKey, rule: run.rule })) }] : []),
    ...(openChat ? [{ id: "chat", label: "Open chat", icon: "MessageSquare", onPress: leaving(openChat) }] : []),
    ...(pr ? [{ id: "github", label: "Open on GitHub", icon: "ExternalLink", onPress: () => openUrl(pr.url) }] : []),
  ];
  const actions = (
    <View style={{ gap: 10 }}>
      <View style={compact ? { gap: 10 } : { flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {buttons.map((button) => (
          <ActionButton key={button.id} theme={theme} {...button} wide={compact} disabled={busy !== null && button.id !== "github" && button.id !== "chat"} />
        ))}
      </View>
      {error ? <Text style={{ color: theme.colors.statusDanger, fontSize: 13, lineHeight: 18 }}>{error}</Text> : null}
    </View>
  );
  const body = (
    <View style={{ gap: 14 }}>
      {pr ? <AuthorLine theme={theme} pr={pr} at={run.createdAt ?? run.updatedAt} hostLabel={remote ? props.hostLabel : null} /> : null}
      <Text style={{ color: theme.colors.foreground, fontSize: compact ? 20 : 22, lineHeight: compact ? 26 : 28, fontWeight: "700" }}>{pr?.title ?? run.itemKey}</Text>
      <View style={{ flexDirection: "row" }}>
        <RunPill theme={theme} run={run} reviewRules={view.reviewRules} />
      </View>
      {detail.text ? (
        <Text
          selectable
          style={
            detail.danger
              ? { color: theme.colors.statusDanger, fontSize: 14, lineHeight: 21, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: tint(theme.colors.statusDanger, 0.35), backgroundColor: tint(theme.colors.statusDanger, 0.08) }
              : { color: theme.colors.foregroundMuted, fontSize: 14, lineHeight: 21 }
          }
        >
          {detail.text}
        </Text>
      ) : null}
    </View>
  );

  if (!compact) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
        <View style={{ width: "100%", maxWidth: 720, alignSelf: "center", paddingHorizontal: 32, paddingVertical: 48, gap: 18 }}>
          {body}
          {actions}
        </View>
      </ScrollView>
    );
  }
  // On a phone the reason scrolls and the actions stay at the bottom.
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 6, minHeight: 48, borderBottomWidth: 1, borderBottomColor: theme.colors.border }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to the Inbox" onPress={props.onBack} style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
          <Icon name="ArrowLeft" size={20} color={theme.colors.foreground} />
        </Pressable>
        <Text style={{ color: theme.colors.foreground, fontSize: 16, fontWeight: "700" }}>Run</Text>
      </View>
      <ScrollView style={{ flex: 1 }}>
        <View style={{ padding: 16 }}>{body}</View>
      </ScrollView>
      <View style={{ padding: 16, paddingTop: 8 }}>{actions}</View>
    </View>
  );
}

/** The run detail's first line: who wrote the PR, which one it is, how long ago the run came, and another host's tag. */
function AuthorLine({ theme, pr, at, hostLabel }: { theme: PluginTheme; pr: Pr; at: string; hostLabel: string | null }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <Avatar theme={theme} login={pr.author} size={24} />
      <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600" }}>{pr.author || "?"}</Text>
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>
        · {prRefLabel(pr)} · {ago(at)}
      </Text>
      {hostLabel ? <HostTag theme={theme} label={hostLabel} /> : null}
    </View>
  );
}

function ActionButton({ theme, label, icon, primary, wide, disabled, onPress }: { theme: PluginTheme; label: string; icon?: string; primary?: boolean; wide: boolean; disabled: boolean; onPress(): void }) {
  const color = primary ? theme.colors.accentForeground : theme.colors.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        minHeight: wide ? 48 : 38,
        paddingHorizontal: 14,
        borderRadius: 10,
        backgroundColor: primary ? theme.colors.accent : theme.colors.surface2,
        borderWidth: primary ? 0 : 1,
        borderColor: theme.colors.border,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {icon ? <Icon name={icon} size={15} color={color} /> : null}
      <Text style={{ color, fontSize: wide ? 15 : 14, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}
