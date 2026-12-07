import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { Text } from "react-native";
import { INBOX_SCREEN, InboxScreen } from "./client/InboxScreen";
import { DraftChangeCard } from "./client/DraftChangeCard";
import { setOpenScreen } from "./client/nav";
import { REVIEW_CARD, ReviewCard, ReviewCardSchema } from "./client/ReviewCard";
import { contributePrLinks } from "./client/prLinks";
import { contributeReviewPills } from "./client/reviewPills";
import { InboxSettings } from "./client/SettingsScreen";
import { REVIEW_SCREEN, ReviewScreen } from "./client/ReviewScreen";
import { useAllInboxes } from "./client/hosts";
import { snapshot } from "./client/useInbox";
import { observeWorkspaces } from "./client/workspaces";
import { needsDecisionCount } from "./shared/inbox";
import { DRAFT_CARD, DraftCardSchema, draftCardFor } from "./shared/timeline";

/** The FSH host's needs-input orange; older hosts only have the status warning. */
function attentionColor(theme: PluginSidebarItemProps["theme"]): string {
  return (theme.colors as { attention?: string }).attention ?? theme.colors.statusWarning;
}

function InboxItem({ currentScreen, openScreen, theme, host }: PluginSidebarItemProps) {
  // Every host's runs: the sidebar shows one Inbox row however many hosts have the plugin.
  const { view, snoozed } = useAllInboxes(host.id, 60_000);
  const count = needsDecisionCount(view?.runs ?? [], snoozed);
  return (
    <SidebarRow
      icon="Inbox"
      active={currentScreen?.screenId === INBOX_SCREEN}
      onPress={() => openScreen({ screenId: INBOX_SCREEN })}
      trailing={count ? <Text style={{ color: attentionColor(theme), fontSize: 12, fontWeight: "600" }}>{count}</Text> : null}
    />
  );
}

export default function contribute(client: PluginClientContext) {
  // COMPAT(screenTabLocation): FSH hosts list "explorer" in `screenTabLocations`; @getpaseo/plugin 0.15.3 has no
  // type for it. Drop the cast once the SDK ships it.
  const { screenTabLocations } = client as { screenTabLocations?: readonly string[] };
  setOpenScreen((input) => client.openScreen(input), {
    explorerTabs: screenTabLocations?.includes("explorer") ?? false,
    reviewLocation: () => snapshot()?.reviewLocation,
    openSettings: (id) => client.openSettings(id),
  });
  // The Inbox lists every host's runs itself, so the header needs no host picker. COMPAT(hostPicker): Paseo v0.17
  // FSH; @getpaseo/plugin 0.15.3 has no type for it, and older apps ignore it and keep the picker. Remove after 2027-03-01.
  const inboxScreen = { id: INBOX_SCREEN, title: "Inbox", Component: InboxScreen, hostPicker: false };
  client.addScreen(inboxScreen);
  client.addScreen({ id: REVIEW_SCREEN, title: "Review", Component: ReviewScreen });
  client.addSettingsScreen({ id: "inbox", title: "Settings", icon: "Settings", Component: InboxSettings });
  // Older chats still hold the "Review draft ready" card; new drafts get a composer pill instead.
  client.addTimelineRenderer({ kind: REVIEW_CARD, version: 1, schema: ReviewCardSchema, Component: ReviewCard });
  // A draft or revise tool call reads as what it changed in the draft: comments added, edited, removed.
  client.addTimelineTransformer({
    id: "draft-changes",
    query: { itemType: "tool_call" },
    transform: ({ item }) => {
      const data = draftCardFor(item);
      return data && { items: [{ type: "plugin", ...DRAFT_CARD, data }] };
    },
  });
  client.addTimelineRenderer({ ...DRAFT_CARD, schema: DraftCardSchema, Component: DraftChangeCard });
  client.addCommandCenterItem({
    id: "review-cards",
    title: "Go through drafted reviews one card at a time",
    icon: "Layers",
    context: "global",
    keywords: ["inbox", "reviews", "cards", "deck", "triage", "swipe"],
    onSelect: ({ openScreen }) => openScreen({ screenId: INBOX_SCREEN, params: { view: "cards" } }),
  });
  client.addCommandCenterItem({ id: "settings", title: "Inbox settings", icon: "Settings", context: "global", onSelect: ({ openSettings }) => openSettings("inbox") });
  client.addSidebarHeaderItem({ id: INBOX_SCREEN, title: "Inbox", Component: InboxItem });
  const stopPills = contributeReviewPills(client);
  const stopWorkspaces = observeWorkspaces(client, "inbox");
  const stopPrLinks = contributePrLinks(client);
  return () => {
    stopPrLinks();
    stopPills();
    stopWorkspaces();
  };
}
