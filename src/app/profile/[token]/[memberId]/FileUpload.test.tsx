import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FileUpload } from "./FileUpload";

const { waitForPublicVideoTranscode } = vi.hoisted(() => ({
  waitForPublicVideoTranscode: vi.fn(),
}));

vi.mock("@/lib/uploads/video-transcode", () => ({
  waitForPublicVideoTranscode,
}));

const SOURCE_URL = "/uploads/chapter-1/member-1/video-v1.mp4";
const DERIVED_URL = "/api/public/token/upload/transcodes/job-1/file?memberId=member-1&sourceUrl=source";

function uploadResponse() {
  return new Response(JSON.stringify({
    url: SOURCE_URL,
    sourceUrl: SOURCE_URL,
    transcodeReceipt: {
      jobId: "00000000-0000-4000-8000-000000000001",
      status: "QUEUED",
      source_path: "/app/uploads/chapter-1/member-1/video-v1.mp4",
      source_size: 4,
      source_sha256: "source-sha",
      derived_path: "/app/data/transcodes/source/job/derivative.mp4",
      derived_size: null,
      derived_sha256: null,
    },
  }), { status: 200, headers: { "content-type": "application/json" } });
}

describe("FileUpload video transcode adoption", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(uploadResponse()));
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:preview"),
      revokeObjectURL: vi.fn(),
    });
  });

  it("adopts only the source-bound READY derivative after retaining the source", async () => {
    const onChange = vi.fn();
    const onTranscodeReady = vi.fn();
    vi.mocked(waitForPublicVideoTranscode).mockResolvedValue({
      jobId: "00000000-0000-4000-8000-000000000001",
      status: "READY",
      sourceUrl: SOURCE_URL,
      derivedUrl: DERIVED_URL,
    });
    const { container } = render(
      <FileUpload token="token" memberId="member-1" category="video" value="" onChange={onChange} onTranscodeReady={onTranscodeReady} />,
    );

    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: { files: [new File(["video"], "video.mp4", { type: "video/mp4" })] },
    });

    await waitFor(() => expect(onChange).toHaveBeenCalledWith(SOURCE_URL));
    await waitFor(() => expect(waitForPublicVideoTranscode).toHaveBeenCalledWith(expect.objectContaining({
      token: "token",
      memberId: "member-1",
      sourceUrl: SOURCE_URL,
      jobId: "00000000-0000-4000-8000-000000000001",
    })));
    await waitFor(() => expect(onTranscodeReady).toHaveBeenCalledWith(SOURCE_URL, DERIVED_URL));
    expect(onChange).not.toHaveBeenCalledWith(DERIVED_URL);
  });

  it("cannot let a delayed older job overwrite a newer media value", async () => {
    const onChange = vi.fn();
    const onTranscodeReady = vi.fn();
    let resolveReady: (value: { jobId: string; status: "READY"; sourceUrl: string; derivedUrl: string }) => void;
    const pendingReady = new Promise<{ jobId: string; status: "READY"; sourceUrl: string; derivedUrl: string }>((resolve) => {
      resolveReady = resolve;
    });
    vi.mocked(waitForPublicVideoTranscode).mockReturnValue(pendingReady);
    const { container, rerender } = render(
      <FileUpload token="token" memberId="member-1" category="video" value="" onChange={onChange} onTranscodeReady={onTranscodeReady} />,
    );

    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: { files: [new File(["video"], "video.mp4", { type: "video/mp4" })] },
    });
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(SOURCE_URL));

    rerender(
      <FileUpload token="token" memberId="member-1" category="video" value="/uploads/chapter-1/member-1/video-v2.mp4" onChange={onChange} onTranscodeReady={onTranscodeReady} />,
    );
    await act(async () => {
      resolveReady!({
        jobId: "00000000-0000-4000-8000-000000000001",
        status: "READY",
        sourceUrl: SOURCE_URL,
        derivedUrl: DERIVED_URL,
      });
      await pendingReady;
    });

    expect(onTranscodeReady).not.toHaveBeenCalledWith(SOURCE_URL, DERIVED_URL);
  });
});
