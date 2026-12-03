import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CredentialForm } from "./CredentialForm";
import { toast } from "sonner";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

describe("CredentialForm automation commands", () => {
  beforeEach(() => {
    vi.stubGlobal("crypto", { randomUUID: vi.fn(() => "command-key-1") });
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const initialStatus = {
    hasCredentials: true,
    isValidated: false,
    lastValidatedAt: null,
    validationError: null,
  };

  it("does not validate or enable automation merely by saving replacement credentials", async () => {
    const user = userEvent.setup();
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ success: true }) } as Response);
    render(<CredentialForm chapterId="chapter-1" initialStatus={initialStatus} />);

    await user.type(screen.getByLabelText("Email / Username"), "operator@example.com");
    await user.type(screen.getByLabelText("Password"), "new-secret");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    expect(fetch).toHaveBeenCalledWith(
      "/api/chapters/chapter-1/bni-credentials",
      expect.objectContaining({ method: "POST" }),
    );
    expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes("/bni-fetch/commands"))).toBe(false);
  });

  it("queues validation only after the operator selects Validate Credentials", async () => {
    const user = userEvent.setup();
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ success: true }) } as Response);
    render(<CredentialForm chapterId="chapter-1" initialStatus={initialStatus} />);

    await user.click(screen.getByRole("button", { name: "Validate Credentials" }));

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "/api/chapters/chapter-1/bni-fetch/commands",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ action: "VALIDATE", idempotencyKey: "command-key-1" }),
      }),
    );
  });

  it("reuses validation's receipt key when its response was lost", async () => {
    const user = userEvent.setup();
    vi.mocked(crypto.randomUUID).mockReturnValueOnce("first-validation-key" as never).mockReturnValueOnce("different-validation-key" as never);
    vi.mocked(fetch).mockRejectedValueOnce(new Error("Response lost")).mockResolvedValue({ ok: true, json: async () => ({ success: true }) } as Response);
    render(<CredentialForm chapterId="chapter-1" initialStatus={initialStatus} />);
    await user.click(screen.getByRole("button", { name: "Validate Credentials" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Response lost"));
    await user.click(screen.getByRole("button", { name: "Validate Credentials" }));
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith("/commands"))).toHaveLength(2));
    const keys = vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith("/commands")).map(([,init]) => JSON.parse(String(init?.body)).idempotencyKey);
    expect(keys).toEqual(["first-validation-key", "first-validation-key"]);
  });

  it("clears unsaved credentials and chapter-specific state on a chapter switch", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<CredentialForm chapterId="chapter-a" initialStatus={initialStatus} />);
    await user.type(screen.getByLabelText("Email / Username"), "a@example.com");
    await user.type(screen.getByLabelText("Password"), "chapter-a-secret");
    rerender(<CredentialForm chapterId="chapter-b" initialStatus={initialStatus} />);
    expect(screen.getByLabelText("Email / Username")).toHaveValue("");
    expect(screen.getByLabelText("Password")).toHaveValue("");
  });

  it("displays an inline failure banner and Failed badge when validationError is present", () => {
    render(
      <CredentialForm
        chapterId="chapter-1"
        initialStatus={{
          hasCredentials: true,
          isValidated: false,
          lastValidatedAt: null,
          validationError: "Credential validation failed. Update the credentials and validate again.",
        }}
      />,
    );

    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Credential validation failed. Update the credentials and validate again.",
    );
  });

  it("surfaces hasValidationError when validation polling completes with FAILED", async () => {
    const user = userEvent.setup();
    vi.mocked(fetch).mockImplementation(async (url) => {
      if (String(url).endsWith("/bni-credentials/status")) {
        return {
          ok: true,
          json: async () => ({
            hasCredentials: true,
            isValidated: false,
            validationStatus: "FAILED",
            hasValidationError: true,
            lastValidatedAt: null,
          }),
        } as Response;
      }
      return { ok: true, json: async () => ({ success: true }) } as Response;
    });

    render(<CredentialForm chapterId="chapter-1" initialStatus={initialStatus} />);
    await user.click(screen.getByRole("button", { name: "Validate Credentials" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Credential validation failed. Update the credentials and validate again.",
    );
    expect(screen.getByText("Failed")).toBeInTheDocument();
  });
});
