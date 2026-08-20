import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PptSetupWizard } from "./PptSetupWizard";

const pushMock = vi.fn();
const refreshMock = vi.fn();
const updateMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({
    status: "authenticated",
    data: { user: { chapterId: "chapter-1", role: "CHAPTER_ADMIN" } },
    update: updateMock,
  }),
}));

vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: () => ({ selectedChapterId: "chapter-1" }),
}));

vi.mock("@/components/settings/PptLayoutOptionCard", () => ({
  PptLayoutOptionCard: ({
    onChange,
  }: {
    onChange?: (value: string) => void;
  }) => (
    <button type="button" onClick={() => onChange?.("CUSTOM")}>
      layout stub
    </button>
  ),
}));

describe("PptSetupWizard", () => {
  beforeEach(() => {
    pushMock.mockReset();
    refreshMock.mockReset();
    updateMock.mockReset();
    updateMock.mockResolvedValue({});

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes("/ppt-setup") && init?.method === "PATCH") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              preferredDeckType: "DEFAULT_MEETING_SEQUENCE",
              pptLayoutOption: "CUSTOM",
              pptSetupCompletedAt: "2026-08-20T00:00:00.000Z",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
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
  });

  it("shows PPT type choices including Welcome and Default Meeting Sequence", async () => {
    render(<PptSetupWizard />);
    expect(await screen.findByText("Welcome PPT")).toBeInTheDocument();
    expect(screen.getByText("Intro PPT")).toBeInTheDocument();
    expect(screen.getByText("Default Meeting Sequence PPT")).toBeInTheDocument();
  });

  it("refreshes the JWT with a truthy update payload before leaving the wizard", async () => {
    // next-auth@5: update() with zero args only GETs /api/auth/session and never
    // sets trigger:"update", so pptSetupCompleted stays false and middleware
    // bounces the user straight back to this page.
    const user = userEvent.setup();
    render(<PptSetupWizard />);

    await screen.findByText("Welcome PPT");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Finish setup" }));

    await waitFor(() => expect(updateMock).toHaveBeenCalled());
    expect(updateMock).toHaveBeenCalledWith({});
    expect(pushMock).toHaveBeenCalledWith("/traffic-lights");
  });
});
