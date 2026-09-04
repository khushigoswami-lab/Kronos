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

describe("ProfileReviewsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders the clean profile reviews page layout", () => {
    render(<ProfileReviewsPage />);
    expect(screen.getByRole("heading", { name: "Profile Reviews" })).toBeInTheDocument();
    expect(screen.getByText("Review and approve member profile submissions")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "All" })).toBeInTheDocument();
  });
});
