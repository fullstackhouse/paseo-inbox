import type { PluginTheme } from "@getpaseo/plugin";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Platform, Pressable, Text, View, type ViewStyle } from "react-native";
import { clampQueueWidth, isPutOff, splitTabs, type SplitTab } from "../shared/deck";
import { drafted, isMine, opensReview, type InboxView, type Run } from "../shared/inbox";
import type { Verdict } from "../shared/review";
import { useDeckActions, useDeckState } from "./deckActions";
import { useRevealInScroll } from "./hostUi";
import { useRunMoves } from "./InboxDeck";
import { rememberedQueueWidth, rememberQueueWidth } from "./queueWidth";
import { VerdictPill } from "./ReviewBrief";
import { ReviewScreen } from "./ReviewScreen";
import { ago, MONO, Pill } from "./ui";
import { useInbox } from "./useInbox";
import { useScreenKeys } from "./useScreenKeys";
import { useSnoozedWorkspaceIds } from "./workspaces";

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
  const { view, error } = useInbox();
  const snoozed = useSnoozedWorkspaceIds();
  const deck = useDeckState();
  const actions = useDeckActions();
  const [tab, setTab] = useState<SplitTab>("decide");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Where the selection was, so it stays in place when its run leaves the queue.
  const lastIndex = useRef(0);
  // Set by the keyboard, so the list scrolls the selected row into view; a click needs no scroll.
  const [revealPass, setRevealPass] = useState(0);
  const [askSignal, setAskSignal] = useState(0);
  const [postSignal, setPostSignal] = useState(0);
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
            <Pressable accessibilityRole="button" accessibilityLabel="Show as list" onPress={onShowList} hitSlop={6} style={styles.listButton}>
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
              <QueueRow key={run.id} run={run} view={view!} theme={theme} styles={styles} selected={run === selected} putOff={isPutOff(run, deck.overrides)} revealPass={run === selected ? revealPass : 0} onPress={() => select(run)} />
            ))
          )}
        </ScrollView>
        {Platform.OS === "web" ? (
          <View style={styles.keys}>
            {[
              ["J", "K", "move"],
              ["P", "post"],
              ["L", "later"],
              ["O", "GitHub"],
              ["A", "ask"],
            ].map((group) => (
              <View key={group.join()} style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                {group.slice(0, -1).map((key) => (
                  <Text key={key} style={styles.kbd}>
                    {key}
                  </Text>
                ))}
                <Text style={styles.keyText}>{group.at(-1)}</Text>
              </View>
            ))}
          </View>
        ) : null}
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
          <ReviewScreen
            key={selected.id}
            theme={theme}
            host={props.host}
            layout={props.layout}
            navigation={navigation}
            params={{ runId: selected.id }}
            split={deciding ? { onPost: post, onLater: later, askSignal, postSignal } : undefined}
          />
        ) : selected && view ? (
          <View style={styles.empty}>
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

function QueueRow({ run, view, theme, styles, selected, putOff, revealPass, onPress }: { run: Run; view: InboxView; theme: PluginTheme; styles: SplitStyles; selected: boolean; putOff: boolean; revealPass: number; onPress(): void }) {
  const ref = useRef<View>(null);
  const reveal = useRevealInScroll();
  useEffect(() => {
    if (revealPass) reveal(ref.current);
  }, [revealPass, reveal]);
  const pr = view.items[run.itemKey]?.pr;
  const verdict = view.postable?.[run.id];
  const confidence = Number(/· (\d+)%/.exec(drafted(run)?.detail ?? "")?.[1] ?? NaN);
  return (
    <Pressable ref={ref} accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[styles.row, selected && styles.rowSelected]}>
      <Text style={styles.ref} numberOfLines={1}>
        {pr ? `${pr.repo}#${pr.number}` : run.itemKey}
        {pr && isMine(pr, view.me) ? "  ·  you" : ""}
      </Text>
      <Text style={styles.rowTitle} numberOfLines={2}>
        {pr?.title ?? run.itemKey}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        {verdict && Number.isFinite(confidence) ? <VerdictPill theme={theme} verdict={verdict} confidence={confidence} /> : <Pill theme={theme} color={theme.colors.foregroundMuted} outlined>{run.state.replace("-", " ")}</Pill>}
        {putOff ? <Pill theme={theme} color={theme.colors.foregroundMuted} outlined>later</Pill> : null}
        <Text style={styles.muted}>
          {pr ? `${pr.additions + pr.deletions} lines · ` : ""}
          {ago(run.createdAt ?? run.updatedAt)}
        </Text>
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
    ref: { color: colors.foregroundMuted, fontSize: 12, fontFamily: MONO },
    rowTitle: { color: colors.foreground, fontSize: 14, fontWeight: "600" as const, lineHeight: 19 },
    keys: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 10, padding: 12, borderTopWidth: 1, borderTopColor: colors.border },
    kbd: { color: colors.foreground, fontSize: 10, fontWeight: "700" as const, fontFamily: MONO, borderWidth: 1, borderColor: colors.border, borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1, backgroundColor: colors.surface2, overflow: "hidden" as const },
    keyText: { color: colors.foregroundMuted, fontSize: 11 },
    empty: { flex: 1, alignItems: "center" as const, justifyContent: "center" as const, gap: 12, padding: 24 },
    emptyTitle: { color: colors.foreground, fontSize: 18, fontWeight: "700" as const, textAlign: "center" as const },
  };
}
