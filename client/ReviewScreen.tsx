import type { PluginScreenProps } from "@getpaseo/plugin/client";
// The host's ScrollView lets the GitHub tab scroll a linked comment into view; sticky tabs keep working on FSH Paseo.
import { Icon, Modal, ScrollView as HostScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { RecordButton } from "./RecordButton";
import { useHostScope, useRpc } from "./rpc";
import { cachedDetails, cachedDraft, cachedRecap, hasCachedDraft, rememberDetails, rememberDraft, rememberRecap, useCacheKey, usePostReview, usePrefetchReview } from "./reviewCache";
import { draftLoading as waitingForDraft } from "../shared/reviewCache";
import { tag } from "../shared/hosts";
import { useQuery } from "@tanstack/react-query";
import { deployRefetch, getPrDeployments, getPrUpstream } from "../shared/upstream";
import { Deployments, type OpenLink } from "./Deployments";
import { LinkedPage, type LinkedTarget } from "./LinkedPage";
import { BranchLine, COLUMN_MIN_WIDTH, PeopleColumn, PeopleLine, PrStateIcon, type PrLifecycle, type StatusProps, PeopleRow, StatusRow } from "./PrFacts";
import { reviewersOf, statusChips } from "../shared/prFacts";
import { usePrTabTitle } from "./prTabTitle";
import { GitHubTab } from "./GitHubTab";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { fileAt, nextUnviewed, stepFile } from "../shared/filetree";
import { addPr, byArrival, DISMISSED, isMine, parsePrRef, restoreRun, reviewRunFor, runNow, skipRun, type Run } from "../shared/inbox";
import {
  addReviewComment,
  deleteReviewComment,
  discussReview,
  effectiveVerdict,
  getPrDetails,
  getReview,
  handoffReview,
  isViewed,
  placement,
  previewReview,
  prPeople,
  setReviewBody,
  setFileViewed,
  setReviewVerdict,
  updateReviewComment,
  verdictChoices,
  verdictMismatch,
  prState,
  walkthrough,
  type CommentChange,
  type PrDetails,
  type PrFile,
  type ReviewDraft,
  type Severity,
  type Verdict,
} from "../shared/review";
import { recapPanel, reviewRecap, type Recap, type RecapLoad } from "../shared/recap";
import { cardBrief, draftless, staleText, verdictWords } from "../shared/deck";
import { commentsLine, prRefLabel, reviewTabs, type ReviewTab } from "../shared/pane";
import { Avatar } from "./Avatar";
import { CopyLinkButton, IconButton, PaneTabs } from "./paneControls";
import { ActionMenu, tip, type MenuEntry } from "./hostUi";
import { useDeckActions } from "./deckActions";
import { BriefBand } from "./ReviewBrief";
import { reanchorReview, type Since } from "../shared/rereview";
import { RecapStatus, RecapView, SINCE_FROM } from "./Recap";
import { askMessage } from "../shared/selection";
import { AskBox, CommentCard } from "./CommentCard";
import { HandoffPanel, PreviewPane } from "./Decide";
import { DiffWindowProvider, useDiffWindow } from "./DiffWindow";
import { FileDiff, type DiffActions } from "./FileDiff";
import { FileIndex } from "./FileIndex";
import { Markdown } from "./Markdown";
import { openReviewerChat, openScreen } from "./nav";
import { PrPreview } from "./PrPreview";
import { SelectionAsk } from "./SelectionAsk";
import { openUrl } from "./openUrl";
import { agoText, Chip, MONO, Pill, PrStatePill, STICKY, tint, verdictColor } from "./ui";
import { useInbox } from "./useInbox";
import { useReloadWhenPrMoves } from "./useReloadWhenPrMoves";
import { useScreenKeys } from "./useScreenKeys";
import { useStable } from "./useStable";

export { REVIEW_SCREEN } from "./nav";

type Tab = ReviewTab;

/** Runs whose review draft is waiting for the human, in arrival order: the prev/next order. The Inbox list sorts each section the same way, but this queue ignores its sections and filter chips. */
export const reviewQueue = (runs: readonly Run[]) =>
  runs.filter((run) => run.state === "needs-decision" && run.reason?.startsWith("review ")).sort(byArrival);

const errorText = (caught: unknown) => (caught instanceof Error ? caught.message : String(caught));
const rpcSeverity = (severity: Severity) => severity ?? ("none" as const);
const rpcChange = (change: CommentChange) => ("severity" in change ? { severity: rpcSeverity(change.severity) } : change);

/**
 * The review screen: everything needed to judge a PR without leaving Paseo. A header with the PR's
 * shape and the verdict; tabs for the reviewer's summary and reasoning, its code tour, every file's
 * diff with the comments in place, the author's description and the comment list; a bottom bar that
 * picks the verdict and posts after a confirm, then moves on to the next review.
 */
/** "drafted 3h ago", "drafted just now". */
function ageLabel(what: string, iso: string): string {
  return `${what} ${agoText(iso)}`;
}

/**
 * The split view's hold on the review it shows on the right: the queue on the left moves between reviews, the
 * brief band heads the screen, and the bottom bar posts (after the deck's wait) or puts the draft off.
 */
export interface SplitHooks {
  onPost(verdict: Verdict): void;
  onLater(): void;
  /** Bumped by the A key: opens the ask box on Summary. */
  askSignal: number;
  /** Bumped by the P key: posts the drafted verdict, or says why it can't. */
  postSignal: number;
}

/** Where the deck's cards screen lives; the review screen goes back there after a post that came from a card. */
const INBOX_SCREEN = "inbox";

export function ReviewScreen({ theme, layout, navigation, params, setTitle, split }: PluginScreenProps & { split?: SplitHooks }) {
  const { view, refresh } = useInbox(10_000);
  // In the split view a review from another host has that host's ids; the reviewer chat opens there.
  const scope = useHostScope();
  const onHost = useCallback(
    (chat: { id: string; agentId: string; workspaceId?: string | null }) =>
      scope ? { id: tag(scope, chat.id), agentId: tag(scope, chat.agentId), workspaceId: chat.workspaceId ? tag(scope, chat.workspaceId) : chat.workspaceId } : chat,
    [scope],
  );
  const [runId, setRunId] = useState(params.runId ?? "");
  useEffect(() => setRunId(params.runId ?? ""), [params.runId]);
  // Opened by PR (`{ pr }`, e.g. from paseo-prs): show that PR's newest review once the inbox loads.
  const prRef = params.runId ? "" : (params.pr ?? "");
  const byPr = prRef && view ? reviewRunFor(view.runs, view, prRef) : null;
  useEffect(() => {
    if (byPr && !runId) setRunId(byPr.id);
  }, [byPr, runId]);
  const run = view?.runs.find((candidate) => candidate.id === runId) ?? null;
  const pr = run ? view?.items[run.itemKey]?.pr : undefined;
  // GitHub refuses approve and request-changes on your own PR, so it only offers comment.
  const own = isMine(pr, view?.me);
  const prLabel = usePrTabTitle(setTitle, pr);

  const fetchDraft = useRpc(getReview);
  const restoreDraft = useRpc(restoreRun);
  const fetchDetails = useRpc(getPrDetails);
  const fetchUpstream = useRpc(getPrUpstream);
  const fetchDeployments = useRpc(getPrDeployments);
  const changeComment = useRpc(updateReviewComment);
  const addComment = useRpc(addReviewComment);
  const deleteComment = useRpc(deleteReviewComment);
  const setVerdict = useRpc(setReviewVerdict);
  const post = usePostReview();
  const discuss = useRpc(discussReview);
  const redraft = useRpc(runNow);
  const startReview = useRpc(addPr);
  const dismiss = useRpc(skipRun);
  const markViewed = useRpc(setFileViewed);
  const preview = useRpc(previewReview);
  const saveBody = useRpc(setReviewBody);
  const people = useRpc(prPeople);
  const handoff = useRpc(handoffReview);
  const reanchor = useRpc(reanchorReview);
  const fetchRecap = useRpc(reviewRecap);
  // Seeded from what was read before (a read ahead from the queue), so the next review shows whole at once.
  const keyOf = useCacheKey();
  const prefetch = usePrefetchReview();
  const seededRecap = (id: string): RecapLoad => {
    const cached = cachedRecap(keyOf(id));
    return cached ? { state: "loaded", recap: cached } : { state: "loading" };
  };
  const [recapLoad, setRecapLoad] = useState<RecapLoad>(() => seededRecap(runId));
  const [recapRetries, setRecapRetries] = useState(0);
  const recap = recapLoad.state === "loaded" ? recapLoad.recap : null;
  const since: Since | null = recap?.since ?? null;
  const sinceFiles = (value: Recap) => new Set(value.since.kind === "changes" ? value.since.files.map((file) => file.path) : []);
  const [sinceOpen, setSinceOpen] = useState<Set<string>>(() => (recapLoad.state === "loaded" ? sinceFiles(recapLoad.recap) : new Set()));
  const [handingOff, setHandingOff] = useState(false);
  const [askingSummary, setAskingSummary] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  // Opened from a card: Post waits 6 seconds with Undo, like the card's, and brings the next card up.
  const fromDeck = params.from === "deck" && !split;
  const deckActions = useDeckActions();
  const toast = useToast();

  const [draft, setDraft] = useState<ReviewDraft | null>(() => cachedDraft(keyOf(runId)) ?? null);
  // The run whose draft has been read (or seeded): until then a missing draft is still loading, not "no draft".
  const [draftFor, setDraftFor] = useState<string | null>(() => (hasCachedDraft(keyOf(runId)) ? runId : null));
  // The run whose draft read failed: the screen stops waiting and shows the error with Rerun.
  const [draftFailedFor, setDraftFailedFor] = useState<string | null>(null);
  const [details, setDetails] = useState<PrDetails | null>(() => (run ? (cachedDetails(keyOf(run.itemKey)) ?? null) : null));
  const [detailsFor, setDetailsFor] = useState<string | null>(() => (run && cachedDetails(keyOf(run.itemKey)) ? run.itemKey : null));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("summary");
  // A link chip's page from the PR's own repo, shown over the review until Back (SPEC-060 A2).
  const [linked, setLinked] = useState<LinkedTarget | null>(null);
  const upstream = useQuery({
    queryKey: ["inbox.pr_upstream", run?.itemKey, pr?.headSha, draft?.postedUrl],
    queryFn: () => fetchUpstream({ itemKey: run!.itemKey }),
    // The header's status row and people column read it too, so it loads with the screen, not with the GitHub tab.
    enabled: Boolean(run),
    // j/k steps through the queue: a PR seen in the last minute shows from cache instead of five more `gh` calls.
    // A new head changes the key and Retry refetches, so both still read fresh.
    staleTime: 45_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const [openFiles, setOpenFiles] = useState<Set<string>>(new Set());
  const [closedChapters, setClosedChapters] = useState<Set<number>>(new Set());
  // Actions in flight, per run: a post still going on one review neither blocks nor labels the next one.
  const [pending, setPending] = useState<Record<string, string>>({});
  const busy = pending[runId] ?? null;
  // The run on screen now, for results that land after the human moved to another review.
  const shown = useRef(runId);
  shown.current = runId;
  const scroll = useRef<ScrollView>(null);
  const carried = useRef<string | null>(null);
  // Jump-to-file on native: where the content, the Files list and each file card in it sit (web measures the DOM, see fileTop).
  const contentY = useRef(0);
  const rowY = useRef(0);
  const listY = useRef(0);
  const fileY = useRef(new Map<string, number>());
  const fileNode = useRef(new Map<string, unknown>());
  // Every rendered file card, any tab: where a text selection sits, for "Ask about this".
  const diffNode = useRef(new Map<unknown, string>());
  const content = useRef<View>(null);
  const diffWindow = useDiffWindow();
  // The file on screen in the Files tab, for the index highlight and j/k/v.
  const [current, setCurrentState] = useState<string | null>(null);
  // Mirrors `current` so key repeats faster than a render step from the newest file.
  const currentRef = useRef<string | null>(null);
  const setCurrent = (path: string | null) => {
    currentRef.current = path;
    setCurrentState(path);
  };
  // A jump in flight: until `until`, layout changes (a viewed file folding, cards mounting) re-aim the
  // scroll at `path`, and scroll events are the jump's own, so they leave `current` on its file.
  const jump = useRef<{ path: string; until: number } | null>(null);
  const jumping = () => Boolean(jump.current && Date.now() < jump.current.until);
  const [tabsHeight, setTabsHeight] = useState(52);
  const [box, setBox] = useState({ width: 0, height: 0 });
  // The whole pane, column included: decides whether the people column fits.
  const [paneWidth, setPaneWidth] = useState(0);
  const [indexOpen, setIndexOpen] = useState(false);
  const root = useRef<View>(null);

  // The prev/next set is fixed when the screen opens, so posting or dismissing doesn't reshuffle it.
  const snapshot = useRef<string[] | null>(null);
  if (!snapshot.current && view) snapshot.current = reviewQueue(view.runs).map((candidate) => candidate.id);
  const queue = snapshot.current ?? [];
  const position = queue.indexOf(runId);

  const fail = (caught: unknown) => setError(errorText(caught));

  useEffect(() => {
    if (!runId) return;
    setDraft(cachedDraft(keyOf(runId)) ?? null);
    setDraftFor(hasCachedDraft(keyOf(runId)) ? runId : null);
    setError(null);
    setNotice(carried.current);
    carried.current = null;
    setTab(params.tab === "github" ? "github" : "summary");
    setAskingSummary(params.ask === "summary");
    setPreviewing(false);
    setLinked(null);
    setOpenFiles(new Set());
    setClosedChapters(new Set());
    setCurrent(null);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [runId]);

  // Edits and posts update the cache too, so coming back to this review shows it as it was left.
  useEffect(() => {
    if (draftFor === runId && runId) rememberDraft(keyOf(runId), draft);
  }, [draft, draftFor, runId, keyOf]);

  // Re-read the draft whenever the run changes (the reviewer revised it), not just on open.
  const runStamp = run?.updatedAt;
  useEffect(() => {
    if (!runId) return;
    let live = true;
    void fetchDraft({ runId })
      .then((value) => {
        rememberDraft(keyOf(runId), value, runStamp ?? "");
        if (!live) return;
        setDraft(value);
        setDraftFor(runId);
      })
      .catch((caught) => {
        if (!live) return;
        fail(caught);
        setDraftFailedFor(runId);
      });
    return () => {
      live = false;
    };
  }, [fetchDraft, keyOf, runId, runStamp]);

  // Fetched at GitHub's live head when the screen opens, so "new commits" is never a poll behind; again when the inbox sees the PR move.
  const itemKey = run?.itemKey;
  const [detailsReloads, setDetailsReloads] = useState(0);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  useReloadWhenPrMoves(pr, details && detailsFor === itemKey ? details : null, () => setDetailsReloads((count) => count + 1));
  useEffect(() => {
    const seeded = itemKey ? cachedDetails(keyOf(itemKey)) : undefined;
    setDetails(seeded ?? null);
    if (seeded) setDetailsFor(itemKey!);
  }, [itemKey, keyOf]);
  useEffect(() => {
    if (!itemKey) return;
    let live = true;
    setDetailsError(null);
    void fetchDetails({ itemKey })
      .then((value) => {
        rememberDetails(keyOf(itemKey), value);
        if (!live) return;
        setDetails(value);
        setDetailsFor(itemKey);
      })
      .catch((caught) => {
        if (!live) return;
        fail(caught);
        // Kept apart from the recap's own load: the recap waits for the live head these carry, and recapPanel says why it won't come.
        setDetailsError(errorText(caught));
      });
    return () => {
      live = false;
    };
  }, [fetchDetails, keyOf, itemKey, detailsReloads]);

  // "Since your review" (the diff since my last review, plus what happened to it): asked once the live head is known, again when the draft moves.
  const liveHead = details && detailsFor === itemKey ? details.headSha : null;
  const draftVersion = draft?.version;
  useEffect(() => {
    // A recap read before shows while this one is out; it's replaced when the answer lands.
    const seeded = seededRecap(runId);
    setRecapLoad(seeded);
    if (seeded.state === "loaded") setSinceOpen(sinceFiles(seeded.recap));
    if (!runId || !liveHead) return;
    let live = true;
    void fetchRecap({ runId })
      .then((value) => {
        rememberRecap(keyOf(runId), value);
        if (!live) return;
        setRecapLoad({ state: "loaded", recap: value });
        setSinceOpen(sinceFiles(value));
      })
      .catch((caught) => live && setRecapLoad({ state: "failed", error: errorText(caught) }));
    return () => {
      live = false;
    };
  }, [fetchRecap, runId, liveHead, draftVersion, recapRetries]);
  const retryRecap = () => {
    if (!liveHead) setDetailsReloads((count) => count + 1);
    setRecapRetries((count) => count + 1);
  };
  const recapShown = runId ? recapPanel(recapLoad, draft?.recap ?? null, { head: liveHead, error: detailsError }) : null;

  const files = details?.files ?? [];
  // Like Cerber and GitHub, diffs (with their comments) start open; big uncommented files fold
  // themselves, and files already marked viewed start closed.
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!details || detailsFor !== itemKey || opened.current === runId) return;
    opened.current = runId;
    setOpenFiles(new Set(details.files.filter((file) => !isViewed(draft, file)).map((file) => file.path)));
    if (draft) setClosedChapters(new Set(chapterIndexes(walkthrough(draft, details.files), (path) => chapterViewed(draft, details.files, path))));
  }, [details, detailsFor, itemKey, draft, runId]);
  const chapters = useMemo(() => (draft ? walkthrough(draft, files) : []), [draft, files]);
  const commentsByFile = useMemo(() => {
    const map = new Map<string, ReviewDraft["comments"]>();
    for (const comment of draft?.comments ?? []) map.set(comment.path, [...(map.get(comment.path) ?? []), comment]);
    return map;
  }, [draft]);

  const headSha = details?.headSha ?? pr?.headSha;
  // Preview deployments: re-read on a new head, and every 30s while one is still deploying.
  const deployments = useQuery({
    queryKey: ["inbox.pr_deployments", run?.itemKey, headSha],
    queryFn: () => fetchDeployments({ itemKey: run!.itemKey }),
    enabled: Boolean(run),
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: (query) => deployRefetch(query.state.data),
  });
  const stale = Boolean(draft && headSha && headSha !== draft.version);
  // A draft the PR moved past stays postable: it posts on its own commit, where its comments were written.
  const editable = Boolean(draft && !draft.postedUrl && (run?.state === "needs-decision" || run?.state === "stale"));

  const goTo = (offset: number) => {
    const next = queue[position + offset];
    if (next) setRunId(next);
  };
  const next = queue.slice(position + 1).find((id) => view?.runs.some((candidate) => candidate.id === id && candidate.state === "needs-decision"));
  // Read the next review ahead once this one is in, so Next and Dismiss, next land on a whole screen. The split view reads its own queue's next.
  const nextRun = next ? view?.runs.find((candidate) => candidate.id === next) : undefined;
  const nextItemKey = nextRun?.itemKey;
  const nextStamp = nextRun?.updatedAt;
  const loaded = draftFor === runId;
  useEffect(() => {
    if (!split && loaded && next && nextItemKey) prefetch(next, nextItemKey, nextStamp ?? "");
  }, [split, loaded, next, nextItemKey, nextStamp, prefetch]);

  /** True once the question reached the reviewer; on failure the error shows and the asker keeps its text. */
  const ask = useCallback(
    async (question: string, about: string, quote?: string): Promise<boolean> => {
      try {
        await discuss({ runId, message: askMessage(about, question, quote) });
        if (run?.agentId && navigation) openReviewerChat(navigation, onHost({ ...run, agentId: run.agentId }), layout.compact);
        else setNotice("Sent to the reviewer.");
        return true;
      } catch (caught) {
        fail(caught);
        return false;
      }
    },
    [discuss, runId, run, navigation, layout.compact, onHost],
  );

  /** The draft a run's RPC returned, kept only while that run is still on screen. */
  const keepDraft = (id: string, value: ReviewDraft) => {
    if (shown.current === id) setDraft(value);
  };
  // The same functions on every render, so a file's memoized card doesn't redraw because the screen did.
  const onChange = useStable<DiffActions["onChange"]>(async (commentId, change) => {
    const id = runId;
    try {
      keepDraft(id, await changeComment({ runId: id, commentId, ...rpcChange(change) }));
    } catch (caught) {
      if (shown.current === id) fail(caught);
    }
  });
  const onDelete = useStable<DiffActions["onDelete"]>(async (commentId) => {
    const id = runId;
    try {
      keepDraft(id, await deleteComment({ runId: id, commentId }));
    } catch (caught) {
      if (shown.current === id) fail(caught);
    }
  });
  const onAdd = useStable<DiffActions["onAdd"]>(async (comment) => {
    const id = runId;
    try {
      keepDraft(id, await addComment({ runId: id, ...comment, severity: rpcSeverity(comment.severity) }));
    } catch (caught) {
      if (shown.current === id) fail(caught);
    }
  });
  const onAsk = useStable(ask);
  const actions = useMemo<DiffActions>(() => ({ editable, onChange, onDelete, onAdd, onAsk }), [editable, onChange, onDelete, onAdd, onAsk]);
  // The diff since your review is read there and commented in Files.
  const sinceActions = useMemo<DiffActions>(() => ({ ...actions, editable: false }), [actions]);

  /**
   * Runs an action for the run on screen. It's busy (and labelled) for that run only, and its result
   * lands only while that run is still shown: `here()` says so. A failure after the human moved on
   * still shows, named by its PR. The inbox list refreshes in the background, after the button frees.
   */
  const act = async (label: string, action: (here: () => boolean) => Promise<void>) => {
    const id = runId;
    const what = prLabel;
    setPending((current) => ({ ...current, [id]: label }));
    setError(null);
    try {
      await action(() => shown.current === id);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      setError(shown.current === id ? message : `${what}: ${message}`);
    } finally {
      setPending(({ [id]: _done, ...rest }) => rest);
      void refresh();
    }
  };
  // "post-archive" also archives the run's workspace once the review is on GitHub.
  const submit = (archive: boolean) =>
    act(archive ? "post-archive" : "post", async (here) => {
      const result = await post({ runId, archive });
      if (!here()) return;
      setDraft((current) => (current ? { ...current, postedUrl: result.url, postedVerdict: effectiveVerdict(current, own) } : current));
      setNotice(`Posted: ${result.inline} inline${result.folded ? `, ${result.folded} in the review body` : ""}.${result.kept ? ` Kept the workspace: ${result.kept}.` : ""}`);
    });
  // Moves on at once; the dismiss finishes in the background.
  const done = () =>
    act("done", async (here) => {
      if (next) setRunId(next);
      if (run) await dismiss({ itemKey: run.itemKey, rule: run.rule });
      if (here()) setNotice("Dismissed. Later pushes won't draft this PR again.");
    });
  const carry = () =>
    act("reanchor", async (here) => {
      const result = await reanchor({ runId });
      await refresh();
      if (!here()) return;
      // Shown once the screen has reset for the new run id.
      carried.current = `Comments moved to the new head: ${result.moved} moved, ${result.unchanged} unchanged${result.drifted ? `, ${result.drifted} drifted (their line changed; they go in the review body)` : ""}.`;
      setRunId(result.runId);
    });
  const dismissed = Boolean(draft && !draft.postedUrl && run?.state === "done" && run.reason === DISMISSED);
  const restore = () =>
    act("restore", async () => {
      if (run) await restoreDraft({ runId: run.id });
      await refresh();
    });
  const rerun = (notice = "Re-drafting at the new head. It appears in the Inbox when it's ready.") =>
    act("redraft", async (here) => {
      if (run) await redraft({ itemKey: run.itemKey, rule: run.rule });
      if (here()) setNotice(notice);
    });

  const toggleFile = (path: string, force?: boolean) =>
    setOpenFiles((current) => {
      const nextOpen = new Set(current);
      if (force ?? !nextOpen.has(path)) nextOpen.add(path);
      else nextOpen.delete(path);
      return nextOpen;
    });

  const onToggleFile = useCallback((path: string) => toggleFile(path), []);
  const onToggleSince = useCallback(
    (path: string) =>
      setSinceOpen((current) => {
        const nextOpen = new Set(current);
        if (nextOpen.has(path)) nextOpen.delete(path);
        else nextOpen.add(path);
        return nextOpen;
      }),
    [],
  );
  // Set further down, once the draft and files it needs are known to be there.
  const viewedHandler = useRef<(file: PrFile, value: boolean) => void>(() => {});
  const onViewedFile = useCallback((file: PrFile, value: boolean) => viewedHandler.current(file, value), []);

  const toggleChapter = (index: number) =>
    setClosedChapters((current) => {
      const nextClosed = new Set(current);
      if (nextClosed.has(index)) nextClosed.delete(index);
      else nextClosed.add(index);
      return nextClosed;
    });

  /** Where a Files-tab card's top sits in the scroll content. */
  const fileTop = (path: string) => {
    // react-native-web reports onLayout on resize only, so a card moved by another folding keeps a stale y: measure the DOM.
    if (Platform.OS === "web") {
      const card = fileNode.current.get(path) as Box | undefined;
      const viewport = scroll.current?.getScrollableNode() as Box | undefined;
      return card && viewport ? card.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop : undefined;
    }
    const y = fileY.current.get(path);
    return y === undefined ? undefined : contentY.current + rowY.current + listY.current + y;
  };
  const scrollToTop = (top: number) => {
    const y = Math.max(0, top - tabsHeight - 8);
    // A far jump lands at once: animating it would mount every diff it passes.
    scroll.current?.scrollTo({ y, animated: !diffWindow || Math.abs(y - diffWindow.y) < 2 * diffWindow.height });
  };
  const scrollToFile = (path: string) => {
    const card = fileNode.current.get(path) as View | undefined;
    if (diffWindow && card && content.current) {
      // Measured now: diffs mounting above the card move it, and its last onLayout may be from before that.
      card.measureLayout(content.current, (_x, top) => scrollToTop(contentY.current + top));
      return;
    }
    const top = fileTop(path);
    if (top !== undefined) scrollToTop(top);
  };
  /** Opens a file and brings its card under the tabs. */
  const jumpTo = (path: string | null) => {
    if (!path) return;
    toggleFile(path, true);
    setCurrent(path);
    jump.current = { path, until: Date.now() + 1000 };
  };
  // Cards whose position didn't move fire no onLayout, so a jump also aims once the render settles.
  useEffect(() => {
    if (!jumping()) return;
    const timer = setTimeout(() => jumping() && scrollToFile(jump.current!.path), 60);
    return () => clearTimeout(timer);
  });
  /** A comment's file from What to check: the Files tab, scrolled to it. */
  const openFile = (path: string) => {
    setTab("files");
    jumpTo(path);
  };
  // Opened from a card's comment (`{ file }`): straight to that file once the diff is in.
  // Another comment link to the PR on screen moves to the GitHub tab, where the panel scrolls to it.
  useEffect(() => {
    if (params.comment) setTab("github");
  }, [params.comment]);
  const fileParam = params.file;
  const jumpedTo = useRef<string | null>(null);
  useEffect(() => {
    if (!fileParam || !details || detailsFor !== itemKey || jumpedTo.current === `${runId} ${fileParam}`) return;
    jumpedTo.current = `${runId} ${fileParam}`;
    openFile(fileParam);
  }, [fileParam, details, detailsFor, itemKey, runId]);
  // The split view's A and P keys: each press bumps a counter the split view keeps. A review screen acts only on a
  // press made while it is open: the next review mounts with the count the last press left, and acting on that
  // posted it too, behind its own Undo, as soon as its draft had been read ahead.
  const askSignal = split?.askSignal ?? 0;
  const askSeen = useRef(askSignal);
  useEffect(() => {
    if (askSignal === askSeen.current) return;
    askSeen.current = askSignal;
    // A linked page covers the review: its keys wait until Back.
    if (linked) return;
    setTab("summary");
    setAskingSummary(true);
  }, [askSignal]);
  const postSignal = split?.postSignal ?? 0;
  const postSeen = useRef(postSignal);
  useEffect(() => {
    if (postSignal === postSeen.current) return;
    postSeen.current = postSignal;
    if (linked || !split || !draft || draft.postedUrl || !pr) return;
    if (stale) toast.show(staleText(pr.number));
    else split.onPost(effectiveVerdict(draft, own));
  }, [postSignal]);

  // Desktop keys for the Files tab: j/k next/previous file, v ticks the file on screen.
  const keys = useRef<(key: string) => boolean>(() => false);
  useScreenKeys(root, (key) => keys.current(key));

  /** What a selection starting at `node` is part of, as the question to the reviewer names it. */
  const selectionAbout = (node: unknown) => {
    for (const [card, path] of diffNode.current) if ((card as { contains(other: unknown): boolean }).contains(node)) return `this part of the diff of ${path}`;
    return `this part of ${TAB_ABOUT[tab]}`;
  };

  const muted = { color: theme.colors.foregroundMuted, fontSize: 13 };
  const pad = layout.compact ? 14 : 24;
  // A wide web pane gets the file tree as a pinned sidebar; elsewhere it's a list above the files you can fold.
  const sidebar = Platform.OS === "web" && !layout.compact && box.width >= 1000;
  const maxWidth = tab === "files" && sidebar ? 1320 : 980;
  const small = { paddingVertical: 4, paddingHorizontal: 10 };

  if (!runId && prRef && (!view || byPr)) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surface0 }}>
        <ActivityIndicator color={theme.colors.foregroundMuted} />
      </View>
    );
  }
  if (!runId && prRef) {
    const parsed = parsePrRef(prRef);
    const prLabel = parsed ? `${parsed.repo}#${parsed.number}` : prRef;
    const start = async () => {
      setPending((current) => ({ ...current, "": "start" }));
      setError(null);
      try {
        const started = await startReview({ ref: prRef });
        await refresh();
        setRunId(started.runId);
      } catch (caught) {
        fail(caught);
      } finally {
        setPending(({ "": _done, ...rest }) => rest);
      }
    };
    return (
      <PrPreview
        theme={theme}
        compact={layout.compact}
        prRef={prRef}
        prLabel={prLabel}
        comment={params.comment}
        setTitle={setTitle}
        starting={busy === "start"}
        error={error}
        onStart={() => void start()}
      />
    );
  }
  if (!runId || (view && !run)) {
    return (
      <View style={{ flex: 1, padding: pad, backgroundColor: theme.colors.surface0 }}>
        <Text style={muted}>This review is no longer in the inbox.</Text>
      </View>
    );
  }
  if (!run || !pr) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surface0 }}>
        <ActivityIndicator color={theme.colors.foregroundMuted} />
      </View>
    );
  }

  // Opened from a running row: the screen fills in when the reviewer saves its draft (the run's updatedAt moves, so the draft is re-read).
  // Until the draft has been read, the screen waits for it: "no draft" here would offer Rerun on a drafted review.
  const draftLoading = waitingForDraft(Boolean(draft), runId, draftFor, draftFailedFor);
  const noDraft = draft || draftLoading ? null : draftless(run);
  const live = draft?.comments.filter((comment) => comment.status !== "dropped") ?? [];
  const folded = live.filter((comment) => details && placement(comment, files) !== "inline").length;
  const verdict = draft ? effectiveVerdict(draft, own) : null;
  const mismatch = draft ? verdictMismatch(draft, own) : null;
  const threadsFor = (path: string) => details?.threads.filter((thread) => thread.path === path) ?? [];
  const tabs = reviewTabs({
    chapters: chapters.length,
    files: details ? files.length : pr.files.length,
    comments: live.length,
    since: since && since.kind !== "none" ? { base: since.base, files: since.kind === "changes" ? since.files.length : undefined } : null,
  });

  const viewedCount = files.filter((file) => isViewed(draft, file)).length;
  const canMarkViewed = Boolean(draft && !draft.postedUrl);
  const paths = files.map((file) => file.path);
  const setViewed = (file: PrFile, value: boolean) =>
    void markViewed({ runId, path: file.path, patch: file.patch, viewed: value })
      .then((next) => {
        setDraft(next);
        // Ticking a file folds it away, like GitHub's "Viewed", and its chapter once every file in it is viewed.
        if (!value) return;
        toggleFile(file.path, false);
        const finished = chapterIndexes(
          walkthrough(next, files).map((chapter) => (chapter.files.includes(file.path) ? chapter : { files: [] })),
          (candidate) => chapterViewed(next, files, candidate),
        );
        if (finished.length) setClosedChapters((current) => new Set([...current, ...finished]));
        // In Files, carry on to the next file still to read.
        if (tab === "files") jumpTo(nextUnviewed(paths, file.path, (path) => chapterViewed(next, files, path)));
      })
      .catch(fail);
  viewedHandler.current = setViewed;
  keys.current = (key) => {
    if (linked) return false;
    // Beside the split view's queue, j/k move through the queue instead.
    if (split && (key === "j" || key === "k")) return false;
    if (tab !== "files" || !details) return false;
    if (key === "j" || key === "k") {
      jumpTo(stepFile(paths, currentRef.current, key === "j" ? 1 : -1));
      return true;
    }
    const file = files.find((candidate) => candidate.path === currentRef.current);
    if (key === "v" && file && canMarkViewed) {
      setViewed(file, !isViewed(draft, file));
      return true;
    }
    return false;
  };
  const setVerdictTo = (option: Verdict) =>
    void act("verdict", async (here) => {
      // Picked at once; the saved draft replaces it (the chat pill's Post item names the verdict, via the refresh).
      const before = draft;
      setDraft((current) => (current ? { ...current, verdictOverride: option } : current));
      try {
        const saved = await setVerdict({ runId, verdict: option });
        if (here()) setDraft(saved);
      } catch (caught) {
        if (here()) setDraft(before);
        throw caught;
      }
    });
  // The caret's menu: the verdicts you can post as (only comment on your own PR, with why), and Post without archiving where Post archives.
  const verdictItems: MenuEntry[] = [
    ...verdictChoices(own).map((option) => ({ id: option, label: verdictWords(option), icon: verdict === option ? "Check" : undefined, onSelect: () => setVerdictTo(option) })),
    ...(own ? [{ id: "own", label: "Your own PR: GitHub only allows comment", disabled: true, onSelect: () => {} }] : []),
    ...(!split && !fromDeck && run.workspaceId ? [{ id: "keep", label: "Post, keep the workspace", disabled: !editable || stale, onSelect: () => void submit(false) }] : []),
  ];
  // The ⋯ menu: Hand off and Dismiss.
  const moreItems: MenuEntry[] = [
    { id: "handoff", label: handingOff ? "Cancel hand off" : "Hand off", icon: "UserRoundPlus", disabled: !run.agentId, onSelect: () => setHandingOff(!handingOff) },
    { id: "dismiss", label: next ? "Dismiss, next" : "Dismiss", icon: "X", destructive: true, onSelect: () => void done() },
  ];
  const author = details?.author || pr.author;
  const column = Platform.OS === "web" && !layout.compact && paneWidth >= COLUMN_MIN_WIDTH;
  const chips = statusChips(upstream.data, { checks: pr.checks, isDraft: pr.isDraft });
  const reviewers = upstream.data ? reviewersOf(upstream.data, author) : [];
  // GitHub couldn't be read again: the facts on screen are from this time.
  const upstreamFailedAt = upstream.error && upstream.data ? upstream.data.fetchedAt : null;
  const openLink: OpenLink = (entry) => (entry.inline ? setLinked({ label: entry.label, link: entry.link }) : openUrl(entry.link));
  const status: StatusProps = {
    chips,
    onOpen: () => setTab("github"),
    previews: <Deployments theme={theme} entries={deployments.data} onOpen={openLink} />,
    failedAt: upstreamFailedAt,
    onRetry: () => void upstream.refetch(),
  };
  // The keys only work beside the split view's queue.
  const key = (letter: string) => (split ? ` (${letter})` : "");
  const fileIndex = (
    <FileIndex
      files={files}
      theme={theme}
      current={current}
      viewed={(file) => isViewed(draft, file)}
      comments={(path) => (commentsByFile.get(path) ?? []).filter((comment) => comment.status !== "dropped").length}
      onJump={jumpTo}
      onViewed={canMarkViewed ? setViewed : undefined}
    />
  );
  const fileDiff = (path: string, track = false) => {
    const file = files.find((candidate) => candidate.path === path);
    return file ? (
      <View
        key={path}
        ref={(node) => {
          if (node) diffNode.current.set(node, path);
          else for (const [known, knownPath] of diffNode.current) if (knownPath === path) diffNode.current.delete(known);
          if (!track) return;
          if (node) fileNode.current.set(path, node);
          else fileNode.current.delete(path);
        }}
        onLayout={
          track
            ? (event) => {
                fileY.current.set(path, event.nativeEvent.layout.y);
                if (jumping()) scrollToFile(jump.current!.path);
              }
            : undefined
        }
      >
        <FileDiff
          file={file}
          comments={commentsByFile.get(path) ?? []}
          theme={theme}
          compact={layout.compact}
          open={openFiles.has(path)}
          onToggle={onToggleFile}
          actions={actions}
          viewed={isViewed(draft, file)}
          threads={threadsFor(path)}
          onViewed={canMarkViewed ? onViewedFile : undefined}
          stickyTop={tabsHeight}
        />
      </View>
    ) : (
      <Text key={path} style={muted}>
        {path}
      </Text>
    );
  };

  return (
    // Keyed so it mounts fresh: react-native-web starts measuring a View only if it has onLayout when it mounts, and React would otherwise reuse the spinner's View above.
    <View key="review" ref={root} style={{ flex: 1, backgroundColor: theme.colors.surface0 }} onLayout={(event) => setPaneWidth(Math.round(event.nativeEvent.layout.width))}>
      <View style={{ flex: 1, flexDirection: "row" }}>
      <HostScrollView
        ref={scroll}
        stickyHeaderIndices={[1]}
        contentContainerStyle={{ paddingBottom: 24 }}
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;
          if (width !== box.width || height !== box.height) setBox({ width, height });
          diffWindow?.resized(width - 2 * pad, height);
        }}
        onContentSizeChange={() => {
          diffWindow?.checkSoon();
          if (diffWindow && jumping()) scrollToFile(jump.current!.path);
        }}
        scrollEventThrottle={64}
        onScroll={(event) => {
          diffWindow?.scrolled(event.nativeEvent.contentOffset.y);
          if (tab !== "files" || jumping()) return;
          const tops = new Map(paths.flatMap((path) => (fileTop(path) === undefined ? [] : [[path, fileTop(path)!] as const])));
          const at = fileAt(tops, paths, event.nativeEvent.contentOffset.y + tabsHeight + 12);
          if (at !== current) setCurrent(at);
        }}
      >
        {/* Header */}
        <View style={{ paddingHorizontal: pad, paddingTop: pad, paddingBottom: 10, gap: 8, width: "100%", maxWidth, alignSelf: "center" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <PrStateIcon theme={theme} state={upstream.data?.state ?? lifecycleOf(details, pr.isDraft)} />
            <Avatar theme={theme} login={author} size={24} />
            <Text style={{ ...muted, flex: 1 }} numberOfLines={1}>
              <Text style={{ color: theme.colors.foreground, fontWeight: "600" }}>{author || "?"}</Text>
              {`  ·  ${prRefLabel(pr)}  ·  ${agoText(run.createdAt ?? run.updatedAt)}`}
              {!split && queue.length > 1 && position >= 0 ? `  ·  ${position + 1} of ${queue.length}` : ""}
              {"  ·  "}
              <Text style={{ color: theme.colors.statusSuccess }}>+{details?.additions ?? pr.additions}</Text> <Text style={{ color: theme.colors.statusDanger }}>−{details?.deletions ?? pr.deletions}</Text>
              {layout.compact ? "" : `  ·  ${details?.changedFiles ?? pr.files.length} files`}
            </Text>
            {!split && queue.length > 1 ? (
              <>
                <Chip theme={theme} label="‹" accessibilityLabel="Previous review" disabled={position <= 0} onPress={() => goTo(-1)} />
                <Chip theme={theme} label="›" accessibilityLabel="Next review" disabled={position < 0 || position >= queue.length - 1} onPress={() => goTo(1)} />
              </>
            ) : null}
            <CopyLinkButton theme={theme} url={pr.url} />
            <IconButton theme={theme} icon="ExternalLink" label={`Open on GitHub${key("O")}`} onPress={() => openUrl(pr.url)} />
            {run.agentId && navigation ? <IconButton theme={theme} icon="MessageSquare" label="Reviewer chat" onPress={() => openReviewerChat(navigation, onHost({ ...run, agentId: run.agentId! }), layout.compact)} /> : null}
          </View>
          <Text style={{ color: theme.colors.foreground, fontSize: layout.compact ? 18 : 22, fontWeight: "700", lineHeight: layout.compact ? 24 : 28 }}>{pr.title}</Text>
          {details ? <BranchLine theme={theme} base={details.baseRef} head={details.headRef} /> : null}
          {column ? null : <StatusRow theme={theme} {...status} trailing={status.previews} />}
          {column ? null : layout.compact ? (
            <PeopleLine theme={theme} facts={upstream.data?.facts} reviewers={reviewers} me={view?.me} stale={Boolean(upstreamFailedAt)} loading url={pr.url} onOpenUrl={openUrl} />
          ) : (
            <PeopleRow theme={theme} facts={upstream.data?.facts} reviewers={reviewers} me={view?.me} stale={Boolean(upstreamFailedAt)} onOpenUrl={openUrl} />
          )}
          {stale && run.state !== "running" ? (
            <Banner theme={theme} color={theme.colors.statusWarning}>
              <Text style={{ ...muted, flex: 1, minWidth: 220 }}>
                New commits since this draft ({draft?.version.slice(0, 7)} → {headSha?.slice(0, 7)}). Move the comments to the new head to keep your decisions (no AI run; the summary stays as written), re-draft from scratch, or post it as is on {draft?.version.slice(0, 7)}.
              </Text>
              {draft && !draft.postedUrl ? <Chip theme={theme} active label={busy === "reanchor" ? "Moving…" : "Move comments to the new head"} disabled={Boolean(busy)} onPress={() => void carry()} /> : null}
              <Chip theme={theme} label={busy === "redraft" ? "Re-drafting…" : "Re-draft at the new head"} disabled={Boolean(busy)} onPress={() => void rerun()} />
            </Banner>
          ) : null}
          {dismissed ? (
            <Banner theme={theme} color={theme.colors.foregroundMuted}>
              <Text style={{ ...muted, flex: 1, minWidth: 220 }}>You dismissed this review ({agoText(run.updatedAt)}). Restore it to edit and post it.</Text>
              <Chip theme={theme} active label={busy === "restore" ? "Restoring…" : "Restore"} disabled={Boolean(busy)} onPress={() => void restore()} />
            </Banner>
          ) : null}
          {run.trusted === false ? (
            <Banner theme={theme} color={theme.colors.statusWarning}>
              <Text style={{ ...muted, flex: 1 }}>Read-only run: the author is not trusted, so the reviewer could only read.</Text>
            </Banner>
          ) : null}
          {notice ? <Text style={{ color: theme.colors.statusSuccess, fontSize: 13 }}>{notice}</Text> : null}
          {error ? <Text style={{ color: theme.colors.statusDanger, fontSize: 13 }}>{error}</Text> : null}
        </View>

        {/* Sticky tabs */}
        <PaneTabs<Tab> theme={theme} tabs={tabs} selected={tab} onSelect={setTab} pad={pad} maxWidth={maxWidth} onHeight={setTabsHeight} />

        {/* Content */}
        <DiffWindowProvider value={diffWindow}>
        <View
          ref={(node) => {
            content.current = node;
            if (diffWindow) diffWindow.content.current = node;
          }}
          collapsable={false}
          onLayout={(event) => {
            contentY.current = event.nativeEvent.layout.y;
            if (diffWindow) diffWindow.contentY = event.nativeEvent.layout.y;
          }}
          style={{ paddingHorizontal: pad, paddingTop: 14, gap: 12, width: "100%", maxWidth, alignSelf: "center" }}
        >
          {tab === "summary" && draft && verdict ? (
            <BriefBand
              theme={theme}
              verdict={verdict}
              draft={draft}
              brief={cardBrief(draft)}
              drafted={`${ageLabel("drafted", draft.createdAt)}${draft.reanchored ? ` · ${ageLabel("moved", draft.reanchored.at)}` : ""}${!own && draft.verdictOverride ? " · verdict changed by you" : ""}`}
              onOpen={(item) => openFile(item.where.replace(/:\d+$/, ""))}
            />
          ) : null}
          {tab === "summary" && recapShown?.kind === "recap" ? (
            <RecapView recap={recapShown.recap} ai={recapShown.ai} theme={theme} onOpen={openUrl} onSince={() => setTab("since")} onFiles={() => setTab("files")} />
          ) : null}
          {tab === "summary" && (recapShown?.kind === "checking" || recapShown?.kind === "failed") ? <RecapStatus theme={theme} panel={recapShown} onRetry={retryRecap} /> : null}
          {draftLoading && tab !== "files" && tab !== "github" ? <ActivityIndicator color={theme.colors.foregroundMuted} style={{ alignSelf: "flex-start" }} /> : null}
          {noDraft && tab !== "files" && tab !== "github" ? (
            noDraft.kind === "drafting" ? (
              <View style={{ gap: 10, alignItems: "flex-start", backgroundColor: theme.colors.surface1, borderRadius: 10, padding: 14 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <ActivityIndicator color={theme.colors.foregroundMuted} />
                  <Text style={{ color: theme.colors.foreground, fontSize: 14, fontWeight: "600" }}>{noDraft.title}</Text>
                </View>
                <Text style={muted}>
                  The summary, verdict and comments appear here when the draft is saved{run.state === "running" ? ` (started ${agoText(run.updatedAt)})` : ""}. Read the Files and the GitHub tab in the meantime.
                </Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Chip theme={theme} label="Files" style={small} textStyle={{ fontSize: 12 }} onPress={() => setTab("files")} />
                  {run.agentId && navigation ? <Chip theme={theme} label="Watch the reviewer" style={small} textStyle={{ fontSize: 12 }} onPress={() => openReviewerChat(navigation, onHost({ ...run, agentId: run.agentId! }), layout.compact)} /> : null}
                </View>
              </View>
            ) : (
              <View style={{ gap: 10, alignItems: "flex-start" }}>
                <Text style={muted}>{noDraft.text}</Text>
                <Chip theme={theme} active label={busy === "redraft" ? "Rerunning…" : "Rerun"} disabled={Boolean(busy)} onPress={() => void rerun("Rerunning the review. It appears in the Inbox when it's ready.")} />
              </View>
            )
          ) : null}

          {tab === "summary" && draft ? (
            <>
              {draft.reviewedVersion && draft.reviewedVersion !== draft.version ? (
                <Text style={muted}>
                  Written for {draft.reviewedVersion.slice(0, 7)}. The comments were moved to {draft.version.slice(0, 7)} without a new review; see what changed in Since {draft.reviewedVersion.slice(0, 7)}.
                </Text>
              ) : null}
              <Markdown text={draft.summary} theme={theme} />
              {draft.reasoning ? (
                <View style={{ gap: 8, backgroundColor: theme.colors.surface1, borderRadius: 10, padding: 12 }}>
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, fontWeight: "600", letterSpacing: 0.5 }}>WHY {draft.verdict.toUpperCase()}</Text>
                  <Markdown text={draft.reasoning} theme={theme} size={14} />
                </View>
              ) : null}
              {editable && askingSummary ? (
                <AskBox
                  theme={theme}
                  onCancel={() => setAskingSummary(false)}
                  onAsk={async (question) => {
                    if (await ask(question, "your summary and verdict")) setAskingSummary(false);
                  }}
                />
              ) : null}
            </>
          ) : null}

          {tab === "walkthrough" && draft && !details ? <ActivityIndicator color={theme.colors.foregroundMuted} /> : null}
          {tab === "walkthrough" && draft && details
            ? chapters.map((chapter, index) => {
                const open = !closedChapters.has(index);
                const title = chapter.other ? chapter.title : `${index + 1}. ${chapter.title}`;
                return (
                  <View key={chapter.title + index} style={{ gap: 8, paddingBottom: 8 }}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: open }}
                      accessibilityLabel={`${open ? "Collapse" : "Expand"} ${title}`}
                      onPress={() => toggleChapter(index)}
                      style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}
                    >
                      <Text style={{ flex: 1, color: theme.colors.foreground, fontSize: 16, fontWeight: "700" }}>
                        {title}
                        <Text style={{ ...muted, fontWeight: "400" }}>
                          {"  "}
                          {chapter.files.filter((path) => chapterViewed(draft, files, path)).length}/{chapter.files.length} viewed
                        </Text>
                      </Text>
                      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, paddingTop: 4 }}>{open ? "▾" : "▸"}</Text>
                    </Pressable>
                    {open && chapter.body ? <Markdown text={chapter.body} theme={theme} size={14} /> : null}
                    {open ? chapter.files.map((path) => fileDiff(path)) : null}
                  </View>
                );
              })
            : null}

          {tab === "since" && since && since.kind !== "none" ? (
            <SinceView
              since={since}
              theme={theme}
              compact={layout.compact}
              muted={muted}
              open={sinceOpen}
              onToggle={onToggleSince}
              // Only a draft at the head has comments on these lines; the old side here is the old commit, not the base.
              comments={(path) => (stale ? [] : (commentsByFile.get(path) ?? []).filter((comment) => comment.side === "RIGHT" && !comment.drifted))}
              actions={sinceActions}
              onFiles={() => setTab("files")}
            />
          ) : null}

          {tab === "files" ? (
            details ? (
              <View onLayout={(event) => (rowY.current = event.nativeEvent.layout.y)} style={{ flexDirection: sidebar ? "row" : "column", alignItems: sidebar ? "flex-start" : "stretch", gap: sidebar ? 20 : 12 }}>
                {sidebar ? (
                  <ScrollView
                    style={[{ width: 300, flexGrow: 0, flexShrink: 0, maxHeight: Math.max(240, box.height - tabsHeight - 24) }, STICKY(tabsHeight + 12)]}
                    contentContainerStyle={{ paddingBottom: 8 }}
                  >
                    {fileIndex}
                  </ScrollView>
                ) : (
                  <View style={{ gap: 8, backgroundColor: theme.colors.surface1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 }}>
                    <Pressable accessibilityRole="button" accessibilityState={{ expanded: indexOpen }} onPress={() => setIndexOpen(!indexOpen)} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Text style={{ flex: 1, color: theme.colors.foreground, fontSize: 13, fontWeight: "600" }}>
                        File list <Text style={{ ...muted, fontWeight: "400" }}>· {viewedCount}/{files.length} viewed</Text>
                      </Text>
                      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>{indexOpen ? "▾" : "▸"}</Text>
                    </Pressable>
                    {indexOpen ? fileIndex : null}
                  </View>
                )}
                <View onLayout={(event) => (listY.current = event.nativeEvent.layout.y)} style={{ flex: sidebar ? 1 : undefined, minWidth: 0, gap: 12 }}>
                  <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                    <Chip theme={theme} label="Expand all" onPress={() => setOpenFiles(new Set(files.map((file) => file.path)))} />
                    <Chip theme={theme} label="Collapse all" onPress={() => setOpenFiles(new Set())} />
                    {live.length ? <Chip theme={theme} label="Only commented" onPress={() => setOpenFiles(new Set(live.map((comment) => comment.path)))} /> : null}
                    <Chip theme={theme} label="Not viewed" onPress={() => setOpenFiles(new Set(files.filter((file) => !isViewed(draft, file)).map((file) => file.path)))} />
                    <Text style={{ ...muted, alignSelf: "center" }}>
                      {viewedCount}/{files.length} viewed
                    </Text>
                    {Platform.OS === "web" && !layout.compact ? (
                      <Text style={{ ...muted, fontSize: 12, alignSelf: "center", marginLeft: "auto" }}>
                        <Text style={{ fontFamily: MONO }}>j</Text>/<Text style={{ fontFamily: MONO }}>k</Text> next/previous file{canMarkViewed ? " · " : ""}
                        {canMarkViewed ? <Text style={{ fontFamily: MONO }}>v</Text> : null}
                        {canMarkViewed ? " viewed" : ""}
                      </Text>
                    ) : null}
                  </View>
                  {files.map((file) => fileDiff(file.path, true))}
                </View>
              </View>
            ) : (
              <ActivityIndicator color={theme.colors.foregroundMuted} />
            )
          ) : null}

          {tab === "github" ? (
            <>
              {details ? (
                <>
                  <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <Text style={muted}>
                      by {details.author} · opened {agoText(details.createdAt)}
                    </Text>
                    <PrStatePill theme={theme} details={details} />
                    {details.threads.length ? <Pill theme={theme} color={theme.colors.foregroundMuted}>{details.threads.length} comments from others</Pill> : null}
                  </View>
                  <Markdown text={details.body} theme={theme} />
                </>
              ) : (
                <ActivityIndicator color={theme.colors.foregroundMuted} />
              )}
              <GitHubTab key={run.itemKey} data={upstream.data} error={upstream.error} loading={upstream.isFetching} onRefresh={() => {
                void upstream.refetch();
                void deployments.refetch();
              }} pr={pr} theme={theme} focusUrl={params.comment} />
            </>
          ) : null}

          {tab === "comments" && draft ? (
            draft.comments.length ? (
              draft.comments.map((comment) => (
                <CommentCard
                  key={comment.id}
                  comment={comment}
                  theme={theme}
                  editable={editable}
                  where={details ? placement(comment, files) : "inline"}
                  onChange={(change) => actions.onChange(comment.id, change)}
                  onDelete={() => actions.onDelete(comment.id)}
                  onDiscuss={(question) => ask(question, `your comment on ${comment.path}${comment.line ? `:${comment.line}` : ""} (${comment.id}): "${comment.body}"`)}
                  onOpenFile={() => {
                    setTab("files");
                    jumpTo(comment.path);
                  }}
                />
              ))
            ) : (
              <Text style={muted}>No inline comments. Open a file and tap a line to add one.</Text>
            )
          ) : null}
          {editable ? <SelectionAsk theme={theme} container={content} about={selectionAbout} onAsk={ask} resetKey={`${runId} ${tab}`} /> : null}
        </View>
        </DiffWindowProvider>
      </HostScrollView>
      {column ? <PeopleColumn theme={theme} facts={upstream.data?.facts} reviewers={reviewers} me={view?.me} stale={Boolean(upstreamFailedAt)} onOpenUrl={openUrl} status={status} /> : null}
      </View>

      {/* Decision bar: one row. */}
      {draft && !draft.postedUrl && verdict ? (
        <View style={{ borderTopWidth: 1, borderTopColor: theme.colors.border, backgroundColor: theme.colors.surface1, paddingHorizontal: pad, paddingVertical: 10 }}>
          <View style={{ gap: 8, width: "100%", maxWidth, alignSelf: "center" }}>
            {handingOff && run ? (
              <HandoffPanel
                theme={theme}
                hasDraft={Boolean(draft)}
                loadPeople={() => people({ itemKey: run.itemKey })}
                onCancel={() => setHandingOff(false)}
                onHandoff={(input) =>
                  act("handoff", async (here) => {
                    const result = await handoff({ runId, ...input });
                    if (!here()) return;
                    setHandingOff(false);
                    setNotice(`Handed off to ${input.to.startsWith("@") ? input.to : `@${input.to}`}.`);
                    setDraft((current) => (current ? { ...current, postedUrl: result.url } : current));
                  })
                }
              />
            ) : null}
            {mismatch && editable ? (
              <Text style={{ color: theme.colors.statusWarning, fontSize: 12 }}>
                {mismatch}.{" "}
                <Text style={{ color: theme.colors.accent }} onPress={() => void ask("The verdict disagrees with the findings still standing. Fix whichever is wrong.", "the verdict")}>
                  Ask the reviewer
                </Text>
              </Text>
            ) : null}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              {editable ? (
                <Pressable accessibilityRole="button" {...tip(`Ask the reviewer${key("A")}`)} onPress={() => { setTab("summary"); setAskingSummary(true); }} style={{ borderWidth: 1, borderColor: theme.colors.border, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10 }}>
                  <Text style={{ color: theme.colors.foreground, fontWeight: "600", fontSize: 14 }}>Ask the reviewer</Text>
                </Pressable>
              ) : null}
              {editable ? (
                <RecordButton
                  theme={theme}
                  runId={runId}
                  onSent={() => {
                    if (shown.current === runId && run.agentId && navigation) openReviewerChat(navigation, onHost({ ...run, agentId: run.agentId }), layout.compact);
                  }}
                />
              ) : null}
              <Pressable accessibilityRole="button" accessibilityLabel="Preview what will post" onPress={() => setPreviewing(true)} hitSlop={6}>
                <Text style={{ ...muted, textDecorationLine: "underline" }} numberOfLines={2}>
                  {commentsLine(live.length, folded, draft.bodyOverride !== undefined)}
                </Text>
              </Pressable>
              <View style={{ flex: 1 }} />
              <ActionMenu theme={theme} icon="Ellipsis" accessibilityLabel="More actions" disabled={Boolean(busy)} items={moreItems} />
              {split ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Later" {...tip(`Later${key("L")}`)} disabled={!editable} onPress={split.onLater} style={{ borderWidth: 1, borderColor: theme.colors.border, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, opacity: editable ? 1 : 0.5 }}>
                  <Text style={{ color: theme.colors.foreground, fontWeight: "600", fontSize: 14 }}>Later</Text>
                </Pressable>
              ) : null}
              {/* A split button: Post with the drafted verdict, and a caret that picks another one. In the split view and from a card it waits 6 seconds with Undo, then posts and archives; a stale draft waits for Move or Re-draft. */}
              <View style={{ flexDirection: "row", borderRadius: 10, overflow: "hidden", backgroundColor: verdictColor(theme, verdict), opacity: !editable || busy || stale ? 0.5 : 1 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Post the review to GitHub as ${verdict}${split || fromDeck ? " in 6 seconds" : run.workspaceId ? " and archive the workspace" : ""}`}
                  {...tip(`Post ${verdictWords(verdict)}${key("P")}`)}
                  disabled={!editable || Boolean(busy) || stale}
                  onPress={() => {
                    if (split) return split.onPost(verdict);
                    if (fromDeck) {
                      deckActions.postLater(run, pr.number, verdict);
                      openScreen({ screenId: INBOX_SCREEN, params: { view: "cards" } });
                      return;
                    }
                    void submit(Boolean(run.workspaceId));
                  }}
                  style={{ paddingHorizontal: 16, paddingVertical: 10 }}
                >
                  <Text style={{ color: theme.colors.accentForeground, fontWeight: "600", fontSize: 14 }}>
                    {busy === "post" || busy === "post-archive" ? "Posting…" : `Post ${verdictWords(verdict)}${!split && !fromDeck && run.workspaceId ? " & archive" : ""}`}
                  </Text>
                </Pressable>
                <View style={{ width: 1, backgroundColor: tint(theme.colors.accentForeground, 0.35) }} />
                <ActionMenu theme={theme} icon="ChevronDown" iconColor={theme.colors.accentForeground} accessibilityLabel="Choose the verdict" disabled={!editable || Boolean(busy)} items={verdictItems} />
              </View>
            </View>
          </View>
        </View>
      ) : draft?.postedUrl ? (
        <View style={{ borderTopWidth: 1, borderTopColor: theme.colors.border, padding: 12, flexDirection: "row", gap: 10, justifyContent: "center", backgroundColor: theme.colors.surface1 }}>
          <Chip theme={theme} label={`Posted ${draft.postedVerdict ?? draft.verdict} ↗`} onPress={() => openUrl(draft.postedUrl!)} />
          {next ? <Chip theme={theme} active label="Next review ›" onPress={() => setRunId(next)} /> : null}
        </View>
      ) : null}

      {linked && run ? (
        <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}>
          <LinkedPage theme={theme} compact={layout.compact} target={linked} pr={{ itemKey: run.itemKey }} headSha={headSha} onBack={() => setLinked(null)} />
        </View>
      ) : null}

      <Modal title="Preview" open={previewing && Boolean(draft)} onOpenChange={setPreviewing}>
        <Modal.Content>
          {draft ? (
            <PreviewPane
              theme={theme}
              runId={runId}
              stamp={JSON.stringify(draft)}
              editable={editable}
              onDraft={setDraft}
              load={() => preview({ runId })}
              saveBody={(body) => saveBody({ runId, body })}
            />
          ) : null}
        </Modal.Content>
      </Modal>
    </View>
  );
}

const TAB_ABOUT: Record<Tab, string> = {
  summary: "your summary",
  walkthrough: "your code tour",
  since: "the changes since your last look",
  files: "the files",
  github: "the PR description, checks and activity",
  comments: "your comments",
};

// The client compiles without the DOM lib; the two DOM shapes `fileTop` reads on web.
type Box = { getBoundingClientRect(): { top: number }; scrollTop: number };

/** What changed since the commit the human last reviewed: its commits, then each changed file's diff. */
function SinceView({
  since,
  theme,
  compact,
  muted,
  open,
  onToggle,
  comments,
  actions,
  onFiles,
}: {
  since: Exclude<Since, { kind: "none" }>;
  theme: PluginScreenProps["theme"];
  compact: boolean;
  muted: { color: string; fontSize: number };
  open: Set<string>;
  onToggle: (path: string) => void;
  comments: (path: string) => ReviewDraft["comments"];
  actions: DiffActions;
  onFiles: () => void;
}) {
  const what = `${SINCE_FROM[since.from]}${since.at ? ` (${agoText(since.at)})` : ""}, ${since.base.slice(0, 7)}`;
  if (since.kind === "same") return <Text style={muted}>No new commits since {what}.</Text>;
  if (since.kind === "rewritten")
    return (
      <View style={{ gap: 8, alignItems: "flex-start" }}>
        <Text style={{ color: theme.colors.statusWarning, fontSize: 14 }}>
          {since.why === "unreachable" ? `GitHub no longer has ${since.base.slice(0, 7)}` : `The branch no longer contains ${since.base.slice(0, 7)}`}: it was force-pushed or rebased since {SINCE_FROM[since.from]}, so there's no clean diff of what changed. Read the full diff instead.
        </Text>
        <Chip theme={theme} label="Open Files" onPress={onFiles} />
      </View>
    );
  return (
    <>
      <Text style={muted}>
        Since {what} → {since.head.slice(0, 7)}: {since.commits.length} commit{since.commits.length === 1 ? "" : "s"}, {since.files.length} file{since.files.length === 1 ? "" : "s"}
        {since.hidden ? `, plus ${since.incomplete ? "at least " : ""}${since.hidden} the PR doesn't change (merged from the base branch), left out` : ""}.
      </Text>
      {since.incomplete ? <Text style={{ color: theme.colors.statusWarning, fontSize: 13 }}>GitHub lists at most 300 changed files and the full list couldn't be read, so some of the PR's files may be missing here. Check them in Files.</Text> : null}
      {since.commits.length ? (
        <View style={{ gap: 4, backgroundColor: theme.colors.surface1, borderRadius: 10, padding: 10 }}>
          {since.commits.map((commit) => (
            <Text key={commit.sha} style={{ color: theme.colors.foreground, fontSize: 13 }} numberOfLines={1}>
              <Text style={{ fontFamily: MONO, color: theme.colors.foregroundMuted }}>{commit.sha.slice(0, 7)}</Text> {commit.message.split("\n")[0]}
            </Text>
          ))}
        </View>
      ) : null}
      {since.files.length ? (
        since.files.map((file) => <FileDiff key={file.path} file={file} comments={comments(file.path)} theme={theme} compact={compact} open={open.has(file.path)} onToggle={onToggle} actions={actions} />)
      ) : (
        <Text style={muted}>None of the PR's files changed.</Text>
      )}
    </>
  );
}

function chapterViewed(draft: ReviewDraft | null, files: PrDetails["files"], path: string) {
  return isViewed(draft, { path, patch: files.find((file) => file.path === path)?.patch });
}

/** Indexes of the chapters whose every file passes `viewed`; those start (or become) folded. */
function chapterIndexes(chapters: { files: string[] }[], viewed: (path: string) => boolean) {
  return chapters.flatMap((chapter, index) => (chapter.files.length && chapter.files.every(viewed) ? [index] : []));
}

/** A square icon button for the header: Open on GitHub, Reviewer chat. */
/** A condition that changes what Post does, as one band under the header. */
function Banner({ theme, color, children }: { theme: PluginScreenProps["theme"]; color: string; children: React.ReactNode }) {
  return <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap", borderWidth: 1, borderColor: tint(color, 0.45), backgroundColor: tint(color, 0.08), borderRadius: 10, padding: 10 }}>{children}</View>;
}

/** The PR's state before `pr_upstream` answers: closed or merged from the details, else open or draft. */
function lifecycleOf(details: PrDetails | undefined | null, isDraft: boolean): PrLifecycle {
  const closed = details ? prState(details).state : "open";
  if (closed !== "open") return closed;
  return isDraft ? "draft" : "open";
}
