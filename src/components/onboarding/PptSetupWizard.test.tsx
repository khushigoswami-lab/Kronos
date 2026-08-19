import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { PptSetupWizard } from "./PptSetupWizard";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({
    status: "authenticated",
    data: { user: { chapterId: "chapter-1", role: "CHAPTER_ADMIN" } },
    update: vi.fn(),
  }),
}));

vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: () => ({ selectedChapterId: "chapter-1" }),
}));

describe("PptSetupWizard", () => {
  beforeEach(() => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          preferredDeckType: "DEFAULT_MEETING_SEQUENCE",
          pptLayoutOption: "CUSTOM",
          pptSetupCompletedAt: null,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
  });

  it("shows PPT type choices including Welcome and Default Meeting Sequence", async () => {
    render(<PptSetupWizard />);
    expect(await screen.findByText("Welcome PPT")).toBeInTheDocument();
    expect(screen.getByText("Intro PPT")).toBeInTheDocument();
    expect(screen.getByText("Default Meeting Sequence PPT")).toBeInTheDocument();
  });
});
