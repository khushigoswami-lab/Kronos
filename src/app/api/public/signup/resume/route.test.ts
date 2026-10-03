import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ user: vi.fn(), current: vi.fn(), pending: vi.fn(), update: vi.fn(), receipt: vi.fn(), attempt: vi.fn(), grant: vi.fn(), verify: vi.fn(), transaction: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: m.user }, $transaction: m.transaction } }));
vi.mock("@/lib/auth-utils", () => ({ verifyPassword: m.verify }));
vi.mock("@/lib/billing/purchase-actor", () => ({ purchaseErrorResponse: (e: { status?: number; message: string }) => NextResponse.json({ error: e.message }, { status: e.status ?? 503 }) }));
import { POST } from "./route";
const request = () => new NextRequest("https://app.test/api/public/signup/resume", { method: "POST", body: JSON.stringify({ email: "pending@example.test", password: "fixture-password" }) });
describe("pending onboarding resume", () => {
  beforeEach(() => {
    vi.clearAllMocks(); const user = { id: "user", passwordHash: "old-hash", status: "INACTIVE", activationPending: true };
    m.user.mockResolvedValue(user); m.current.mockResolvedValue(user); m.verify.mockResolvedValue(true);
    m.pending.mockResolvedValue({ id: "pending", chapterId: "chapter", customerEmail: "pending@example.test", purpose: "INITIAL_PURCHASE", acceptedPlanHash: "a".repeat(64), pendingCheckoutReferenceId: "existing-order", expiresAt: new Date(Date.now() + 60 * 60_000) });
    m.update.mockResolvedValue({}); m.receipt.mockResolvedValue(null); m.transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn({ $queryRaw: vi.fn(), user: { findUniqueOrThrow: m.current }, pendingOnboarding: { findFirst: m.pending, update: m.update }, chapterProvisioningReceipt: { findFirst: m.receipt }, onboardingAttempt: { findUnique: m.attempt }, onboardingAccessGrant: { create: m.grant } }));
  });
  it("requires credentials before rotating a capability", async () => { m.verify.mockResolvedValue(false); expect((await POST(request())).status).toBe(401); expect(m.transaction).not.toHaveBeenCalled(); });
  it("rechecks explicit revocation under the user lock", async () => { m.current.mockResolvedValue({ id: "user", passwordHash: "old-hash", status: "INACTIVE", activationPending: false }); expect((await POST(request())).status).toBe(403); expect(m.update).not.toHaveBeenCalled(); });
  it("rotates only the pending capability and preserves the existing order", async () => { const response = await POST(request()); expect(response.status).toBe(200); expect((await response.json()).data.referenceId).toBe("existing-order"); const cookie = response.headers.get("set-cookie")!; expect(cookie).toContain("HttpOnly"); expect(cookie).toContain("Secure"); expect(cookie).toContain("SameSite=lax"); expect(Object.keys(m.update.mock.calls[0][0].data).sort()).toEqual(["capabilityHash", "expiresAt"]); expect(cookie).not.toContain(m.update.mock.calls[0][0].data.capabilityHash); });
  it("issues a bounded alternate grant for a fully bound attempt receipt without replacing the original capability", async () => {
    m.receipt.mockResolvedValue({ scopeId: "attempt", requestId: "request", requestHash: "a".repeat(64), resultJson: { pendingOnboardingId: "pending" } });
    m.attempt.mockResolvedValue({ id: "attempt", revokedAt: null, creationRequestId: "request", acceptedRequestHash: "a".repeat(64) });
    m.grant.mockImplementation(({ data }: { data: { expiresAt: Date } }) => ({ id: "grant", ...data }));
    const response = await POST(request());
    expect(response.status).toBe(200); expect(m.update).not.toHaveBeenCalled(); expect(m.grant).toHaveBeenCalledTimes(1);
    expect(response.headers.get("set-cookie")).toContain("bni_initial_purchase_grant=grant.");
  });
});
