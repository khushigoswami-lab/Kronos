// ProfileForm component-level tests for the OTP-first flow + autosave +
// pending banner + restore prompt + 401 retry. We mock fetch globally so we
// can drive the route /api responses deterministically.

import { describe, it, expect, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  act,
  waitFor,
} from "@testing-library/react";
import { ProfileForm } from "./ProfileForm";
import { renderToString } from "react-dom/server";

const routerMock = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  prefetch: vi.fn(),
}));

// next/navigation router stub.
vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
}));

// Stub the AddressField (Google Places dependency would error in jsdom).
vi.mock("./AddressField", () => ({
  AddressField: () => null,
}));

// Stub MediaPreviewCard so the form renders without trying to mount FileUpload
// (which has its own browser-only behaviour we don't need to test here).
vi.mock("./MediaPreviewCard", () => ({
  MediaPreviewCard: ({ category, values, onChangeMulti }: {
    category?: string;
    values?: string[];
    onChangeMulti?: (next: string[]) => void;
  }) => category === "product" ? (
    <div>
      <span data-testid="product-media-values">{values?.join(",")}</span>
      <button type="button" onClick={() => onChangeMulti?.(["/uploads/local-product.jpg"])}>Set local product media</button>
    </div>
  ) : null,
}));

// Stub DatePicker — the real component pulls in a calendar UI that's noisy in
// snapshot tests; a plain readout is enough for our assertions.
vi.mock("@/components/ui/date-picker", () => ({
  DatePicker: () => null,
}));

const TOKEN = "tok-abcdef1234567890";
const MEMBER_ID = "member-1";

interface FetchResp {
  ok?: boolean;
  status?: number;
  body?: unknown;
}

function makeFetch(routes: Record<string, FetchResp | (() => FetchResp)>) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    const method = (init?.method ?? "GET").toUpperCase();
    const key = `${method} ${url}`;
    const matchKey = Object.keys(routes).find(
      (r) => r === key || r === url || (r.startsWith(method + " ") && url.startsWith(r.slice(method.length + 1))) || url.startsWith(r),
    );
    const handler = matchKey ? routes[matchKey] : null;
    const resp =
      typeof handler === "function" ? handler() : (handler as FetchResp | null);
    const status = resp?.status ?? (resp?.ok === false ? 500 : 200);
    return {
      ok: resp?.ok ?? (status >= 200 && status < 300),
      status,
      json: async () => resp?.body ?? {},
    } as unknown as Response;
  });
}

const baseProfileBody = {
  data: {
    displayFirstName: "Sasha",
    displayLastName: "Goyal",
    companyName: "TechnoDoc",
    phoneNumber: "+91 98765 43210",
    email: "sasha@company.co.in",
    bniCategory: "IT Consultants",
    presentingCategory: "Web Development",
    joinDate: "2024-06-15",
    productPhotos: [],
  },
  hasExistingProfile: true,
};

const membersBody = {
  data: [{ id: MEMBER_ID, firstName: "Sasha", lastName: "Goyal" }],
};

// We deliberately do NOT install fake timers globally — most tests need real
// timers so React Testing Library's waitFor() can poll. Tests that drive the
// autosave debounce install + uninstall fake timers locally.

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  routerMock.push.mockClear();
  routerMock.replace.mockClear();
  routerMock.refresh.mockClear();
  routerMock.back.mockClear();
  routerMock.forward.mockClear();
  routerMock.prefetch.mockClear();
});

describe("ProfileForm — OTP-first flow", () => {
  it("opens the OtpModal on mount and keeps the form locked", async () => {
    const fetchMock = makeFetch({
      [`/api/public/${TOKEN}/members`]: { body: membersBody },
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ProfileForm
        token={TOKEN}
        chapterName="Kronos"
        preSelectedMemberId={MEMBER_ID}
      />,
    );

    // Modal heading
    await waitFor(() => {
      expect(screen.getByText(/Email Verification/i)).toBeInTheDocument();
    });

    // Form sections (Personal Details legend) should NOT be reachable until OTP verified.
    expect(screen.queryByText(/Personal Details/i)).toBeNull();
  });

  it("after verify, fetches profile + draft + status in parallel and unlocks the form", async () => {
    const fetchCalls: string[] = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      fetchCalls.push(`${method} ${url}`);
      if (url === `/api/public/${TOKEN}/members`) {
        return { ok: true, status: 200, json: async () => membersBody } as Response;
      }
      if (url === `/api/public/${TOKEN}/otp/send` && method === "POST") {
        return { ok: true, status: 200, json: async () => ({ maskedEmail: "sa****@company.co.in" }) } as Response;
      }
      if (url === `/api/public/${TOKEN}/otp/verify` && method === "POST") {
        return { ok: true, status: 200, json: async () => ({ ok: true }) } as Response;
      }
      if (url === `/api/public/${TOKEN}/members/${MEMBER_ID}/profile`) {
        return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      }
      if (url === `/api/public/${TOKEN}/members/${MEMBER_ID}/profile/draft`) {
        return { ok: true, status: 200, json: async () => ({ data: null, updatedAt: null }) } as Response;
      }
      if (url === `/api/public/${TOKEN}/members/${MEMBER_ID}/profile/status`) {
        return { ok: true, status: 200, json: async () => ({ pendingSubmission: null, lastApprovedAt: null }) } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ProfileForm
        token={TOKEN}
        chapterName="Kronos"
        preSelectedMemberId={MEMBER_ID}
      />,
    );

    // Drive the OtpModal: send OTP, then enter code, then verify.
    await waitFor(() => {
      expect(screen.getByText(/Send Verification Code/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /Send Verification Code/i }));

    await waitFor(() => {
      expect(screen.getByPlaceholderText("------")).toBeInTheDocument();
    });
    fireEvent.change(screen.getByPlaceholderText("------"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Verify & Submit/i }));

    // Form unlocks: Personal Details section becomes reachable.
    await waitFor(() => {
      expect(screen.getByText(/Personal Details/i)).toBeInTheDocument();
    });

    // The bundle fetches all happened.
    expect(fetchCalls).toContain(
      `GET /api/public/${TOKEN}/members/${MEMBER_ID}/profile`,
    );
    expect(fetchCalls).toContain(
      `GET /api/public/${TOKEN}/members/${MEMBER_ID}/profile/draft`,
    );
    expect(fetchCalls).toContain(
      `GET /api/public/${TOKEN}/members/${MEMBER_ID}/profile/status`,
    );
  });
});

describe("ProfileForm — pending banner", () => {
  function setupWithStatus(statusBody: {
    pendingSubmission: unknown;
    lastApprovedAt: string | null;
    reviewDecision?: unknown;
  }) {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (url === `/api/public/${TOKEN}/members`) {
        return { ok: true, status: 200, json: async () => membersBody } as Response;
      }
      if (url === `/api/public/${TOKEN}/otp/send`) {
        return { ok: true, status: 200, json: async () => ({ maskedEmail: "sa**@company.co.in" }) } as Response;
      }
      if (url === `/api/public/${TOKEN}/otp/verify`) {
        return { ok: true, status: 200, json: async () => ({ ok: true }) } as Response;
      }
      if (url === `/api/public/${TOKEN}/members/${MEMBER_ID}/profile`) {
        return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      }
      if (url.endsWith("/profile/draft") && method === "GET") {
        return { ok: true, status: 200, json: async () => ({ data: null, updatedAt: null }) } as Response;
      }
      if (url.endsWith("/profile/status")) {
        return { ok: true, status: 200, json: async () => statusBody } as Response;
      }
      return { ok: true, status: 200, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);
  }

  async function verifyAndUnlock() {
    await waitFor(() => screen.getByText(/Send Verification Code/i));
    fireEvent.click(screen.getByRole("button", { name: /Send Verification Code/i }));
    await waitFor(() => screen.getByPlaceholderText("------"));
    fireEvent.change(screen.getByPlaceholderText("------"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Verify & Submit/i }));
    await waitFor(() => expect(screen.queryByText(/Personal Details/i)).toBeInTheDocument());
  }

  it("renders amber pending banner when status returns pendingSubmission", async () => {
    setupWithStatus({
      pendingSubmission: {
        id: "sub-1",
        submittedAt: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
        fieldCount: 3,
      },
      lastApprovedAt: null,
    });

    render(
      <ProfileForm token={TOKEN} chapterName="K" preSelectedMemberId={MEMBER_ID} />,
    );

    await verifyAndUnlock();
    expect(screen.getByText(/awaiting review/i)).toBeInTheDocument();
  });

  it("renders success banner when only lastApprovedAt is present", async () => {
    setupWithStatus({
      pendingSubmission: null,
      lastApprovedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    });

    render(
      <ProfileForm token={TOKEN} chapterName="K" preSelectedMemberId={MEMBER_ID} />,
    );

    await verifyAndUnlock();
    expect(screen.getByText(/Approved/i)).toBeInTheDocument();
  });

  it("renders no banner when both are null", async () => {
    setupWithStatus({ pendingSubmission: null, lastApprovedAt: null });

    render(
      <ProfileForm token={TOKEN} chapterName="K" preSelectedMemberId={MEMBER_ID} />,
    );

    await verifyAndUnlock();
    expect(screen.queryByText(/awaiting review/i)).toBeNull();
    expect(screen.queryByText(/Approved/i)).toBeNull();
  });

  it("shows the VP review decision popup and acknowledges it", async () => {
    const ackCalls: string[] = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (method === "PATCH" && url.endsWith("/profile/review-decision/sub-rejected/ack")) {
        ackCalls.push(url);
        return { ok: true, status: 200, json: async () => ({ ok: true }) } as Response;
      }
      if (url === `/api/public/${TOKEN}/members`) {
        return { ok: true, status: 200, json: async () => membersBody } as Response;
      }
      if (url === `/api/public/${TOKEN}/otp/send`) {
        return { ok: true, status: 200, json: async () => ({ maskedEmail: "sa**@company.co.in" }) } as Response;
      }
      if (url === `/api/public/${TOKEN}/otp/verify`) {
        return { ok: true, status: 200, json: async () => ({ ok: true }) } as Response;
      }
      if (url === `/api/public/${TOKEN}/members/${MEMBER_ID}/profile`) {
        return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      }
      if (url.endsWith("/profile/draft") && method === "GET") {
        return { ok: true, status: 200, json: async () => ({ data: null, updatedAt: null }) } as Response;
      }
      if (url.endsWith("/profile/status")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            pendingSubmission: null,
            lastApprovedAt: null,
            reviewDecision: {
              id: "sub-rejected",
              status: "REJECTED",
              rejectReason: "Please match the BNI roster name",
              reviewedAt: "2026-08-18T10:00:00.000Z",
            },
          }),
        } as Response;
      }
      return { ok: true, status: 200, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ProfileForm token={TOKEN} chapterName="K" preSelectedMemberId={MEMBER_ID} />,
    );

    await verifyAndUnlock();
    expect(screen.getByText(/Your name has been rejected/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Got it/i }));

    await waitFor(() => expect(ackCalls).toHaveLength(1));
    await waitFor(() => {
      expect(screen.queryByText(/Your name has been rejected/i)).toBeNull();
    });
  });
});

describe("ProfileForm — draft restore prompt", () => {
  it("shows restore prompt when GET draft returns data", async () => {
    const draftPayload = {
      form: { displayFirstName: "FromDraft" },
      hasChildren: false,
      hasParents: false,
    };
    const fetchMock = vi.fn(async (url: string) => {
      if (url === `/api/public/${TOKEN}/members`) {
        return { ok: true, status: 200, json: async () => membersBody } as Response;
      }
      if (url.endsWith("/otp/send")) {
        return { ok: true, status: 200, json: async () => ({ maskedEmail: "sa**@company.co.in" }) } as Response;
      }
      if (url.endsWith("/otp/verify")) {
        return { ok: true, status: 200, json: async () => ({}) } as Response;
      }
      if (url.endsWith(`/${MEMBER_ID}/profile`)) {
        return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      }
      if (url.endsWith("/profile/draft")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: draftPayload,
            updatedAt: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
          }),
        } as Response;
      }
      if (url.endsWith("/profile/status")) {
        return { ok: true, status: 200, json: async () => ({ pendingSubmission: null, lastApprovedAt: null }) } as Response;
      }
      return { ok: true, status: 200, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ProfileForm token={TOKEN} chapterName="K" preSelectedMemberId={MEMBER_ID} />,
    );
    await waitFor(() => screen.getByText(/Send Verification Code/i));
    fireEvent.click(screen.getByRole("button", { name: /Send Verification Code/i }));
    await waitFor(() => screen.getByPlaceholderText("------"));
    fireEvent.change(screen.getByPlaceholderText("------"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify & Submit/i }));

    await waitFor(() => {
      expect(screen.getByText(/You have unsaved changes/i)).toBeInTheDocument();
    });

    // Restore button → first-name input picks up draft value.
    fireEvent.click(screen.getByRole("button", { name: /^Restore$/i }));
    await waitFor(() => {
      const input = screen.getByPlaceholderText("First name") as HTMLInputElement;
      expect(input.value).toBe("FromDraft");
    });
  });

  it("Discard leaves the saved profile data in place", async () => {
    const draftPayload = {
      form: { displayFirstName: "FromDraft" },
      hasChildren: false,
      hasParents: false,
    };
    const fetchMock = vi.fn(async (url: string) => {
      if (url === `/api/public/${TOKEN}/members`) return { ok: true, status: 200, json: async () => membersBody } as Response;
      if (url.endsWith("/otp/send")) return { ok: true, status: 200, json: async () => ({ maskedEmail: "x" }) } as Response;
      if (url.endsWith("/otp/verify")) return { ok: true, status: 200, json: async () => ({}) } as Response;
      if (url.endsWith(`/${MEMBER_ID}/profile`)) return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      if (url.endsWith("/profile/draft")) return {
        ok: true, status: 200,
        json: async () => ({ data: draftPayload, updatedAt: new Date().toISOString() }),
      } as Response;
      if (url.endsWith("/profile/status")) return { ok: true, status: 200, json: async () => ({ pendingSubmission: null, lastApprovedAt: null }) } as Response;
      return { ok: true, status: 200, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ProfileForm token={TOKEN} chapterName="K" preSelectedMemberId={MEMBER_ID} />);
    await waitFor(() => screen.getByText(/Send Verification Code/i));
    fireEvent.click(screen.getByRole("button", { name: /Send Verification Code/i }));
    await waitFor(() => screen.getByPlaceholderText("------"));
    fireEvent.change(screen.getByPlaceholderText("------"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify & Submit/i }));

    await waitFor(() => screen.getByText(/You have unsaved changes/i));
    fireEvent.click(screen.getByRole("button", { name: /Discard/i }));

    // Saved-profile value remains.
    const input = screen.getByPlaceholderText("First name") as HTMLInputElement;
    expect(input.value).toBe("Sasha");
    // Prompt is dismissed.
    expect(screen.queryByText(/You have unsaved changes/i)).toBeNull();
  });
});

describe("ProfileForm — autosave debounce", () => {
  it("does not PUT until 500ms after a change; PUTs once", async () => {
    const putCalls: string[] = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (method === "PUT" && url.endsWith("/profile/draft")) {
        putCalls.push(url);
        return { ok: true, status: 200, json: async () => ({ data: { updatedAt: new Date().toISOString() } }) } as Response;
      }
      if (url === `/api/public/${TOKEN}/members`) return { ok: true, status: 200, json: async () => membersBody } as Response;
      if (url.endsWith("/otp/send")) return { ok: true, status: 200, json: async () => ({ maskedEmail: "x" }) } as Response;
      if (url.endsWith("/otp/verify")) return { ok: true, status: 200, json: async () => ({}) } as Response;
      if (url.endsWith(`/${MEMBER_ID}/profile`)) return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      if (url.endsWith("/profile/draft")) return { ok: true, status: 200, json: async () => ({ data: null, updatedAt: null }) } as Response;
      if (url.endsWith("/profile/status")) return { ok: true, status: 200, json: async () => ({ pendingSubmission: null, lastApprovedAt: null }) } as Response;
      return { ok: true, status: 200, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ProfileForm token={TOKEN} chapterName="K" preSelectedMemberId={MEMBER_ID} />);
    await waitFor(() => screen.getByText(/Send Verification Code/i));
    fireEvent.click(screen.getByRole("button", { name: /Send Verification Code/i }));
    await waitFor(() => screen.getByPlaceholderText("------"));
    fireEvent.change(screen.getByPlaceholderText("------"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify & Submit/i }));
    await waitFor(() => screen.getByPlaceholderText("First name"));

    // Reset the call log so we only count PUTs that happened *after* form is ready.
    putCalls.length = 0;

    // Switch to fake timers ONLY for the debounce window — we needed real
    // timers above so the OtpModal's async state updates could resolve.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fireEvent.change(screen.getByPlaceholderText("First name"), {
        target: { value: "Changed" },
      });

      // Before 500ms — no PUT.
      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(putCalls).toHaveLength(0);

      // After 500ms — fetch fires (async; flush microtasks via real timers).
      act(() => {
        vi.advanceTimersByTime(150);
      });
    } finally {
      vi.useRealTimers();
    }

    await waitFor(() => expect(putCalls.length).toBeGreaterThan(0));
    expect(putCalls).toHaveLength(1);
  });
});

describe("ProfileForm — foreign media rejection on autosave", () => {
  it("shows the server message and names the affected media fields instead of a bare retry", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (method === "PUT" && url.endsWith("/profile/draft")) {
        return {
          ok: false, status: 400, headers: new Headers(),
          json: async () => ({
            error: "Media belongs to another member or chapter. Please re-upload it on this page.",
            fields: ["memberPhotoUrl", "productServiceVideo"],
          }),
        } as Response;
      }
      if (url === `/api/public/${TOKEN}/members`) return { ok: true, status: 200, json: async () => membersBody } as Response;
      if (url.endsWith("/otp/send")) return { ok: true, status: 200, json: async () => ({ maskedEmail: "x" }) } as Response;
      if (url.endsWith("/otp/verify")) return { ok: true, status: 200, json: async () => ({}) } as Response;
      if (url.endsWith(`/${MEMBER_ID}/profile`)) return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      if (url.endsWith("/profile/draft")) return { ok: true, status: 200, json: async () => ({ data: null, updatedAt: null }) } as Response;
      if (url.endsWith("/profile/status")) return { ok: true, status: 200, json: async () => ({ pendingSubmission: null, lastApprovedAt: null }) } as Response;
      return { ok: true, status: 200, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ProfileForm token={TOKEN} chapterName="K" preSelectedMemberId={MEMBER_ID} />);
    await waitFor(() => screen.getByText(/Send Verification Code/i));
    fireEvent.click(screen.getByRole("button", { name: /Send Verification Code/i }));
    await waitFor(() => screen.getByPlaceholderText("------"));
    fireEvent.change(screen.getByPlaceholderText("------"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify & Submit/i }));
    await waitFor(() => screen.getByPlaceholderText("First name"));

    fireEvent.change(screen.getByPlaceholderText("First name"), { target: { value: "Changed" } });

    await waitFor(() => expect(screen.getByText(/Media belongs to another member or chapter/)).toBeTruthy(), { timeout: 3000 });
    expect(screen.getByText(/Affected: Photo, Video/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Retry saving draft/i })).toBeNull();
  });
});

describe("ProfileForm — submission OTP-expired retry", () => {
  it("re-opens the OtpModal on 401 and retries submit on next verify", async () => {
    let postProfileCalls = 0;
    let firstPostStatus = 401;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (url === `/api/public/${TOKEN}/members`) return { ok: true, status: 200, json: async () => membersBody } as Response;
      if (url.endsWith("/otp/send")) return { ok: true, status: 200, json: async () => ({ maskedEmail: "x" }) } as Response;
      if (url.endsWith("/otp/verify")) return { ok: true, status: 200, json: async () => ({}) } as Response;
      if (url.endsWith(`/${MEMBER_ID}/profile`) && method === "GET") {
        return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      }
      if (url.endsWith(`/${MEMBER_ID}/profile`) && method === "POST") {
        postProfileCalls++;
        if (postProfileCalls === 1) {
          return { ok: false, status: firstPostStatus, json: async () => ({ error: "expired" }) } as Response;
        }
        return { ok: true, status: 200, json: async () => ({ data: { id: "ok" } }) } as Response;
      }
      if (url.endsWith("/profile/draft")) return { ok: true, status: 200, json: async () => ({ data: null, updatedAt: null }) } as Response;
      if (url.endsWith("/profile/status")) return { ok: true, status: 200, json: async () => ({ pendingSubmission: null, lastApprovedAt: null }) } as Response;
      return { ok: true, status: 200, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ProfileForm token={TOKEN} chapterName="K" preSelectedMemberId={MEMBER_ID} />);
    await waitFor(() => screen.getByText(/Send Verification Code/i));
    fireEvent.click(screen.getByRole("button", { name: /Send Verification Code/i }));
    await waitFor(() => screen.getByPlaceholderText("------"));
    fireEvent.change(screen.getByPlaceholderText("------"), { target: { value: "111111" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify & Submit/i }));
    await waitFor(() => screen.getByPlaceholderText("First name"));

    // Fire submit. The first POST returns 401 → modal re-opens.
    fireEvent.click(screen.getByRole("button", { name: /Submit Profile/i }));
    await waitFor(() => expect(postProfileCalls).toBe(1));
    await waitFor(() => screen.getByText(/Send Verification Code/i));

    // Re-verify. (Suppress the 401 next time.)
    firstPostStatus = 200;
    fireEvent.click(screen.getByRole("button", { name: /Send Verification Code/i }));
    await waitFor(() => screen.getByPlaceholderText("------"));
    fireEvent.change(screen.getByPlaceholderText("------"), { target: { value: "222222" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify & Submit/i }));

    // POST should have been called a second time after the re-verify.
    await waitFor(() => expect(postProfileCalls).toBe(2));

    // Success state: "Profile Submitted!" appears.
    await waitFor(() => {
      expect(screen.getByText(/Profile Submitted!/i)).toBeInTheDocument();
    });
  });

  it("starts a guarded fresh draft when a member updates after submitting", async () => {
    let draftReads = 0;
    const draftWrites: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (url === `/api/public/${TOKEN}/members`) return { ok: true, status: 200, json: async () => membersBody } as Response;
      if (url.endsWith(`/${MEMBER_ID}/profile`) && method === "GET") {
        return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      }
      if (url.endsWith(`/${MEMBER_ID}/profile`) && method === "POST") {
        return { ok: true, status: 200, json: async () => ({ data: { id: "submission-1" } }) } as Response;
      }
      if (url.endsWith("/profile/draft") && method === "GET") {
        draftReads += 1;
        return {
          ok: true,
          status: 200,
          json: async () => draftReads === 1
            ? ({ data: null, updatedAt: null, draftId: null, revision: null })
            : ({
                data: null,
                updatedAt: null,
                draftId: null,
                revision: null,
                closedDraft: { id: "sealed-draft", revision: 5, state: "SUBMITTED" },
              }),
        } as Response;
      }
      if (url.endsWith("/profile/draft") && method === "PUT") {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        draftWrites.push(body);
        return { ok: true, status: 200, json: async () => ({ data: { id: "sealed-draft", revision: 6 } }) } as Response;
      }
      if (url.endsWith("/profile/status")) {
        return { ok: true, status: 200, json: async () => ({ pendingSubmission: null, lastApprovedAt: "2026-10-05T06:00:00.000Z" }) } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ProfileForm token={TOKEN} chapterName="Kronos" preSelectedMemberId={MEMBER_ID} requireProfileOtp={false} />);
    await waitFor(() => screen.getByPlaceholderText("First name"));
    fireEvent.click(screen.getByRole("button", { name: /Submit Profile/i }));
    await waitFor(() => expect(screen.getByText(/Profile Submitted!/i)).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /Update profile/i }));
    await waitFor(() => expect(draftReads).toBe(2));
    fireEvent.change(screen.getByPlaceholderText("First name"), { target: { value: "Updated Sasha" } });

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      act(() => { vi.advanceTimersByTime(600); });
    } finally {
      vi.useRealTimers();
    }

    await waitFor(() => expect(draftWrites.some((body) => body.startNewDraft === true)).toBe(true));
    expect(draftWrites.find((body) => body.startNewDraft === true)).toMatchObject({
      draftId: "sealed-draft",
      expectedRevision: 5,
      startNewDraft: true,
    });
  });

  it("reuses one submission key and draft revision after a lost response, consumed OTP, and reverify", async () => {
    const submissionBodies: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (url === `/api/public/${TOKEN}/members`) return { ok: true, status: 200, json: async () => membersBody } as Response;
      if (url.endsWith("/otp/send")) return { ok: true, status: 200, json: async () => ({ maskedEmail: "x" }) } as Response;
      if (url.endsWith("/otp/verify")) return { ok: true, status: 200, json: async () => ({}) } as Response;
      if (url.endsWith(`/${MEMBER_ID}/profile`) && method === "GET") {
        return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      }
      if (url.endsWith(`/${MEMBER_ID}/profile`) && method === "POST") {
        submissionBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        if (submissionBodies.length === 1) {
          // The server accepted A, but its 200 was lost before this browser
          // received it. The client must retain A for every retry.
          throw new TypeError("dropped response");
        }
        if (submissionBodies.length === 2) {
          return { ok: false, status: 401, json: async () => ({ error: "consumed OTP" }) } as Response;
        }
        return { ok: true, status: 200, json: async () => ({ data: { id: "submission-a" } }) } as Response;
      }
      if (url.endsWith("/profile/draft") && method === "GET") {
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: null, updatedAt: null, draftId: "draft-1", revision: 7 }),
        } as Response;
      }
      if (url.endsWith("/profile/status")) return { ok: true, status: 200, json: async () => ({ pendingSubmission: null, lastApprovedAt: null }) } as Response;
      return { ok: true, status: 200, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ProfileForm token={TOKEN} chapterName="K" preSelectedMemberId={MEMBER_ID} />);
    await waitFor(() => screen.getByText(/Send Verification Code/i));
    fireEvent.click(screen.getByRole("button", { name: /Send Verification Code/i }));
    await waitFor(() => screen.getByPlaceholderText("------"));
    fireEvent.change(screen.getByPlaceholderText("------"), { target: { value: "111111" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify & Submit/i }));
    await waitFor(() => screen.getByPlaceholderText("First name"));

    fireEvent.click(screen.getByRole("button", { name: /Submit Profile/i }));
    await waitFor(() => expect(submissionBodies).toHaveLength(1));

    // A browser retry gets the expected consumed-OTP response. Reverification
    // must replay the very same logical submission, not generate request B.
    fireEvent.click(screen.getByRole("button", { name: /Submit Profile/i }));
    await waitFor(() => expect(submissionBodies).toHaveLength(2));
    await waitFor(() => screen.getByText(/Send Verification Code/i));
    fireEvent.click(screen.getByRole("button", { name: /Send Verification Code/i }));
    await waitFor(() => screen.getByPlaceholderText("------"));
    fireEvent.change(screen.getByPlaceholderText("------"), { target: { value: "222222" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify & Submit/i }));
    await waitFor(() => expect(submissionBodies).toHaveLength(3));

    expect(submissionBodies.map((body) => body.requestId)).toEqual([
      submissionBodies[0].requestId,
      submissionBodies[0].requestId,
      submissionBodies[0].requestId,
    ]);
    expect(submissionBodies.map((body) => body.draftId)).toEqual(["draft-1", "draft-1", "draft-1"]);
    expect(submissionBodies.map((body) => body.expectedDraftRevision)).toEqual([7, 7, 7]);
    expect(submissionBodies.map((body) => body.otpCode)).toEqual([undefined, undefined, undefined]);
  });
});

describe("ProfileForm — autosave/submit race", () => {
  it("aborts the in-flight autosave when the user submits", async () => {
    const draftPutAborts: boolean[] = [];
    let postProfileCalled = false;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (url === `/api/public/${TOKEN}/members`)
        return { ok: true, status: 200, json: async () => membersBody } as Response;
      if (url.endsWith("/otp/send"))
        return { ok: true, status: 200, json: async () => ({ maskedEmail: "x" }) } as Response;
      if (url.endsWith("/otp/verify"))
        return { ok: true, status: 200, json: async () => ({}) } as Response;
      if (url.endsWith(`/${MEMBER_ID}/profile`) && method === "GET")
        return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      if (url.endsWith(`/${MEMBER_ID}/profile`) && method === "POST") {
        postProfileCalled = true;
        return { ok: true, status: 200, json: async () => ({ data: { id: "ok" } }) } as Response;
      }
      if (url.endsWith("/profile/draft") && method === "GET")
        return { ok: true, status: 200, json: async () => ({ data: null, updatedAt: null }) } as Response;
      if (url.endsWith("/profile/draft") && method === "PUT") {
        // Hang the autosave PUT and track whether it was aborted.
        return await new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener("abort", () => {
            draftPutAborts.push(true);
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          });
        });
      }
      if (url.endsWith("/profile/status"))
        return { ok: true, status: 200, json: async () => ({ pendingSubmission: null, lastApprovedAt: null }) } as Response;
      return { ok: true, status: 200, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ProfileForm token={TOKEN} chapterName="K" preSelectedMemberId={MEMBER_ID} />);
    await waitFor(() => screen.getByText(/Send Verification Code/i));
    fireEvent.click(screen.getByRole("button", { name: /Send Verification Code/i }));
    await waitFor(() => screen.getByPlaceholderText("------"));
    fireEvent.change(screen.getByPlaceholderText("------"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify & Submit/i }));
    await waitFor(() => screen.getByPlaceholderText("First name"));

    // Trigger a change so the autosave debounce schedules a PUT.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fireEvent.change(screen.getByPlaceholderText("First name"), {
        target: { value: "Changed" },
      });
      // Let the 500ms debounce expire so the PUT is in flight (and hangs).
      act(() => {
        vi.advanceTimersByTime(600);
      });
    } finally {
      vi.useRealTimers();
    }

    // Submit while the autosave PUT is still pending.
    fireEvent.click(screen.getByRole("button", { name: /Submit Profile/i }));

    // The submission should fire AND the autosave should be aborted.
    await waitFor(() => expect(postProfileCalled).toBe(true));
    await waitFor(() => expect(draftPutAborts).toContain(true));
  });
});

describe("ProfileForm — sealed draft reconciliation", () => {
  it("preserves a stale tab when an expired draft read sees an unrelated pending submission", async () => {
    let draftReads = 0;
    let statusReads = 0;
    let draftWrites = 0;
    const baseDraft = {
      form: { displayFirstName: "Draft first", displayLastName: "Goyal", companyName: "Base Company", presentingCategory: "Base Category" },
      hasChildren: false,
    };
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (url === `/api/public/${TOKEN}/members`) return { ok: true, status: 200, json: async () => membersBody } as Response;
      if (url.endsWith("/otp/send") && method === "POST") return { ok: true, status: 200, json: async () => ({ maskedEmail: "sa****@company.co.in" }) } as Response;
      if (url.endsWith("/otp/verify") && method === "POST") return { ok: true, status: 200, json: async () => ({}) } as Response;
      if (url.endsWith(`/${MEMBER_ID}/profile`) && method === "GET") return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      if (url.endsWith("/profile/draft") && method === "GET") {
        draftReads += 1;
        return draftReads === 1
          ? ({ ok: true, status: 200, json: async () => ({ data: baseDraft, updatedAt: "2026-10-05T06:00:00.000Z", draftId: "draft-open", revision: 5 }) } as Response)
          : ({ ok: false, status: 401, json: async () => ({ error: "verification required" }) } as Response);
      }
      if (url.endsWith("/profile/status")) {
        statusReads += 1;
        return {
          ok: true,
          status: 200,
          json: async () => statusReads === 1
            ? ({ pendingSubmission: null, lastApprovedAt: null })
            : ({ pendingSubmission: { id: "older-pending", submittedAt: "2026-10-05T05:00:00.000Z", fieldCount: 4 }, lastApprovedAt: null }),
        } as Response;
      }
      if (url.endsWith("/profile/draft") && method === "PUT") {
        draftWrites += 1;
        return { ok: false, status: 409, json: async () => ({ recoverable: true, currentRevision: 6 }) } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ProfileForm token={TOKEN} chapterName="Kronos" preSelectedMemberId={MEMBER_ID} requireProfileOtp={false} />);
    await waitFor(() => screen.getByRole("button", { name: "Restore" }));
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    fireEvent.change(screen.getByPlaceholderText("First name"), { target: { value: "Local unsaved edit" } });

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      act(() => { vi.advanceTimersByTime(600); });
    } finally {
      vi.useRealTimers();
    }

    await waitFor(() => expect(screen.getByText(/Email Verification/i)).toBeInTheDocument());
    expect(screen.getByPlaceholderText("First name")).toHaveValue("Local unsaved edit");
    expect(screen.queryByText(/Profile Submitted!/i)).toBeNull();
    expect(screen.getByRole("button", { name: /Reload latest draft/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Send Verification Code/i }));
    await waitFor(() => screen.getByPlaceholderText("------"));
    fireEvent.change(screen.getByPlaceholderText("------"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify & Submit/i }));

    await waitFor(() => expect(screen.getByPlaceholderText("First name")).toHaveValue("Local unsaved edit"));
    expect(screen.queryByText(/Profile Submitted!/i)).toBeNull();
    expect(screen.getByRole("button", { name: /Reload latest draft/i })).toBeInTheDocument();
    expect(draftWrites).toBe(1);
  });

  it("moves a stale consolidated tab to the server-supplied canonical profile URL", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (url === `/api/public/${TOKEN}/members`) return { ok: true, status: 200, json: async () => membersBody } as Response;
      if (url.endsWith(`/${MEMBER_ID}/profile`) && method === "GET") return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      if (url.endsWith("/profile/draft") && method === "GET") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: { form: { displayFirstName: "Current draft" }, hasChildren: false },
            updatedAt: "2026-10-05T06:00:00.000Z", draftId: "draft-open", revision: 5,
          }),
        } as Response;
      }
      if (url.endsWith("/profile/status")) return { ok: true, status: 200, json: async () => ({ pendingSubmission: null, lastApprovedAt: null }) } as Response;
      if (url.endsWith("/profile/draft") && method === "PUT") {
        return {
          ok: false,
          status: 409,
          json: async () => ({ canonicalUrl: `/profile/${TOKEN}/canonical-member` }),
        } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ProfileForm token={TOKEN} chapterName="Kronos" preSelectedMemberId={MEMBER_ID} requireProfileOtp={false} />);
    await waitFor(() => screen.getByRole("button", { name: "Restore" }));
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    fireEvent.change(screen.getByPlaceholderText("First name"), { target: { value: "Stale local edit" } });

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      act(() => { vi.advanceTimersByTime(600); });
    } finally {
      vi.useRealTimers();
    }

    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith(`/profile/${TOKEN}/canonical-member`));
    expect(screen.queryByRole("button", { name: /Retry saving draft/i })).toBeNull();
  });

  it("preserves local text and media when another session sealed the draft", async () => {
    let draftReads = 0;
    let statusReads = 0;
    const baseDraft = {
      form: {
        displayFirstName: "Draft first",
        displayLastName: "Goyal",
        companyName: "Base Company",
        presentingCategory: "Base Category",
        productPhotos: ["/uploads/base-product.jpg"],
      },
      hasChildren: false,
    };
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (url === `/api/public/${TOKEN}/members`) {
        return { ok: true, status: 200, json: async () => membersBody } as Response;
      }
      if (url.endsWith(`/${MEMBER_ID}/profile`) && method === "GET") {
        return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      }
      if (url.endsWith("/profile/draft") && method === "GET") {
        draftReads += 1;
        return draftReads === 1
          ? ({ ok: true, status: 200, json: async () => ({ data: baseDraft, updatedAt: "2026-10-05T06:00:00.000Z", draftId: "draft-open", revision: 7 }) } as Response)
          : ({
              ok: true,
              status: 200,
              json: async () => ({
                data: null,
                updatedAt: null,
                draftId: null,
                revision: null,
                closedDraft: { id: "draft-open", revision: 8, state: "SUBMITTED" },
                consolidatedDraft: null,
              }),
            } as Response);
      }
      if (url.endsWith("/profile/status")) {
        statusReads += 1;
        return statusReads === 1
          ? ({ ok: true, status: 200, json: async () => ({ pendingSubmission: null, lastApprovedAt: null }) } as Response)
          : ({
              ok: true,
              status: 200,
              json: async () => ({
                pendingSubmission: { id: "submission-current", submittedAt: "2026-10-05T06:00:00.000Z", fieldCount: 4 },
                lastApprovedAt: null,
              }),
            } as Response);
      }
      if (url.endsWith("/profile/draft") && method === "PUT") {
        return { ok: false, status: 409, json: async () => ({ recoverable: true, currentRevision: 8 }) } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ProfileForm
        token={TOKEN}
        chapterName="Kronos"
        preSelectedMemberId={MEMBER_ID}
        requireProfileOtp={false}
      />,
    );
    await waitFor(() => screen.getByRole("button", { name: "Restore" }));
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    await waitFor(() => expect(screen.getByPlaceholderText("First name")).toHaveValue("Draft first"));
    fireEvent.click(screen.getByRole("button", { name: /Set local product media/i }));

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fireEvent.change(screen.getByPlaceholderText("First name"), { target: { value: "Stale browser tab" } });
      act(() => {
        vi.advanceTimersByTime(600);
      });
    } finally {
      vi.useRealTimers();
    }

    await waitFor(() => expect(screen.getByRole("button", { name: /Reload latest draft/i })).toBeInTheDocument());
    expect(draftReads).toBeGreaterThanOrEqual(2);
    expect(statusReads).toBeGreaterThanOrEqual(2);
    expect(screen.getByPlaceholderText("First name")).toHaveValue("Stale browser tab");
    expect(screen.getByTestId("product-media-values")).toHaveTextContent("/uploads/local-product.jpg");
    expect(screen.getByRole("button", { name: /Submit Profile/i })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Retry saving draft/i })).toBeNull();
    expect(screen.queryByText(/Profile Submitted!/i)).toBeNull();
  });

  it("does not mark a failed submission as this browser's success from an existing pending record", async () => {
    let draftReads = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (url === `/api/public/${TOKEN}/members`) return { ok: true, status: 200, json: async () => membersBody } as Response;
      if (url.endsWith(`/${MEMBER_ID}/profile`) && method === "GET") return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      if (url.endsWith(`/${MEMBER_ID}/profile`) && method === "POST") {
        return { ok: false, status: 409, json: async () => ({ error: "Draft conflict", recoverable: true }) } as Response;
      }
      if (url.endsWith("/profile/draft") && method === "GET") {
        draftReads += 1;
        return draftReads === 1
          ? ({ ok: true, status: 200, json: async () => ({ data: null, updatedAt: null, draftId: "draft-open", revision: 5 }) } as Response)
          : ({
              ok: true,
              status: 200,
              json: async () => ({
                data: null,
                updatedAt: null,
                draftId: null,
                revision: null,
                closedDraft: { id: "draft-open", revision: 6, state: "SUBMITTED" },
              }),
            } as Response);
      }
      if (url.endsWith("/profile/status")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            pendingSubmission: { id: "other-pending", submittedAt: "2026-10-05T06:00:00.000Z", fieldCount: 4 },
            lastApprovedAt: null,
          }),
        } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ProfileForm token={TOKEN} chapterName="Kronos" preSelectedMemberId={MEMBER_ID} requireProfileOtp={false} />);
    await waitFor(() => screen.getByPlaceholderText("First name"));
    fireEvent.change(screen.getByPlaceholderText("First name"), { target: { value: "Local submit text" } });
    fireEvent.click(screen.getByRole("button", { name: /Submit Profile/i }));

    await waitFor(() => expect(screen.getByRole("button", { name: /Reload latest draft/i })).toBeInTheDocument());
    expect(screen.getByPlaceholderText("First name")).toHaveValue("Local submit text");
    expect(screen.queryByText(/Profile Submitted!/i)).toBeNull();
    expect(screen.getByRole("button", { name: /Submit Profile/i })).toBeDisabled();
  });

  it("blocks a stale tab from retrying over the newer editable draft", async () => {
    let draftReads = 0;
    const baseDraft = {
      form: {
        displayFirstName: "Draft first",
        displayLastName: "Goyal",
        companyName: "Base Company",
        presentingCategory: "Base Category",
      },
      hasChildren: false,
    };
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (url === `/api/public/${TOKEN}/members`) {
        return { ok: true, status: 200, json: async () => membersBody } as Response;
      }
      if (url.endsWith(`/${MEMBER_ID}/profile`) && method === "GET") {
        return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      }
      if (url.endsWith("/profile/draft") && method === "GET") {
        draftReads += 1;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: draftReads === 1
              ? baseDraft
              : { ...baseDraft, form: { ...baseDraft.form, displayFirstName: "Newer session first" } },
            updatedAt: "2026-10-05T06:00:00.000Z",
            draftId: "draft-open",
            revision: draftReads === 1 ? 5 : 6,
          }),
        } as Response;
      }
      if (url.endsWith("/profile/status")) {
        return { ok: true, status: 200, json: async () => ({ pendingSubmission: null, lastApprovedAt: null }) } as Response;
      }
      if (url.endsWith("/profile/draft") && method === "PUT") {
        return { ok: false, status: 409, json: async () => ({ recoverable: true, currentRevision: 6 }) } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ProfileForm
        token={TOKEN}
        chapterName="Kronos"
        preSelectedMemberId={MEMBER_ID}
        requireProfileOtp={false}
      />,
    );
    await waitFor(() => screen.getByRole("button", { name: "Restore" }));
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    await waitFor(() => expect(screen.getByPlaceholderText("First name")).toHaveValue("Draft first"));

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fireEvent.change(screen.getByPlaceholderText("First name"), { target: { value: "Old tab edit" } });
      act(() => {
        vi.advanceTimersByTime(600);
      });
    } finally {
      vi.useRealTimers();
    }

    await waitFor(() => expect(screen.getByRole("button", { name: /Keep my values for all conflicts/i })).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /Use latest values for all conflicts/i })).toBeInTheDocument();
    expect(screen.getByText(/same profile fields changed/i)).toBeInTheDocument();
    expect(screen.getByText(/Conflicting fields: Display First Name/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Submit Profile/i })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Retry saving draft/i })).toBeNull();
    expect(screen.queryByText(/Profile Submitted!/i)).toBeNull();
  });

  it("keeps a newer server field when it combines a disjoint local field", async () => {
    let draftReads = 0;
    const writes: Array<Record<string, any>> = [];
    const baseDraft = {
      form: {
        displayFirstName: "Draft first",
        displayLastName: "Goyal",
        companyName: "Base Company",
        presentingCategory: "Base Category",
      },
      hasChildren: false,
    };
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (url === `/api/public/${TOKEN}/members`) return { ok: true, status: 200, json: async () => membersBody } as Response;
      if (url.endsWith(`/${MEMBER_ID}/profile`) && method === "GET") return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      if (url.endsWith("/profile/draft") && method === "GET") {
        draftReads += 1;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: draftReads === 1
              ? baseDraft
              : { ...baseDraft, form: { ...baseDraft.form, companyName: "Server Company" } },
            updatedAt: "2026-10-05T06:00:00.000Z",
            draftId: "draft-open",
            revision: draftReads === 1 ? 5 : 6,
          }),
        } as Response;
      }
      if (url.endsWith("/profile/status")) return { ok: true, status: 200, json: async () => ({ pendingSubmission: null, lastApprovedAt: null }) } as Response;
      if (url.endsWith("/profile/draft") && method === "PUT") {
        const body = JSON.parse(String(init?.body)) as Record<string, any>;
        writes.push(body);
        return writes.length === 1
          ? ({ ok: false, status: 409, json: async () => ({ recoverable: true, currentRevision: 6 }) } as Response)
          : ({ ok: true, status: 200, json: async () => ({ data: { id: "draft-open", revision: 7 } }) } as Response);
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ProfileForm token={TOKEN} chapterName="Kronos" preSelectedMemberId={MEMBER_ID} requireProfileOtp={false} />);
    await waitFor(() => screen.getByRole("button", { name: "Restore" }));
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    await waitFor(() => expect(screen.getByPlaceholderText("First name")).toHaveValue("Draft first"));

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fireEvent.change(screen.getByPlaceholderText("First name"), { target: { value: "Local first" } });
      act(() => { vi.advanceTimersByTime(600); });
    } finally {
      vi.useRealTimers();
    }

    await waitFor(() => expect(screen.getByRole("button", { name: /Save combined draft/i })).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /Submit Profile/i })).toBeDisabled();
    expect(writes).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: /Save combined draft/i }));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      act(() => { vi.advanceTimersByTime(600); });
    } finally {
      vi.useRealTimers();
    }

    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes[1]).toMatchObject({
      draftId: "draft-open",
      expectedRevision: 6,
      draftData: { form: expect.objectContaining({ displayFirstName: "Local first", companyName: "Server Company" }) },
    });
  });
});

describe("ProfileForm — chapter OTP policy and retry retention", () => {
  function setupPolicyFetch() {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (url === `/api/public/${TOKEN}/members`) {
        return { ok: true, status: 200, json: async () => membersBody } as Response;
      }
      if (url.endsWith(`/${MEMBER_ID}/profile`) && method === "GET") {
        return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      }
      if (url.endsWith("/profile/draft") && method === "GET") {
        return { ok: true, status: 200, json: async () => ({ data: null, updatedAt: null }) } as Response;
      }
      if (url.endsWith("/profile/status")) {
        return { ok: true, status: 200, json: async () => ({ pendingSubmission: null, lastApprovedAt: null }) } as Response;
      }
      if (url.endsWith("/otp/send") || url.endsWith("/otp/verify")) {
        throw new Error(`OTP endpoint hit while profile OTP is OFF: ${url}`);
      }
      return { ok: true, status: 200, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("uses the persisted OFF policy without an OTP modal", async () => {
    setupPolicyFetch();

    render(
      <ProfileForm
        token={TOKEN}
        chapterName="Kronos"
        preSelectedMemberId={MEMBER_ID}
        requireProfileOtp={false}
      />,
    );

    await waitFor(() => expect(screen.getByText(/Personal Details/i)).toBeInTheDocument());
    expect(screen.queryByText(/Email Verification/i)).toBeNull();
    expect(screen.queryByText(/Send Verification Code/i)).toBeNull();
  });

  it("does not use NEXT_PUBLIC_BYPASS_PROFILE_OTP to unlock an ON chapter", async () => {
    vi.stubEnv("NEXT_PUBLIC_BYPASS_PROFILE_OTP", "true");
    setupPolicyFetch();

    render(
      <ProfileForm
        token={TOKEN}
        chapterName="Kronos"
        preSelectedMemberId={MEMBER_ID}
      />,
    );

    await waitFor(() => expect(screen.getByText(/Email Verification/i)).toBeInTheDocument());
    expect(screen.queryByText(/Personal Details/i)).toBeNull();
  });

  it("retains the submission request ID and dirty values after a 503 Retry-After", async () => {
    const submissions: Array<Record<string, unknown>> = [];
    let postCalls = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (url === `/api/public/${TOKEN}/members`) return { ok: true, status: 200, json: async () => membersBody } as Response;
      if (url.endsWith("/otp/send")) return { ok: true, status: 200, json: async () => ({ maskedEmail: "x" }) } as Response;
      if (url.endsWith("/otp/verify")) return { ok: true, status: 200, json: async () => ({}) } as Response;
      if (url.endsWith(`/${MEMBER_ID}/profile`) && method === "GET") return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      if (url.endsWith(`/${MEMBER_ID}/profile`) && method === "POST") {
        submissions.push(JSON.parse(String(init?.body)));
        postCalls += 1;
        return postCalls === 1
          ? ({ ok: false, status: 503, headers: new Headers({ "Retry-After": "5" }), json: async () => ({ error: "Writer draining" }) } as Response)
          : ({ ok: true, status: 200, json: async () => ({ data: { id: "receipt" } }) } as Response);
      }
      if (url.endsWith("/profile/draft") && method === "GET") return { ok: true, status: 200, json: async () => ({ data: null, updatedAt: null, draftId: "draft-1", revision: 7 }) } as Response;
      if (url.endsWith("/profile/status")) return { ok: true, status: 200, json: async () => ({ pendingSubmission: null, lastApprovedAt: null }) } as Response;
      return { ok: true, status: 200, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ProfileForm token={TOKEN} chapterName="Kronos" preSelectedMemberId={MEMBER_ID} />);
    await waitFor(() => screen.getByText(/Send Verification Code/i));
    fireEvent.click(screen.getByRole("button", { name: /Send Verification Code/i }));
    await waitFor(() => screen.getByPlaceholderText("------"));
    fireEvent.change(screen.getByPlaceholderText("------"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify & Submit/i }));
    await waitFor(() => screen.getByPlaceholderText("First name"));
    fireEvent.change(screen.getByPlaceholderText("First name"), { target: { value: "Retained" } });

    fireEvent.click(screen.getByRole("button", { name: /Submit Profile/i }));
    await waitFor(() => expect(submissions).toHaveLength(1));
    expect(screen.getByPlaceholderText("First name")).toHaveValue("Retained");
    expect(screen.getByText("Writer draining")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Submit Profile/i }));
    await waitFor(() => expect(submissions).toHaveLength(2));
    expect(submissions[1].requestId).toBe(submissions[0].requestId);
    expect(submissions[1].draftId).toBe("draft-1");
    expect(submissions[1].expectedDraftRevision).toBe(7);
    expect(submissions[1].displayFirstName).toBe("Retained");
  });

  it("preserves a dirty draft and revision when an OFF chapter turns OTP ON", async () => {
    const draftBodies: Array<Record<string, unknown>> = [];
    let draftPutCalls = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (url === `/api/public/${TOKEN}/members`) return { ok: true, status: 200, json: async () => membersBody } as Response;
      if (url.endsWith("/otp/send")) return { ok: true, status: 200, json: async () => ({ maskedEmail: "x" }) } as Response;
      if (url.endsWith("/otp/verify")) return { ok: true, status: 200, json: async () => ({}) } as Response;
      if (url.endsWith(`/${MEMBER_ID}/profile`) && method === "GET") return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      if (url.endsWith("/profile/draft") && method === "GET") return { ok: true, status: 200, json: async () => ({ data: null, updatedAt: null, draftId: "draft-1", revision: 7 }) } as Response;
      if (url.endsWith("/profile/draft") && method === "PUT") {
        draftBodies.push(JSON.parse(String(init?.body)));
        draftPutCalls += 1;
        return draftPutCalls === 1
          ? ({ ok: false, status: 401, json: async () => ({ error: "Profile verification is required" }) } as Response)
          : ({ ok: true, status: 200, json: async () => ({ data: { id: "draft-1", revision: 8 } }) } as Response);
      }
      if (url.endsWith("/profile/status")) return { ok: true, status: 200, json: async () => ({ pendingSubmission: null, lastApprovedAt: null }) } as Response;
      return { ok: true, status: 200, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ProfileForm token={TOKEN} chapterName="Kronos" preSelectedMemberId={MEMBER_ID} requireProfileOtp={false} />);
    await waitFor(() => screen.getByPlaceholderText("First name"));
    fireEvent.change(screen.getByPlaceholderText("First name"), { target: { value: "Still dirty" } });

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      act(() => vi.advanceTimersByTime(600));
    } finally {
      vi.useRealTimers();
    }
    await waitFor(() => expect(draftBodies).toHaveLength(1));
    await waitFor(() => expect(screen.getByText(/Email Verification/i)).toBeInTheDocument());
    expect(screen.getByPlaceholderText("First name")).toHaveValue("Still dirty");

    fireEvent.click(screen.getByRole("button", { name: /Send Verification Code/i }));
    await waitFor(() => screen.getByPlaceholderText("------"));
    fireEvent.change(screen.getByPlaceholderText("------"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify & Submit/i }));
    await waitFor(() => expect(draftBodies).toHaveLength(2));
    expect(draftBodies[1].requestId).toBe(draftBodies[0].requestId);
    expect(draftBodies[1].draftId).toBe("draft-1");
    expect(draftBodies[1].expectedRevision).toBe(7);
    expect(draftBodies[1].draftData).toEqual(expect.objectContaining({ form: expect.objectContaining({ displayFirstName: "Still dirty" }) }));
  });
});

describe("ProfileForm initial hydration readiness", () => {
  it("does not expose editable OFF-policy fields in server HTML before the initial fetch", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const html = renderToString(<ProfileForm token={TOKEN} chapterName="Owned fixture" preSelectedMemberId={MEMBER_ID} requireProfileOtp={false} />);
    expect(html).not.toContain('placeholder="First name"');
    expect(html).not.toContain('placeholder="Tell us about your business..."');
    expect(html).not.toContain('Submit Profile');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("protects early typing until the deferred initial bundle completes, then retains a ready dirty field after a 503", async () => {
    let releaseProfile!: (response: Response) => void;
    let releaseStatus!: (response: Response) => void;
    const profile = new Promise<Response>(resolve => { releaseProfile = resolve; });
    const status = new Promise<Response>(resolve => { releaseStatus = resolve; });
    const writes: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "PUT") {
        writes.push(url);
        return new Response(JSON.stringify({ error: "Owned fixture write floor" }), { status: 503, headers: { "Content-Type": "application/json", "Retry-After": "30" } });
      }
      if (url.endsWith(`/members/${MEMBER_ID}/profile`)) return profile;
      if (url.endsWith("/profile/status")) return status;
      if (url.endsWith("/profile/draft")) return new Response(JSON.stringify({ data: null, updatedAt: null }));
      return new Response(JSON.stringify(membersBody));
    }));
    render(<ProfileForm token={TOKEN} chapterName="Owned fixture" preSelectedMemberId={MEMBER_ID} requireProfileOtp={false} />);
    expect(screen.queryByPlaceholderText("First name")).toBeNull();
    expect(screen.queryByPlaceholderText("Tell us about your business...")).toBeNull();
    await act(async () => { releaseProfile(new Response(JSON.stringify(baseProfileBody))); });
    // The profile has arrived, but the same initial bundle is still pending.
    expect(screen.queryByPlaceholderText("First name")).toBeNull();
    expect(writes).toHaveLength(0);
    await act(async () => { releaseStatus(new Response(JSON.stringify({ pendingSubmission: null, lastApprovedAt: null }))); });
    await waitFor(() => expect(screen.getByPlaceholderText("First name")).toHaveValue(baseProfileBody.data.displayFirstName));
    const field = screen.getByPlaceholderText("Tell us about your business...");
    fireEvent.change(field, { target: { value: "owned-local-dirty-after-ready" } });
    await waitFor(() => expect(screen.getByRole("button", { name: /Retry saving draft/i })).toBeInTheDocument(), { timeout: 2500 });
    expect(writes).toEqual([`/api/public/${TOKEN}/members/${MEMBER_ID}/profile/draft`]);
    expect(field).toHaveValue("owned-local-dirty-after-ready");
    expect(field).not.toBeDisabled();
    expect(screen.queryByText(/Profile Submitted!/i)).toBeNull();
  });
});

describe("ProfileForm consolidated draft choice", () => {
  function setupChoice() {
    const writes: Array<{ method: string; url: string; body: any }> = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (method !== "GET") {
        writes.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : null });
        return { ok: true, status: 200, json: async () => ({ draftId: "canonical-head", revision: 9 }) } as Response;
      }
      if (url === `/api/public/${TOKEN}/members`) return { ok: true, status: 200, json: async () => membersBody } as Response;
      if (url.endsWith("/profile/draft")) return { ok: true, status: 200, json: async () => ({
        data: { form: { displayFirstName: "CurrentDraft" }, hasChildren: false },
        updatedAt: "2026-10-03T12:00:00.123Z", draftId: "canonical-head", revision: 8,
        consolidatedDraft: { draftData: { form: { displayFirstName: "PreviousDraft" }, hasChildren: false }, revision: 4, sourceLabel: "Previous chapter draft" },
      }) } as Response;
      if (url.endsWith("/profile/status")) return { ok: true, status: 200, json: async () => ({ pendingSubmission: null, lastApprovedAt: null }) } as Response;
      if (url.endsWith("/profile")) return { ok: true, status: 200, json: async () => baseProfileBody } as Response;
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<ProfileForm token={TOKEN} chapterName="Kronos" preSelectedMemberId={MEMBER_ID} requireProfileOtp={false} />);
    return writes;
  }

  it("requires an explicit choice and never autosaves over either retained draft", async () => {
    const writes = setupChoice();
    await waitFor(() => expect(screen.getByRole("button", { name: "Restore previous chapter draft" })).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Restore Kronos draft" })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("First name")).toHaveValue("Sasha");
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 700)); });
    expect(writes).toEqual([]);
  });

  it("restores the previous draft through the current canonical revision without a source write", async () => {
    const writes = setupChoice();
    await waitFor(() => screen.getByRole("button", { name: "Restore previous chapter draft" }));
    fireEvent.click(screen.getByRole("button", { name: "Restore previous chapter draft" }));
    expect(screen.getByPlaceholderText("First name")).toHaveValue("PreviousDraft");
    await waitFor(() => expect(writes.some(write => write.method === "PUT")).toBe(true));
    const save = writes.find(write => write.method === "PUT")!;
    expect(save.url).toBe(`/api/public/${TOKEN}/members/${MEMBER_ID}/profile/draft`);
    expect(save.body).toMatchObject({ draftId: "canonical-head", expectedRevision: 8, draftData: { form: { displayFirstName: "PreviousDraft" } } });
    expect(save.body).not.toHaveProperty("sourceMemberId");
    expect(writes.some(write => write.method === "DELETE" || write.method === "POST")).toBe(false);
  });

  it("restores the Kronos draft without choosing the previous chapter's fields", async () => {
    const writes = setupChoice();
    await waitFor(() => screen.getByRole("button", { name: "Restore Kronos draft" }));
    fireEvent.click(screen.getByRole("button", { name: "Restore Kronos draft" }));
    expect(screen.getByPlaceholderText("First name")).toHaveValue("CurrentDraft");
    expect(screen.queryByRole("button", { name: "Restore previous chapter draft" })).toBeNull();
    await waitFor(() => expect(writes.some(write => write.method === "PUT")).toBe(true));
    expect(writes.find(write => write.method === "PUT")!.body).toMatchObject({ draftId: "canonical-head", expectedRevision: 8, draftData: { form: { displayFirstName: "CurrentDraft" } } });
  });
});
