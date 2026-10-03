import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("next/navigation", () => ({ useParams: () => ({ chapterSlug: "kronos" }) }));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { role: "CHAPTER_ADMIN", chapterId: "chapter-1" } } }),
}));
vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: () => ({ selectedChapterId: "chapter-1", selectedChapter: { slug: "kronos" } }),
}));
vi.mock("@/hooks/useProfileSubmissions", () => ({
  useProfileSubmission: vi.fn(),
  useReviewSubmission: vi.fn(),
}));

import { useProfileSubmission, useReviewSubmission } from "@/hooks/useProfileSubmissions";
import SubmissionReview from "./SubmissionReview";

function renderReview() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}><SubmissionReview id="submission-1" /></QueryClientProvider>);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useProfileSubmission).mockReturnValue({
    data: {
      data: {
        id: "submission-1", memberId: "member-1", memberProfileId: "canonical-profile", submittedData: {},
        status: "APPROVED", reviewedBy: null, reviewer: null, reviewedAt: null, rejectReason: null,
        submittedAt: "2026-10-03T00:00:00.000Z", member: { id: "member-1", firstName: "Member", lastName: "One", company: "" },
      }, currentProfile: {},
    }, isLoading: false, error: null,
  } as never);
  vi.mocked(useReviewSubmission).mockReturnValue({ mutate: vi.fn(), isPending: false, isError: false } as never);
});

describe("SubmissionReview consolidation history", () => {
  it("renders only retained metadata from the canonical history endpoint", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: {
        consolidated: true, draftChoice: "BOTH_RETAINED",
        sourceHistory: [{ id: "snapshot", source: "preservation_v1:submit", triggeredAt: "2026-10-03T00:00:00.000Z", kind: "PRESERVATION", entityKind: "PROFILE", revision: 2 }],
      } }),
    }));

    renderReview();

    expect(await screen.findByRole("region", { name: "Retained source profile history" })).toBeInTheDocument();
    expect(screen.getByText("Draft choice: BOTH_RETAINED")).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledWith("/api/chapters/chapter-1/profiles/canonical-profile/history");
  });
});
