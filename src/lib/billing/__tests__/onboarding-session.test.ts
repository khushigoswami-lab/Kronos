import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    pendingOnboarding: { findUnique: vi.fn() },
    onboardingAccessGrant: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { onboardingActor, ONBOARDING_ACCESS_GRANT_COOKIE } from "../onboarding-session";

const secret = "grant-proof-secret";
const future = () => new Date(Date.now() + 60_000);

function request(proof = secret) {
  return new NextRequest("https://fixture.test/api/public/signup/resume", {
    headers: { cookie: `${ONBOARDING_ACCESS_GRANT_COOKIE}=grant-1.${proof}` },
  });
}

function completedGrant(overrides: Record<string, unknown> = {}) {
  return {
    id: "grant-1",
    pendingOnboardingId: "pending-1",
    userId: "admin-1",
    capabilityHash: createHash("sha256").update(secret).digest("hex"),
    expiresAt: future(),
    revokedAt: new Date(),
    revocationReason: "COMPLETED",
    pendingOnboarding: {
      id: "pending-1",
      chapterId: "chapter-1",
      customerEmail: "admin@example.test",
      capabilityHash: "a".repeat(64),
      status: "COMPLETED",
      adminUserId: "admin-1",
      adminUser: { id: "admin-1", status: "ACTIVE", activationPending: false },
    },
    user: { id: "admin-1" },
    ...overrides,
  };
}

describe("onboardingActor alternate grant", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.pendingOnboarding.findUnique.mockResolvedValue(null);
    mockPrisma.onboardingAccessGrant.findUnique.mockResolvedValue(completedGrant());
  });

  it("requires the exact unexpired proof before allowing a completed grant readback", async () => {
    await expect(onboardingActor(request("wrong-proof"), true)).rejects.toMatchObject({ status: 401 });
    mockPrisma.onboardingAccessGrant.findUnique.mockResolvedValue(completedGrant({ expiresAt: new Date(Date.now() - 1) }));
    await expect(onboardingActor(request(), true)).rejects.toMatchObject({ status: 401 });
  });

  it("permits only a correctly proven completed grant with its exact pending/admin binding", async () => {
    await expect(onboardingActor(request(), true)).resolves.toMatchObject({
      chapterId: "chapter-1",
      pendingOnboardingId: "pending-1",
      onboardingAccessGrantId: "grant-1",
    });

    mockPrisma.onboardingAccessGrant.findUnique.mockResolvedValue(completedGrant({ pendingOnboardingId: "other-pending" }));
    await expect(onboardingActor(request(), true)).rejects.toMatchObject({ status: 403 });
  });

  it("denies completed grant readback when its bound admin has since been revoked", async () => {
    mockPrisma.onboardingAccessGrant.findUnique.mockResolvedValue(completedGrant({
      pendingOnboarding: { ...completedGrant().pendingOnboarding, adminUser: { id: "admin-1", status: "INACTIVE", activationPending: false } },
    }));

    await expect(onboardingActor(request(), true)).rejects.toMatchObject({ status: 403 });
  });
});
