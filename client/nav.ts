import type { PluginOpenScreenInput, PluginPanelLocation, PluginScreenProps } from "@getpaseo/plugin/client";
import { untag } from "../shared/hosts";
import type { ReviewLocation } from "../shared/inbox";

/** paseo-inbox's review screen. Other plugins open it by this id, so it is a public contract. */
export const REVIEW_SCREEN = "review";

// COMPAT(screenTabs): the FSH host opens a screen as a tab of `workspaceId`; @getpaseo/plugin 0.15.3 has no
// type for it yet, and older hosts ignore it and open the screen over the app. Drop once the SDK ships it.
// COMPAT(screenTabLocation): `location: "explorer"` puts that tab in the Explorer sidebar on FSH hosts that list
// it in `screenTabLocations`; older ones ignore it. Drop the field from this type once the SDK ships it.
// COMPAT(crossHostScreenTabs): `workspaceServerId` is the host of `workspaceId` when that isn't this plugin's own.
// Only hosts that send `sourceWorkspace` to link handlers give us one. Drop the field once the SDK ships it.
type OpenScreenInput = PluginOpenScreenInput & { workspaceId?: string; workspaceServerId?: string; location?: PluginPanelLocation };

/** A workspace to open a screen in; without `serverId` it is on this plugin's host. */
export type WorkspaceTarget = { workspaceId: string; serverId?: string };

type NavOptions = {
  /** The host can put a workspace tab in Explorer. */
  explorerTabs?: boolean;
  /** The human's `reviewLocation` setting; unknown means "main". */
  reviewLocation?: () => ReviewLocation | undefined;
  /** Opens one of this plugin's settings screens. */
  openSettings?: (id: string) => void;
};

// Screens get no openScreen prop; the client entry hands the context's one over at startup, with whether
// the host can put a workspace tab in Explorer and where the human wants reviews.
let open: ((input: OpenScreenInput) => void) | null = null;
let options: NavOptions = {};
export const setOpenScreen = (fn: (input: PluginOpenScreenInput) => void, next: NavOptions = {}) => {
  open = fn;
  options = next;
};
/** This plugin's id, which `navigation.openPluginScreen` needs to open one of its screens on another host. */
const PLUGIN_ID = "paseo-inbox";
type OpenPluginScreen = (input: OpenScreenInput & { pluginId: string; serverId: string }) => void;
// The Inbox screen hands its navigation over, so a run from another host opens its review there.
// COMPAT(openPluginScreen): typed locally until the npm SDK has it (Paseo v0.17 FSH). Remove after 2027-03-01.
let openOnHost: OpenPluginScreen | null = null;
export const setPluginNavigation = (navigation: PluginScreenProps["navigation"]) => {
  openOnHost = (navigation as { openPluginScreen?: OpenPluginScreen } | undefined)?.openPluginScreen ?? null;
};

/** Opens one of this plugin's screens; a tagged `runId` (a run from another host, `shared/hosts.ts`) opens it on that host. */
export const openScreen = (input: OpenScreenInput) => {
  const runId = input.params?.runId;
  const remote = runId ? untag(runId) : null;
  if (!remote?.serverId) return open?.(input);
  const { workspaceId, ...rest } = input;
  openOnHost?.({ ...rest, pluginId: PLUGIN_ID, serverId: remote.serverId, params: { ...input.params, runId: remote.id }, ...(workspaceId ? { workspaceId: untag(workspaceId).id } : {}) });
};

/** Opens an agent's chat; a tagged id opens it on its host. */
export function openAgentChat(navigation: NonNullable<PluginScreenProps["navigation"]>, agentId: string) {
  const { serverId, id } = untag(agentId);
  navigation.openAgent({ agentId: id, ...(serverId ? { serverId } : {}) });
}

/** Settings → Plugins → paseo-inbox. */
export const openInboxSettings = () => options.openSettings?.("inbox");

/** The host can put a review in the Explorer sidebar, so the `reviewLocation` setting means something. */
export const canOpenReviewsInExplorer = () => Boolean(options.explorerTabs);

/** Reviews go to the Explorer sidebar only when the human chose it and the host supports it. */
const reviewsInExplorer = () => Boolean(options.explorerTabs) && options.reviewLocation?.() === "explorer";

/**
 * Opens a run's review. With a workspace it is a tab of that workspace: in the main view by default (the host
 * shows it in a sheet on phones), or in its Explorer sidebar, beside the reviewer chat, when the human chose
 * that and the host can put it there. Without one it opens over the app.
 */
export const openReview = (runId: string, workspaceId?: string | null) =>
  openScreen({ screenId: REVIEW_SCREEN, params: { runId }, ...(workspaceId ? { workspaceId, ...(reviewsInExplorer() ? { location: "explorer" as const } : {}) } : {}) });

/**
 * Opens the review screen of a PR by link (`owner/repo#N` or URL): its newest review, or a preview to start one.
 * With a `comment` URL it opens on the GitHub tab at that comment. With a workspace it is a tab there, even when
 * that workspace is on another host.
 */
export const openPrReview = (pr: string, workspace?: WorkspaceTarget | null, comment?: string) =>
  openScreen({
    screenId: REVIEW_SCREEN,
    params: { pr, ...(comment ? { tab: "github", comment } : {}) },
    ...(workspace
      ? {
          workspaceId: workspace.workspaceId,
          ...(workspace.serverId ? { workspaceServerId: workspace.serverId } : {}),
          ...(reviewsInExplorer() ? { location: "explorer" as const } : {}),
        }
      : {}),
  });

/**
 * Opens the reviewer chat in the main pane. With reviews in the Explorer sidebar it keeps the review beside
 * the chat, so you talk to the reviewer with the draft in view. Otherwise, and on compact layouts where
 * Explorer would cover the chat, it only opens the chat: a main-view review tab would take focus back.
 */
export function openReviewerChat(
  navigation: NonNullable<PluginScreenProps["navigation"]>,
  run: { id: string; agentId: string; workspaceId?: string | null },
  compact: boolean,
) {
  openAgentChat(navigation, run.agentId);
  if (!compact && reviewsInExplorer() && run.workspaceId) openReview(run.id, run.workspaceId);
}
