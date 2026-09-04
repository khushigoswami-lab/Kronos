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
      if (url.includes("/bni-credentials") && init?.method === "POST") {
        return Promise.resolve(
          new Response(
            JSON.stringify({ success: true }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (url.includes("/bni-credentials")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              credential: {
                id: "cred-1",
                isValidated: true,
                lastValidatedAt: "2026-08-20T00:00:00.000Z",
                validationError: null,
              },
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

  it("advances through Step 1 (Credentials) -> Step 2 (Layout) -> Dashboard", async () => {
    const user = userEvent.setup();
    render(<PptSetupWizard />);

    // Step 1: BNI Credentials
    expect(await screen.findByText("BNI Connect Credentials")).toBeInTheDocument();
    const credBtn = screen.getByRole("button", { name: /continue to layout/i });
    await user.click(credBtn);

    // Directly advances to Step 2: PPT Layout (no report fetch wait screen)
    expect(await screen.findByText("Choose PPT layout")).toBeInTheDocument();
    const finishBtn = screen.getByRole("button", { name: /finish setup/i });
    await user.click(finishBtn);

    await waitFor(() => expect(updateMock).toHaveBeenCalledWith({}));
    expect(pushMock).toHaveBeenCalledWith("/traffic-lights");
  });

  it("allows user to skip credentials and jump directly to Layout", async () => {
    const user = userEvent.setup();
    render(<PptSetupWizard />);

    expect(await screen.findByText("BNI Connect Credentials")).toBeInTheDocument();
    const skipBtn = screen.getByRole("button", { name: /skip for now/i });
    await user.click(skipBtn);

    // Directly advances to Layout
    expect(await screen.findByText("Choose PPT layout")).toBeInTheDocument();
  });
});
