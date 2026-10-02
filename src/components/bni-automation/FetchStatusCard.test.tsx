import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { refresh, update } = vi.hoisted(() => ({ refresh: vi.fn(), update: vi.fn() }));

vi.mock("next-auth/react", () => ({ useSession: () => ({ update }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { FetchStatusCard } from "./FetchStatusCard";

const automationStatus = {
  activeJob: null,
  lastFetchByType: { PALMS: null, SPONSOR: null, SLIPS_AUDIT: null, VISITOR: null },
  schedule: { isEnabled: false, nextScheduledAt: null },
  credential: { isValidated: true, lastValidatedAt: null, validationError: null },
  automation: { scheduleState: "DISABLED", credentialState: "VALIDATED" },
};

describe("FetchStatusCard automation controls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("crypto", { randomUUID: vi.fn(() => "enable-command-key") });
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => automationStatus })));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows a disabled schedule honestly and enables it only after the operator clicks", async () => {
    const user = userEvent.setup();
    render(<FetchStatusCard chapterId="chapter-1" />);

    expect(await screen.findByRole("button", { name: "Enable scheduled fetches" })).toBeInTheDocument();
    expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes("/commands"))).toBe(false);

    await user.click(screen.getByRole("button", { name: "Enable scheduled fetches" }));

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/chapters/chapter-1/bni-fetch/commands",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ action: "ENABLE_SCHEDULE", idempotencyKey: "enable-command-key" }),
        }),
      ),
    );
  });
});
