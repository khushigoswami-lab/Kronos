import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ pending: vi.fn(), authority: vi.fn(), provision: vi.fn(), parse: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { pendingOnboarding: { findUnique: m.pending } } }));
vi.mock("@/lib/billing/onboarding-attempt-session", () => ({ readOnboardingAttemptAuthority: m.authority, OnboardingAttemptSessionError: class OnboardingAttemptSessionError extends Error { constructor(public code: string) { super("attempt unavailable"); } } }));
vi.mock("@/lib/roles/chapter-provisioning-contract", () => ({ parseChapterProvisioningCommand: m.parse }));
vi.mock("@/lib/roles/chapter-provisioning", () => ({ ChapterProvisioningError: class ChapterProvisioningError extends Error { constructor(message: string, public status: number) { super(message); } }, provisionChapterOnce: m.provision }));
vi.mock("@/lib/billing/onboarding-attempt", () => ({ derivePendingOnboardingSecret: vi.fn(() => "deterministic-secret") }));
import { POST } from "../checkout/route";

const authority = { kind: "ONBOARDING_ATTEMPT" as const, attemptId: "11111111-1111-4111-8111-111111111111", capabilitySecret: Buffer.alloc(32, 1).toString("base64url") };
const request = (body: Record<string, unknown>) => new NextRequest("https://app.test/api/public/signup/checkout", { method: "POST", headers: { "content-type": "application/json", "x-onboarding-attempt-id": authority.attemptId }, body: JSON.stringify({ memberBandId: "51-60", chapterName: "Fixture Chapter", adminEmail: "admin@fixture.test", meetingDay: "TUESDAY", skipLtSetup: true, adminFirstName: "Fixture", adminLastName: "Admin", password: "correct-horse", confirmPassword: "correct-horse", creationRequestId: "22222222-2222-4222-8222-222222222222", ...body }) });

describe("attempt-bound signup checkout", () => {
  beforeEach(() => {
    vi.clearAllMocks(); m.authority.mockResolvedValue(authority); m.parse.mockReturnValue({ requestHash: "a".repeat(64) });
    m.provision.mockResolvedValue({ state: "CREATED", result: { chapterId: "chapter", pendingOnboardingId: "pending" } });
    m.pending.mockResolvedValue({ id: "pending", chapterId: "chapter", acceptedPlanHash: "a".repeat(64), capabilityHash: createHash("sha256").update("deterministic-secret").digest("hex"), expiresAt: new Date(Date.now() + 60_000), status: "PENDING", adminUserId: "admin", adminUser: { id: "admin", status: "INACTIVE", activationPending: true } });
  });
  it("requires the persisted attempt authority and reissues only the deterministic pending cookie", async () => {
    const response = await POST(request({}));
    expect(response.status).toBe(201); expect(m.authority).toHaveBeenCalledTimes(1); expect(m.provision).toHaveBeenCalledTimes(1);
    expect(response.headers.get("set-cookie")).toContain("HttpOnly"); expect(response.headers.get("set-cookie")).toContain("deterministic-secret");
  });
  it("rejects missing creation request IDs before authority or provisioning", async () => {
    const body = { memberBandId: "51-60", chapterName: "Fixture Chapter", adminEmail: "admin@fixture.test", meetingDay: "TUESDAY", skipLtSetup: true, adminFirstName: "Fixture", adminLastName: "Admin", password: "correct-horse" };
    const response = await POST(new NextRequest("https://app.test/api/public/signup/checkout", { method: "POST", body: JSON.stringify(body) }));
    expect(response.status).toBe(400); expect(m.authority).not.toHaveBeenCalled(); expect(m.provision).not.toHaveBeenCalled();
  });
  it("never issues a cookie for a mismatched receipt-owned pending row", async () => {
    m.pending.mockResolvedValueOnce({ id: "pending", chapterId: "foreign", acceptedPlanHash: "a".repeat(64), capabilityHash: createHash("sha256").update("deterministic-secret").digest("hex"), expiresAt: new Date(Date.now() + 60_000), status: "PENDING", adminUserId: "admin", adminUser: { id: "admin", status: "INACTIVE", activationPending: true } });
    const response = await POST(request({})); expect(response.status).toBe(409); expect(response.headers.get("set-cookie")).toBeNull();
  });
});
