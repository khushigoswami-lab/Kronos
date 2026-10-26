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

describe("SubmissionReview media previews", () => {
  function mockSubmission(submittedData: Record<string, unknown>, currentProfile: Record<string, unknown>) {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { consolidated: false, draftChoice: "", sourceHistory: [] } }) }));
    vi.mocked(useProfileSubmission).mockReturnValue({
      data: {
        data: {
          id: "submission-1", memberId: "member-1", memberProfileId: "canonical-profile",
          submittedData,
          status: "PENDING", reviewedBy: null, reviewer: null, reviewedAt: null, rejectReason: null,
          submittedAt: "2026-10-24T00:00:00.000Z", member: { id: "member-1", firstName: "Member", lastName: "One", company: "" },
        },
        currentProfile,
      }, isLoading: false, error: null,
    } as never);
  }

  it("loads member photos straight from /uploads so the reviewer's cookie is sent", async () => {
    mockSubmission(
      { memberPhotoUrl: "/uploads/chapter-1/member-1/photo-v3.jpg" },
      { memberPhotoUrl: "/uploads/imported-photos/batch-1/member-1-abc.jpg" },
    );

    renderReview();

    const photos = await screen.findAllByRole("img", { name: "Member Photo" });
    expect(photos.map(img => img.getAttribute("src"))).toEqual([
      "/uploads/imported-photos/batch-1/member-1-abc.jpg",
      "/uploads/chapter-1/member-1/photo-v3.jpg",
    ]);
  });

  it("loads product photos straight from /uploads so the reviewer's cookie is sent", async () => {
    mockSubmission(
      { productPhotos: ["/uploads/chapter-1/member-1/products/p1.jpg"] },
      {},
    );

    renderReview();

    const photo = await screen.findByRole("img", { name: "Product photo 1" });
    expect(photo.getAttribute("src")).toBe("/uploads/chapter-1/member-1/products/p1.jpg");
  });
});

describe("SubmissionReview approval errors", () => {
  const MESSAGE = "This submission contains media from another member or chapter. Ask the member to re-upload it, or reject the submission.";

  function mockPendingSubmission() {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { consolidated: false, draftChoice: "", sourceHistory: [] } }) }));
    vi.mocked(useProfileSubmission).mockReturnValue({
      data: {
        data: {
          id: "submission-1", memberId: "member-1", memberProfileId: "canonical-profile", submittedData: {},
          status: "PENDING", reviewedBy: null, reviewer: null, reviewedAt: null, rejectReason: null,
          submittedAt: "2026-10-24T00:00:00.000Z", member: { id: "member-1", firstName: "Member", lastName: "One", company: "" },
        },
        currentProfile: {},
      }, isLoading: false, error: null,
    } as never);
  }

  it("shows the server's refusal text and names the affected media fields", async () => {
    mockPendingSubmission();
    vi.mocked(useReviewSubmission).mockReturnValue({
      mutate: vi.fn(), isPending: false, isError: true,
      error: Object.assign(new Error(MESSAGE), { fields: ["memberPhotoUrl", "productPhotos"] }),
    } as never);

    renderReview();

    expect(await screen.findByText(MESSAGE)).toBeInTheDocument();
    expect(screen.getByText("Affected fields: Member Photo, Product Photos")).toBeInTheDocument();
  });

  it("shows only the message when the error carries no field list", async () => {
    mockPendingSubmission();
    vi.mocked(useReviewSubmission).mockReturnValue({
      mutate: vi.fn(), isPending: false, isError: true, error: new Error("Review failed (HTTP 502)"),
    } as never);

    renderReview();

    expect(await screen.findByText("Review failed (HTTP 502)")).toBeInTheDocument();
    expect(screen.queryByText(/Affected fields/)).not.toBeInTheDocument();
  });
});
