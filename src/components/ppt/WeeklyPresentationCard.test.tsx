import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WeeklyPresentationCard } from "./WeeklyPresentationCard";

const chapterId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const sourceAssetId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const renderedAssetId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

afterEach(() => vi.unstubAllGlobals());

describe("WeeklyPresentationCard countdown asset boundary", () => {
  it("uploads a managed source then asks only the scoped chapter route to render the countdown", async () => {
    const onFileUpload = vi.fn().mockResolvedValue(`/api/chapters/${chapterId}/ppt-assets/${sourceAssetId}`);
    const onUpdate = vi.fn();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      asset: { url: `/api/chapters/${chapterId}/ppt-assets/${renderedAssetId}` },
    }), { status: 201, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const { container } = render(
      <WeeklyPresentationCard
        chapterId={chapterId}
        index={0}
        card={{ timer: "30" }}
        allNames={[]}
        onUpdate={onUpdate}
        onRemove={() => {}}
        onFileUpload={onFileUpload}
        canRemove={false}
      />,
    );

    const photoInput = container.querySelector('input[type="file"]');
    expect(photoInput).not.toBeNull();
    fireEvent.change(photoInput!, {
      target: { files: [new File(["image"], "presenter.png", { type: "image/png" })] },
    });

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(onFileUpload).toHaveBeenCalledWith(0, "photo", expect.any(File));
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/chapters/${chapterId}/countdown-video`,
      expect.objectContaining({ method: "POST" }),
    );
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual(expect.objectContaining({
      assetId: sourceAssetId, duration: 30, timerStyle: "countdown",
    }));
    expect(onUpdate).toHaveBeenCalledWith(0, "video_path", `/api/chapters/${chapterId}/ppt-assets/${renderedAssetId}`);
    expect(onUpdate).toHaveBeenCalledWith(0, "photo", "");
    expect(screen.getByText("Upload Photo or Video")).toBeInTheDocument();
  });
});
