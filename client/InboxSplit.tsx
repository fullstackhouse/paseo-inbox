import type { PluginTheme } from "@getpaseo/plugin";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { Icon, Modal, ScrollView } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Pressable, Text, View, type ViewStyle } from "react-native";
import { clampQueueWidth, isPutOff, splitTabs, type SplitTab } from "../shared/deck";
import { chatFor, drafted, isMine, opensReview, type InboxView, type Pr, type Run } from "../shared/inbox";
import { untag } from "../shared/hosts";
import { prRefLabel } from "../shared/pane";
import { queueBlockers, queueReviewers } from "../shared/prFacts";
import type { Verdict } from "../shared/review";
import { useDeckActions, useDeckState } from "./deckActions";
import { Avatar } from "./Avatar";
import { tip, useRevealInScroll } from "./hostUi";
import { useRunMoves } from "./InboxDeck";
import { rememberedQueueWidth, rememberQueueWidth } from "./queueWidth";
import { BlockerIcons, ReviewerStack } from "./PrFacts";
import { VerdictPill } from "./ReviewBrief";
import { ReviewScreen } from "./ReviewScreen";
import { ago, HostTag, Pill } from "./ui";
import { useAllInboxes } from "./hosts";
import { HostScopeProvider } from "./rpc";
import { usePrefetchReview } from "./reviewCache";
import { useScreenKeys } from "./useScreenKeys";

/** Every key the split view answers to, for the "?" sheet. */
const SHORTCUTS: { keys: string[]; what: string }[] = [
  { keys: ["J", "K"], what: "Next / previous review (or ↓ ↑)" },
  { keys: ["P"], what: "Post the drafted verdict (6 seconds to undo)" },
  { keys: ["L"], what: "Later: put the review off" },
  { keys: ["O"], what: "Open on GitHub" },
  { keys: ["A"], what: "Ask the reviewer" },
  { keys: ["?"], what: "This list" },
];

const TABS: { id: SplitTab; label: string }[] = [
  { id: "decide", label: "To decide" },
  { id: "progress", label: "In progress" },
  { id: "other", label: "Other" },
];

/**
 * The Inbox on a wide window: the queue on the left, the selected review on the right under its brief. Posting
 * or Later selects the next row, and the keyboard moves through the queue (J/K or arrows), posts (P, after the
 * same 6 seconds as the cards), puts off (L), opens GitHub (O) and asks the reviewer (A).
 */
export function InboxSplit(props: PluginScreenProps & { onShowList(): void }) {
  const { theme, navigation, layout, onShowList } = props;
  const { view, error, snoozed, shown, hostCount, labelOf } = useAllInboxes(props.host.id);
  const deck = useDeckState(view?.runs);
  const actions = useDeckActions();
  const [tab, setTab] = useState<SplitTab>("decide");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Where the selection was, so it stays in place when its run leaves the queue.
  const lastIndex = useRef(0);
  // Set by the keyboard, so the list scrolls the selected row into view; a click needs no scroll.
  const [revealPass, setRevealPass] = useState(0);
  const [askSignal, setAskSignal] = useState(0);
  const [postSignal, setPostSignal] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);
  const root = useRef<View>(null);
  const [screenWidth, setScreenWidth] = useState(0);
  const [queueWidth, setQueueWidth] = useState(rememberedQueueWidth);
  const [resizing, setResizing] = useState(false);
  const shownQueueWidth = screenWidth ? clampQueueWidth(queueWidth, screenWidth) : queueWidth;
  const styles = useMemo(() => splitStyles(theme), [theme]);

  const tabs = view ? splitTabs(view.runs, { snoozed, hidden: deck.hidden, overrides: deck.overrides }) : { decide: [], progress: [], other: [] };
  const rows = tabs[tab];
  const found = rows.findIndex((run) => run.id === selectedId);
  const index = found === -1 ? Math.min(lastIndex.current, rows.length - 1) : found;
  const selected = index >= 0 ? rows[index] : undefined;
  lastIndex.current = Math.max(0, index);
  const moves = useRunMoves(selected, view, navigation, layout.compact);

  const select = (run: Run | undefined, fromKeyboard = false) => {
    if (!run) return;
    setSelectedId(run.id);
    if (fromKeyboard) setRevealPass((pass) => pass + 1);
  };
  // The row after `run`, else the one before it: where the selection goes once `run` leaves.
  const neighbour = (run: Run) => {
    const at = rows.findIndex((row) => row.id === run.id);
    return rows[at + 1] ?? rows[at - 1];
  };
  const deciding = tab === "decide" && selected?.state === "needs-decision";
  // The review a post or Later moves to, read ahead so it shows whole instead of filling in after the switch.
  const prefetch = usePrefetchReview();
  const upNext = selected && deciding ? neighbour(selected) : undefined;
  const upNextId = upNext?.state === "needs-decision" ? upNext.id : undefined;
  const upNextItem = upNextId ? upNext!.itemKey : undefined;
  const upNextStamp = upNextId ? upNext!.updatedAt : undefined;
  useEffect(() => {
    if (upNextId && upNextItem) prefetch(upNextId, upNextItem, upNextStamp ?? "");
  }, [upNextId, upNextItem, upNextStamp, prefetch]);
  const post = (verdict: Verdict) => {
    if (!selected || !view) return;
    const next = neighbour(selected);
    actions.postLater(selected, view.items[selected.itemKey]?.pr.number ?? 0, verdict);
    select(next);
  };
  const later = () => {
    if (!selected) return;
    const next = neighbour(selected);
    actions.later(selected);
    if (rows.length > 1) select(next);
  };

  useScreenKeys(root, (raw) => {
    const key = raw.length === 1 ? raw.toLowerCase() : raw;
    if (key === "j" || key === "ArrowDown") return select(rows[index + 1], true), true;
    if (key === "k" || key === "ArrowUp") return select(rows[index - 1], true), true;
    if (key === "?") return setHelpOpen(true), true;
    if (!selected) return false;
    if (key === "o") return moves.openGitHub(), true;
    if (!deciding) return false;
    if (key === "p") return setPostSignal((count) => count + 1), true;
    if (key === "l") return later(), true;
    if (key === "a") return setAskSignal((count) => count + 1), true;
    return false;
  });

  const showsReview = selected && view && (deciding || opensReview(selected, view));
  return (
    <View ref={root} onLayout={(event) => setScreenWidth(event.nativeEvent.layout.width)} style={[styles.screen, resizing && styles.resizing]}>
      <View style={[styles.queue, { width: shownQueueWidth }]}>
        <View style={styles.queueHead}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={styles.heading}>Inbox</Text>
            <View style={{ flex: 1 }} />
            <Pressable accessibilityRole="button" accessibilityLabel="Keyboard shortcuts" {...tip("Keyboard shortcuts (?)")} onPress={() => setHelpOpen(true)} hitSlop={6} style={styles.helpButton}>
              <Icon name="CircleHelp" size={15} color={theme.colors.foregroundMuted} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Show as list" {...tip("Show as a list")} onPress={onShowList} hitSlop={6} style={styles.listButton}>
              <Icon name="List" size={14} color={theme.colors.foregroundMuted} />
              <Text style={styles.muted}>List</Text>
            </Pressable>
          </View>
          <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: 14 }}>
            {TABS.map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === item.id }}
                onPress={() => {
                  setTab(item.id);
                  setSelectedId(null);
                  lastIndex.current = 0;
                }}
                style={[styles.tab, tab === item.id && styles.tabActive]}
              >
                <Text style={[styles.tabText, tab === item.id && styles.tabTextActive]}>
                  {item.label} <Text style={styles.muted}>{tabs[item.id].length}</Text>
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
        {error ? <Text style={[styles.muted, { color: theme.colors.statusDanger, padding: 12 }]}>{error}</Text> : null}
        <ScrollView style={{ flex: 1 }}>
          {rows.length === 0 ? (
            <Text style={[styles.muted, { padding: 16 }]}>{tab === "decide" ? "Nothing to decide" : "Nothing here"}</Text>
          ) : (
            rows.map((run) => (
              <QueueRow key={run.id} run={run} decide={tab === "decide"} view={view!} hostLabel={hostCount > 1 ? labelOf(run.id) : null} theme={theme} styles={styles} selected={run === selected} putOff={isPutOff(run, deck.overrides)} inReview={chatFor(run, view!.runs, shown) !== null} revealPass={run === selected ? revealPass : 0} onPress={() => select(run)} />
            ))
          )}
        </ScrollView>
      </View>
      <ResizeHandle
        width={shownQueueWidth}
        theme={theme}
        onDragging={setResizing}
        onResize={(width) => setQueueWidth(clampQueueWidth(width, screenWidth))}
        onResized={(width) => rememberQueueWidth(clampQueueWidth(width, screenWidth))}
      />
      <View style={{ flex: 1, minWidth: 0 }}>
        {showsReview ? (
          // A run from another host shows that host's review: its calls go there, under the id it knows.
          <HostScopeProvider serverId={untag(selected.id).serverId}>
            <ReviewScreen
              key={selected.id}
              theme={theme}
              host={props.host}
              layout={props.layout}
              navigation={navigation}
              params={{ runId: untag(selected.id).id }}
              split={deciding ? { onPost: post, onLater: later, askSignal, postSignal } : undefined}
            />
          </HostScopeProvider>
        ) : selected && view ? (
          <View style={styles.empty}>
            {view.items[selected.itemKey]?.pr ? <AuthorLine theme={theme} pr={view.items[selected.itemKey]!.pr} at={selected.createdAt ?? selected.updatedAt} /> : null}
            <Text style={styles.emptyTitle}>{view.items[selected.itemKey]?.pr.title ?? selected.itemKey}</Text>
            <Text style={[styles.muted, { textAlign: "center", maxWidth: 480 }]}>{selected.reason ?? selected.state}</Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              {moves.openChat ? <Button theme={theme} label="Open chat" onPress={moves.openChat} /> : null}
              <Button theme={theme} label="Open on GitHub ↗" onPress={moves.openGitHub} />
            </View>
          </View>
        ) : (
          <View style={styles.empty}>
            <Icon name="CircleCheck" size={30} color={theme.colors.statusSuccess} />
            <Text style={styles.emptyTitle}>Nothing to decide</Text>
            {tabs.progress.length ? <Text style={styles.muted}>{tabs.progress.length} in progress</Text> : null}
            <Button theme={theme} label="Open list" primary onPress={onShowList} />
          </View>
        )}
      </View>
      <Modal title="Keyboard shortcuts" open={helpOpen} onOpenChange={setHelpOpen}>
        <Modal.Content>
          {SHORTCUTS.map((shortcut) => (
            <View key={shortcut.keys.join()} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={{ flexDirection: "row", gap: 4, width: 64 }}>
                {shortcut.keys.map((key) => (
                  <Text key={key} style={styles.kbd}>
                    {key}
                  </Text>
                ))}
              </View>
              <Text style={{ color: theme.colors.foreground, fontSize: 14, flex: 1 }}>{shortcut.what}</Text>
            </View>
          ))}
        </Modal.Content>
      </Modal>
    </View>
  );
}

/** The run detail's first line: who wrote the PR, which one it is, how long ago the run came. */
function AuthorLine({ theme, pr, at }: { theme: PluginTheme; pr: Pr; at: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Avatar theme={theme} login={pr.author} size={24} />
      <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600" }}>{pr.author || "?"}</Text>
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>
        · {prRefLabel(pr)} · {ago(at)}
      </Text>
    </View>
  );
}

function Button({ theme, label, onPress, primary }: { theme: PluginTheme; label: string; onPress(): void; primary?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, backgroundColor: primary ? theme.colors.accent : theme.colors.surface2, borderWidth: primary ? 0 : 1, borderColor: theme.colors.border }}>
      <Text style={{ color: primary ? theme.colors.accentForeground : theme.colors.foreground, fontWeight: "600", fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

/** `inReview`: a chat about its PR is in the sidebar, as the list's In review section has it. */
function QueueRow({ run, decide, view, hostLabel, theme, styles, selected, putOff, inReview, revealPass, onPress }: { run: Run; decide: boolean; view: InboxView; hostLabel: string | null; theme: PluginTheme; styles: SplitStyles; selected: boolean; putOff: boolean; inReview: boolean; revealPass: number; onPress(): void }) {
  const ref = useRef<View>(null);
  const reveal = useRevealInScroll();
  useEffect(() => {
    if (revealPass) reveal(ref.current);
  }, [revealPass, reveal]);
  const pr = view.items[run.itemKey]?.pr;
  const verdict = view.postable?.[run.id];
  const confidence = drafted(run)?.confidence ?? NaN;
  const reviewers = useMemo(() => (pr ? queueReviewers(pr) : []), [pr]);
  const blockers = pr ? queueBlockers(pr, reviewers, view.me) : [];
  return (
    <Pressable ref={ref} accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[styles.row, selected && styles.rowSelected]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Avatar theme={theme} login={pr?.author ?? ""} size={20} />
        <Text style={[styles.ref, { flex: 1 }]} numberOfLines={1}>
          {pr ? prRefLabel(pr) : run.itemKey}
          {pr && isMine(pr, view.me) ? "  ·  you" : ""}
        </Text>
        {hostLabel ? <HostTag theme={theme} label={hostLabel} /> : null}
        <Text style={styles.muted}>{ago(run.createdAt ?? run.updatedAt)}</Text>
      </View>
      <Text style={styles.rowTitle} numberOfLines={2}>
        {pr?.title ?? run.itemKey}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        {/* To decide shows the verdict (nothing while none is known); the other tabs show the run's state. */}
        {verdict && Number.isFinite(confidence) ? <VerdictPill theme={theme} verdict={verdict} confidence={confidence} /> : decide ? null : <Pill theme={theme} color={theme.colors.foregroundMuted} outlined>{run.state.replace("-", " ")}</Pill>}
        {inReview ? <Pill theme={theme} color={theme.colors.accent} outlined>in review</Pill> : null}
        {putOff ? <Pill theme={theme} color={theme.colors.foregroundMuted} outlined>later</Pill> : null}
        {pr ? <Text style={styles.muted}>{pr.additions + pr.deletions} lines</Text> : null}
        {reviewers.length ? <ReviewerStack theme={theme} reviewers={reviewers} me={view.me} size={20} max={3} /> : null}
        <BlockerIcons theme={theme} blockers={blockers} />
      </View>
    </Pressable>
  );
}

/** The queue column's right edge: drag it to resize the column. Screen readers adjust it in steps. */
function ResizeHandle(props: { width: number; theme: PluginTheme; onDragging(dragging: boolean): void; onResize(width: number): void; onResized(width: number): void }) {
  const [dragging, setDraggingState] = useState(false);
  const latest = useRef(props);
  latest.current = props;
  const setDragging = (next: boolean) => {
    setDraggingState(next);
    latest.current.onDragging(next);
  };
  const start = useRef(0);
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        start.current = latest.current.width;
        // The press that starts the drag may already have begun a selection.
        (globalThis as { getSelection?(): { removeAllRanges(): void } | null }).getSelection?.()?.removeAllRanges();
        setDragging(true);
      },
      onPanResponderMove: (_, gesture) => latest.current.onResize(start.current + gesture.dx),
      onPanResponderRelease: (_, gesture) => {
        setDragging(false);
        latest.current.onResized(start.current + gesture.dx);
      },
      onPanResponderTerminate: () => {
        setDragging(false);
        latest.current.onResized(latest.current.width);
      },
    }),
  ).current;
  const step = (delta: number) => {
    props.onResize(props.width + delta);
    props.onResized(props.width + delta);
  };
  return (
    <View
      {...responder.panHandlers}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Queue width"
      accessibilityValue={{ text: `${props.width} pixels` }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(event) => step(event.nativeEvent.actionName === "increment" ? 40 : -40)}
      // React Native's types allow only auto and pointer; react-native-web passes any CSS cursor through.
      style={{ width: 9, marginLeft: -5, marginRight: -4, zIndex: 1, alignItems: "center", cursor: "col-resize" as "pointer" }}
    >
      <View style={{ width: 2, flex: 1, backgroundColor: dragging ? props.theme.colors.accent : "transparent" }} />
    </View>
  );
}

type SplitStyles = ReturnType<typeof splitStyles>;

function splitStyles(theme: PluginTheme) {
  const { colors } = theme;
  return {
    screen: { flex: 1, flexDirection: "row" as const, backgroundColor: colors.surface0 },
    // Not in React Native's view types; react-native-web passes it to CSS, where the text inside inherits it.
    resizing: { userSelect: "none" } as ViewStyle,
    queue: { borderRightWidth: 1, borderRightColor: colors.border },
    queueHead: { paddingHorizontal: 14, paddingTop: 14, gap: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
    heading: { color: colors.foreground, fontSize: 16, fontWeight: "700" as const },
    listButton: { flexDirection: "row" as const, alignItems: "center" as const, gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: colors.surface2 },
    muted: { color: colors.foregroundMuted, fontSize: 12 },
    tab: { paddingBottom: 9, borderBottomWidth: 2, borderBottomColor: "transparent" },
    tabActive: { borderBottomColor: colors.foreground },
    tabText: { color: colors.foregroundMuted, fontSize: 13, fontWeight: "600" as const },
    tabTextActive: { color: colors.foreground },
    row: { gap: 4, paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: colors.border, borderLeftWidth: 2, borderLeftColor: "transparent" },
    rowSelected: { backgroundColor: colors.surface2, borderLeftColor: colors.accent },
    ref: { color: colors.foregroundMuted, fontSize: 12 },
    helpButton: { padding: 5, borderRadius: 6, backgroundColor: colors.surface2 },
    rowTitle: { color: colors.foreground, fontSize: 14, fontWeight: "600" as const, lineHeight: 19 },
    kbd: { color: colors.foreground, fontSize: 10, fontWeight: "700" as const, borderWidth: 1, borderColor: colors.border, borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1, backgroundColor: colors.surface2, overflow: "hidden" as const },
    empty: { flex: 1, alignItems: "center" as const, justifyContent: "center" as const, gap: 12, padding: 24 },
    emptyTitle: { color: colors.foreground, fontSize: 18, fontWeight: "700" as const, textAlign: "center" as const },
  };
}
