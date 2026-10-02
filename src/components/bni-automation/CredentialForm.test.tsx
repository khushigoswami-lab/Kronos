import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CredentialForm } from "./CredentialForm";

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
});
