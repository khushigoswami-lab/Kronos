import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextRequest } from "next/server";
import type { Chapter } from "@/hooks/useChapters";

// Only external services and provider plumbing are replaced. Authorization,
// schema validation, encryption, route handlers and ChapterInfoTab stay real.
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: {
  user: { findUnique: vi.fn() },
  chapter: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  userChapterAccess: { findUnique: vi.fn() },
} }));
vi.mock("@/lib/scoring/calculator", () => ({ recalculateAllScores: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/email", () => ({ sendChapterSettingsChangeEmail: vi.fn().mockResolvedValue(undefined) }));
vi.mock("next-auth/react", () => ({ useSession: vi.fn() }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: vi.fn() }));
vi.mock("@/components/settings/ProfileOtpCard", () => ({ ProfileOtpCard: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { encryptPin, decryptPin } from "@/lib/public-pin";
import { useSession } from "next-auth/react";
import { useChapterContext } from "@/contexts/ChapterContext";
import { ChapterInfoTab } from "@/components/settings/ChapterInfoTab";
import { GET, PUT } from "../route";

const chapterId = "11111111-1111-4111-8111-111111111111";
const params = { params: Promise.resolve({ chapterId }) };
const url = `http://localhost/api/chapters/${chapterId}`;
type StoredChapter = Omit<Chapter, "createdAt" | "updatedAt"> & { createdAt: Date; updatedAt: Date };
let stored: StoredChapter;
let liveUser: { id: string; role: string; status: string; activationPending: boolean; chapterId: string; memberId: null; allowedPages: string[]; updatedAt: Date };
const writes: StoredChapter[] = [];
const statuses: number[] = [];
const payloads: Record<string, unknown>[] = [];

function request(body: unknown) {
  return new NextRequest(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

beforeEach(() => {
  vi.clearAllMocks();
  // Synthetic test values only; never read project secrets or env files.
  vi.stubEnv("APP_SECRET", "synthetic-pin-response-only-0123456789abcdef");
  vi.stubEnv("AUTH_SECRET", "");
  vi.stubEnv("NEXTAUTH_SECRET", "");
  writes.length = statuses.length = payloads.length = 0;
  stored = {
    id: chapterId, slug: "synthetic", name: "Synthetic Chapter", status: "ACTIVE",
    membershipFee: 0, currency: "INR", timezone: "Asia/Kolkata", meetingDay: "WEDNESDAY",
    tagline: null, settings: { publicPin: null, maxPerSlide: 6, retained: { flag: true } },
    createdAt: new Date(0), updatedAt: new Date(0),
    _count: { users: 1, members: 2 }, users: [],
  };
  liveUser = { id: "synthetic-admin", role: "CHAPTER_ADMIN", status: "ACTIVE", activationPending: false, chapterId, memberId: null, allowedPages: [], updatedAt: new Date(0) };
  vi.mocked(auth).mockImplementation(() => Promise.resolve({ user: { ...liveUser, email: "synthetic@example.invalid" } }) as never);
  vi.mocked(prisma.user.findUnique).mockImplementation(() => Promise.resolve(liveUser) as never);
  vi.mocked(prisma.chapter.findUnique).mockImplementation(() => Promise.resolve(stored) as never);
  vi.mocked(prisma.chapter.findFirst).mockImplementation(() => Promise.resolve(stored) as never);
  vi.mocked(prisma.userChapterAccess.findUnique).mockResolvedValue(null);
  vi.mocked(prisma.chapter.update).mockImplementation((args) => {
    stored = { ...stored, ...args.data } as StoredChapter;
    writes.push(structuredClone(stored));
    // Return the storage object itself to catch in-place display mutations.
    return Promise.resolve(stored) as never;
  });
  vi.mocked(useSession).mockImplementation(() => ({ data: { user: liveUser } }) as never);
  vi.stubGlobal("fetch", vi.fn(async (_input: unknown, init?: RequestInit) => {
    if (init?.method !== "PUT") throw new Error("Unexpected request; network is prohibited");
    const body = JSON.parse(String(init.body));
    payloads.push(body);
    const response = await PUT(request(body), params);
    statuses.push(response.status);
    return response;
  }));
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function Client({ initial }: { initial: Chapter }) {
  const [selectedChapter, setSelectedChapter] = useState(initial);
  vi.mocked(useChapterContext).mockReturnValue({ selectedChapter, setSelectedChapter, isLoading: false, isSuperAdmin: liveUser.role === "SUPER_ADMIN" } as never);
  return <ChapterInfoTab />;
}

describe("chapter PIN response and consecutive-save contract", () => {
  it.each(["CHAPTER_ADMIN", "SUPER_ADMIN"])("%s saves a PIN then an unrelated setting without reload through the real client", async (role) => {
    liveUser.role = role;
    const initial = (await (await GET(new NextRequest(url), params)).json()).data;
    render(<Client initial={initial} />);
    fireEvent.change(screen.getByLabelText("Public Page PIN"), { target: { value: "1234" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Chapter Details" }));
    await waitFor(() => expect(statuses).toHaveLength(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save Chapter Details" })).not.toBeDisabled());
    fireEvent.change(screen.getByLabelText("Chapter Tagline (Shown on Welcome Slide)"), { target: { value: "Second save" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Chapter Details" }));
    await waitFor(() => expect(statuses).toHaveLength(2));
    expect(statuses).toEqual([200, 200]);
    expect(payloads.map(p => p.publicPin)).toEqual(["1234", "1234"]);
    expect(screen.getByLabelText("Public Page PIN")).toHaveValue("1234");
    expect(stored.tagline).toBe("Second save");
    expect(writes).toHaveLength(2);
    for (const row of [...writes, stored]) {
      expect(row.settings.publicPin).toMatch(/^enc:gcm:/);
      expect(decryptPin(row.settings.publicPin as string)).toBe("1234");
      expect(row.settings).toMatchObject({ maxPerSlide: 6, retained: { flag: true } });
    }
  });

  it("returns a decrypted PUT display copy without mutating the row or settings", async () => {
    const response = await PUT(request({ publicPin: "1234" }), params);
    expect(response.status).toBe(200);
    const display = (await response.json()).data;
    expect(display.settings.publicPin).toBe("1234");
    expect(stored.settings.publicPin).toMatch(/^enc:gcm:/);
    expect(stored).toEqual(writes[0]);
  });

  it.each(["CHAPTER_ADMIN", "SUPER_ADMIN", "LT_MEMBER"])("GET applies the %s display policy and leaves storage encrypted", async (role) => {
    liveUser.role = role;
    stored.settings.publicPin = encryptPin("1234");
    const before = structuredClone(stored);
    const response = await GET(new NextRequest(url), params);
    expect(response.status).toBe(200);
    const { data } = await response.json();
    if (role === "LT_MEMBER") {
      // K6.2 intentionally moved LT PIN sharing to public-scoreboard-share;
      // the general chapter response now exposes metadata without settings.
      expect(data).toMatchObject({ id: chapterId, name: stored.name, slug: stored.slug });
      expect(data).not.toHaveProperty("settings");
      expect(data).not.toHaveProperty("users");
    } else {
      expect(data.settings.publicPin).toBe("1234");
    }
    expect(stored).toEqual(before);
    expect(writes).toHaveLength(0);
  });

  it.each([
    ["anonymous", 401], ["foreign admin", 403], ["inactive admin", 403],
    ["activation pending", 403], ["stale super-admin", 403], ["MEMBER", 403],
  ])("denies GET and PUT disclosure to %s", async (actor, status) => {
    const cipher = encryptPin("1234");
    stored.settings.publicPin = cipher;
    if (actor === "anonymous") vi.mocked(auth).mockResolvedValue(null as never);
    if (actor === "foreign admin") liveUser.chapterId = "other-chapter";
    if (actor === "inactive admin") liveUser.status = "INACTIVE";
    if (actor === "activation pending") liveUser.activationPending = true;
    if (actor === "MEMBER") liveUser.role = "MEMBER";
    if (actor === "stale super-admin") {
      liveUser.role = "MEMBER";
      vi.mocked(auth).mockResolvedValue({ user: { id: liveUser.id, role: "SUPER_ADMIN" } } as never);
    }
    for (const response of [await GET(new NextRequest(url), params), await PUT(request({ tagline: "Denied" }), params)]) {
      expect(response.status).toBe(status);
      const text = await response.text();
      expect(text).not.toContain("1234"); expect(text).not.toContain(cipher); expect(text).not.toContain('"data"');
    }
    expect(writes).toHaveLength(0);
    expect(stored.settings.publicPin).toBe(cipher);
  });

  it("does not turn an LT read grant into PUT authority", async () => {
    liveUser.role = "LT_MEMBER";
    stored.settings.publicPin = encryptPin("1234");
    const response = await PUT(request({ publicPin: "5678" }), params);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Forbidden" });
    expect(writes).toHaveLength(0);
  });

  it("retains a live supporting admin grant and the chapter-admin body allowlist", async () => {
    liveUser.chapterId = "other-chapter";
    vi.mocked(prisma.userChapterAccess.findUnique).mockResolvedValue({ updatedAt: new Date(0) } as never);
    const response = await PUT(request({ publicPin: "1234" }), params);
    expect(response.status).toBe(200);
    expect((await response.json()).data.settings.publicPin).toBe("1234");
    expect((await PUT(request({ settings: { publicPin: "5678" } }), params)).status).toBe(403);
    expect(writes).toHaveLength(1);
  });

  it("decrypts the persisted nested super-admin PIN and preserves unrelated settings", async () => {
    liveUser.role = "SUPER_ADMIN";
    const response = await PUT(request({ settings: { publicPin: "5678", custom: true } }), params);
    expect(response.status).toBe(200);
    expect((await response.json()).data.settings).toMatchObject({ publicPin: "5678", custom: true, maxPerSlide: 6 });
    expect(stored.settings.publicPin).toMatch(/^enc:gcm:/);
    expect(decryptPin(stored.settings.publicPin as string)).toBe("5678");
  });

  it.each([undefined, null, ""])("handles an unset PIN (%s) without manufacturing a PIN", async (value) => {
    stored.settings = { maxPerSlide: 6, ...(value !== undefined ? { publicPin: value } : {}) };
    for (const response of [await GET(new NextRequest(url), params), await PUT(request({ tagline: "No PIN" }), params)]) {
      expect(response.status).toBe(200);
      expect((await response.json()).data.settings).toEqual(stored.settings);
    }
  });

  it("clears a PIN without restoring ciphertext to the editable field", async () => {
    stored.settings.publicPin = encryptPin("1234");
    const response = await PUT(request({ publicPin: null }), params);
    expect(response.status).toBe(200);
    expect((await response.json()).data.settings.publicPin).toBeNull();
    expect(stored.settings.publicPin).toBeNull();
  });

  it.each([19, 20])("keeps a %i-character PIN valid across consecutive route saves", async (length) => {
    const pin = "1".repeat(length);
    const first = await PUT(request({ publicPin: pin }), params);
    expect(first.status).toBe(200);
    const display = (await first.json()).data;
    expect(display.settings.publicPin).toBe(pin);
    const second = await PUT(request({ tagline: "Unrelated", publicPin: display.settings.publicPin }), params);
    expect(second.status).toBe(200);
    expect((await second.json()).data.settings.publicPin).toBe(pin);
    expect(stored.settings.publicPin).toMatch(/^enc:gcm:/);
    expect(decryptPin(stored.settings.publicPin as string)).toBe(pin);
  });

  it("still rejects a PIN longer than 20 characters before writing", async () => {
    const response = await PUT(request({ publicPin: "1".repeat(21) }), params);
    expect(response.status).toBe(400);
    expect(writes).toHaveLength(0);
    expect(stored.settings.publicPin).toBeNull();
  });

  it("reads legacy plaintext and encrypts it on an authorized settings write", async () => {
    liveUser.role = "SUPER_ADMIN";
    stored.settings.publicPin = "1234";
    const response = await PUT(request({ settings: { custom: true } }), params);
    expect(response.status).toBe(200);
    expect((await response.json()).data.settings.publicPin).toBe("1234");
    expect(stored.settings.publicPin).toMatch(/^enc:gcm:/);
  });

  it.each(["enc:gcm:bad", "tampered", 1234])("fails closed for corrupt persisted PIN (%s)", async (value) => {
    const cipher = encryptPin("1234");
    stored.settings.publicPin = value === "tampered" ? cipher.slice(0, -2) + (cipher.endsWith("00") ? "ff" : "00") : value;
    const before = structuredClone(stored.settings);
    for (const response of [await GET(new NextRequest(url), params), await PUT(request({ tagline: "Unrelated" }), params)]) {
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: "Internal server error" });
    }
    expect(stored.settings).toEqual(before);
  });

  it("fails closed with unavailable decryption configuration", async () => {
    stored.settings.publicPin = encryptPin("1234");
    vi.stubEnv("APP_SECRET", "");
    for (const response of [await GET(new NextRequest(url), params), await PUT(request({ tagline: "Unrelated" }), params)]) {
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: "Internal server error" });
    }
    expect(stored.settings.publicPin).toMatch(/^enc:gcm:/);
  });
});
