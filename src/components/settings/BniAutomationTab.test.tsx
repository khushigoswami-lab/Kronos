import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const context = vi.hoisted(() => ({ selectedChapterId: "chapter-a" }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => context }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/bni-automation", async () => ({
  CredentialForm: (await import("../bni-automation/CredentialForm")).CredentialForm,
  FetchStatusCard: (await import("../bni-automation/FetchStatusCard")).FetchStatusCard,
  FetchButton: () => null,
}));
import { BniAutomationTab } from "./BniAutomationTab";

const status = {
  activeJob: null,
  lastFetchByType: { PALMS: null, SPONSOR: null, SLIPS_AUDIT: null, VISITOR: null },
  schedule: { isEnabled: true, nextScheduledAt: null },
  credential: { isValidated: true, lastValidatedAt: null, validationError: null },
  automation: { scheduleState: "ENABLED", credentialState: "VALIDATED" },
};
const response = (data: unknown) => ({ ok: true, json: async () => data }) as Response;
const credentials = (name = "Chapter A") => ({ hasCredentials: true, isValidated: false, bniConnectChapterName: name });

describe("BNI automation tab chapter scope", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("ignores credentials from a delayed prior chapter selection", async () => {
    let finishA!: (value: Response) => void;
    context.selectedChapterId = "chapter-a";
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      if (url.endsWith("/bni-fetch/status")) return Promise.resolve(response(status));
      return url.includes("/chapter-a/")
        ? new Promise<Response>((resolve) => { finishA = resolve; })
        : Promise.resolve(response(credentials("Chapter B")));
    }));
    const { rerender } = render(<BniAutomationTab />);
    context.selectedChapterId = "chapter-b";
    rerender(<BniAutomationTab />);
    await waitFor(() => expect(screen.getByLabelText("Chapter Name")).toHaveValue("Chapter B"));
    await act(async () => finishA(response(credentials())));
    expect(screen.getByLabelText("Chapter Name")).toHaveValue("Chapter B");
  });

  it.each([
    ["VALIDATE", "Validate Credentials"],
    ["START_INITIAL_SYNC", "Start initial sync"],
  ])("keeps a lost %s command key through the real tab A-B-A switch", async (action, button) => {
    const user = userEvent.setup();
    context.selectedChapterId = "chapter-a";
    vi.stubGlobal("crypto", { randomUUID: vi.fn().mockReturnValueOnce("lost-command-key").mockReturnValueOnce("different-command-key") });
    const bodies: Array<{ action: string; idempotencyKey: string }> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/commands")) {
        bodies.push(JSON.parse(String(init?.body)));
        if (bodies.length === 1) throw new Error("Response lost");
        return response({ success: true });
      }
      if (url.endsWith("/bni-fetch/status")) return response(status);
      if (url.endsWith("/bni-credentials/status")) return response({ validationStatus: "INITIALIZING" });
      return response(credentials(url.includes("/chapter-b/") ? "Chapter B" : "Chapter A"));
    }));
    const { rerender } = render(<BniAutomationTab />);
    await user.click(await screen.findByRole("button", { name: button }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    context.selectedChapterId = "chapter-b";
    rerender(<BniAutomationTab />);
    await waitFor(() => expect(screen.getByLabelText("Chapter Name")).toHaveValue("Chapter B"));
    context.selectedChapterId = "chapter-a";
    rerender(<BniAutomationTab />);
    await user.click(await screen.findByRole("button", { name: button }));
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies).toEqual([
      { action, idempotencyKey: "lost-command-key" },
      { action, idempotencyKey: "lost-command-key" },
    ]);
  });
});
