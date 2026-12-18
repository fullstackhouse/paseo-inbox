import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { getLinkedPage, withImages } from "../shared/linkedPage";
import { Markdown } from "./Markdown";
import { openUrl } from "./openUrl";
import { useRpc } from "./rpc";
import { MONO } from "./ui";

/** The link a chip opened inside the review: its label and GitHub URL. */
export type LinkedTarget = { label: string; link: string };

/**
 * A markdown page from the PR's own repo, opened from a link chip inside the review (SPEC-060 A2): loading, the page
 * with its images, or "Couldn't open this page from GitHub." with Open on GitHub. Back returns to the review as it was.
 */
export function LinkedPage({ theme, compact, target, pr, headSha, onBack }: { theme: PluginTheme; compact: boolean; target: LinkedTarget; pr: { itemKey: string } | { ref: string }; headSha: string | undefined; onBack(): void }) {
  const load = useRpc(getLinkedPage);
  const page = useQuery({
    queryKey: ["inbox.linked_page", "itemKey" in pr ? pr.itemKey : pr.ref, headSha, target.link],
    queryFn: () => load({ ...pr, url: target.link }),
    // The page and its images are heavy: Back and reopen show the copy already read, until the PR's head moves.
    staleTime: 5 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const markdown = useMemo(() => (page.data ? withImages(page.data.markdown, page.data.path, page.data.images, page.data.tooLarge) : ""), [page.data]);
  const muted = { color: theme.colors.foregroundMuted, fontSize: 13 };
  const openOnGitHub = (
    <Pressable accessibilityRole="link" onPress={() => openUrl(target.link)} hitSlop={4} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.border }}>
      <Text style={{ color: theme.colors.foreground, fontSize: 13 }}>Open on GitHub ↗</Text>
    </Pressable>
  );
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: compact ? 12 : 20, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.colors.border }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to review" onPress={onBack} hitSlop={6} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Icon name={compact ? "ChevronLeft" : "ArrowLeft"} size={16} color={theme.colors.foreground} />
          <Text style={{ color: theme.colors.foreground, fontSize: 13 }}>{compact ? "Back" : "Back to review"}</Text>
        </Pressable>
        <Text style={muted}>·</Text>
        <Text numberOfLines={1} style={{ color: theme.colors.foreground, fontSize: 14, fontWeight: "600", flexShrink: 1 }}>
          {target.label}
        </Text>
        {page.data && !compact ? (
          <Text numberOfLines={1} style={{ ...muted, fontFamily: MONO, flexShrink: 1 }}>
            {page.data.ref}
          </Text>
        ) : null}
        <View style={{ flex: 1 }} />
        {compact ? (
          <Pressable accessibilityRole="link" accessibilityLabel="Open on GitHub" onPress={() => openUrl(target.link)} hitSlop={6}>
            <Icon name="ExternalLink" size={16} color={theme.colors.foregroundMuted} />
          </Pressable>
        ) : (
          openOnGitHub
        )}
      </View>
      {page.isPending ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={theme.colors.foregroundMuted} />
        </View>
      ) : page.isError ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 }}>
          <Text style={{ color: theme.colors.foreground, fontSize: 15, fontWeight: "600", textAlign: "center" }}>Couldn't open this page from GitHub.</Text>
          {openOnGitHub}
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: compact ? 12 : 20, paddingBottom: 32, width: "100%", maxWidth: 1100, alignSelf: "center" }}>
          <Markdown text={markdown} theme={theme} empty="This page is empty." />
        </ScrollView>
      )}
    </View>
  );
}
