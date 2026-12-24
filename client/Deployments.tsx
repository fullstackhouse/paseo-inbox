import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import { Pressable, Text, View } from "react-native";
import { deployChips, earlierText, memberLabel, type DeployEntry } from "../shared/upstream";
import { ActionMenu } from "./hostUi";
import { tint } from "./ui";

const LOOK: Record<DeployEntry["state"], { mark: string; word: string }> = {
  ready: { mark: "●", word: "Ready" },
  deploying: { mark: "◌", word: "Deploying" },
  failed: { mark: "✕", word: "Failed" },
  inactive: { mark: "○", word: "Inactive" },
};

/** Opens a link: an `inline` one inside the review (A2), any other in the browser. */
export type OpenLink = (entry: DeployEntry & { link: string }) => void;

/**
 * The PR's links as tappable chips: `● Ready · pr-12.example.dev ↗` for a deployment without a description, `● Docs`
 * for one with it (a page icon when it opens here), `◌ Deploying · Docs` while it runs. Links sharing the part of
 * their label before " · " fold into one menu chip, `Docs (4)`. A link from an earlier commit is muted and says so,
 * `○ Screenshots · 2 commits ago`, in a group's menu too. Nothing when there are none.
 */
export function Deployments({ theme, entries, onOpen }: { theme: PluginTheme; entries: DeployEntry[] | undefined; onOpen: OpenLink }) {
  if (!entries?.length) return null;
  const color = (state: DeployEntry["state"]) =>
    state === "ready" ? theme.colors.statusSuccess : state === "deploying" ? theme.colors.statusWarning : state === "failed" ? theme.colors.statusDanger : theme.colors.foregroundMuted;
  const open = (entry: DeployEntry) => entry.link && onOpen({ ...entry, link: entry.link });
  const from = (entry: DeployEntry) => (entry.earlier ? ` · ${earlierText(entry.earlier)}` : "");
  // Inside the status row, itself a wrapping row, a View grows to its content; without the cap the chips never wrap.
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, maxWidth: "100%" }}>
      {deployChips(entries).map((chip) => {
        if (chip.kind === "group") {
          return (
            <ActionMenu
              key={`group:${chip.label}`}
              theme={theme}
              icon="ChevronDown"
              label={`${chip.label} (${chip.entries.length})`}
              accessibilityLabel={`${chip.label}: ${chip.entries.length} links`}
              items={chip.entries.map((entry) => ({
                id: entry.label,
                label: `${entry.state === "ready" ? memberLabel(entry) : `${LOOK[entry.state].word} · ${memberLabel(entry)}`}${from(entry)}`,
                icon: entry.inline ? "FileText" : "ExternalLink",
                disabled: !entry.link,
                onSelect: () => open(entry),
              }))}
            />
          );
        }
        const { entry } = chip;
        // A link from an earlier commit looks like a stale one: hollow mark, muted colours.
        const { mark, word } = LOOK[entry.earlier ? "inactive" : entry.state];
        // A described link that's ready reads as its name alone; the host label keeps "Ready".
        const head = entry.described && entry.state === "ready" ? mark : `${mark} ${word}`;
        const inline = entry.inline && Boolean(entry.link);
        const tone = entry.earlier ? theme.colors.foregroundMuted : color(entry.state);
        return (
          <Pressable
            key={`${entry.state}:${entry.label}`}
            accessibilityRole="link"
            accessibilityLabel={`${entry.earlier ? "" : `${word} `}${entry.described ? "link" : "deployment"} ${entry.label}${from(entry)}${inline ? ", opens here" : ""}`}
            disabled={!entry.link}
            onPress={() => open(entry)}
            hitSlop={4}
            style={{ flexDirection: "row", alignItems: "center", gap: 6, maxWidth: "100%", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: tint(tone, 0.12) }}
          >
            <Text style={{ color: tone, fontSize: 12, fontWeight: "600", flexShrink: 0 }}>{head}</Text>
            <Text numberOfLines={1} style={{ color: entry.earlier ? theme.colors.foregroundMuted : theme.colors.foreground, fontSize: 12, flexShrink: 1 }}>
              {entry.label}
              {from(entry)}
              {entry.link && !inline ? " ↗" : ""}
            </Text>
            {inline ? <Icon name="FileText" size={12} color={theme.colors.foregroundMuted} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}
