import * as hostClient from "@getpaseo/plugin/client";
import * as hostUi from "@getpaseo/plugin/client/ui";
import type { ComponentType } from "react";
import { Pressable, Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";

export type MenuEntry = { id: string; label: string; icon?: string; destructive?: boolean; disabled?: boolean; onSelect(): void } | { id: string; separator: true };

interface MenuProps {
  items: readonly MenuEntry[];
  trigger: { icon: string; accessibilityLabel: string; label?: string };
  compactMode?: "sheet" | "popover";
  disabled?: boolean;
}

// COMPAT(hostMenu): FSH hosts export `Menu` (the host's popover / bottom-sheet engine), as paseo-asks uses it; typed
// locally until the npm SDK has it. Older hosts get the items as quiet text buttons. Remove after 2027-03-01.
const HostMenu = (hostUi as { Menu?: ComponentType<MenuProps> }).Menu;

/** A card's ⋯ menu: the host's menu (a bottom sheet on a phone), or its items inline on hosts without one. */
export function MoreMenu({ items, theme }: { items: readonly MenuEntry[]; theme: PluginTheme }) {
  if (HostMenu) return <HostMenu items={items} compactMode="sheet" trigger={{ icon: "Ellipsis", accessibilityLabel: "More actions" }} />;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
      {items.map((item) =>
        "separator" in item ? null : (
          <Pressable key={item.id} accessibilityRole="button" disabled={item.disabled} onPress={item.onSelect} hitSlop={6}>
            <Text style={{ color: item.destructive ? theme.colors.statusDanger : theme.colors.foregroundMuted, fontSize: 13 }}>{item.label}</Text>
          </Pressable>
        ),
      )}
    </View>
  );
}

type Reveal = (target: View | null) => void;
const noop: Reveal = () => {};
// COMPAT(hostReveal): FSH hosts' `useRevealInScroll` scrolls the nearest host scroll container to a view; typed locally
// until the npm SDK has it. Older hosts leave the scroll where it is. Remove after 2027-03-01.
export const useRevealInScroll: () => Reveal = (hostUi as { useRevealInScroll?: () => Reveal }).useRevealInScroll ?? (() => noop);

// COMPAT(pluginPanelSwipes): FSH apps from fullstackhouse/paseo#318 stop phone swipes from opening the sidebar while the
// deck is up; typed locally until the npm SDK has it. Remove after 2027-05-01.
export const useBlockPanelSwipes = (hostClient as { useBlockPanelSwipes?: (blocked: boolean) => void }).useBlockPanelSwipes;
