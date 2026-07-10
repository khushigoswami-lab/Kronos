import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { EmptyLibrary } from "../LayoutsEditor";
import { STARTER_THEMES } from "@/lib/ppt/starter-themes";

// EmptyLibrary is exactly what LayoutsEditor renders when the chapter has
// zero MasterLayout rows (`if (!hasLayouts) return <EmptyLibrary ... />`,
// an unmodified pre-existing conditional). This test locks in that the
// zero-layouts state shows all 5 starter theme cards plus the distinct
// "Start from blank" card (MR-D requirement) — and nothing else competing
// for attention.

describe("EmptyLibrary (the zero-MasterLayout-rows empty state)", () => {
  it("renders all 5 starter theme cards plus one 'Start from blank' card", () => {
    render(
      <EmptyLibrary
        theme="dark"
        chapterId="chapter-1"
        onCreate={vi.fn()}
        onThemeCloned={vi.fn()}
      />,
    );

    for (const themeDef of STARTER_THEMES) {
      expect(screen.getByTestId(`starter-theme-card-${themeDef.key}`)).toBeInTheDocument();
    }
    expect(screen.getAllByTestId(/^starter-theme-card-/)).toHaveLength(STARTER_THEMES.length);
    expect(screen.getByTestId("starter-theme-start-blank")).toBeInTheDocument();
  });

  it("opens the existing NewLayoutDialog blank-canvas flow when 'Start from blank' is clicked", async () => {
    const { default: userEvent } = await import("@testing-library/user-event");
    const user = userEvent.setup();
    render(
      <EmptyLibrary
        theme="dark"
        chapterId="chapter-1"
        onCreate={vi.fn()}
        onThemeCloned={vi.fn()}
      />,
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByTestId("starter-theme-start-blank"));
    expect(screen.getByRole("dialog", { name: /new slide layout/i })).toBeInTheDocument();
  });
});
