import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useReviewSubmission } from "./useProfileSubmissions";

function wrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function TestQueryProvider({ children }: PropsWithChildren) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

describe("useReviewSubmission", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(["approve", "reject"] as const)("shows a readable HTTP error when %s receives an empty response", async (action) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 502 })));
    const { result } = renderHook(() => useReviewSubmission(), { wrapper: wrapper() });

    await act(async () => {
      await expect(result.current.mutateAsync({
        chapterId: "chapter-1",
        id: "submission-1",
        action,
        ...(action === "reject" ? { rejectReason: "Needs changes" } : {}),
      })).rejects.toThrow("Review failed (HTTP 502)");
    });
  });

  it("keeps the server message and the affected media fields when approval is refused", async () => {
    const message = "This submission contains media from another member or chapter. Ask the member to re-upload it, or reject the submission.";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ error: message, fields: ["memberPhotoUrl", "productPhotos"] }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    )));
    const { result } = renderHook(() => useReviewSubmission(), { wrapper: wrapper() });

    await act(async () => {
      await expect(result.current.mutateAsync({ chapterId: "chapter-1", id: "submission-1", action: "approve" }))
        .rejects.toMatchObject({ message, fields: ["memberPhotoUrl", "productPhotos"] });
    });
  });
});
