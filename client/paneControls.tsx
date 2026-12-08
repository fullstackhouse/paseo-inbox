import type { PluginTheme } from "@getpaseo/plugin";
import { copyText, Icon, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { tip } from "./hostUi";

/** A bordered icon button for the header's top row, beside the PR line. */
export function IconButton({ theme, icon, label, onPress }: { theme: PluginTheme; icon: string; label: string; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} {...tip(label)} onPress={onPress} hitSlop={4} style={{ padding: 7, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.border }}>
      <Icon name={icon} size={16} color={theme.colors.foregroundMuted} />
    </Pressable>
  );
}

/** Copies the PR's link; the icon turns into a check for a moment, a failure says why in a toast. */
export function CopyLinkButton({ theme, url }: { theme: PluginTheme; url: string }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = () =>
    copyText(url).then(
      () => setCopied(true),
      (error: unknown) => toast.error(`Couldn't copy the link: ${error instanceof Error ? error.message : String(error)}`),
    );
  return <IconButton theme={theme} icon={copied ? "Check" : "Link"} label={copied ? "Copied" : "Copy PR link"} onPress={() => void copy()} />;
}

/**
 * The sticky tab bar under a PR header: underlined tabs on the content's column, border across the pane.
 * Tabs are text, so they never read as buttons next to the header's actions.
 */
export function PaneTabs<Id extends string>({ theme, tabs, selected, onSelect, pad, maxWidth, onHeight }: { theme: PluginTheme; tabs: readonly { id: Id; label: string }[]; selected: Id; onSelect(id: Id): void; pad: number; maxWidth: number; onHeight?(height: number): void }) {
  return (
    <View onLayout={onHeight ? (event) => onHeight(Math.round(event.nativeEvent.layout.height)) : undefined} style={{ backgroundColor: theme.colors.surface0, borderBottomWidth: 1, borderBottomColor: theme.colors.border, zIndex: 3 }}>
      {/* A horizontal ScrollView ignores alignSelf on its content, so the column is a wrapper. */}
      <View style={{ width: "100%", maxWidth, alignSelf: "center" }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: pad, gap: 20 }}>
          {tabs.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: selected === item.id }}
              onPress={() => onSelect(item.id)}
              style={{ paddingTop: 10, paddingBottom: 9, borderBottomWidth: 2, borderBottomColor: selected === item.id ? theme.colors.accent : "transparent" }}
            >
              <Text style={{ color: selected === item.id ? theme.colors.foreground : theme.colors.foregroundMuted, fontSize: 14, fontWeight: "600" }}>{item.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    </View>
  );
}

/** The bottom bar that holds a screen's one main action, right-aligned on the content's column. */
export function ActionBar({ theme, pad, maxWidth, children }: { theme: PluginTheme; pad: number; maxWidth: number; children: React.ReactNode }) {
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: theme.colors.border, backgroundColor: theme.colors.surface1, paddingHorizontal: pad, paddingVertical: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, width: "100%", maxWidth, alignSelf: "center" }}>{children}</View>
    </View>
  );
}
