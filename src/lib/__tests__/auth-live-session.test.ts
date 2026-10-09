import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockUserCanAccessChapter,
  mockHealSupportingChapterFromPrimary,
  mockRevokeUnpaidAddonModuleSubscriptions,
  mockCheckChapterSeatLimit,
  mockGetPagePlanMap,
  mockLoadEntitlements,
} = vi.hoisted(() => ({
  mockUserCanAccessChapter: vi.fn(),
  mockHealSupportingChapterFromPrimary: vi.fn(),
  mockRevokeUnpaidAddonModuleSubscriptions: vi.fn(),
  mockCheckChapterSeatLimit: vi.fn(),
  mockGetPagePlanMap: vi.fn(),
  mockLoadEntitlements: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn(), update: vi.fn() },
    userChapterAccess: { findUnique: vi.fn() },
    chapterDesignation: { findMany: vi.fn() },
    chapterModuleSubscription: { findMany: vi.fn() },
    chapter: { findUnique: vi.fn(), findFirst: vi.fn() },
    platformSettings: { upsert: vi.fn() },
  },
}));
vi.mock("@/lib/auth-utils", () => ({
  requireNextAuthSecret: vi.fn().mockReturnValue("test-secret"),
  verifyPassword: vi.fn(),
  verifyAutoLoginToken: vi.fn(),
}));
vi.mock("@/lib/chapter-access", () => ({
  userCanAccessChapter: mockUserCanAccessChapter,
  healSupportingChapterFromPrimary: mockHealSupportingChapterFromPrimary,
}));
vi.mock("@/lib/seed-active-modules", () => ({
  revokeUnpaidAddonModuleSubscriptions: mockRevokeUnpaidAddonModuleSubscriptions,
}));
vi.mock("@/lib/seat-limit", () => ({
  checkChapterSeatLimit: mockCheckChapterSeatLimit,
}));
vi.mock("@/lib/billing/module-entitlements", () => ({ loadChapterModuleEntitlements: mockLoadEntitlements }));
vi.mock("@/lib/page-plan-map", () => ({
  getPagePlanMap: mockGetPagePlanMap,
}));
vi.mock("@/lib/billing-settings", () => ({
  getPlatformSettings: vi.fn().mockResolvedValue({ gracePeriodDays: 2 }),
}));

let capturedConfig: any;
vi.mock("next-auth", () => ({
  default: vi.fn((config: any) => {
    capturedConfig = config;
    return { handlers: {}, signIn: vi.fn(), signOut: vi.fn(), auth: vi.fn() };
  }),
  CredentialsSignin: class CredentialsSignin extends Error {},
}));
vi.mock("next-auth/providers/credentials", () => ({ default: vi.fn(() => ({})) }));

import { prisma } from "@/lib/prisma";
import { authConfig } from "../auth.config";

const CHAPTER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CHAPTER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const liveChapterAdmin = {
  id: "user-a",
  role: "CHAPTER_ADMIN",
  status: "ACTIVE",
  chapterId: CHAPTER_A,
  firstName: "Current",
  lastName: "Admin",
  memberId: null,
  allowedPages: [],
  updatedAt: new Date("2026-10-03T00:00:00.000Z"),
};

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  capturedConfig = undefined;
  (prisma.user.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(liveChapterAdmin);
  (prisma.userChapterAccess.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
    updatedAt: new Date("2026-10-03T00:00:00.000Z"),
  });
  (prisma.chapterDesignation.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
  (prisma.chapterModuleSubscription.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
  (prisma.chapter.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
    slug: "chapter-a",
    pptSetupCompletedAt: new Date("2026-10-01T00:00:00.000Z"),
    renewalPaymentFailedAt: null,
    updatedAt: new Date("2026-10-03T00:00:00.000Z"),
  });
  mockUserCanAccessChapter.mockResolvedValue(true);
  mockCheckChapterSeatLimit.mockResolvedValue({
    seatLimitExceeded: false,
    seatWarningActive: false,
    daysRemaining: null,
    graceLimit: 0,
    activeMemberCount: 1,
    seatCeiling: 100,
  });
  mockGetPagePlanMap.mockResolvedValue({});
  mockLoadEntitlements.mockResolvedValue({ planKeys: [], modules: [], serviceKeys: [], services: [], renewalDate: null });
  await import("../auth");
});

describe("auth.ts live JWT refresh", () => {
  it("invalidates an old inactive session before a chapter switch can run side effects", async () => {
    (prisma.user.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...liveChapterAdmin,
      status: "INACTIVE",
    });

    const token = await capturedConfig.callbacks.jwt({
      token: { id: "user-a", role: "CHAPTER_ADMIN", chapterId: CHAPTER_A },
      trigger: "update",
      session: { chapterId: CHAPTER_B },
    });
    const session = await capturedConfig.callbacks.session({ session: { user: {} }, token });

    expect(token.isActive).toBe(false);
    expect(session.user).toBeUndefined();
    expect(mockUserCanAccessChapter).not.toHaveBeenCalled();
    expect(mockHealSupportingChapterFromPrimary).not.toHaveBeenCalled();
    expect(mockRevokeUnpaidAddonModuleSubscriptions).not.toHaveBeenCalled();
  });

  it("uses the current role rather than a stale chapter-admin JWT without mutating subscriptions", async () => {
    (prisma.user.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...liveChapterAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
      allowedPages: ["/showrunner"],
    });
    (prisma.chapterDesignation.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { updatedAt: new Date("2026-10-03T00:00:01.000Z"), roleDefinition: { slug: "showrunner", updatedAt: new Date("2026-10-03T00:00:01.000Z") } },
    ]);

    const token = await capturedConfig.callbacks.jwt({
      token: { id: "user-a", role: "CHAPTER_ADMIN", chapterId: CHAPTER_A },
      trigger: "update",
    });

    expect(token.role).toBe("LT_MEMBER");
    expect(token.allowedPages).toEqual(["/showrunner"]);
    expect(mockRevokeUnpaidAddonModuleSubscriptions).not.toHaveBeenCalled();
  });

  it("normalizes legacy slashless allowedPages so an LT member reaches /<chapter>/showrunner", async () => {
    (prisma.user.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...liveChapterAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
      allowedPages: ["showrunner", "seating/", "/showrunner"],
    });
    (prisma.chapterDesignation.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);

    const token = await capturedConfig.callbacks.jwt({
      token: { id: "user-a", role: "LT_MEMBER", chapterId: CHAPTER_A },
      trigger: "update",
    });
    const session = await capturedConfig.callbacks.session({ session: { user: {} }, token });

    expect(token.allowedPages).toEqual(["/showrunner", "/seating"]);
    expect(session.user.allowedPages).toEqual(["/showrunner", "/seating"]);

    const authedUser = { ...session.user, chapterSlug: "chapter-a", planKeys: ["ppt"], pptSetupCompleted: true };
    const request = (path: string) => ({ nextUrl: new URL(`http://localhost${path}`) }) as any;
    // The LT gate lets the allowed page through (a slashless value used to bounce to "/chapter-ashowrunner").
    expect(
      await authConfig.callbacks!.authorized!({ auth: { user: authedUser }, request: request("/chapter-a/showrunner") } as any),
    ).toBe(true);
    // Root landing resolves to the real page.
    const landing: any = await authConfig.callbacks!.authorized!({ auth: { user: authedUser }, request: request("/dashboard") } as any);
    expect(landing.headers.get("location")).toBe("http://localhost/chapter-a/showrunner");
  });

  it("switches an authorized current chapter without healing or copying paid state", async () => {
    (prisma.chapter.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      slug: "chapter-b",
      pptSetupCompletedAt: new Date("2026-10-01T00:00:00.000Z"),
      renewalPaymentFailedAt: null,
      updatedAt: new Date("2026-10-03T00:00:00.000Z"),
    });

    const token = await capturedConfig.callbacks.jwt({
      token: { id: "user-a", role: "CHAPTER_ADMIN", chapterId: CHAPTER_A },
      trigger: "update",
      session: { chapterId: CHAPTER_B },
    });

    expect(token.chapterId).toBe(CHAPTER_B);
    expect(mockUserCanAccessChapter).toHaveBeenCalledWith("user-a", "CHAPTER_ADMIN", CHAPTER_B, CHAPTER_A);
    expect(mockHealSupportingChapterFromPrimary).not.toHaveBeenCalled();
    expect(mockRevokeUnpaidAddonModuleSubscriptions).not.toHaveBeenCalled();
  });

  it("refreshes entitlement and seat state immediately when a revoked supporting chapter falls back to the live primary", async () => {
    const now = 1_700_000_000_000;
    vi.spyOn(Date, "now").mockReturnValue(now);
    mockUserCanAccessChapter.mockResolvedValue(false);
    mockLoadEntitlements.mockResolvedValue({ planKeys: ["ppt"], modules: [], serviceKeys: [], services: [], renewalDate: null });

    try {
      const token = await capturedConfig.callbacks.jwt({
        token: {
          id: "user-a",
          role: "CHAPTER_ADMIN",
          chapterId: CHAPTER_B,
          planKeys: ["reports"],
          renewalLockoutAt: "2026-10-04T00:00:00.000Z",
          seatLimitExceeded: true,
          seatWarningActive: true,
          seatStatusCheckedAt: now,
        },
      });

      expect(token.chapterId).toBe(CHAPTER_A);
      expect(token.planKeys).toEqual(["ppt"]);
      expect(token.renewalLockoutAt).toBeNull();
      expect(token.seatLimitExceeded).toBe(false);
      expect(token.seatWarningActive).toBe(false);
      expect(mockLoadEntitlements).toHaveBeenCalledWith(prisma, CHAPTER_A);
      expect(mockCheckChapterSeatLimit).toHaveBeenCalledWith(CHAPTER_A);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("publishes only active designations in the resolved current chapter", async () => {
    (prisma.user.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...liveChapterAdmin,
      role: "LT_MEMBER",
      memberId: "member-a",
    });
    (prisma.chapterDesignation.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        updatedAt: new Date("2026-10-03T00:02:00.000Z"),
        roleDefinition: {
          slug: "showrunner",
          updatedAt: new Date("2026-10-03T00:02:00.000Z"),
        },
      },
    ]);

    const token = await capturedConfig.callbacks.jwt({
      token: { id: "user-a", chapterId: CHAPTER_A },
    });

    expect(token.designations).toEqual(["showrunner"]);
    expect(prisma.chapterDesignation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          memberId: "member-a",
          chapterId: CHAPTER_A,
          member: { chapterId: CHAPTER_A, status: "ACTIVE" },
          roleDefinition: { chapterId: CHAPTER_A, isActive: true },
        },
      }),
    );
  });

  it("publishes a live permission revision to the session", async () => {
    const token = await capturedConfig.callbacks.jwt({
      token: { id: "user-a", role: "CHAPTER_ADMIN", chapterId: CHAPTER_A },
    });
    const session = await capturedConfig.callbacks.session({ session: { user: {} }, token });

    expect(token.permissionRevision).toContain("2026-10-03T00:00:00.000Z");
    expect(session.user.permissionRevision).toBe(token.permissionRevision);
  });

  it("does not materialize an inactive JWT in the edge session callback", async () => {
    const session = await (authConfig.callbacks?.session as any)({
      session: { user: {} },
      token: { id: "user-a", isActive: false },
    });

    expect(session.user).toBeUndefined();
  });
});
