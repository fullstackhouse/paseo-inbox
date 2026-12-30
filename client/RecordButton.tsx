import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { rpcTarget } from "../shared/hosts";
import { clock, sendReviewRecording } from "../shared/recording";
import { useHostScope, useRpc } from "./rpc";
import { useScreenRecorder, type ScreenRecorder } from "./screenRecorder";

interface Props {
  theme: PluginTheme;
  runId: string;
  /** The recording reached the reviewer. */
  onSent(): void;
}

/** Records the screen and voice over the review and sends it to the reviewer on Stop. Nothing on hosts that can't record. */
export function RecordButton(props: Props) {
  return useScreenRecorder ? <Recorder {...props} useRecorder={useScreenRecorder} /> : null;
}

function Recorder({ theme, runId, onSent, useRecorder }: Props & { useRecorder: (serverId?: string) => ScreenRecorder }) {
  // The files have to land where the reviewer runs, which isn't always the host that draws this screen.
  const serverId = rpcTarget(useHostScope(), { runId }).serverId ?? undefined;
  const recorder = useRecorder(serverId);
  const send = useRpc(sendReviewRecording);
  const toast = useToast();
  if (!recorder.supported) return null;

  // Toasts, not the screen's own notice: by the time the recording is sent, another screen may be up.
  const record = async () => {
    try {
      const recording = await recorder.record();
      if (!recording) return;
      if (!recording.remarks.length) return toast.show("Nothing sent: no speech in the recording.", { variant: "warning" });
      await send({ runId, recording });
      const missing = recording.remarks.every((remark) => remark.text === null)
        ? "Sent, but your words couldn't be transcribed: the reviewer has the pictures and the video."
        : recording.videoError && "Sent to the reviewer without the full video.";
      toast.show(missing || "Recording sent to the reviewer.", { variant: missing ? "warning" : "success" });
      onSent();
    } catch (error) {
      toast.show(`The recording wasn't sent: ${error instanceof Error ? error.message : String(error)}`, { variant: "error" });
    }
  };

  const button = { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: theme.colors.border, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10 } as const;
  const label = { color: theme.colors.foreground, fontWeight: "600", fontSize: 14 } as const;
  if (recorder.status === "recording")
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Stop recording and send it to the reviewer" onPress={() => void recorder.stop()} style={{ ...button, borderColor: theme.colors.statusDanger }}>
          <Icon name="Square" size={14} color={theme.colors.statusDanger} />
          <Text style={label}>Stop · <Elapsed since={recorder.startedAt} /></Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Discard the recording" onPress={() => void recorder.cancel()} hitSlop={8}>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 14 }}>Discard</Text>
        </Pressable>
      </View>
    );
  const working = recorder.status !== "idle";
  const off = working || !recorder.available;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Record the screen and your voice for the reviewer"
      accessibilityState={{ disabled: off, busy: working }}
      disabled={working}
      // Tappable while unavailable, because a phone has no tooltip to say why.
      onPress={() => (recorder.available ? void record() : toast.show(recorder.unavailableReason ?? "Recording isn't available.", { variant: "warning" }))}
      style={{ ...button, opacity: off ? 0.5 : 1 }}
    >
      <Icon name="Video" size={14} color={theme.colors.foreground} />
      <Text style={label}>{recorder.status === "processing" ? "Sending recording…" : "Record"}</Text>
    </Pressable>
  );
}

function Elapsed({ since }: { since: number | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <>{clock(Math.max(0, now - (since ?? now)))}</>;
}
