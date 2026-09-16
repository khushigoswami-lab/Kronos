import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { PptLayoutOptionCard } from "../PptLayoutOptionCard";
import { useChapterContext } from "@/contexts/ChapterContext";

vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: vi.fn(),
}));

vi.mock("@/hooks/usePptLayoutOption", () => ({
  usePptLayoutOption: vi.fn(),
  useUpdatePptLayoutOption: vi.fn(() => ({
    mutateAsync: vi.fn().mockResolvedValue({ pptLayoutOption: "CUSTOM" }),
    isPending: false,
  })),
}));

import { usePptLayoutOption } from "@/hooks/usePptLayoutOption";

describe("PptLayoutOptionCard", () => {
  beforeEach(() => {
    vi.mocked(useChapterContext).mockReturnValue({ selectedChapterId: "chapter-1" } as never);
    vi.mocked(usePptLayoutOption).mockReturnValue({
      data: { chapterId: "chapter-1", pptLayoutOption: "CUSTOM" },
      isLoading: false,
      isError: false,
    } as never);
  });

  it("renders the layout dropdown with CUSTOM pre-selected and displays its preview details", () => {
    render(<PptLayoutOptionCard />);

    expect(screen.getByRole("combobox")).toBeInTheDocument();
    expect(screen.getAllByText("Custom Layout").length).toBeGreaterThan(0);
    expect(screen.getByText("Selected Theme")).toBeInTheDocument();
    expect(
      screen.getByText("Use your own master layouts designed in the Layouts editor."),
    ).toBeInTheDocument();
  });

  it("shows the chapter prompt when no chapter is selected", () => {
    vi.mocked(useChapterContext).mockReturnValue({ selectedChapterId: null } as never);

    render(<PptLayoutOptionCard />);
    expect(
      screen.getByText("Please select a chapter to configure its PPT layout."),
    ).toBeInTheDocument();
  });
});
