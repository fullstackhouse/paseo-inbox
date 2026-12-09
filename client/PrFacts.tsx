import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, Modal } from "@getpaseo/plugin/client/ui";
import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { reviewerSummary, type Blocker, type Reviewer, type ReviewerState, type StatusChip, type Tone } from "../shared/prFacts";
import type { PrUpstream } from "../shared/upstream";
import { Avatar } from "./Avatar";
import { tip } from "./hostUi";
import { agoText, MONO, tint } from "./ui";

/** Panes this wide get the people column beside the content; narrower ones get the people row under the status row. */
export const COLUMN_MIN_WIDTH = 720;
export const COLUMN_WIDTH = 240;
/** How many avatars the stack draws before "+N". */
const STACK_MAX = 5;

type Facts = NonNullable<PrUpstream["facts"]>;

const toneColor = (theme: PluginTheme, tone: Tone) =>
  tone === "success"
    ? theme.colors.statusSuccess
    : tone === "danger"
      ? theme.colors.statusDanger
      : tone === "warning"
        ? theme.colors.statusWarning
        : tone === "merged"
          ? mergedColor(theme)
          : theme.colors.foregroundMuted;

/** GitHub's merged purple, for hosts whose plugin theme has no `statusMerged` yet. It reads on light and dark surfaces. */
const MERGED_FALLBACK = "#8957e5";

/**
 * The host's merged purple, tuned per light and dark theme. The `@getpaseo/plugin` version this
 * plugin builds against predates the token, hence the widened read.
 */
export const mergedColor = (theme: PluginTheme) =>
  (theme.colors as PluginTheme["colors"] & { statusMerged?: string }).statusMerged ?? MERGED_FALLBACK;

const PR_STATE: Record<PrLifecycle, { icon: string; words: string; color: (theme: PluginTheme) => string }> = {
  open: { icon: "GitPullRequest", words: "Open", color: (theme) => theme.colors.statusSuccess },
  draft: { icon: "GitPullRequestDraft", words: "Draft", color: (theme) => theme.colors.foregroundMuted },
  merged: { icon: "GitMerge", words: "Merged", color: mergedColor },
  closed: { icon: "GitPullRequestClosed", words: "Closed", color: (theme) => theme.colors.statusDanger },
};

export type PrLifecycle = "open" | "draft" | "merged" | "closed";

/** The PR's state as GitHub draws it, left of the author's avatar: green open, grey draft, purple merged, red closed. */
export function PrStateIcon({ theme, state }: { theme: PluginTheme; state: PrLifecycle }) {
  const look = PR_STATE[state];
  return (
    <View {...tip(look.words)} accessibilityLabel={look.words}>
      <Icon name={look.icon} size={18} color={look.color(theme)} />
    </View>
  );
}

const BADGE: Record<ReviewerState, { icon: string; tone: Tone; words: string }> = {
  approved: { icon: "Check", tone: "success", words: "approved" },
  changes: { icon: "X", tone: "danger", words: "changes requested" },
  commented: { icon: "MessageSquare", tone: "muted", words: "commented" },
  requested: { icon: "Dot", tone: "warning", words: "requested" },
  rerequested: { icon: "RefreshCw", tone: "warning", words: "asked again" },
};

/** A reviewer's state as a glyph. "Requested" is a solid dot: lucide's `Dot` fills a fraction of its box and reads as a speck. */
function StateGlyph({ theme, state, size }: { theme: PluginTheme; state: ReviewerState; size: number }) {
  const { icon, tone } = BADGE[state];
  const color = toneColor(theme, tone);
  if (icon !== "Dot") return <Icon name={icon} size={size} color={color} />;
  const dot = Math.round(size * 0.6);
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <View style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: color }} />
    </View>
  );
}

const who = (reviewer: Reviewer, me: string | null | undefined) => (me && reviewer.name === me ? "you" : reviewer.name);
const describe = (reviewer: Reviewer, me: string | null | undefined) =>
  `${who(reviewer, me)}: ${BADGE[reviewer.state].words}${reviewer.stale ? ", before last push" : ""}${reviewer.at ? ` ${agoText(reviewer.at)}` : ""}`;

/**
 * PR state and review decision, checks, merge state, unresolved threads, then `trailing` (the preview
 * deployments). Every chip opens the GitHub tab. When GitHub couldn't be read the chips stay, muted, with Retry.
 */
export function StatusRow(props: {
  theme: PluginTheme;
  chips: StatusChip[];
  onOpen(chip: StatusChip): void;
  leading?: ReactNode;
  trailing?: ReactNode;
  failedAt?: string | null;
  onRetry?(): void;
}) {
  const { theme } = props;
  const stale = Boolean(props.failedAt);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
      {props.leading}
      {props.chips.map((chip) => {
        const color = stale ? theme.colors.foregroundMuted : toneColor(theme, chip.tone);
        const loud = chip.tone !== "muted" && !stale;
        return (
          <Pressable
            key={chip.id}
            accessibilityRole="button"
            accessibilityLabel={`${chip.label}: open on the GitHub tab`}
            onPress={() => props.onOpen(chip)}
            style={{ borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, borderWidth: 1, borderColor: loud ? tint(color, 0.45) : theme.colors.border, backgroundColor: loud ? tint(color, 0.1) : "transparent" }}
          >
            <Text style={{ color, fontSize: 12, fontWeight: "600" }}>{chip.label}</Text>
          </Pressable>
        );
      })}
      {props.trailing}
      {stale ? (
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
          updated {agoText(props.failedAt!)} ·{" "}
          <Text accessibilityRole="button" onPress={props.onRetry} style={{ color: theme.colors.accent }}>
            Retry
          </Text>
        </Text>
      ) : null}
    </View>
  );
}

/** Overlapping avatars, each with its state badge; past `max` (five) the rest collapse into "+N". */
export function ReviewerStack({ theme, reviewers, me, size = 24, max = STACK_MAX }: { theme: PluginTheme; reviewers: Reviewer[]; me?: string | null; size?: 20 | 24; max?: number }) {
  const shown = reviewers.slice(0, max);
  const rest = reviewers.length - shown.length;
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      {shown.map((reviewer, index) => {
        const badge = BADGE[reviewer.state];
        const color = toneColor(theme, badge.tone);
        return (
          <View key={`${reviewer.team ? "team" : "user"}:${reviewer.name}`} {...tip(describe(reviewer, me))} style={{ marginLeft: index ? -6 : 0, opacity: reviewer.stale ? 0.6 : 1 }}>
            <View style={{ borderRadius: size, borderWidth: 2, borderColor: theme.colors.surface0 }}>
              {reviewer.team ? (
                <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: theme.colors.surface2, alignItems: "center", justifyContent: "center" }}>
                  <Icon name="Users" size={Math.round(size * 0.55)} color={theme.colors.foregroundMuted} />
                </View>
              ) : (
                <Avatar theme={theme} login={reviewer.name} size={size} />
              )}
            </View>
            <View style={{ position: "absolute", right: -3, bottom: -3, width: 16, height: 16, borderRadius: 8, backgroundColor: theme.colors.surface0, alignItems: "center", justifyContent: "center" }}>
              <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: tint(color, 0.25), alignItems: "center", justifyContent: "center" }}>
                <StateGlyph theme={theme} state={reviewer.state} size={10} />
              </View>
            </View>
          </View>
        );
      })}
      {rest > 0 ? <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, marginLeft: 6 }}>+{rest}</Text> : null}
    </View>
  );
}

/** Names, states and when, under the stack: what the popover shows in the atlas, opened in place so it works without hover. */
function ReviewerList({ theme, reviewers, me }: { theme: PluginTheme; reviewers: Reviewer[]; me?: string | null }) {
  return (
    <View style={{ gap: 6 }}>
      {reviewers.map((reviewer) => (
        <View key={`${reviewer.team}:${reviewer.name}`} style={{ flexDirection: "row", alignItems: "center", gap: 6, opacity: reviewer.stale ? 0.6 : 1 }}>
          <StateGlyph theme={theme} state={reviewer.state} size={12} />
          <Text numberOfLines={1} style={{ color: theme.colors.foreground, fontSize: 12, flexShrink: 1 }}>
            {who(reviewer, me)}
          </Text>
          <Text numberOfLines={1} style={{ color: theme.colors.foregroundMuted, fontSize: 12, flexShrink: 1 }}>
            {BADGE[reviewer.state].words}
            {reviewer.stale ? ", before last push" : ""}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** The column has room for names: one row per reviewer, avatar and name, then the state and when, muted. */
function Reviewers({ theme, reviewers, me, detailed }: { theme: PluginTheme; reviewers: Reviewer[]; me?: string | null; detailed?: boolean }) {
  if (!reviewers.length) return <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>No reviewers requested</Text>;
  return (
    <View style={{ gap: 10 }}>
      {reviewers.map((reviewer) => {
        return (
          <View key={`${reviewer.team ? "team" : "user"}:${reviewer.name}`} {...tip(describe(reviewer, me))} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {reviewer.team ? (
              <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: theme.colors.surface2, alignItems: "center", justifyContent: "center" }}>
                <Icon name="Users" size={13} color={theme.colors.foregroundMuted} />
              </View>
            ) : (
              <Avatar theme={theme} login={reviewer.name} size={24} />
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "500" }}>
                {who(reviewer, me)}
              </Text>
              {detailed ? (
                <Text numberOfLines={1} style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
                  {BADGE[reviewer.state].words}
                  {reviewer.stale ? ", before last push" : ""}
                  {reviewer.at ? ` ${agoText(reviewer.at)}` : ""}
                </Text>
              ) : null}
            </View>
            <StateGlyph theme={theme} state={reviewer.state} size={14} />
          </View>
        );
      })}
    </View>
  );
}

function LabelChip({ theme, name, color }: { theme: PluginTheme; name: string; color: string }) {
  const hex = /^[0-9a-f]{6}$/i.test(color) ? `#${color}` : theme.colors.foregroundMuted;
  return (
    <Text style={{ color: theme.colors.foreground, fontSize: 11, fontWeight: "600", borderRadius: 999, borderWidth: 1, borderColor: tint(hex, 0.6), backgroundColor: tint(hex, 0.18), paddingHorizontal: 7, paddingVertical: 1, overflow: "hidden" }}>
      {name}
    </Text>
  );
}

function LinkedList({ theme, linked, onOpenUrl }: { theme: PluginTheme; linked: Facts["linked"]; onOpenUrl(url: string): void }) {
  return (
    <View style={{ gap: 4 }}>
      {linked.map((item) => (
        <Pressable key={item.url} accessibilityRole="link" onPress={() => onOpenUrl(item.url)} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Icon name={item.kind === "task" ? "SquareCheck" : "CircleDot"} size={12} color={theme.colors.foregroundMuted} />
          <Text numberOfLines={2} style={{ color: theme.colors.accent, fontSize: 12, flexShrink: 1 }}>
            {item.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function Section({ theme, title, children }: { theme: PluginTheme; title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 6, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.colors.border }}>
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, fontWeight: "600" }}>{title}</Text>
      {children}
    </View>
  );
}

function Skeleton({ theme, width }: { theme: PluginTheme; width: number }) {
  return <View style={{ width, height: 12, borderRadius: 4, backgroundColor: theme.colors.surface2 }} />;
}

/** What the status row shows; the column draws the same facts as its Status and Checks sections. */
export type StatusProps = { chips: StatusChip[]; onOpen(chip: StatusChip): void; previews?: ReactNode; failedAt?: string | null; onRetry?(): void };

const BLOCKER_ICON: Record<Blocker["id"], string> = { conflicts: "TriangleAlert", checks: "CircleX", changes: "Info" };

/** The queue row's blockers: one red icon each, its words on hover and for screen readers. */
export function BlockerIcons({ theme, blockers }: { theme: PluginTheme; blockers: Blocker[] }) {
  if (!blockers.length) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      {blockers.map((blocker) => (
        <View key={blocker.id} accessible accessibilityLabel={blocker.label} {...tip(blocker.label)}>
          <Icon name={BLOCKER_ICON[blocker.id]} size={14} color={theme.colors.statusDanger} />
        </View>
      ))}
    </View>
  );
}

const CHIP_ICON: Record<StatusChip["id"], (tone: Tone) => string> = {
  state: (tone) => (tone === "success" ? "Check" : tone === "danger" ? "X" : "Circle"),
  checks: (tone) => (tone === "danger" ? "CircleX" : tone === "warning" ? "Clock" : "CircleCheck"),
  merge: (tone) => (tone === "danger" ? "TriangleAlert" : tone === "success" ? "GitMerge" : "ArrowDown"),
  threads: () => "MessageSquare",
};

function ChipLine({ theme, chip, onOpen }: { theme: PluginTheme; chip: StatusChip; onOpen(chip: StatusChip): void }) {
  // A passing checks line is green; other fine facts stay muted.
  const tone = chip.id === "checks" && chip.tone === "muted" ? "success" : chip.tone;
  const color = toneColor(theme, tone);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${chip.label}: open on the GitHub tab`} onPress={() => onOpen(chip)} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Icon name={CHIP_ICON[chip.id](chip.tone)} size={14} color={color} />
      <Text numberOfLines={1} style={{ flex: 1, color: tone === "muted" ? theme.colors.foregroundMuted : theme.colors.foreground, fontSize: 13 }}>
        {chip.label}
      </Text>
    </Pressable>
  );
}

/** The column's top: Status (review decision, merge state, threads) and Checks (with previews). */
function StatusSections({ theme, status }: { theme: PluginTheme; status: StatusProps }) {
  const checks = status.chips.filter((chip) => chip.id === "checks");
  const rest = status.chips.filter((chip) => chip.id !== "checks");
  const muted = { color: theme.colors.foregroundMuted, fontSize: 12 };
  return (
    <>
      {rest.length ? (
        <Section theme={theme} title="Status">
          {rest.map((chip) => <ChipLine key={chip.id} theme={theme} chip={chip} onOpen={status.onOpen} />)}
        </Section>
      ) : null}
      <Section theme={theme} title="Checks">
        {checks.length ? checks.map((chip) => <ChipLine key={chip.id} theme={theme} chip={chip} onOpen={status.onOpen} />) : <Text style={muted}>None</Text>}
        {status.previews}
        {status.failedAt ? (
          <Text style={muted}>
            updated {agoText(status.failedAt)} ·{" "}
            <Text accessibilityRole="button" onPress={status.onRetry} style={{ color: theme.colors.accent }}>
              Retry
            </Text>
          </Text>
        ) : null}
      </Section>
    </>
  );
}

/**
 * The right column on wide panes: Status, Checks, Reviewers, Assignee, Labels, Linked. It sits
 * outside the content's scroll so it stays put, and scrolls on its own when a PR's facts outgrow
 * a short window.
 */
export function PeopleColumn(props: { theme: PluginTheme; facts: Facts | undefined; reviewers: Reviewer[]; me?: string | null; stale: boolean; onOpenUrl(url: string): void; status: StatusProps }) {
  const { theme } = props;
  return (
    <ScrollView style={{ width: COLUMN_WIDTH, flexGrow: 0, borderLeftWidth: 1, borderLeftColor: theme.colors.border, opacity: props.stale ? 0.6 : 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 }}>
      <StatusSections theme={theme} status={props.status} />
      <PeopleSections theme={theme} facts={props.facts} reviewers={props.reviewers} me={props.me} onOpenUrl={props.onOpenUrl} loading />
    </ScrollView>
  );
}

/**
 * Reviewers, Assignee, Labels, Linked: the column's people, and the phone's PR details sheet. `loading`
 * draws skeletons until GitHub's facts arrive; without it (the card, which has only the poller's
 * reviewers) the sections that need those facts drop out.
 */
function PeopleSections(props: { theme: PluginTheme; facts: Facts | undefined; reviewers: Reviewer[]; me?: string | null; onOpenUrl(url: string): void; loading?: boolean; detailed?: boolean }) {
  const { theme, facts } = props;
  const none = <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>None</Text>;
  const pending = !facts && props.loading;
  return (
    <>
      <Section theme={theme} title="Reviewers">
        {pending ? <Skeleton theme={theme} width={150} /> : <Reviewers theme={theme} reviewers={props.reviewers} me={props.me} detailed={props.detailed} />}
      </Section>
      {pending || facts ? (
        <>
          <Section theme={theme} title="Assignee">
            {!facts ? (
              <Skeleton theme={theme} width={90} />
            ) : facts.assignees.length ? (
              facts.assignees.map((login) => (
                <View key={login} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Avatar theme={theme} login={login} size={20} />
                  <Text style={{ color: theme.colors.foreground, fontSize: 12 }}>{props.me && login === props.me ? "you" : login}</Text>
                </View>
              ))
            ) : (
              none
            )}
          </Section>
          <Section theme={theme} title="Labels">
            {!facts ? <Skeleton theme={theme} width={90} /> : facts.labels.length ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>{facts.labels.map((label) => <LabelChip key={label.name} theme={theme} {...label} />)}</View> : none}
          </Section>
          <Section theme={theme} title="Linked">
            {!facts ? <Skeleton theme={theme} width={90} /> : facts.linked.length ? <LinkedList theme={theme} linked={facts.linked} onOpenUrl={props.onOpenUrl} /> : none}
          </Section>
        </>
      ) : null}
    </>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * The people on a phone (R4, R5): one 44px line with the stack, its summary and how many assignees and
 * labels, that opens the PR details sheet. Phones have no hover, so the names live in the sheet.
 */
export function PeopleLine(props: { theme: PluginTheme; facts: Facts | undefined; reviewers: Reviewer[]; me?: string | null; stale?: boolean; loading?: boolean; url: string; onOpenUrl(url: string): void }) {
  const { theme, facts, reviewers } = props;
  const [open, setOpen] = useState(false);
  const muted = { color: theme.colors.foregroundMuted, fontSize: 12 };
  // Until GitHub answers the reviewers are an empty list, which would read as "No reviewers requested".
  const pending = props.loading && !facts;
  const counts = facts ? [facts.assignees.length ? plural(facts.assignees.length, "assignee") : "", facts.labels.length ? plural(facts.labels.length, "label") : ""].filter(Boolean) : [];
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Show PR details"
        onPress={() => setOpen(true)}
        style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, opacity: props.stale ? 0.6 : 1 }}
      >
        {pending ? null : reviewers.length ? <ReviewerStack theme={theme} reviewers={reviewers} me={props.me} size={20} /> : null}
        {pending && !props.stale ? (
          <View style={{ flex: 1 }}>
            <Skeleton theme={theme} width={150} />
          </View>
        ) : (
          <Text numberOfLines={1} style={{ ...muted, flex: 1, minWidth: 0 }}>
            {pending ? "Couldn't load reviewers" : [reviewers.length ? reviewerSummary(reviewers) : "No reviewers requested", ...counts].join(" · ")}
          </Text>
        )}
        <Icon name="ChevronRight" size={16} color={theme.colors.foregroundMuted} />
      </Pressable>
      <Modal title="PR details" open={open} onOpenChange={setOpen}>
        <Modal.Content>
          <PeopleSections theme={theme} facts={facts} reviewers={reviewers} me={props.me} onOpenUrl={props.onOpenUrl} loading={pending} detailed />
          <Text accessibilityRole="link" onPress={() => props.onOpenUrl(props.url)} style={{ color: theme.colors.accent, fontSize: 13 }}>
            Request or remove reviewers on GitHub ↗
          </Text>
        </Modal.Content>
      </Modal>
    </>
  );
}

/** The same facts on a narrow pane: one wrapping row under the status row; empty groups drop out. */
export function PeopleRow(props: { theme: PluginTheme; facts: Facts | undefined; reviewers: Reviewer[]; me?: string | null; stale: boolean; onOpenUrl(url: string): void }) {
  const { theme, facts, reviewers } = props;
  const [open, setOpen] = useState(false);
  if (!facts) return null;
  const muted = { color: theme.colors.foregroundMuted, fontSize: 12 };
  return (
    <View style={{ gap: 8, opacity: props.stale ? 0.6 : 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 14, rowGap: 6 }}>
        {reviewers.length ? (
          <Pressable accessibilityRole="button" accessibilityLabel={open ? "Hide reviewer names" : "Show reviewer names"} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <ReviewerStack theme={theme} reviewers={reviewers} me={props.me} size={20} />
            <Text style={muted}>{reviewerSummary(reviewers)}</Text>
          </Pressable>
        ) : (
          <Text style={muted}>No reviewers requested</Text>
        )}
        {facts.assignees.length ? <Text style={muted}>Assignee {facts.assignees.map((login) => (props.me && login === props.me ? "you" : login)).join(", ")}</Text> : null}
        {facts.labels.length ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>{facts.labels.map((label) => <LabelChip key={label.name} theme={theme} {...label} />)}</View> : null}
        {facts.linked.map((item) => (
          <Text key={item.url} accessibilityRole="link" numberOfLines={1} onPress={() => props.onOpenUrl(item.url)} style={{ color: theme.colors.accent, fontSize: 12, maxWidth: 260 }}>
            {item.label}
          </Text>
        ))}
      </View>
      {open ? <ReviewerList theme={theme} reviewers={reviewers} me={props.me} /> : null}
    </View>
  );
}

/** "main ← feature-branch" under the title, as GitHub shows it: the base the PR merges into, then its branch. */
export function BranchLine({ theme, base, head }: { theme: PluginTheme; base: string; head: string }) {
  const pill = { color: theme.colors.foregroundMuted, fontFamily: MONO, fontSize: 12, backgroundColor: theme.colors.surface2, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 }}>
      <Text style={pill} numberOfLines={1}>
        {base}
      </Text>
      <Icon name="ArrowLeft" size={12} color={theme.colors.foregroundMuted} />
      <Text {...tip(head)} style={{ ...pill, flexShrink: 1 }} numberOfLines={1}>
        {head}
      </Text>
    </View>
  );
}
