import * as hostClient from "@getpaseo/plugin/client";
import * as hostUi from "@getpaseo/plugin/client/ui";
import { useState, type ComponentType } from "react";
import { Platform, Pressable, Text, View, type TextInputProps } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";

export type MenuEntry =
  | {
      id: string;
      label: string;
      icon?: string;
      destructive?: boolean;
      disabled?: boolean;
      /** The current choice; the host draws its check after the label. Older hosts ignore it. */
      selected?: boolean;
      onSelect(): void;
    }
  | { id: string; separator: true };

interface MenuProps {
  items: readonly MenuEntry[];
  trigger: { icon: string; accessibilityLabel: string; label?: string };
  compactMode?: "sheet" | "popover";
  disabled?: boolean;
  testID?: string;
}

// COMPAT(hostMenu): FSH hosts export `Menu` (the host's popover / bottom-sheet engine), as paseo-asks uses it; typed
// locally until the npm SDK has it. Older hosts get the items as quiet text buttons. Remove after 2027-03-01.
export const HostMenu = (hostUi as { Menu?: ComponentType<MenuProps> }).Menu;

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

/**
 * A button that opens a menu: the host's popover (a bottom sheet on a phone), or on hosts without one a dialog
 * listing the same items. `label` shows beside the icon.
 */
/** `iconColor` is for a trigger on a filled button: the host Menu draws only a muted trigger, so a tinted one opens the plugin's own list. */
export function ActionMenu({ items, icon, iconColor, label, accessibilityLabel, theme, disabled }: { items: readonly MenuEntry[]; icon: string; iconColor?: string; label?: string; accessibilityLabel: string; theme: PluginTheme; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  if (HostMenu && !iconColor) return <HostMenu items={items} compactMode="sheet" disabled={disabled} trigger={{ icon, label, accessibilityLabel }} />;
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} disabled={disabled} onPress={() => setOpen(true)} hitSlop={6} style={{ flexDirection: "row", alignItems: "center", gap: 4, padding: 6, opacity: disabled ? 0.5 : 1 }}>
        <hostUi.Icon name={icon} size={16} color={iconColor ?? theme.colors.foregroundMuted} />
        {label ? <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>{label}</Text> : null}
      </Pressable>
      <hostUi.Modal title={accessibilityLabel} open={open} onOpenChange={setOpen}>
        <hostUi.Modal.Content>
          {items.map((item) =>
            "separator" in item ? null : (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                disabled={item.disabled}
                onPress={() => {
                  setOpen(false);
                  item.onSelect();
                }}
                style={{ paddingVertical: 10, opacity: item.disabled ? 0.5 : 1 }}
              >
                <Text style={{ color: item.destructive ? theme.colors.statusDanger : theme.colors.foreground, fontSize: 14 }}>{item.label}</Text>
              </Pressable>
            ),
          )}
        </hostUi.Modal.Content>
      </hostUi.Modal>
    </>
  );
}

/** A hover tooltip naming the key, where the platform has hover (web `title`); the accessibility hint everywhere. */
export const tip = (text: string) => ({ accessibilityHint: text, ...(Platform.OS === "web" ? { title: text } : {}) }) as { accessibilityHint: string };

interface SendKeys {
  /** The keys that send here; null where only the button sends (phones, narrow windows, native apps, older hosts). */
  shortcut: "enter" | "mod-enter" | null;
  onKeyPress: TextInputProps["onKeyPress"];
}
const noSendKeys: SendKeys = { shortcut: null, onKeyPress: undefined };
// COMPAT(pluginSendKeys): FSH apps from fullstackhouse/paseo#379 send a text box on the user's Send shortcut (Settings →
// General → Sending), like the agent composer; typed locally until the npm SDK has it. Older hosts send from the button
// only. Remove after 2027-05-01.
export const useSendKeys: (onSend: () => void, options?: { disabled?: boolean }) => SendKeys =
  (hostClient as { useSendKeys?: (onSend: () => void, options?: { disabled?: boolean }) => SendKeys }).useSendKeys ?? (() => noSendKeys);
