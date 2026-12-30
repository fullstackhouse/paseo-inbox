import * as hostClient from "@getpaseo/plugin/client";
import type { Recording } from "../shared/recording";

export interface ScreenRecorder {
  /** False everywhere but the Android app. */
  readonly supported: boolean;
  readonly available: boolean;
  readonly unavailableReason?: string;
  readonly status: "idle" | "starting" | "recording" | "processing";
  readonly startedAt: number | null;
  /** Resolves once the recording ended, here or from the notification, and reached the host. Null when declined or cancelled. */
  record(): Promise<Recording | null>;
  stop(): Promise<void>;
  cancel(): Promise<void>;
}

// COMPAT(pluginScreenRecorder): FSH apps that export `useScreenRecorder` record the screen and voice on Android and
// send it to the named host; typed locally until the npm SDK has it. Older apps show no Record button. Remove after 2027-06-30.
export const useScreenRecorder = (hostClient as { useScreenRecorder?: (serverId?: string) => ScreenRecorder }).useScreenRecorder;
