import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import ProfileReviewsPage from "../page";

vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: () => ({ selectedChapterId: "chapter-1" }),
}));

vi.mock("@/hooks/useProfileSubmissions", () => ({
  useProfileSubmissions: () => ({
    data: { data: [], pendingCount: 0 },
    isLoading: false,
    error: null,
  }),
}));

vi.mock("@/components/vp/VpFormMonitoringDashboard", () => ({
  VpFormMonitoringDashboard: () => <div>Form monitoring dashboard</div>,
}));

vi.mock("@/components/vp/DropOffTracking", () => ({
  DropOffTracking: () => <div>Membership drop-off panel</div>,
}));

describe("ProfileReviewsPage VP widgets", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows form monitoring and membership drop-off on the reviews page", () => {
    render(<ProfileReviewsPage />);
    expect(screen.getByText("Form monitoring dashboard")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Membership drop-off" })).toBeInTheDocument();
    expect(screen.getByText(/not form-abandon/i)).toBeInTheDocument();
    expect(screen.getByText("Membership drop-off panel")).toBeInTheDocument();
  });
});
