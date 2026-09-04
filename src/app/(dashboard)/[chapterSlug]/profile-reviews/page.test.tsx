import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ProfileReviewsPage from "./page";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useProfileSubmissions } from "@/hooks/useProfileSubmissions";

vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: vi.fn(),
}));

vi.mock("@/hooks/useProfileSubmissions", () => ({
  useProfileSubmissions: vi.fn(),
}));

describe("ProfileReviewsPage", () => {
  beforeEach(() => {
    vi.mocked(useChapterContext).mockReturnValue({
      selectedChapterId: "chapter-1",
    } as never);
  });

  it("renders status filter buttons and heading", () => {
    vi.mocked(useProfileSubmissions).mockReturnValue({
      data: { data: [], pendingCount: 0 },
      isLoading: false,
      error: null,
    } as never);

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ProfileReviewsPage />
      </QueryClientProvider>,
    );

    expect(screen.getByRole("heading", { name: "Profile Reviews" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "All" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pending" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approved" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rejected" })).toBeInTheDocument();
    expect(screen.getByText("No profile submissions yet")).toBeInTheDocument();
  });

  it("renders submissions when data is present", () => {
    vi.mocked(useProfileSubmissions).mockReturnValue({
      data: {
        data: [
          {
            id: "sub-1",
            memberId: "m-1",
            submittedData: {},
            status: "PENDING",
            reviewedBy: null,
            reviewer: null,
            reviewedAt: null,
            rejectReason: null,
            submittedAt: "2026-09-01T10:00:00Z",
            member: {
              id: "m-1",
              firstName: "John",
              lastName: "Doe",
              company: "Acme Corp",
            },
          },
        ],
        pendingCount: 1,
      },
      isLoading: false,
      error: null,
    } as never);

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ProfileReviewsPage />
      </QueryClientProvider>,
    );

    expect(screen.getByText("John Doe")).toBeInTheDocument();
    expect(screen.getByText("Acme Corp")).toBeInTheDocument();
    expect(screen.getByText("1 pending")).toBeInTheDocument();
  });
});
