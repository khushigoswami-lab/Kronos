import { afterEach, beforeAll, beforeEach, describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const navigation = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => navigation }));

import { SignupWizard, SIGNUP_WIZARD_STEPS } from "./SignupWizard";

beforeAll(() => {
  // Radix Select needs these in jsdom
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  HTMLElement.prototype.scrollIntoView ??= () => {};
});
beforeEach(() => { sessionStorage.clear(); navigation.push.mockClear(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

async function fillSignup(options: { includePassword?: boolean } = {}) {
  // These contracts concern submitted fields/continuity, not typing speed.
  // Preserve keyboard events without scheduling a timer for every character.
  const user = userEvent.setup({ delay: null });
  await user.click(screen.getByRole("combobox", { name: /member band/i }));
  await user.click(await screen.findByRole("option", { name: /71.80 members/i }));
  await user.click(screen.getByRole("button", { name: /continue/i }));
  await user.type(await screen.findByLabelText(/chapter name/i), "Test Chapter");
  await user.type(screen.getByLabelText(/admin email/i), "admin@example.com");
  await user.click(screen.getByRole("button", { name: /continue/i }));
  await user.click(await screen.findByRole("combobox", { name: /meeting day/i }));
  await user.click(await screen.findByRole("option", { name: /wednesday/i }));
  await user.click(screen.getByRole("button", { name: /continue/i }));
  await user.type(await screen.findByLabelText(/first name/i), "Test");
  await user.type(screen.getByLabelText(/last name/i), "Admin");
  if (options.includePassword !== false) {
    await user.type(screen.getByLabelText(/^password$/i), "correct-horse");
    await user.type(screen.getByLabelText(/^confirm password$/i), "correct-horse");
  }
  return user;
}

const activeKey = "bni.signup.activeAttempt";
const attemptId = "87049506-3790-4b5e-81c1-7905fe235e3c";
const requestKey = `bni.signup.creationRequest.${attemptId}`;

// Shared CI runner load can push multi-step user-event flows past Vitest's 5s default.
describe("SignupWizard", { timeout: 15_000 }, () => {
  it("completes field entry without depending on real timer sleeps", async () => {
    // A stalled event loop must not add a timer tick for every character.
    // Only timers are controlled; the real form validation/rendering stays real.
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    // RTL 16's async wrapper recognizes fake clocks through this Jest-shaped
    // adapter. Bind it explicitly to Vitest so its microtask drain can advance.
    vi.stubGlobal("jest", { advanceTimersByTime: vi.advanceTimersByTime });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ available: true }) }));
    render(<SignupWizard />);
    await fillSignup();
    expect(screen.getByText(/step 4 of 4/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toHaveValue("correct-horse");
    expect(screen.getByLabelText(/^confirm password$/i)).toHaveValue("correct-horse");
  });

  it("hands a completed provisioning replay to ordinary login and keeps its request identity", async () => {
    sessionStorage.setItem(activeKey, attemptId); sessionStorage.setItem(requestKey, "a3f0f2d5-c8ce-4c2d-bc71-f903368f4bed");
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({ ok: true, json: async () => url.endsWith("/attempt") ? { data: { attemptId, expiresAt: "2099-01-01T00:00:00Z" } } : { data: { chapterId: "already-created", completed: true } } })));
    render(<SignupWizard />); const user = await fillSignup({ includePassword: false });
    await user.click(screen.getByRole("button", { name: /create account/i }));
    await waitFor(() => expect(navigation.push).toHaveBeenCalledWith("/login"));
    expect(sessionStorage.getItem(activeKey)).toBe(attemptId); expect(sessionStorage.getItem(requestKey)).toBe("a3f0f2d5-c8ce-4c2d-bc71-f903368f4bed");
  });
  it("persists a stable key before checkout and reuses it after a lost response and reload", async () => {
    const checkoutBodies: Array<{ creationRequestId: string }> = [];
    const bootstrapHeaders: Array<HeadersInit | undefined> = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("check-email")) return { ok: true, json: async () => ({ available: checkoutBodies.length === 0 }) };
      if (url.endsWith("/attempt")) { bootstrapHeaders.push(init?.headers); return { ok: true, json: async () => ({ data: { attemptId, expiresAt: "2099-01-01T00:00:00Z" } }) }; }
      const body = JSON.parse(String(init?.body)); checkoutBodies.push(body);
      expect(sessionStorage.getItem(requestKey)).toBe(body.creationRequestId);
      expect(new Headers(init?.headers).get("x-onboarding-attempt-id")).toBe(attemptId);
      throw new Error("Response lost after server acceptance");
    });
    vi.stubGlobal("fetch", fetchMock);
    const view = render(<SignupWizard />);
    let user = await fillSignup();
    await user.click(screen.getByRole("button", { name: /create account/i }));
    await screen.findByRole("alert");
    expect(screen.queryByRole("button", { name: /restart signup session/i })).not.toBeInTheDocument();
    view.unmount(); render(<SignupWizard />);
    user = await fillSignup();
    await user.click(screen.getByRole("button", { name: /create account/i }));
    await waitFor(() => expect(checkoutBodies).toHaveLength(2));
    expect(checkoutBodies[0].creationRequestId).toMatch(/^[a-f\d-]{36}$/);
    expect(checkoutBodies[1].creationRequestId).toBe(checkoutBodies[0].creationRequestId);
    expect(new Headers(bootstrapHeaders[1]).get("x-onboarding-attempt-id")).toBe(attemptId);
  });

  it("collects a new admin password only for the initial command and never writes it to session storage", async () => {
    const checkoutBodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/attempt")) return { ok: true, json: async () => ({ data: { attemptId, expiresAt: "2099-01-01T00:00:00Z" } }) };
      checkoutBodies.push(JSON.parse(String(init?.body)));
      return { ok: true, json: async () => ({ data: { chapterId: "new-chapter" } }) };
    }));
    render(<SignupWizard />);
    const user = await fillSignup();

    expect(screen.getByLabelText(/^password$/i)).toHaveAttribute("type", "password");
    expect(screen.getByLabelText(/^confirm password$/i)).toHaveAttribute("type", "password");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => expect(checkoutBodies).toHaveLength(1));
    expect(checkoutBodies[0]).toMatchObject({ password: "correct-horse", confirmPassword: "correct-horse" });
    expect([...Array(sessionStorage.length).keys()].map((index) => sessionStorage.key(index))).not.toEqual(expect.arrayContaining([expect.stringMatching(/password/i)]));
  });

  it("requires a password before creating a fresh persisted attempt, while a replay may omit it", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<SignupWizard />);
    const user = await fillSignup({ includePassword: false });

    await user.click(screen.getByRole("button", { name: /create account/i }));

    expect(await screen.findByText(/choose a password for your administrator account/i)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/attempt") || String(url).endsWith("/checkout"))).toBe(false);
  });
  it("requires deliberate restart after expiry and preserves its key when restart fails", async () => {
    sessionStorage.setItem(activeKey, attemptId); sessionStorage.setItem(requestKey, "old-request"); sessionStorage.setItem("unrelated", "keep");
    let deleteCount = 0;
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "DELETE") { deleteCount++; return { ok: deleteCount > 1, json: async () => ({}) }; }
      return { ok: false, json: async () => ({ code: "ATTEMPT_EXPIRED", error: "Signup session expired" }) };
    });
    vi.stubGlobal("fetch", fetchMock); render(<SignupWizard />);
    const user = await fillSignup();
    await user.click(screen.getByRole("button", { name: /create account/i }));
    const restart = await screen.findByRole("button", { name: /restart signup session/i });
    expect(deleteCount).toBe(0); expect(sessionStorage.getItem(requestKey)).toBe("old-request");
    await user.click(restart);
    await waitFor(() => expect(deleteCount).toBe(1));
    expect(sessionStorage.getItem(activeKey)).toBe(attemptId); expect(sessionStorage.getItem(requestKey)).toBe("old-request");
    await user.click(restart);
    await waitFor(() => expect(sessionStorage.getItem(activeKey)).toBeNull());
    expect(sessionStorage.getItem(requestKey)).toBeNull(); expect(sessionStorage.getItem("unrelated")).toBe("keep");
    expect(fetchMock.mock.calls.some(([url]) => url.endsWith("/checkout"))).toBe(false);
  });
  it("does not include a Leadership team / LT setup step", () => {
    expect(SIGNUP_WIZARD_STEPS).not.toContain("Leadership team");
    expect(SIGNUP_WIZARD_STEPS).toEqual([
      "License & pack details",
      "Chapter & admin email",
      "Meeting day",
      "Admin details",
    ]);

    render(<SignupWizard />);

    expect(screen.queryByText("Leadership team")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/number of lt roles/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/skip lt setup/i)).not.toBeInTheDocument();
    expect(screen.getByText(/step 1 of 4/i)).toBeInTheDocument();
  });

  it("Create account is type=button so Continue→submit morph cannot flash empty-field errors", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ available: true }),
      }),
    );

    render(<SignupWizard />);

    await user.click(screen.getByRole("combobox", { name: /member band/i }));
    await user.click(await screen.findByRole("option", { name: /71–80 members/i }));
    await user.click(screen.getByRole("button", { name: /continue/i }));

    await user.type(screen.getByLabelText(/chapter name/i), "Test Chapter");
    await user.type(screen.getByLabelText(/admin email/i), "admin@example.com");
    await user.click(screen.getByRole("button", { name: /continue/i }));

    await user.click(screen.getByRole("combobox", { name: /meeting day/i }));
    await user.click(await screen.findByRole("option", { name: /wednesday/i }));
    await user.click(screen.getByRole("button", { name: /continue/i }));

    expect(screen.getByText(/step 4 of 4/i)).toBeInTheDocument();
    const createAccount = screen.getByRole("button", { name: /create account/i });
    expect(createAccount).toHaveAttribute("type", "button");
    expect(screen.queryByText(/first name is required/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/last name is required/i)).not.toBeInTheDocument();
  });
});
