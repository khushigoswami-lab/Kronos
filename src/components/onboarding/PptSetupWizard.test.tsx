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
          new Response(JSON.stringify({ success: true }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.includes("/bni-credentials")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              hasCredentials: true,
              bniConnectChapterName: null,
              isValidated: true,
              lastValidatedAt: "2026-08-20T00:00:00.000Z",
              validationError: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({}), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });
  });

  it("finishes setup from credentials without a layout step", async () => {
    const user = userEvent.setup();
    render(<PptSetupWizard />);

    expect(await screen.findByText("BNI Connect Credentials")).toBeInTheDocument();
    expect(screen.queryByText("Choose PPT layout")).not.toBeInTheDocument();
    expect(screen.queryByText(/step 2/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /finish setup/i }));

    await waitFor(() => expect(updateMock).toHaveBeenCalledWith({}));
    expect(pushMock).toHaveBeenCalledWith("/traffic-lights");
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "/api/chapters/chapter-1/ppt-setup",
      expect.objectContaining({ method: "PATCH" }),
    );
  });

  it("allows skipping credentials and completing setup", async () => {
    const user = userEvent.setup();
    render(<PptSetupWizard />);

    expect(await screen.findByText("BNI Connect Credentials")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /skip for now/i }));

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/traffic-lights"));
    expect(screen.queryByText("Choose PPT layout")).not.toBeInTheDocument();
  });

  it("saves chapter name with BNI credentials", async () => {
    const user = userEvent.setup();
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
          new Response(JSON.stringify({ success: true }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.includes("/bni-credentials")) {
        return Promise.resolve(
          new Response(JSON.stringify({ hasCredentials: false }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({}), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });

    render(<PptSetupWizard />);

    expect(await screen.findByLabelText(/chapter name/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/username|email/i), "user@bni.com");
    await user.type(screen.getByLabelText(/^bni connect password$/i), "secret");
    await user.type(screen.getByLabelText(/chapter name/i), "Kronos");
    await user.click(screen.getByRole("button", { name: /connect & finish/i }));

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "/api/chapters/chapter-1/bni-credentials",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            username: "user@bni.com",
            password: "secret",
            bniConnectChapterName: "Kronos",
          }),
        }),
      );
    });
  });
});
