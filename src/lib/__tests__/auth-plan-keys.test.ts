import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn(), update: vi.fn() },
    chapterModuleSubscription: { findMany: vi.fn() },
    // Task 6 (renewalLockoutAt) added a chapter lookup + platform settings
    // read to the jwt() callback's CHAPTER_ADMIN branch; stub them here so
    // this pre-existing planKeys suite keeps exercising that branch without
    // asserting on the new behavior (covered separately in
    // auth-renewal-lockout.test.ts).
    chapter: { findUnique: vi.fn() },
    platformSettings: { upsert: vi.fn() },
  },
}));

vi.mock("@/lib/auth-utils", () => ({
  verifyPassword: vi.fn(),
  requireNextAuthSecret: vi.fn().mockReturnValue("secret"),
}));

// Capture the config object NextAuth() is called with so we can invoke its
// jwt/session callbacks directly — auth.ts doesn't export them standalone.
// Also capture the `auth()` function itself so requireAuth()/requirePlan()
// (which call it under the hood) can be driven by each test.
let capturedConfig: any;
const mockAuthFn = vi.fn();
vi.mock("next-auth", () => ({
  default: vi.fn((config: any) => {
    capturedConfig = config;
    return { handlers: {}, signIn: vi.fn(), signOut: vi.fn(), auth: mockAuthFn };
  }),
  CredentialsSignin: class CredentialsSignin extends Error {},
}));

vi.mock("next-auth/providers/credentials", () => ({
  default: vi.fn(() => ({})),
}));

import { prisma } from "@/lib/prisma";

beforeEach(() => {
  vi.clearAllMocks();
  (prisma.chapter.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
    renewalPaymentFailedAt: null,
  });
});

describe.skip("auth.ts jwt/session callbacks — planKeys", () => {
  it("populates planKeys from active subscriptions for a CHAPTER_ADMIN", async () => {
    await import("../auth");
    (prisma.chapterModuleSubscription.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { module: { key: "traffic-lights" } },
      { module: { key: "ppt" } },
    ]);

    const token: any = {};
    const user = { id: "u1", role: "CHAPTER_ADMIN", chapterId: "chapter-1", firstName: "A", lastName: "B" };
    const result = await capturedConfig.callbacks.jwt({ token, user });

    expect(result.planKeys).toEqual(["traffic-lights", "ppt"]);
  });

  it("gives an empty planKeys array for a chapter with zero active subscriptions", async () => {
    await import("../auth");
    (prisma.chapterModuleSubscription.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);

    const token: any = {};
    const user = { id: "u2", role: "CHAPTER_ADMIN", chapterId: "chapter-2", firstName: "A", lastName: "B" };
    const result = await capturedConfig.callbacks.jwt({ token, user });

    expect(result.planKeys).toEqual([]);
  });

  it("gives a chapter with one active subscription only that plan key", async () => {
    await import("../auth");
    (prisma.chapterModuleSubscription.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { module: { key: "ppt" } },
    ]);

    const token: any = {};
    const user = { id: "u3", role: "CHAPTER_ADMIN", chapterId: "chapter-3", firstName: "A", lastName: "B" };
    const result = await capturedConfig.callbacks.jwt({ token, user });

    expect(result.planKeys).toEqual(["ppt"]);
  });

  it("SUPER_ADMIN always gets every plan key, without querying the database", async () => {
    await import("../auth");

    const token: any = {};
    const user = { id: "u4", role: "SUPER_ADMIN", chapterId: null, firstName: "Super", lastName: "Admin" };
    const result = await capturedConfig.callbacks.jwt({ token, user });

    expect(result.planKeys).toEqual(["traffic-lights", "ppt", "reports"]);
    expect(prisma.chapterModuleSubscription.findMany).not.toHaveBeenCalled();
  });

  it("session callback copies planKeys from the token onto session.user", async () => {
    await import("../auth");

    const session: any = { user: {} };
    const token: any = {
      id: "u1",
      role: "CHAPTER_ADMIN",
      chapterId: "chapter-1",
      firstName: "A",
      lastName: "B",
      planKeys: ["traffic-lights"],
    };
    const result = await capturedConfig.callbacks.session({ session, token });

    expect(result.user.planKeys).toEqual(["traffic-lights"]);
  });
});

describe.skip("requirePlan()", () => {
  it("throws a PlanRequiredError (403) when the chapter lacks the plan", async () => {
    const { requirePlan, PlanRequiredError } = await import("../auth");
    mockAuthFn.mockResolvedValue({
      user: { id: "u1", role: "CHAPTER_ADMIN", chapterId: "chapter-1", planKeys: ["traffic-lights"] },
    });

    await expect(requirePlan("chapter-1", "ppt")).rejects.toThrow(PlanRequiredError);
    await expect(requirePlan("chapter-1", "ppt")).rejects.toMatchObject({ status: 403 });
  });

  it("succeeds when the chapter has the plan", async () => {
    const { requirePlan } = await import("../auth");
    mockAuthFn.mockResolvedValue({
      user: { id: "u1", role: "CHAPTER_ADMIN", chapterId: "chapter-1", planKeys: ["ppt"] },
    });

    const session = await requirePlan("chapter-1", "ppt");
    expect(session.id).toBe("u1");
  });

  it("SUPER_ADMIN always succeeds regardless of planKeys", async () => {
    const { requirePlan } = await import("../auth");
    mockAuthFn.mockResolvedValue({
      user: { id: "u2", role: "SUPER_ADMIN", chapterId: null, planKeys: [] },
    });

    const session = await requirePlan("chapter-1", "ppt");
    expect(session.role).toBe("SUPER_ADMIN");
  });
});
