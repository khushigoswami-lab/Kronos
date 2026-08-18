import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { PptLayoutOptionCard } from "../PptLayoutOptionCard";
import { PPT_LAYOUT_OPTION_META } from "@/lib/ppt/layout-options";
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

  it("renders one selectable tile per layout option, with CUSTOM pre-selected", () => {
    render(<PptLayoutOptionCard />);

    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(PPT_LAYOUT_OPTION_META.length);

    for (const meta of PPT_LAYOUT_OPTION_META) {
      expect(screen.getByText(meta.label)).toBeInTheDocument();
    }

    const customTile = screen.getByRole("radio", { name: /Custom Layout/ });
    expect(customTile).toHaveAttribute("aria-checked", "true");
  });

  it("marks a different option as selected when clicked", async () => {
    const { default: userEvent } = await import("@testing-library/user-event");
    const user = userEvent.setup();
    render(<PptLayoutOptionCard />);

    const executiveTile = screen.getByRole("radio", { name: /Executive View/ });
    await user.click(executiveTile);
    expect(executiveTile).toHaveAttribute("aria-checked", "true");
  });

  it("shows the chapter prompt when no chapter is selected", () => {
    vi.mocked(useChapterContext).mockReturnValue({ selectedChapterId: null } as never);

    render(<PptLayoutOptionCard />);
    expect(
      screen.getByText("Please select a chapter to configure its PPT layout."),
    ).toBeInTheDocument();
  });
});
