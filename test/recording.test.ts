import { describe, expect, it } from "vitest";
import { clock, PICTURES_MAX, recordingPrompt, RecordingSchema, type Recording } from "../shared/recording";

const file = (name: string, mimeType = "image/jpeg") => ({ type: "uploaded_file" as const, id: `recording_${name}`, fileName: name, mimeType, size: 1, path: `/home/me/.paseo/uploads/recording_${name}/${name}` });
const recording: Recording = {
  durationMs: 133_000,
  remarks: [
    { startMs: 42_000, endMs: 51_000, text: "Ta nazwa jest dziwna", stills: [{ atMs: 42_000, file: file("screen-001.jpg") }, { atMs: 48_000, file: file("screen-002.jpg") }] },
    { startMs: 70_000, endMs: 72_000, text: null, stills: [{ atMs: 70_000, file: file("screen-003.jpg") }] },
  ],
  videos: [{ startMs: 0, durationMs: 133_000, file: file("part-001.mp4", "video/mp4") }],
};

describe("recordingPrompt", () => {
  it("puts each remark next to its time and pictures, and points at the video", () => {
    const { message, pictures } = recordingPrompt(recording);
    expect(message).toContain("1. 0:42–0:51: Ta nazwa jest dziwna [picture 1 at 0:42, picture 2 at 0:48]");
    expect(message).toContain("2. 1:10–1:12: (couldn't be transcribed) [picture 3 at 1:10]");
    expect(message).toContain("part-001.mp4 (0:00–2:13)");
    expect(message).toContain("ffmpeg");
    expect(message).toContain("Post nothing to GitHub");
    expect(pictures.map((picture) => [picture.fileName, picture.role])).toEqual([["screen-001.jpg", "image"], ["screen-002.jpg", "image"], ["screen-003.jpg", "image"]]);
  });

  it("says when the video is missing and doesn't send the agent to it", () => {
    const { message } = recordingPrompt({ ...recording, videos: [], videoError: "The host is offline" });
    expect(message).toContain("The video didn't upload: The host is offline");
    expect(message).not.toContain("ffmpeg");
  });

  it("gives every remark a picture before any gets a second, and paths for the rest", () => {
    const remarks = Array.from({ length: PICTURES_MAX - 1 }, (_, index) => ({
      startMs: index * 1000, endMs: index * 1000 + 500, text: `remark ${index}`,
      stills: [{ atMs: index * 1000, file: file(`a${index}.jpg`) }, { atMs: index * 1000 + 400, file: file(`b${index}.jpg`) }],
    }));
    const { message, pictures } = recordingPrompt({ ...recording, remarks });
    expect(pictures).toHaveLength(PICTURES_MAX);
    expect(pictures.filter((picture) => picture.fileName.startsWith("a"))).toHaveLength(PICTURES_MAX - 1);
    expect(message).toContain("[picture 1 at 0:00, picture 2 at 0:00]");
    expect(message).toContain("[picture 3 at 0:01, /home/me/.paseo/uploads/recording_b1.jpg/b1.jpg at 0:01]");
  });

  it("accepts what the host returns and formats times", () => {
    expect(RecordingSchema.parse(recording)).toEqual(recording);
    expect([clock(0), clock(59_999), clock(3_600_000)]).toEqual(["0:00", "0:59", "60:00"]);
  });
});
