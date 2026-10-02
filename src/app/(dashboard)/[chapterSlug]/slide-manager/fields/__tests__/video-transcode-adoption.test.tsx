import { fireEvent, render, waitFor } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { VideoUploadField } from "../VideoUploadField";

const { uploadVideoWithCompression, waitForSlideVideoTranscode } = vi.hoisted(() => ({
  uploadVideoWithCompression: vi.fn(),
  waitForSlideVideoTranscode: vi.fn(),
}));

vi.mock("../upload", () => ({ uploadVideoWithCompression, waitForSlideVideoTranscode }));

const SOURCE_URL = "/uploads/slide-content/chapter-1/slide-1/video-v1.mp4";
const PREVIEW_URL = "/api/chapters/chapter-1/slide-content/slide-1/upload/transcodes/job-1/file?sourceUrl=source";
const field = { key: "video", label: "Video", type: "video" as const, default: "" };

function Harness({ changes }: { changes: string[] }) {
  const [value, setValue] = useState("");
  return (
    <VideoUploadField
      field={field}
      value={value}
      onChange={(next) => {
        changes.push(next);
        setValue(next);
      }}
      chapterId="chapter-1"
      slideId="slide-1"
    />
  );
}

describe("VideoUploadField derivative preview adoption", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(uploadVideoWithCompression).mockResolvedValue({
      fileUrl: SOURCE_URL,
      sourceFileUrl: SOURCE_URL,
      transcodeReceipt: { jobId: "00000000-0000-4000-8000-000000000001", status: "QUEUED" },
    });
  });

  it("uses a READY private derivative for preview while persisting the immutable source", async () => {
    const changes: string[] = [];
    vi.mocked(waitForSlideVideoTranscode).mockResolvedValue({
      jobId: "00000000-0000-4000-8000-000000000001",
      status: "READY",
      sourceFileUrl: SOURCE_URL,
      previewUrl: PREVIEW_URL,
    });
    const { container } = render(<Harness changes={changes} />);

    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: { files: [new File(["video"], "video.mp4", { type: "video/mp4" })] },
    });

    await waitFor(() => expect(changes).toEqual([SOURCE_URL]));
    await waitFor(() => expect(container.querySelector("video")?.getAttribute("src")).toBe(PREVIEW_URL));
    expect(waitForSlideVideoTranscode).toHaveBeenCalledWith(expect.objectContaining({
      chapterId: "chapter-1",
      slideId: "slide-1",
      sourceFileUrl: SOURCE_URL,
    }));
  });
});
