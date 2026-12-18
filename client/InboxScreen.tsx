import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { BackHandler, Platform, View } from "react-native";
import type { QueueTab } from "../shared/deck";
import { drafted, opensReview, type Run } from "../shared/inbox";
import { CategoryPicker, PickerInHeader } from "./CategoryPicker";
import { InboxDeck } from "./InboxDeck";
import { InboxQueue, useInboxQueue } from "./InboxQueue";
import { InboxSplit } from "./InboxSplit";
import { openScreen, REVIEW_SCREEN, setPluginNavigation } from "./nav";
import { RunDetail } from "./RunDetail";

export const INBOX_SCREEN = "inbox";

/**
 * How the Inbox opens on a phone, kept while the app runs: the cards (default) or the queue, at the tab it
 * was on. A wide window always shows the split view; an older build's remembered "list" no longer exists.
 */
let phoneView: "cards" | "list" = "cards";
let phoneTab: QueueTab = "decide";

/** The Inbox screen: the cards or the queue on a phone, the split view on a wide window. */
export function InboxScreen(props: PluginScreenProps) {
  const { layout, params, navigation } = props;
  // A run from another host opens its review there.
  useEffect(() => {
    setPluginNavigation(navigation);
  }, [navigation]);
  const [phone, setPhone] = useState(phoneView);
  // ⌘K "Go through drafted reviews one card at a time", also on a screen already open.
  useEffect(() => {
    if (params.view !== "cards") return;
    phoneView = "cards";
    setPhone("cards");
  }, [params.view]);
  const show = (next: "cards" | "list", tab?: QueueTab) => {
    if (tab) phoneTab = tab;
    setPhone((phoneView = next));
  };
  // COMPAT(pluginHeaderActions): see `PickerInHeader`.
  const { setHeaderActions } = props as { setHeaderActions?: (node: ReactNode | null) => void };
  useEffect(() => {
    if (!setHeaderActions) return;
    setHeaderActions(<CategoryPicker inHeader />);
    return () => setHeaderActions(null);
  }, [setHeaderActions]);
  const body = !layout.compact ? (
    <InboxSplit {...props} />
  ) : phone === "cards" ? (
    <InboxDeck theme={props.theme} layout={layout} navigation={navigation} hostId={props.host.id} onShowList={(tab) => show("list", tab)} />
  ) : (
    <PhoneQueue {...props} onShowCards={() => show("cards")} />
  );
  return <PickerInHeader.Provider value={setHeaderActions !== undefined}>{body}</PickerInHeader.Provider>;
}

/**
 * The phone list: the split view's queue at full width. A row with a review opens it full screen; one
 * without opens its run detail over the queue, so back returns to the same tab and row. While the detail
 * is up, the system back closes it and screen readers skip the queue under it.
 */
function PhoneQueue({ theme, layout, navigation, host, onShowCards }: PluginScreenProps & { onShowCards(): void }) {
  // Rerun from a run's detail: the detail follows the PR's newest run, which may have a new id.
  const detailRef = useRef<string | null>(null);
  const q = useInboxQueue(host.id, phoneTab, { shownId: () => detailRef.current, onFollow: (run) => setDetailId((open) => (open ? run.id : open)) });
  phoneTab = q.tab;
  const [detailId, setDetailId] = useState<string | null>(null);
  const detail = detailId ? q.view?.runs.find((run) => run.id === detailId) : undefined;
  const detailOpen = Boolean(detail && q.view);
  detailRef.current = detailOpen ? detailId : null;
  useEffect(() => {
    // Android only: react-native-web's BackHandler logs an error. Registered after the app's own handler, so it
    // runs first; the detail closes before it opens another screen (`onLeave`), so a press there isn't taken.
    if (!detailOpen || Platform.OS !== "android") return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      setDetailId(null);
      return true;
    });
    return () => subscription.remove();
  }, [detailOpen]);
  const open = (run: Run) => {
    if (drafted(run) || run.state === "needs-decision" || opensReview(run, q.view)) openScreen({ screenId: REVIEW_SCREEN, params: { runId: run.id } });
    else setDetailId(run.id);
  };
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }} accessibilityElementsHidden={detailOpen} importantForAccessibility={detailOpen ? "no-hide-descendants" : "auto"} aria-hidden={detailOpen || undefined}>
        <InboxQueue q={q} theme={theme} compact style={{ flex: 1 }} onOpen={open} onShowCards={onShowCards} />
      </View>
      {detail && q.view ? (
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
          <RunDetail
            key={detail.id}
            run={detail}
            view={q.view}
            theme={theme}
            navigation={navigation}
            compact={layout.compact}
            shown={q.shown}
            hostLabel={q.labelOf(detail.id)}
            refresh={q.refresh}
            pollNow={q.pollNow}
            onBack={() => setDetailId(null)}
            onLeave={() => setDetailId(null)}
            onStarted={(run) => q.follow(run.itemKey, run.rule, run.id)}
          />
        </View>
      ) : null}
    </View>
  );
}
