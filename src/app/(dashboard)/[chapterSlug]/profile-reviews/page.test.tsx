import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ProfileReviewsPage from "./page";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useFormMonitoring } from "@/hooks/useFormMonitoring";
import { useProfileSubmissions } from "@/hooks/useProfileSubmissions";

vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: vi.fn(),
}));

vi.mock("@/hooks/useFormMonitoring", () => ({
  useFormMonitoring: vi.fn(),
}));

vi.mock("@/hooks/useProfileSubmissions", () => ({
  useProfileSubmissions: vi.fn(),
}));

vi.mock("@/components/vp/DropOffTracking", () => ({
  DropOffTracking: () => <div>Membership drop-off panel</div>,
}));

const monitoringData = {
  metrics: {
    totalFormsSent: 12,
    totalFormsCompleted: 9,
    pendingForms: 2,
    missingDataRecords: 1,
    submissionCompletionPercent: 75,
    nameMismatchCount: 0,
  },
  missingDataMembers: [],
  nameMismatchMembers: [],
};

describe("ProfileReviewsPage", () => {
  beforeEach(() => {
    vi.mocked(useChapterContext).mockReturnValue({
      selectedChapterId: "chapter-1",
    } as never);
    vi.mocked(useFormMonitoring).mockReturnValue({
      data: monitoringData,
      isLoading: false,
      isError: false,
    } as never);
    vi.mocked(useProfileSubmissions).mockReturnValue({
      data: { data: [], pendingCount: 0 },
      isLoading: false,
      error: null,
    } as never);
  });

  it("shows VpFormMonitoringDashboard metrics when a chapter is selected", () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ProfileReviewsPage />
      </QueryClientProvider>,
    );

    expect(screen.getByText("Forms Sent")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
  });
});
