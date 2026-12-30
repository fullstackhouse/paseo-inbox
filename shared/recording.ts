import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

const HostFileSchema = z.object({ type: z.literal("uploaded_file"), id: z.string(), fileName: z.string(), mimeType: z.string(), size: z.number(), path: z.string() });

/** A spoken walk through a review, as the host's `useScreenRecorder` returns it: remarks with pictures, and the video. */
export const RecordingSchema = z.object({
  durationMs: z.number(),
  remarks: z.array(z.object({ startMs: z.number(), endMs: z.number(), text: z.string().nullable(), stills: z.array(z.object({ atMs: z.number(), file: HostFileSchema })) })),
  videos: z.array(z.object({ startMs: z.number(), durationMs: z.number(), file: HostFileSchema })),
  videoError: z.string().optional(),
});
export type Recording = z.infer<typeof RecordingSchema>;
type HostFile = z.infer<typeof HostFileSchema>;

/** Sends a recording to the run's reviewer, which revises the draft from it. */
export const sendReviewRecording = defineRpc({ name: "inbox.review_recording", input: z.object({ runId: z.string(), recording: RecordingSchema }), output: z.object({ ok: z.literal(true) }) });

/** Pictures the agent sees right away; the rest are paths it can open. */
export const PICTURES_MAX = 20;

/** 83 000 ms → "1:23". */
export function clock(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The prompt for a recording, and the pictures to attach: each remark's first one before any remark's second. */
export function recordingPrompt(recording: Recording): { message: string; pictures: (HostFile & { role: "image" })[] } {
  const stills = recording.remarks.flatMap((remark) => remark.stills.map((still, order) => ({ still, order })));
  const attached = new Set([...stills].sort((a, b) => a.order - b.order).slice(0, PICTURES_MAX).map(({ still }) => still));
  // Numbered in the order they are attached, which is the order of the remarks.
  const shown = stills.map(({ still }) => still).filter((still) => attached.has(still));
  const picture = (still: (typeof shown)[number]) => (attached.has(still) ? `picture ${shown.indexOf(still) + 1}` : still.file.path);

  const remarks = recording.remarks.map((remark, index) => {
    const said = remark.text === null ? "(couldn't be transcribed)" : remark.text;
    const seen = remark.stills.length ? ` [${remark.stills.map((still) => `${picture(still)} at ${clock(still.atMs)}`).join(", ")}]` : "";
    return `${index + 1}. ${clock(remark.startMs)}–${clock(remark.endMs)}: ${said}${seen}`;
  });
  const videos = recording.videos.map((video) => `- ${video.file.path} (${clock(video.startMs)}–${clock(video.startMs + video.durationMs)})`);
  const video = [
    ...(videos.length ? ["The full video:", ...videos] : []),
    ...(recording.videoError ? [`${videos.length ? "The rest of the video" : "The video"} didn't upload: ${recording.videoError}`] : []),
  ];
  const check = videos.length
    ? " If the words and the picture don't fit, or a remark is unclear, look at the video first: `ffmpeg -ss <seconds> -i <part> -frames:v 1 <picture>.jpg`, counting seconds from that part's start."
    : "";
  const message = [
    `I recorded my screen while going through this review and talked as I went (${clock(recording.durationMs)}). This is what I said, transcribed by a machine, with the screen at that moment.`,
    remarks.join("\n"),
    video.join("\n"),
    `Revise the review draft from these remarks with inbox_review_revise. Post nothing to GitHub. Expect misheard words, and use the picture to tell what I was pointing at.${check} Ask me about a remark you still can't place instead of guessing. End with each remark and what you changed for it.`,
  ];
  return { message: message.join("\n\n"), pictures: shown.map((still) => ({ ...still.file, role: "image" as const })) };
}
