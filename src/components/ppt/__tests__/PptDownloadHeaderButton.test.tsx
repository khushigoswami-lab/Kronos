import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { PptDownloadHeaderButton } from "../PptDownloadHeaderButton";

const mockUseSession = vi.fn();
const mockUseChapterContext = vi.fn();
const mockUsePptAutoGenerate = vi.fn();

vi.mock("next-auth/react", () => ({
  useSession: () => mockUseSession(),
}));

vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: () => mockUseChapterContext(),
}));

vi.mock("@/hooks/usePptAutoGenerate", () => ({
  usePptAutoGenerate: () => mockUsePptAutoGenerate(),
}));

describe("PptDownloadHeaderButton", () => {
  beforeEach(() => {
    mockUseChapterContext.mockReturnValue({
      selectedChapterId: "chapter-1",
    });
    mockUsePptAutoGenerate.mockReturnValue({
      generate: vi.fn(),
      isGenerating: false,
      progress: { phase: "idle", phaseLabel: "" },
    });
  });

  it("does not render when chapter lacks ppt plan", () => {
    mockUseSession.mockReturnValue({
      data: {
        user: {
          role: "LT_MEMBER",
          designations: ["president"],
          planKeys: ["traffic-lights"], // no 'ppt'
        },
      },
    });

    render(<PptDownloadHeaderButton />);
    expect(screen.queryByTitle("Download Chapter Meeting PPT")).not.toBeInTheDocument();
  });

  it("does not render for Showrunner-only user even if ppt plan exists", () => {
    mockUseSession.mockReturnValue({
      data: {
        user: {
          role: "LT_MEMBER",
          designations: ["showrunner"],
          planKeys: ["ppt"],
        },
      },
    });

    render(<PptDownloadHeaderButton />);
    expect(screen.queryByTitle("Download Chapter Meeting PPT")).not.toBeInTheDocument();
  });

  it("renders and opens modal for President when ppt plan exists", () => {
    mockUseSession.mockReturnValue({
      data: {
        user: {
          role: "LT_MEMBER",
          designations: ["president"],
          planKeys: ["ppt"],
        },
      },
    });

    render(<PptDownloadHeaderButton />);
    const button = screen.getByTitle("Download Chapter Meeting PPT");
    expect(button).toBeInTheDocument();

    fireEvent.click(button);
    expect(screen.getByText("Download Meeting Presentation")).toBeInTheDocument();
  });

  it("renders for Super Admin when ppt plan exists", () => {
    mockUseSession.mockReturnValue({
      data: {
        user: {
          role: "SUPER_ADMIN",
          designations: [],
          planKeys: ["ppt"],
        },
      },
    });

    render(<PptDownloadHeaderButton />);
    expect(screen.getByTitle("Download Chapter Meeting PPT")).toBeInTheDocument();
  });
});
