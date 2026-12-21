import type { PluginTheme } from "@getpaseo/plugin";
import { useSettings } from "@getpaseo/plugin/client";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView as HorizontalScroll, Text, TextInput, View, type ViewStyle } from "react-native";
import { bulkPostNote, failureText, firstMatchTab, followStep, followTarget, isPutOff, newCommits, queueNotice, queueTabs, renderedRows, rowVerdict, ROWS_PAGE, runPill, shownTabs, whoseTabCounts, WHOSE_LABELS, type BulkFailure, type PillTone, type QueueTab } from "../shared/deck";
import { addPr, bulkPostable, chatFor, isMine, isUnconfigured, listedRuns, matchesQuery, type InboxView, type Run, type Whose } from "../shared/inbox";
import { prRefLabel } from "../shared/pane";
import { queueBlockers, queueReviewers } from "../shared/prFacts";
import { inboxSettings } from "../shared/settings";
import { Avatar } from "./Avatar";
import { CategoryPicker } from "./CategoryPicker";
import { useDeckState } from "./deckActions";
import { useAllInboxes } from "./hosts";
import { ActionMenu, useRevealInScroll, type MenuEntry } from "./hostUi";
import { openInboxSettings } from "./nav";
import { BlockerIcons, ReviewerStack } from "./PrFacts";
import { VerdictPill } from "./ReviewBrief";
import { usePostReview } from "./reviewCache";
import { useRpc } from "./rpc";
import { ago, agoText, HostTag, Pill } from "./ui";

/** How long typing waits before the search filters the tabs, switches tab and moves the selection. */
const SEARCH_DEBOUNCE_MS = 200;

/** The pane that shows the queue's runs: how it shows a run the queue followed. */
export interface QueuePane {
  onFollow(run: Run): void;
}

/**
 * The Inbox queue's state, for the split view's column and the phone list: every host's runs in the tabs,
 * the search (which covers every tab and host and ignores the filter and the project category), the
 * Everyone / To review / Mine filter, and Select mode's bulk post. After Run now, Rerun or Review it goes to
 * the run they started, and `pane` shows it.
 */

export function useInboxQueue(hostId: string, initialTab: QueueTab = "decide", pane?: QueuePane) {
  const inbox = useAllInboxes(hostId);
  const { everyRun: view, snoozed, shown, category, refresh } = inbox;
  const deck = useDeckState(view?.runs);
  const settings = useSettings(inboxSettings);
  const add = useRpc(addPr);
  const post = usePostReview();
  const [query, setQueryText] = useState("");
  // The query the tabs use: typing settles for a moment first, so a keystroke doesn't switch the row and load a review.
  const [search, setSearch] = useState("");
  const [whose, setWhose] = useState<Whose>("all");
  const [tab, setTab] = useState<QueueTab>(initialTab);
  const [adding, setAdding] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [posting, setPosting] = useState<string | null>(null);
  const [bulkNote, setBulkNote] = useState<string | null>(null);
  // After Run now, Rerun or Review: the PR (and rule) whose newest run the queue goes to once the list shows it.
  const [followed, setFollowed] = useState<{ itemKey: string; rule?: string; at: number } | null>(null);
  // Your own moves (a row, a tab, the search, the filter, a run's detail): a follow skips once one happened
  // after its button was pressed. The queue's own changes (a search the follow sets, a refresh) don't count.
  const moves = useRef(0);
  const noteMove = () => {
    moves.current += 1;
  };
  const paneRef = useRef(pane);
  paneRef.current = pane;
  // The tab the next search opens instead of its first match: a followed run's.
  const searchTab = useRef<QueueTab | null>(null);

  useEffect(() => {
    const next = query.trim();
    if (!next) return setSearch("");
    const timer = setTimeout(() => setSearch(next), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);
  const applyQuery = (text: string) => {
    setQueryText(text);
    setActionError(null);
  };
  /** The search field: what you type. */
  const setQuery = (text: string) => {
    noteMove();
    applyQuery(text);
  };
  /** Sets the query and searches it at once (the queue's own change: not a move). */
  const searchNow = (text: string) => {
    applyQuery(text);
    setSearch(text.trim());
  };
  const options = useMemo(() => ({ snoozed, hidden: deck.hidden, overrides: deck.overrides }), [snoozed, deck.hidden, deck.overrides]);
  const tabs = useMemo(() => {
    if (!view) return queueTabs([]);
    // The latest run per PR and rule first, then the search: an older run's reason doesn't bring its PR back.
    const all = queueTabs(listedRuns(whose, view, search, category.passes), { ...options, searching: Boolean(search) });
    if (!search) return all;
    const match = (run: Run) => matchesQuery(run, view.items[run.itemKey]?.pr, search);
    return { decide: all.decide.filter(match), progress: all.progress.filter(match), history: all.history.filter(match), dismissed: all.dismissed.filter(match) };
  }, [view, whose, search, category, options]);
  const matches = tabs.decide.length + tabs.progress.length + tabs.history.length + tabs.dismissed.length;
  // A search opens the first tab with a match; clearing it keeps the tab you are on.
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  useEffect(() => {
    if (!search) return;
    setTab(searchTab.current ?? firstMatchTab(tabsRef.current));
    searchTab.current = null;
  }, [search]);
  const rows = tabs[tab];
  useEffect(() => {
    if (!followed || !view) return;
    const step = followStep(view.runs, followed, moves.current, tabsRef.current);
    setFollowed(null);
    if (step.kind === "stay") return;
    // The list didn't bring the run (it failed, or is behind): In progress is where a started run goes.
    if (step.kind === "progress") return setTab("progress");
    // A run the filter, the category or the search would hide gets a search for its PR, which shows it.
    if (step.query !== null && step.query !== search) {
      searchTab.current = step.tab;
      searchNow(step.query);
    }
    setTab(step.tab);
    paneRef.current?.onFollow(step.run);
    // `search` is read as it is when the list lands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [followed, view]);
  /**
   * Call when the button is pressed; call what it returns after the action's refresh. The queue then goes to the
   * PR's newest run (of `rule`), unless you moved in between.
   */
  const startFollow = () => {
    const at = moves.current;
    return (itemKey: string, rule?: string) => setFollowed({ itemKey, rule, at });
  };
  // The filter's numbers count To decide and In progress as its tabs would show them.
  const counts = useMemo(() => (view?.me ? whoseTabCounts(view, category.passes, options) : null), [view, category, options]);
  // Posts waiting out their Undo, or on their way, that the search matches: in no tab, but not to review again.
  const postingMatches = useMemo(() => (view && search ? view.runs.filter((run) => deck.hidden.has(run.id) && matchesQuery(run, view.items[run.itemKey]?.pr, search)).length : 0), [view, search, deck.hidden]);
  // Decisions whose PR has a chat in the sidebar; only To decide marks them.
  const inReview = useMemo(() => new Set(view && tab === "decide" ? rows.filter((run) => chatFor(run, view.runs, shown) !== null).map((run) => run.id) : []), [view, tab, rows, shown]);
  const hiddenByFilter = useMemo(() => Boolean(view && whose !== "all" && queueTabs(listedRuns("all", view, "", category.passes), options).decide.length), [view, whose, category, options]);
  // Settings win once they hold rules; a legacy inbox.json shows up as review rules in the view.
  const unconfigured = settings.status === "ready" && isUnconfigured(settings.values) && !view?.reviewRules?.length && !view?.runs.length;
  const notice = view ? queueNotice({ tab, rows: rows.length, query: search, matches, posting: postingMatches, whose, hiddenByFilter, unconfigured, paused: view?.idle === "paused" }) : null;

  // Select mode: drafts in To decide (as the filter shows them) with no chat about their PR in the sidebar.
  const candidates = useMemo(() => (view ? tabs.decide.filter((run) => bulkPostable(run, view.runs, shown)) : []), [view, tabs, shown]);
  // A run posted, dismissed or re-drafted elsewhere drops out of the selection.
  const selected = candidates.filter((run) => picked.has(run.id));

  const changeTab = (next: QueueTab) => {
    noteMove();
    setTab(next);
  };
  const togglePick = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const startSelecting = () => {
    setSelecting(true);
    // Select mode opens To decide: a tab you chose, so a Rerun landing after it leaves it there.
    noteMove();
    setTab("decide");
    setBulkNote(null);
    setPicked(new Set());
  };
  const stopSelecting = () => {
    setSelecting(false);
    setPicked(new Set());
  };
  const pickAll = () => setPicked(selected.length === candidates.length ? new Set() : new Set(candidates.map((run) => run.id)));

  /**
   * One `inbox.review_post` per run, in order. A draft the PR moved past isn't sent: the review screen
   * shows why it waits. What didn't post stays selected.
   */
  const postSelected = async () => {
    if (!view) return;
    setBulkNote(null);
    const failures: BulkFailure[] = [];
    for (const [index, run] of selected.entries()) {
      setPosting(`Posting ${index + 1} of ${selected.length}…`);
      const pr = view.items[run.itemKey]?.pr;
      const label = pr ? prRefLabel(pr) : run.itemKey;
      if (newCommits(run, pr)) {
        failures.push({ label, stale: true });
        continue;
      }
      try {
        await post({ runId: run.id });
        setPicked((prev) => new Set([...prev].filter((id) => id !== run.id)));
      } catch (caught) {
        failures.push({ label, error: failureText(caught) });
      }
    }
    setPosting(null);
    setBulkNote(bulkPostNote(selected.length, failures));
    if (!failures.length) stopSelecting();
    await refresh();
  };

  /** Review on a pasted PR link with no run: queues one with the manual rule, then goes to it (In progress, or History without a clone). */
  const reviewLink = async () => {
    const follow = startFollow();
    const at = moves.current;
    setAdding(true);
    setActionError(null);
    try {
      const { itemKey } = await add({ ref: search });
      // Clear the link, unless you typed or moved while it was queued: that stays as you left it.
      if (moves.current === at) searchNow("");
      await refresh();
      follow(itemKey);
    } catch (caught) {
      setActionError(failureText(caught));
    } finally {
      setAdding(false);
    }
  };

  return {
    ...inbox,
    view,
    deck,
    query,
    setQuery,
    /** Enter in the search field: searches what is typed now, and reviews a pasted link the tabs already searched with no run. */
    submitSearch: () => {
      if (query.trim() !== search) return setSearch(query.trim());
      if (notice?.kind === "link") void reviewLink();
    },
    search,
    whose,
    setWhose: (next: Whose) => {
      noteMove();
      setWhose(next);
    },
    counts,
    tab,
    setTab: changeTab,
    tabs,
    shownTabs: shownTabs(tabs, tab, Boolean(search)),
    rows,
    notice,
    unconfigured,
    adding,
    reviewLink,
    startFollow,
    noteMove,
    inReview,
    actionError,
    dismissActionError: () => setActionError(null),
    selecting,
    startSelecting,
    stopSelecting,
    candidates,
    selected,
    picked,
    togglePick,
    pickAll,
    posting,
    postSelected,
    bulkNote,
    dismissBulkNote: () => setBulkNote(null),
  };
}

export type InboxQueueState = ReturnType<typeof useInboxQueue>;

/**
 * The queue: its head (Inbox, Cards on a phone, the filter, ⋯), the search field, the tabs, banners and
 * rows, and Select mode's footer. The split view's left column and the phone list at full width.
 */
export function InboxQueue({
  q,
  theme,
  compact,
  selectedId,
  revealPass,
  style,
  onOpen,
  onShowCards,
  onShortcuts,
}: {
  q: InboxQueueState;
  theme: PluginTheme;
  compact: boolean;
  /** The row the split view shows on the right; none on a phone. */
  selectedId?: string | null;
  revealPass?: number;
  style?: ViewStyle;
  onOpen(run: Run): void;
  onShowCards?(): void;
  /** Opens the keyboard shortcuts sheet; wide windows only. */
  onShortcuts?(): void;
}) {
  const styles = useMemo(() => queueStyles(theme), [theme]);
  const { view } = q;
  const errors = [q.error, ...(view?.errors ?? [])].filter((message): message is string => Boolean(message));
  // A long tab (History) renders a page at a time; the selected row always renders.
  const [limit, setLimit] = useState(ROWS_PAGE);
  useEffect(() => setLimit(ROWS_PAGE), [q.tab, q.search]);
  const rendered = renderedRows(q.rows.length, limit, q.rows.findIndex((run) => run.id === selectedId));
  const filterItems: MenuEntry[] = (["all", "review", "mine"] as const).map((whose) => ({
    id: `whose-${whose}`,
    label: q.counts ? `${WHOSE_LABELS[whose]} · ${q.counts[whose]}` : WHOSE_LABELS[whose],
    selected: q.whose === whose,
    onSelect: () => q.setWhose(whose),
  }));
  const moreItems: MenuEntry[] = [
    {
      id: "poll",
      label: q.polling ? "Polling…" : view?.lastPollAt ? `Poll now · polled ${agoText(view.lastPollAt)}` : "Poll now",
      icon: "RefreshCw",
      disabled: q.polling,
      onSelect: () => void q.pollNow(),
    },
    { id: "select", label: "Select drafts to post", icon: "SquareCheck", disabled: !q.candidates.length, onSelect: q.startSelecting },
    ...(onShortcuts ? [{ id: "shortcuts", label: "Keyboard shortcuts (?)", icon: "Keyboard", onSelect: onShortcuts }] : []),
    { id: "settings", label: "Settings", icon: "Settings", onSelect: openInboxSettings },
  ];
  const reviewLink = () => void q.reviewLink();
  const notice = q.notice;
  const deciding = q.tab === "decide";

  return (
    <View style={[styles.queue, style]}>
      <View style={styles.head}>
        <View style={styles.headRow}>
          <Text style={styles.heading}>Inbox</Text>
          <View style={{ flex: 1 }} />
          <CategoryPicker />
          {onShowCards ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Show as cards" onPress={onShowCards} hitSlop={6} style={styles.headButton}>
              <Icon name="GalleryVerticalEnd" size={14} color={theme.colors.foreground} />
              <Text style={styles.headButtonText}>Cards</Text>
            </Pressable>
          ) : null}
          {q.counts ? <ActionMenu items={filterItems} icon="Funnel" label={q.whose === "all" ? undefined : WHOSE_LABELS[q.whose]} accessibilityLabel={`Show: ${WHOSE_LABELS[q.whose]}`} theme={theme} /> : null}
          <ActionMenu items={moreItems} icon="Ellipsis" accessibilityLabel="More" theme={theme} />
        </View>
        <SearchField q={q} theme={theme} styles={styles} />
        <TabRow q={q} theme={theme} styles={styles} />
      </View>
      {errors.map((message, index) => (
        <View key={`poll-${index}`} style={[styles.banner, styles.bannerDanger]}>
          <Icon name="CircleAlert" size={15} color={theme.colors.statusDanger} />
          <Text style={[styles.bannerText, { color: theme.colors.statusDanger }]}>{message}</Text>
          <SmallButton theme={theme} label={q.polling ? "Polling…" : "Poll now"} disabled={q.polling} onPress={() => void q.pollNow()} />
        </View>
      ))}
      {q.actionError ? (
        <View style={[styles.banner, styles.bannerDanger]}>
          <Icon name="CircleAlert" size={15} color={theme.colors.statusDanger} />
          <Text style={[styles.bannerText, { color: theme.colors.statusDanger }]}>{q.actionError}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} onPress={q.dismissActionError}>
            <Icon name="X" size={15} color={theme.colors.foregroundMuted} />
          </Pressable>
        </View>
      ) : null}
      {q.bulkNote ? (
        <View style={[styles.banner, styles.bannerWarn]}>
          <Icon name="TriangleAlert" size={15} color={theme.colors.statusWarning} />
          <Text style={styles.bannerText}>{q.bulkNote}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} onPress={q.dismissBulkNote}>
            <Icon name="X" size={15} color={theme.colors.foregroundMuted} />
          </Pressable>
        </View>
      ) : null}
      <ScrollView style={{ flex: 1 }}>
        {!view ? (
          errors.length ? null : (
            <View style={styles.none}>
              <ActivityIndicator color={theme.colors.foregroundMuted} accessibilityLabel="Loading the Inbox" />
            </View>
          )
        ) : notice ? (
          compact && deciding && notice.kind === "plain" ? (
            <View style={styles.none}>
              <Icon name="CircleCheck" size={30} color={theme.colors.statusSuccess} />
              <Text style={styles.noneTitle}>{notice.text}</Text>
              {q.tabs.progress.length ? <TextLink theme={theme} label={`${q.tabs.progress.length} in progress`} onPress={() => q.setTab("progress")} /> : null}
            </View>
          ) : (
            <View style={styles.notice}>
              <Text style={styles.noticeText}>{notice.text}</Text>
              {notice.kind === "setup" ? <SmallButton theme={theme} label="Open settings" icon="Settings" primary onPress={openInboxSettings} /> : null}
              {notice.kind === "link" ? <SmallButton theme={theme} label={q.adding ? "Adding…" : "Review"} primary disabled={q.adding} onPress={() => void reviewLink()} /> : null}
              {notice.kind === "filter" ? <TextLink theme={theme} label="Show everyone" onPress={() => q.setWhose("all")} /> : null}
            </View>
          )
        ) : (
          q.rows.slice(0, rendered).map((run) => (
            <QueueRow
              key={run.id}
              run={run}
              tab={q.tab}
              view={view!}
              hostLabel={q.hostCount > 1 ? q.labelOf(run.id) : null}
              theme={theme}
              styles={styles}
              selected={run.id === selectedId}
              putOff={isPutOff(run, q.deck.overrides)}
              inReview={q.inReview.has(run.id)}
              revealPass={run.id === selectedId ? (revealPass ?? 0) : 0}
              pick={q.selecting && deciding && q.candidates.includes(run) ? { checked: q.picked.has(run.id), disabled: q.posting !== null, onToggle: () => q.togglePick(run.id) } : null}
              onPress={() => onOpen(run)}
            />
          ))
        )}
        {view && !notice && rendered < q.rows.length ? (
          <View style={styles.more}>
            <TextLink theme={theme} label={`Show ${Math.min(ROWS_PAGE, q.rows.length - rendered)} more of ${q.rows.length - rendered}`} onPress={() => setLimit(rendered + ROWS_PAGE)} />
          </View>
        ) : null}
      </ScrollView>
      {q.selecting ? (
        <View style={styles.foot}>
          <View style={styles.footTop}>
            <Text style={styles.footText}>{`${q.selected.length} of ${q.candidates.length} draft${q.candidates.length === 1 ? "" : "s"} selected`}</Text>
            <View style={{ flex: 1 }} />
            {q.candidates.length ? <TextLink theme={theme} label={q.selected.length === q.candidates.length ? "Select none" : "Select all"} onPress={q.pickAll} /> : null}
          </View>
          <View style={styles.footRow}>
            <BarButton theme={theme} label="Cancel" disabled={q.posting !== null} onPress={q.stopSelecting} />
            <BarButton theme={theme} primary label={q.posting ?? `Post ${q.selected.length} review${q.selected.length === 1 ? "" : "s"}`} disabled={q.posting !== null || !q.selected.length} onPress={() => void q.postSelected()} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** "Search, or paste a PR link to review it": Enter on a link with no run queues its review; Esc or × clears it. */
function SearchField({ q, theme, styles }: { q: InboxQueueState; theme: PluginTheme; styles: QueueStyles }) {
  return (
    <View style={styles.search}>
      <Icon name="Search" size={15} color={theme.colors.foregroundMuted} />
      <TextInput
        value={q.query}
        onChangeText={q.setQuery}
        placeholder="Search, or paste a PR link to review it"
        placeholderTextColor={theme.colors.foregroundMuted}
        autoCapitalize="none"
        autoCorrect={false}
        onSubmitEditing={q.submitSearch}
        onKeyPress={(event) => event.nativeEvent.key === "Escape" && q.setQuery("")}
        style={styles.searchInput}
      />
      {q.query ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Clear the search" hitSlop={8} onPress={() => q.setQuery("")}>
          <Icon name="X" size={15} color={theme.colors.foregroundMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** The tabs: they scroll sideways when they don't fit, with a fade on the side with more; the selected one stays in view. */
function TabRow({ q, theme, styles }: { q: InboxQueueState; theme: PluginTheme; styles: QueueStyles }) {
  const scroll = useRef<HorizontalScroll>(null);
  const spots = useRef(new Map<string, { x: number; width: number }>());
  const [frame, setFrame] = useState({ width: 0, content: 0, offset: 0 });
  useEffect(() => {
    const spot = spots.current.get(q.tab);
    if (!spot || !frame.width || frame.content <= frame.width) return;
    if (spot.x < frame.offset || spot.x + spot.width > frame.offset + frame.width) scroll.current?.scrollTo({ x: Math.max(0, spot.x + spot.width - frame.width + 16), animated: true });
    // Only a tab change scrolls; the frame is read as it is then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.tab]);
  const fadeLeft = frame.offset > 2;
  const fadeRight = frame.offset + frame.width < frame.content - 2;
  return (
    <View onLayout={(event) => setFrame((prev) => ({ ...prev, width: event.nativeEvent.layout.width }))}>
      <HorizontalScroll
        ref={scroll}
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(event) => {
          const offset = event.nativeEvent.contentOffset.x;
          setFrame((prev) => ({ ...prev, offset }));
        }}
        onContentSizeChange={(content) => setFrame((prev) => ({ ...prev, content }))}
      >
        <View accessibilityRole="tablist" style={styles.tabs}>
          {q.shownTabs.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: q.tab === item.id }}
              onLayout={(event) => spots.current.set(item.id, { x: event.nativeEvent.layout.x, width: event.nativeEvent.layout.width })}
              onPress={() => q.setTab(item.id)}
              style={[styles.tab, q.tab === item.id && styles.tabActive]}
            >
              <Text style={[styles.tabText, q.tab === item.id && styles.tabTextActive]} numberOfLines={1}>
                {item.label}
                {item.count !== null ? <Text style={styles.muted}> {item.count}</Text> : null}
              </Text>
            </Pressable>
          ))}
        </View>
      </HorizontalScroll>
      {fadeLeft ? <View pointerEvents="none" style={[styles.fade, { left: 0, backgroundColor: theme.colors.surface0 }]} /> : null}
      {fadeRight ? <View pointerEvents="none" style={[styles.fade, { right: 0, backgroundColor: theme.colors.surface0 }]} /> : null}
    </View>
  );
}

const pillColor = (theme: PluginTheme, tone: PillTone) =>
  tone === "success" ? theme.colors.statusSuccess : tone === "danger" ? theme.colors.statusDanger : tone === "warning" ? theme.colors.statusWarning : theme.colors.foregroundMuted;

/** A run's pill where it has no verdict: how it ended, why it waits, or a spinner while it runs. */
export function RunPill({ theme, run, reviewRules }: { theme: PluginTheme; run: Run; reviewRules?: string[] }) {
  const pill = runPill(run, reviewRules);
  if (!pill) return null;
  const color = pillColor(theme, pill.tone);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      {pill.spinning ? <ActivityIndicator size="small" color={theme.colors.foregroundMuted} accessibilityLabel="Running" /> : null}
      <Pill theme={theme} color={color} outlined={pill.tone === "muted"}>
        {pill.label}
      </Pill>
    </View>
  );
}

/**
 * One row. To decide shows the verdict; In progress the run's state; History and Dismissed how it ended and
 * when. `inReview`: a chat about its PR is in the sidebar. In Select mode a checkbox sits beside the row,
 * outside its button: on web a pressable renders a <button>, which can't hold another.
 */
function QueueRow(props: {
  run: Run;
  tab: QueueTab;
  view: InboxView;
  hostLabel: string | null;
  theme: PluginTheme;
  styles: QueueStyles;
  selected: boolean;
  putOff: boolean;
  inReview: boolean;
  revealPass: number;
  pick: { checked: boolean; disabled: boolean; onToggle(): void } | null;
  onPress(): void;
}) {
  const { run, tab, view, theme, styles, pick } = props;
  const ref = useRef<View>(null);
  const reveal = useRevealInScroll();
  useEffect(() => {
    if (props.revealPass) reveal(ref.current);
  }, [props.revealPass, reveal]);
  const pr = view.items[run.itemKey]?.pr;
  const verdict = rowVerdict(run, view.postable?.[run.id]);
  const reviewers = useMemo(() => (pr ? queueReviewers(pr) : []), [pr]);
  const blockers = pr ? queueBlockers(pr, reviewers, view.me) : [];
  const settled = tab === "history" || tab === "dismissed";
  return (
    <View ref={ref} style={[styles.row, props.selected && styles.rowSelected]}>
      {pick ? (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={`Select ${pr ? prRefLabel(pr) : run.itemKey} for posting`}
          accessibilityState={{ checked: pick.checked, disabled: pick.disabled }}
          disabled={pick.disabled}
          hitSlop={8}
          onPress={pick.onToggle}
          style={[styles.check, pick.checked && styles.checkOn]}
        >
          {pick.checked ? <Icon name="Check" size={13} color={theme.colors.accentForeground} /> : null}
        </Pressable>
      ) : null}
      <Pressable accessibilityRole="button" accessibilityState={{ selected: props.selected }} onPress={props.onPress} style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Avatar theme={theme} login={pr?.author ?? ""} size={20} />
          <Text style={[styles.ref, { flex: 1 }]} numberOfLines={1}>
            {pr ? prRefLabel(pr) : run.itemKey}
            {pr && isMine(pr, view.me) ? "  ·  you" : ""}
          </Text>
          {props.hostLabel ? <HostTag theme={theme} label={props.hostLabel} /> : null}
          {settled ? null : <Text style={styles.muted}>{ago(run.createdAt ?? run.updatedAt)}</Text>}
        </View>
        <Text style={styles.rowTitle} numberOfLines={2}>
          {pr?.title ?? run.itemKey}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {verdict && !settled ? <VerdictPill theme={theme} verdict={verdict.verdict} confidence={verdict.confidence} /> : <RunPill theme={theme} run={run} reviewRules={view.reviewRules} />}
          {settled ? <Text style={styles.muted}>{agoText(run.updatedAt)}</Text> : null}
          {props.inReview && run.state === "needs-decision" ? <Pill theme={theme} color={theme.colors.accent} outlined>in review</Pill> : null}
          {props.putOff && run.state === "needs-decision" ? <Pill theme={theme} color={theme.colors.foregroundMuted} outlined>later</Pill> : null}
          {pr ? <Text style={styles.muted}>{pr.additions + pr.deletions} lines</Text> : null}
          {reviewers.length ? <ReviewerStack theme={theme} reviewers={reviewers} me={view.me} size={20} max={3} /> : null}
          <BlockerIcons theme={theme} blockers={blockers} />
        </View>
      </Pressable>
    </View>
  );
}

function SmallButton({ theme, label, icon, primary, disabled, onPress }: { theme: PluginTheme; label: string; icon?: string; primary?: boolean; disabled?: boolean; onPress(): void }) {
  const color = primary ? theme.colors.accentForeground : theme.colors.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: primary ? theme.colors.accent : theme.colors.surface2, borderWidth: primary ? 0 : 1, borderColor: theme.colors.border, opacity: disabled ? 0.5 : 1 }}
    >
      {icon ? <Icon name={icon} size={14} color={color} /> : null}
      <Text style={{ color, fontSize: 13, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

function BarButton({ theme, label, primary, disabled, onPress }: { theme: PluginTheme; label: string; primary?: boolean; disabled?: boolean; onPress(): void }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{ flex: primary ? 2 : 1, minHeight: 40, alignItems: "center", justifyContent: "center", borderRadius: 10, paddingHorizontal: 12, backgroundColor: primary ? theme.colors.accent : theme.colors.surface2, borderWidth: primary ? 0 : 1, borderColor: theme.colors.border, opacity: disabled ? 0.5 : 1 }}
    >
      <Text style={{ color: primary ? theme.colors.accentForeground : theme.colors.foreground, fontSize: 14, fontWeight: "600" }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function TextLink({ theme, label, onPress }: { theme: PluginTheme; label: string; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" hitSlop={6} onPress={onPress}>
      <Text style={{ color: theme.colors.accent, fontSize: 13, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

type QueueStyles = ReturnType<typeof queueStyles>;

function queueStyles(theme: PluginTheme) {
  const { colors } = theme;
  return {
    queue: { backgroundColor: colors.surface0 },
    head: { paddingHorizontal: 14, paddingTop: 14, gap: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
    headRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 6, minHeight: 32 },
    heading: { color: colors.foreground, fontSize: 16, fontWeight: "700" as const },
    headButton: { flexDirection: "row" as const, alignItems: "center" as const, gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2 },
    headButtonText: { color: colors.foreground, fontSize: 13, fontWeight: "600" as const },
    search: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 10, backgroundColor: colors.surface1 },
    // The box draws the field; react-native-web would add its own focus ring inside it.
    searchInput: { flex: 1, minWidth: 0, color: colors.foreground, fontSize: 14, paddingVertical: 8, outlineWidth: 0 },
    tabs: { flexDirection: "row" as const, gap: 14, paddingRight: 8 },
    tab: { paddingBottom: 9, borderBottomWidth: 2, borderBottomColor: "transparent" },
    tabActive: { borderBottomColor: colors.foreground },
    tabText: { color: colors.foregroundMuted, fontSize: 13, fontWeight: "600" as const },
    tabTextActive: { color: colors.foreground },
    fade: { position: "absolute" as const, top: 0, bottom: 2, width: 18, opacity: 0.8 },
    muted: { color: colors.foregroundMuted, fontSize: 12 },
    banner: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, marginHorizontal: 10, marginTop: 10, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, borderWidth: 1 },
    bannerDanger: { borderColor: colors.statusDanger, backgroundColor: colors.surface1 },
    bannerWarn: { borderColor: colors.statusWarning, backgroundColor: colors.surface1 },
    bannerText: { flex: 1, color: colors.foreground, fontSize: 13, lineHeight: 18 },
    notice: { padding: 16, gap: 10, alignItems: "flex-start" as const },
    noticeText: { color: colors.foregroundMuted, fontSize: 13, lineHeight: 18 },
    none: { alignItems: "center" as const, gap: 10, paddingVertical: 48, paddingHorizontal: 24 },
    more: { alignItems: "center" as const, paddingVertical: 14 },
    noneTitle: { color: colors.foreground, fontSize: 18, fontWeight: "700" as const },
    row: { flexDirection: "row" as const, alignItems: "flex-start" as const, gap: 10, paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: colors.border, borderLeftWidth: 2, borderLeftColor: "transparent" },
    rowSelected: { backgroundColor: colors.surface2, borderLeftColor: colors.accent },
    ref: { color: colors.foregroundMuted, fontSize: 12 },
    rowTitle: { color: colors.foreground, fontSize: 14, fontWeight: "600" as const, lineHeight: 19 },
    check: { marginTop: 1, width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: colors.foregroundMuted, alignItems: "center" as const, justifyContent: "center" as const },
    checkOn: { borderColor: colors.accent, backgroundColor: colors.accent },
    foot: { gap: 10, padding: 12, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface1 },
    footTop: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8 },
    footText: { color: colors.foreground, fontSize: 13 },
    footRow: { flexDirection: "row" as const, gap: 10 },
  };
}
