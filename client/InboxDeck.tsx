import type { PluginTheme } from "@getpaseo/plugin";
import { useSettings, type PluginScreenProps } from "@getpaseo/plugin/client";
import { useRpc } from "./rpc";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Animated, PanResponder, Pressable, Text, View } from "react-native";
import { caughtUpLine, caughtUpTab, deckPosition, deckQueue, inReviewCount, stepCursor, mainAction, newCommits, otherVerdicts, putOffCount, releasedSwipe, waitingForRunNow, type CheckItem, type DeckCursor, type MainAction, type QueueTab } from "../shared/deck";
import { isMine, isUnconfigured, runNow, skipRun, type InboxView, type Run } from "../shared/inbox";
import { prRefLabel } from "../shared/pane";
import { queueChips, queueReviewers } from "../shared/prFacts";
import { effectiveVerdict, type Verdict } from "../shared/review";
import { inboxSettings } from "../shared/settings";
import { Avatar } from "./Avatar";
import { useDeckActions, useDeckState } from "./deckActions";
import { MoreMenu, useBlockPanelSwipes, type MenuEntry } from "./hostUi";
import { openInboxSettings, openReviewerChat, openScreen, REVIEW_SCREEN } from "./nav";
import { openUrl } from "./openUrl";
import { PeopleLine, StatusRow } from "./PrFacts";
import { CheckList, SinceYourReview, useBrief, useLiveHead, useRecap, VerdictPill } from "./ReviewBrief";
import { ago, MONO } from "./ui";
import { useAllInboxes } from "./hosts";

type Navigation = PluginScreenProps["navigation"];

/** Opens a run's review from the deck: posting there waits with Undo and comes back to the cards. */
export const openFromDeck = (runId: string, extra: Record<string, string> = {}) => openScreen({ screenId: REVIEW_SCREEN, params: { runId, from: "deck", ...extra } });

/** The ⋯ menu's moves and the card's links, shared by the cards and the split view. */
export function useRunMoves(run: Run | undefined, view: InboxView | null, navigation: Navigation, compact: boolean) {
  const rerun = useRpc(runNow);
  const dismiss = useRpc(skipRun);
  const { refresh } = useDeckActions();
  const pr = run ? view?.items[run.itemKey]?.pr : undefined;
  return {
    openGitHub: () => pr && openUrl(pr.url),
    openChat: run?.agentId && navigation ? () => openReviewerChat(navigation, { ...run, agentId: run.agentId! }, compact) : undefined,
    rerun: () => run && void rerun({ itemKey: run.itemKey, rule: run.rule }).then(refresh),
    dismiss: () => run && void dismiss({ itemKey: run.itemKey, rule: run.rule }).then(refresh),
  };
}

/**
 * Drafted reviews one card at a time, for a phone, laid out like the Asks deck: ✕, ‹ *2 of N* › and Undo on top,
 * the card (a brief of the review), and Later and the main button under it. The main button and swipe right post
 * the drafted verdict after 6 seconds with Undo; swipe left or Later puts the draft off on every device; ‹ and ›
 * move through the deck on this device only, saving nothing.
 */
export function InboxDeck({ theme, layout, navigation, hostId, onShowList }: { theme: PluginTheme; layout: PluginScreenProps["layout"]; navigation: Navigation; hostId: string; onShowList(tab: QueueTab): void }) {
  const { view, error, snoozed, shown, working, hostCount, labelOf } = useAllInboxes(hostId);
  const settings = useSettings(inboxSettings);
  const deck = useDeckState(view?.runs);
  const actions = useDeckActions();
  const [showPutOff, setShowPutOff] = useState(false);
  // A card swipe would otherwise open the app's sidebar or side panel on a phone.
  useBlockPanelSwipes?.(true);

  const options = { snoozed, shown, hidden: deck.hidden, overrides: deck.overrides, front: deck.front };
  const queue = view ? deckQueue(view.runs, { ...options, showPutOff }) : [];
  const putOff = view ? putOffCount(view.runs, options) : 0;
  const inReview = view ? inReviewCount(view.runs, options) : 0;
  const index = deckPosition(queue, deck.cursor);
  const top = queue[index];
  const back = stepCursor(queue, deck.cursor, -1);
  const forward = stepCursor(queue, deck.cursor, 1);
  // A posted or put-off card leaves its place to the one after it: that card is on screen now.
  useEffect(() => {
    if (top) actions.show({ id: top.id, index });
  }, [top?.id, index, actions]);
  const styles = useMemo(() => deckStyles(theme), [theme]);
  // Settings win once they hold rules; a legacy inbox.json shows up as review rules in the view.
  const unconfigured = settings.status === "ready" && isUnconfigured(settings.values) && !view?.reviewRules?.length && !view?.runs.length;

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Show the queue" onPress={() => onShowList("decide")} style={styles.headerIcon}>
          <Icon name="X" size={22} color={theme.colors.foreground} />
        </Pressable>
        {top ? (
          <View style={styles.pager}>
            <Pager theme={theme} icon="ChevronLeft" label="Back" target={back} onPress={actions.show} />
            <Text style={styles.position} numberOfLines={1}>{`${index + 1} of ${queue.length}`}</Text>
            <Pager theme={theme} icon="ChevronRight" label="Next" target={forward} onPress={actions.show} />
          </View>
        ) : (
          <Text style={styles.count} numberOfLines={1}>
            {unconfigured ? "" : `${queue.length} drafts`}
          </Text>
        )}
        <Pressable accessibilityRole="button" accessibilityLabel="Undo" accessibilityState={{ disabled: !deck.canUndo }} disabled={!deck.canUndo} onPress={actions.undoLast} style={styles.headerIcon}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, opacity: deck.canUndo ? 1 : 0.45 }}>
            <Icon name="Undo2" size={15} color={deck.canUndo ? theme.colors.accent : theme.colors.foregroundMuted} />
            <Text style={[styles.undo, !deck.canUndo && { color: theme.colors.foregroundMuted }]}>Undo</Text>
          </View>
        </Pressable>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!view ? (
        error ? null : (
          <View style={styles.empty}>
            <ActivityIndicator color={theme.colors.foregroundMuted} accessibilityLabel="Loading" />
          </View>
        )
      ) : top ? (
        <DeckCard
          key={top.id}
          run={top}
          view={view}
          theme={theme}
          compact={layout.compact}
          navigation={navigation}
          hostLabel={hostCount > 1 ? labelOf(top.id) : null}
          hasNext={queue.length > 1}
          revising={Boolean(top.workspaceId && working.has(top.workspaceId))}
          styles={styles}
          onLater={() => actions.later(top)}
          onPost={(verdict, as) => {
            const number = view.items[top.itemKey]?.pr.number ?? 0;
            actions.postLater(top, number, verdict, as);
          }}
        />
      ) : (
        <CaughtUp
          theme={theme}
          styles={styles}
          unconfigured={unconfigured}
          line={caughtUpLine(view.runs, putOff, inReview)}
          putOff={putOff}
          onList={() => onShowList(caughtUpTab(putOff, inReview, waitingForRunNow(view.runs).length))}
          onShowPutOff={() => setShowPutOff(true)}
        />
      )}
    </View>
  );
}

/** Back or Next in the header; off at either end of the deck. */
function Pager({ theme, icon, label, target, onPress }: { theme: PluginTheme; icon: string; label: string; target: DeckCursor | null; onPress(cursor: DeckCursor): void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !target }} disabled={!target} onPress={() => target && onPress(target)} style={{ minWidth: 40, minHeight: 44, alignItems: "center", justifyContent: "center", opacity: target ? 1 : 0.35 }}>
      <Icon name={icon} size={20} color={theme.colors.foreground} />
    </Pressable>
  );
}

/** C3: no drafts left to decide, what is still moving, and the way to the queue (To decide while drafts or runs to start wait there, else History) or the put-off drafts. */
function CaughtUp({ theme, styles, unconfigured, line, putOff, onList, onShowPutOff }: { theme: PluginTheme; styles: DeckStyles; unconfigured: boolean; line: string; putOff: number; onList(): void; onShowPutOff(): void }) {
  if (unconfigured) {
    return (
      <View style={styles.empty}>
        <Icon name="Settings" size={30} color={theme.colors.foregroundMuted} />
        <Text style={styles.emptyTitle}>Inbox has no rules yet</Text>
        <Text style={styles.emptyLine}>Add a rule to start getting drafted reviews.</Text>
        <Pressable accessibilityRole="button" onPress={openInboxSettings} style={[styles.bigButton, styles.mainButton, styles.emptyButton]}>
          <Text style={styles.mainText}>Open settings</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <View style={styles.empty}>
      <Icon name="CircleCheck" size={34} color={theme.colors.statusSuccess} />
      <Text style={styles.emptyTitle}>No drafts to decide</Text>
      {line ? <Text style={styles.emptyLine}>{line}</Text> : null}
      <Pressable accessibilityRole="button" onPress={onList} style={[styles.bigButton, styles.mainButton, styles.emptyButton]}>
        <Text style={styles.mainText}>Open list</Text>
      </Pressable>
      {putOff ? (
        <Pressable accessibilityRole="button" onPress={onShowPutOff} style={[styles.bigButton, styles.laterButton, styles.emptyButton]}>
          <Text style={styles.laterText}>Show put-off drafts</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** The drag labels repeat the footer, so screen readers skip them. */
const stampProps = { accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants" as const, "aria-hidden": true };

function DeckCard(props: {
  run: Run;
  view: InboxView;
  theme: PluginTheme;
  compact: boolean;
  navigation: Navigation;
  /** The run's host, when the Inbox shows more than one. */
  hostLabel: string | null;
  hasNext: boolean;
  revising: boolean;
  styles: DeckStyles;
  onLater(): void;
  onPost(verdict: Verdict, as?: Verdict): void;
}) {
  const { run, view, theme, styles, revising } = props;
  const pr = view.items[run.itemKey]?.pr;
  const own = isMine(pr, view.me);
  const { draft, brief, loading } = useBrief(run);
  const recap = useRecap(run, draft);
  const liveHead = useLiveHead(pr);
  const stale = newCommits(run, liveHead ? { headSha: liveHead } : pr);
  const verdict: Verdict | null = draft && !draft.postedUrl ? effectiveVerdict(draft, own) : (view.postable?.[run.id] ?? null);
  const main: MainAction = mainAction({ verdict: loading ? null : verdict, stale, revising });
  const moves = useRunMoves(run, view, props.navigation, props.compact);
  const [width, setWidth] = useState(360);
  const pan = useRef(new Animated.Value(0)).current;

  const openReview = (extra: Record<string, string> = {}) => openFromDeck(run.id, extra);
  const openAt = (item: CheckItem) => openReview({ file: item.where.replace(/:\d+$/, "") });

  // The responder is made once; it reads what changes through this ref.
  const latest = useRef({ width, main, onLater: props.onLater, onPost: props.onPost });
  latest.current = { width, main, onLater: props.onLater, onPost: props.onPost };
  const springBack = () => Animated.spring(pan, { toValue: 0, useNativeDriver: false, bounciness: 6 }).start();
  const flyOut = (direction: 1 | -1, then: () => void) => Animated.timing(pan, { toValue: direction * latest.current.width * 1.4, duration: 180, useNativeDriver: false }).start(() => then());
  const post = () => {
    const action = latest.current.main;
    if (action.kind !== "post") return springBack();
    flyOut(1, () => latest.current.onPost(action.verdict));
  };
  const later = () =>
    flyOut(-1, () => {
      latest.current.onLater();
      pan.setValue(0);
    });
  // Horizontal drags only, so the card's body still scrolls vertically.
  const horizontal = (gesture: { dx: number; dy: number }) => Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5;
  const responder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, gesture) => horizontal(gesture),
      onMoveShouldSetPanResponder: (_, gesture) => horizontal(gesture),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, gesture) => pan.setValue(gesture.dx),
      onPanResponderRelease: (_, gesture) => {
        const direction = releasedSwipe(gesture.dx, gesture.vx, latest.current.width, latest.current.main.kind === "post");
        if (direction === "left") return later();
        if (direction === "right") return post();
        springBack();
      },
      onPanResponderTerminate: () => springBack(),
    }),
  ).current;

  const reach = width * 0.3;
  const rotate = pan.interpolate({ inputRange: [-width, 0, width], outputRange: ["-6deg", "0deg", "6deg"] });
  const laterOpacity = pan.interpolate({ inputRange: [-reach, 0], outputRange: [1, 0], extrapolate: "clamp" });
  const postOpacity = pan.interpolate({ inputRange: [0, reach], outputRange: [0, 1], extrapolate: "clamp" });

  const menu: MenuEntry[] = [
    ...(draft && main.kind === "post" ? otherVerdicts(draft, own).map((item) => ({ id: `as-${item.verdict}`, label: item.hint ? `${item.label} (${item.hint})` : item.label, icon: "Check", onSelect: () => flyOut(1, () => props.onPost(item.verdict, item.verdict)) })) : []),
    { id: "github", label: "Open on GitHub ↗", icon: "ExternalLink", onSelect: moves.openGitHub },
    ...(moves.openChat ? [{ id: "chat", label: "Open the reviewer's chat", icon: "MessageSquare", onSelect: moves.openChat }] : []),
    { id: "rerun", label: "Rerun", icon: "RefreshCw", onSelect: moves.rerun },
    { id: "sep", separator: true },
    { id: "dismiss", label: "Dismiss", icon: "Trash2", destructive: true, onSelect: moves.dismiss },
  ];
  const kind = draft?.recap || run.round ? "Re-review" : "Review";
  const lines = pr ? pr.additions + pr.deletions : null;
  // Blockers come before the verdict, so a swipe that posts happens after you've seen them.
  const reviewers = pr ? queueReviewers(pr) : [];
  const chips = pr ? queueChips(pr, reviewers) : [];

  return (
    <View style={styles.cardSlot}>
      <View style={styles.stack}>
        {props.hasNext ? <View style={styles.behind} /> : null}
        <Animated.View {...responder.panHandlers} onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={[styles.card, { transform: [{ translateX: pan }, { rotate }] }]}>
          <View style={styles.band}>
            <View style={styles.kindRow}>
              <Avatar theme={theme} login={pr?.author ?? ""} size={24} />
              <Text style={styles.kind}>{kind}</Text>
              <Text style={styles.ref} numberOfLines={1}>
                {pr ? prRefLabel(pr) : run.itemKey}
              </Text>
            </View>
            <Text style={styles.age} numberOfLines={1}>
              {own ? "you" : (pr?.author ?? "")} · {ago(run.createdAt ?? run.updatedAt)}
              {props.hostLabel ? ` · ${props.hostLabel}` : ""}
            </Text>
          </View>
          <ScrollView style={{ flex: 1 }}>
            {/* The host ScrollView drops `gap` on its content container, so the spacing lives on this View. */}
            <View style={styles.body}>
            <Text style={styles.title}>{pr?.title ?? run.itemKey}</Text>
            <Text style={styles.facts}>
              {[lines !== null ? `${lines} lines` : "", pr ? `${pr.files.length} file${pr.files.length === 1 ? "" : "s"}` : "", pr?.isDraft ? "draft PR" : ""].filter(Boolean).join(" · ")}
            </Text>
            {chips.length ? <StatusRow theme={theme} chips={chips} onOpen={() => openReview({ tab: "github" })} /> : null}
            {pr && reviewers.length ? <PeopleLine theme={theme} facts={undefined} reviewers={reviewers} me={view.me} url={pr.url} onOpenUrl={openUrl} /> : null}
            {draft && verdict ? (
              <View style={styles.verdictRow}>
                <VerdictPill theme={theme} verdict={verdict} confidence={draft.confidence} />
                {brief?.reason ? <Text style={styles.reason}>{brief.reason}</Text> : null}
              </View>
            ) : null}
            {main.kind !== "post" && main.why ? (
              <View style={styles.note}>
                <Icon name="RefreshCw" size={14} color={theme.colors.statusWarning} />
                <Text style={styles.noteText}>{main.why}</Text>
              </View>
            ) : null}
            {revising || !draft ? (
              !draft && !loading ? <Text style={styles.excerpt}>{run.reason ?? "No review draft for this run."}</Text> : null
            ) : (
              <>
                <SinceYourReview theme={theme} draft={draft} recap={recap} />
                {brief?.excerpt ? <Text style={styles.excerpt}>{brief.excerpt}</Text> : null}
                {brief ? <CheckList theme={theme} items={brief.check} onOpen={openAt} /> : null}
              </>
            )}
            </View>
          </ScrollView>
          <View style={styles.second}>
            <Pressable accessibilityRole="button" hitSlop={6} onPress={() => openReview()}>
              <Text style={styles.link}>Open review</Text>
            </Pressable>
            {!revising && draft ? (
              <Pressable accessibilityRole="button" hitSlop={6} onPress={() => openReview({ ask: "summary" })}>
                <Text style={styles.link}>Ask the reviewer</Text>
              </Pressable>
            ) : null}
            <View style={{ flex: 1 }} />
            <MoreMenu items={menu} theme={theme} />
          </View>
          <Animated.View {...stampProps} style={[styles.stamp, styles.stampLeft, { opacity: laterOpacity }]}>
            <Text style={styles.stampText}>Later</Text>
          </Animated.View>
          {main.kind === "post" ? (
            <Animated.View {...stampProps} style={[styles.stamp, styles.stampRight, { opacity: postOpacity }]}>
              <Text style={[styles.stampText, { color: theme.colors.accent }]} numberOfLines={2}>
                {main.label}
              </Text>
            </Animated.View>
          ) : null}
        </Animated.View>
      </View>
      <View style={styles.footer}>
        <Pressable accessibilityRole="button" accessibilityLabel="Later" onPress={later} style={[styles.bigButton, styles.laterButton]}>
          <Text style={styles.laterText}>Later</Text>
        </Pressable>
        {main.kind === "none" ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={main.label}
            onPress={main.kind === "post" ? post : () => openReview()}
            style={[styles.bigButton, main.kind === "post" ? styles.mainButton : styles.openButton, { flex: 2 }]}
          >
            <Text style={main.kind === "post" ? styles.mainText : styles.laterText} numberOfLines={1}>
              {main.label}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

type DeckStyles = ReturnType<typeof deckStyles>;

function deckStyles(theme: PluginTheme) {
  const { colors } = theme;
  const column = { width: "100%" as const, maxWidth: 560, alignSelf: "center" as const };
  return {
    screen: { flex: 1, backgroundColor: colors.surface0, padding: 12, paddingTop: 4, gap: 10 },
    header: { ...column, flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "space-between" as const, minHeight: 48 },
    headerIcon: { minWidth: 44, minHeight: 44, alignItems: "center" as const, justifyContent: "center" as const, paddingHorizontal: 6 },
    // Centered on the screen, not between the side buttons, which differ in width.
    pager: { position: "absolute" as const, left: 84, right: 84, flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "center" as const, gap: 4 },
    position: { color: colors.foreground, fontSize: 17, fontWeight: "700" as const, fontVariant: ["tabular-nums" as const] },
    count: { position: "absolute" as const, left: 96, right: 96, textAlign: "center" as const, color: colors.foreground, fontSize: 17, fontWeight: "700" as const, pointerEvents: "none" as const },
    undo: { color: colors.accent, fontSize: 15, fontWeight: "600" as const },
    error: { ...column, color: colors.statusDanger, fontSize: 13 },
    cardSlot: { ...column, flex: 1, gap: 14 },
    stack: { flex: 1, paddingBottom: 8 },
    card: { flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 18, backgroundColor: colors.surface1, overflow: "hidden" as const },
    behind: { position: "absolute" as const, left: 14, right: 14, bottom: 0, height: 40, borderWidth: 1, borderColor: colors.border, borderRadius: 18, backgroundColor: colors.surface2 },
    band: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, paddingVertical: 11, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface2 },
    kindRow: { flex: 1, flexDirection: "row" as const, alignItems: "center" as const, gap: 6, minWidth: 0 },
    kind: { color: colors.foreground, fontSize: 14, fontWeight: "700" as const, flexShrink: 0 },
    ref: { color: colors.foregroundMuted, fontSize: 12, fontFamily: MONO, flexShrink: 1 },
    age: { color: colors.foregroundMuted, fontSize: 12 },
    body: { padding: 16, gap: 12 },
    title: { color: colors.foreground, fontSize: 19, lineHeight: 25, fontWeight: "700" as const },
    facts: { color: colors.foregroundMuted, fontSize: 13, marginTop: -4 },
    verdictRow: { gap: 6, alignItems: "flex-start" as const },
    reason: { color: colors.foreground, fontSize: 14, lineHeight: 20 },
    note: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, padding: 10, borderRadius: 10, backgroundColor: colors.surface2 },
    noteText: { flex: 1, color: colors.foreground, fontSize: 14 },
    excerpt: { color: colors.foreground, fontSize: 14, lineHeight: 21 },
    second: { flexDirection: "row" as const, alignItems: "center" as const, gap: 16, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border },
    link: { color: colors.foreground, fontSize: 14, fontWeight: "600" as const },
    stamp: { position: "absolute" as const, pointerEvents: "none" as const, top: 56, maxWidth: "60%" as const, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 8, borderWidth: 2, backgroundColor: colors.surface2 },
    stampLeft: { right: 20, borderColor: colors.foregroundMuted },
    stampRight: { left: 20, borderColor: colors.accent },
    stampText: { color: colors.foreground, fontSize: 16, fontWeight: "700" as const },
    footer: { flexDirection: "row" as const, gap: 12 },
    bigButton: { flex: 1, minHeight: 52, borderRadius: 14, alignItems: "center" as const, justifyContent: "center" as const, paddingHorizontal: 16 },
    laterButton: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border },
    laterText: { color: colors.foreground, fontSize: 16, fontWeight: "600" as const },
    mainButton: { backgroundColor: colors.accent },
    openButton: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.accent },
    mainText: { color: colors.accentForeground, fontSize: 16, fontWeight: "600" as const },
    empty: { flex: 1, alignItems: "center" as const, justifyContent: "center" as const, gap: 10, padding: 24 },
    emptyTitle: { color: colors.foreground, fontSize: 20, fontWeight: "700" as const },
    emptyLine: { color: colors.foregroundMuted, fontSize: 14 },
    emptyButton: { flex: 0, alignSelf: "stretch" as const, maxWidth: 360, width: "100%" as const, marginTop: 4 },
  };
}
