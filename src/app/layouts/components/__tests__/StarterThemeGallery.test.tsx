import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StarterThemeGallery } from "../StarterThemeGallery";
import { STARTER_THEMES } from "@/lib/ppt/starter-themes";

describe("StarterThemeGallery", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders one card per starter theme plus a distinct 'Start from blank' card", () => {
    render(
      <StarterThemeGallery chapterId="chapter-1" onThemeCloned={vi.fn()} onStartBlank={vi.fn()} />,
    );

    for (const theme of STARTER_THEMES) {
      expect(screen.getByTestId(`starter-theme-card-${theme.key}`)).toHaveTextContent(theme.name);
    }
    expect(screen.getAllByTestId(/^starter-theme-card-/)).toHaveLength(STARTER_THEMES.length);
    expect(screen.getByTestId("starter-theme-start-blank")).toHaveTextContent(/start from blank/i);
  });

  it("clicking 'Use this theme' POSTs to the clone endpoint and reports the new layout", async () => {
    const user = userEvent.setup();
    const mockLayout = { id: "new-layout-1", chapterId: "chapter-1", name: "Deep Navy" };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ layout: mockLayout }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const onThemeCloned = vi.fn();
    render(
      <StarterThemeGallery chapterId="chapter-1" onThemeCloned={onThemeCloned} onStartBlank={vi.fn()} />,
    );

    await user.click(within(screen.getByTestId("starter-theme-card-deep-navy")).getByRole("button"));

    await waitFor(() => expect(onThemeCloned).toHaveBeenCalledWith(mockLayout));

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/chapters/chapter-1/master-layout/from-starter-theme",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ starterThemeKey: "deep-navy" }),
      }),
    );
  });

  it("clicking 'Start from blank' calls onStartBlank without hitting the network", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const onStartBlank = vi.fn();

    render(
      <StarterThemeGallery chapterId="chapter-1" onThemeCloned={vi.fn()} onStartBlank={onStartBlank} />,
    );

    await user.click(screen.getByTestId("starter-theme-start-blank"));

    expect(onStartBlank).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("surfaces an error and does not call onThemeCloned when the clone request fails", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: "Internal Server Error" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const onThemeCloned = vi.fn();

    render(
      <StarterThemeGallery chapterId="chapter-1" onThemeCloned={onThemeCloned} onStartBlank={vi.fn()} />,
    );

    await user.click(within(screen.getByTestId("starter-theme-card-minimal-white")).getByRole("button"));

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/internal server error/i));
    expect(onThemeCloned).not.toHaveBeenCalled();
  });
});
