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
      if (url.includes("/bni-fetch")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              jobId: "job-1",
              message: "Fetch started",
              activeJob: null,
              lastFetchByType: {
                PALMS: { success: true },
                SPONSOR: { success: true },
                SLIPS_AUDIT: { success: true },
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

  it("advances through the wizard steps: Credentials -> Reports -> PPT Type -> Layout", async () => {
    const user = userEvent.setup();
    render(<PptSetupWizard />);

    // Step 1: BNI Credentials
    expect(await screen.findByText("BNI Connect Credentials")).toBeInTheDocument();
    const credBtn = screen.getByRole("button", { name: /continue to reports/i });
    await user.click(credBtn);

    // Step 2: Sponsor & Traffic Lights reports
    expect(await screen.findByText("Sponsor & Traffic Lights Connection")).toBeInTheDocument();
    const reportsBtn = screen.getByRole("button", { name: /continue to ppt setup/i });
    await user.click(reportsBtn);

    // Step 3: PPT Type
    expect(await screen.findByText("Choose PPT type")).toBeInTheDocument();
    expect(screen.getByText("Welcome PPT")).toBeInTheDocument();
    expect(screen.getByText("Intro PPT")).toBeInTheDocument();
    expect(screen.getByText("Default Meeting Sequence PPT")).toBeInTheDocument();

    const continueBtn = screen.getByRole("button", { name: "Continue" });
    await user.click(continueBtn);

    // Step 4: PPT Layout
    expect(await screen.findByText("Choose PPT layout")).toBeInTheDocument();
    const finishBtn = screen.getByRole("button", { name: "Finish setup" });
    await user.click(finishBtn);

    await waitFor(() => expect(updateMock).toHaveBeenCalledWith({}));
    expect(pushMock).toHaveBeenCalledWith("/traffic-lights");
  });

  it("allows user to skip credentials and jump between steps", async () => {
    const user = userEvent.setup();
    render(<PptSetupWizard />);

    expect(await screen.findByText("BNI Connect Credentials")).toBeInTheDocument();
    const skipBtn = screen.getByRole("button", { name: /skip for now/i });
    await user.click(skipBtn);

    // Advances to Step 2 with skipped status
    expect(await screen.findByText("Sponsor & Traffic Lights Connection")).toBeInTheDocument();
    expect(screen.getByText(/bni connect credentials skipped/i)).toBeInTheDocument();

    // User can jump directly to Step 4 via top stepper
    const layoutStepBtn = screen.getByRole("button", { name: "4. Layout" });
    await user.click(layoutStepBtn);
    expect(await screen.findByText("Choose PPT layout")).toBeInTheDocument();
  });
});
