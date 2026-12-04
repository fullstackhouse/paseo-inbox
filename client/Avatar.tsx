import type { PluginTheme } from "@getpaseo/plugin";
import { useEffect, useState } from "react";
import { Image, Text, View } from "react-native";
import { authorInitial, avatarUrl } from "../shared/pane";

/** A PR author's GitHub avatar, round; their initial on a muted fill while it loads and when it fails. */
export function Avatar({ theme, login, size = 20 }: { theme: PluginTheme; login: string; size?: 20 | 24 }) {
  const [state, setState] = useState<"loading" | "loaded" | "failed">("loading");
  useEffect(() => setState("loading"), [login]);
  const circle = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[circle, { backgroundColor: theme.colors.surface2, alignItems: "center", justifyContent: "center", overflow: "hidden" }]}>
      {state !== "loaded" ? <Text style={{ color: theme.colors.foregroundMuted, fontSize: Math.round(size * 0.5), fontWeight: "700" }}>{authorInitial(login)}</Text> : null}
      {login && state !== "failed" ? (
        <Image source={{ uri: avatarUrl(login, size) }} onLoad={() => setState("loaded")} onError={() => setState("failed")} style={[circle, { position: "absolute" }]} />
      ) : null}
    </View>
  );
}
