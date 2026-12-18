import type { PluginTheme } from "@getpaseo/plugin";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { Icon, Modal } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, PanResponder, Text, View, type ViewStyle } from "react-native";
import { clampQueueWidth } from "../shared/deck";
import { opensReview, type Run } from "../shared/inbox";
import { untag } from "../shared/hosts";
import type { Verdict } from "../shared/review";
import { useDeckActions } from "./deckActions";
import { InboxQueue, TextLink, useInboxQueue } from "./InboxQueue";
import { useRunMoves } from "./InboxDeck";
import { rememberedQueueWidth, rememberQueueWidth } from "./queueWidth";
import { ReviewScreen } from "./ReviewScreen";
import { RunDetail } from "./RunDetail";
import { HostScopeProvider } from "./rpc";
import { usePrefetchReview } from "./reviewCache";
import { useScreenKeys } from "./useScreenKeys";

/** Every key the split view answers to, for the shortcuts sheet (⋯ → Keyboard shortcuts, or ?). */
const SHORTCUTS: { keys: string[]; what: string }[] = [
  { keys: ["J", "K"], what: "Next / previous review (or ↓ ↑)" },
  { keys: ["P"], what: "Post the drafted verdict (6 seconds to undo)" },
  { keys: ["L"], what: "Later: put the review off" },
  { keys: ["O"], what: "Open on GitHub" },
  { keys: ["A"], what: "Ask the reviewer" },
  { keys: ["Esc"], what: "Leave Select mode, or clear the search" },
  { keys: ["?"], what: "This list" },
];

/**
 * The Inbox on a wide window: the queue on the left, the selected review (or run detail) on the right.
 * Posting or Later selects the next row, and the keyboard moves through the queue (J/K or arrows), posts
 * (P, after the same 6 seconds as the cards), puts off (L), opens GitHub (O) and asks the reviewer (A).
 */
export function InboxSplit(props: PluginScreenProps) {
  const { theme, navigation, layout } = props;
  // After Run now, Rerun or Review the right pane shows the PR's newest run, which may have a new id, unless
  // you moved to another row while the action ran. The row on screen, not the one last clicked, decides.
  const shownRef = useRef<string | null>(null);
  const q = useInboxQueue(props.host.id, "decide", { shownId: () => shownRef.current, onFollow: (run) => setSelectedId(run.id) });
  const { view, tab, rows } = q;
  const actions = useDeckActions();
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

  // A new tab starts at its first row.
  const shownTab = useRef(tab);
  if (shownTab.current !== tab) {
    shownTab.current = tab;
    lastIndex.current = 0;
  }
  const found = rows.findIndex((run) => run.id === selectedId);
  const index = found === -1 ? Math.min(lastIndex.current, rows.length - 1) : found;
  const selected = index >= 0 ? rows[index] : undefined;
  shownRef.current = selected?.id ?? null;
  lastIndex.current = Math.max(0, index);
  const moves = useRunMoves(selected, view, navigation, layout.compact);

  const select = (run: Run | undefined, fromKeyboard = false) => {
    if (!run) return;
    setSelectedId(run.id);
    if (fromKeyboard) setRevealPass((pass) => pass + 1);
  };
  const showTab = (next: typeof tab, runId: string | null = null) => {
    q.setTab(next);
    setSelectedId(runId);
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
    if (key === "Escape") {
      // Select mode stays while a bulk post runs: its footer shows the progress.
      if (q.selecting) return q.posting === null && q.stopSelecting(), true;
      if (q.query) return q.setQuery(""), true;
      return false;
    }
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
      <InboxQueue
        q={q}
        theme={theme}
        compact={false}
        selectedId={selected?.id ?? null}
        revealPass={revealPass}
        style={{ width: shownQueueWidth, borderRightWidth: 1, borderRightColor: theme.colors.border }}
        onOpen={(run) => select(run)}
        onShortcuts={() => setHelpOpen(true)}
      />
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
          <RunDetail
            key={selected.id}
            run={selected}
            view={view}
            theme={theme}
            navigation={navigation}
            compact={false}
            shown={q.shown}
            hostLabel={q.labelOf(selected.id)}
            refresh={q.refresh}
            pollNow={q.pollNow}
            onStarted={(run) => q.follow(run.itemKey, run.rule, run.id)}
          />
        ) : !view ? (
          q.error ? null : (
            <View style={styles.empty}>
              <ActivityIndicator color={theme.colors.foregroundMuted} accessibilityLabel="Loading" />
            </View>
          )
        ) : tab === "decide" && !q.search && !q.unconfigured && view ? (
          <View style={styles.empty}>
            <Icon name="CircleCheck" size={30} color={theme.colors.statusSuccess} />
            <Text style={styles.emptyTitle}>Nothing to decide</Text>
            {q.tabs.progress.length ? <TextLink theme={theme} label={`${q.tabs.progress.length} in progress`} onPress={() => showTab("progress")} /> : null}
          </View>
        ) : null}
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

function splitStyles(theme: PluginTheme) {
  const { colors } = theme;
  return {
    screen: { flex: 1, flexDirection: "row" as const, backgroundColor: colors.surface0 },
    // Not in React Native's view types; react-native-web passes it to CSS, where the text inside inherits it.
    resizing: { userSelect: "none" } as ViewStyle,
    kbd: { color: colors.foreground, fontSize: 10, fontWeight: "700" as const, borderWidth: 1, borderColor: colors.border, borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1, backgroundColor: colors.surface2, overflow: "hidden" as const },
    empty: { flex: 1, alignItems: "center" as const, justifyContent: "center" as const, gap: 12, padding: 24 },
    emptyTitle: { color: colors.foreground, fontSize: 18, fontWeight: "700" as const, textAlign: "center" as const },
  };
}
