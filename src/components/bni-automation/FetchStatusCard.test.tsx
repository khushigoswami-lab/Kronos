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

  it("reuses the same command receipt key after a lost response", async () => {
    const user = userEvent.setup();
    vi.mocked(crypto.randomUUID).mockReturnValueOnce("first-command-key" as never).mockReturnValueOnce("different-command-key" as never);
    let commands = 0;
    vi.mocked(fetch).mockImplementation(async (url) => {
      if (String(url).endsWith("/commands") && ++commands === 1) throw new Error("Response lost");
      return { ok: true, json: async () => automationStatus } as Response;
    });
    render(<FetchStatusCard chapterId="chapter-1" />);
    await user.click(await screen.findByRole("button", { name: "Enable scheduled fetches" }));
    await screen.findByText("Response lost");
    await user.click(screen.getByRole("button", { name: "Enable scheduled fetches" }));
    await waitFor(() => expect(commands).toBe(2));
    const bodies = vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith("/commands")).map(([,init]) => JSON.parse(String(init?.body)));
    expect(bodies.map(b => b.idempotencyKey)).toEqual(["first-command-key", "first-command-key"]);
  });
});
