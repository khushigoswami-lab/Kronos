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
vi.mock("next-auth/providers/credentials", () => ({ default: vi.fn((config) => config) }));

import { prisma } from "@/lib/prisma";
import { verifyPassword, verifyAutoLoginToken } from "@/lib/auth-utils";
import { authConfig } from "../auth.config";
import { canGeneratePpt } from "@/lib/authorization/ppt-generate-access";
import { updateLtUserSchema } from "@/lib/validations/lt-user";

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
  it.each([
    [{ status: "ACTIVE", chapterId: CHAPTER_A }, true],
    [{ status: "INACTIVE", chapterId: CHAPTER_A }, false],
    [{ status: "ACTIVE", chapterId: CHAPTER_B }, false],
    [null, false],
  ])("refreshes PPT eligibility from the live member relation: %j", async (member, expected) => {
    (prisma.user.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...liveChapterAdmin, role: "LT_MEMBER", memberId: member ? "member-a" : null,
      member, allowedPages: ["showrunner"],
    });
    const token = await capturedConfig.callbacks.jwt({
      token: { id: "user-a", chapterId: CHAPTER_A, pptMemberActive: !expected },
      trigger: "update", session: { pptMemberActive: !expected },
    });
    const session = await capturedConfig.callbacks.session({ session: { user: {} }, token });
    expect(session.user.pptMemberActive).toBe(expected);
    expect(canGeneratePpt(session.user)).toBe(expected);
    const edgeSession = await authConfig.callbacks!.session!({ session: { user: {} }, token } as never);
    expect(edgeSession.user).toHaveProperty("pptMemberActive", expected);
    expect(session.user.allowedPages).toEqual(["/showrunner"]);
    expect(prisma.user.findUnique).toHaveBeenCalledWith(expect.objectContaining({
      select: expect.objectContaining({ member: { select: { chapterId: true, status: true } } }),
    }));
  });
  it.each(["password", "autoLoginToken"])("normalizes slashless grants at %s login before the JWT is issued", async (flow) => {
    (prisma.user.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...liveChapterAdmin, email: "lt@example.com", passwordHash: "test-hash",
      role: "LT_MEMBER", memberId: "member-a", chapter: { slug: "kronos" },
      allowedPages: ["showrunner", " seating/ ", "/showrunner"],
    });
    vi.mocked(verifyPassword).mockResolvedValue(true);
    vi.mocked(verifyAutoLoginToken).mockReturnValue(true);
    const user = await capturedConfig.providers[0].authorize({ email: "lt@example.com", [flow]: "test-value" });
    expect(user.allowedPages).toEqual(["/showrunner", "/seating"]);
    expect(user.role).toBe("LT_MEMBER");
    expect(user.chapterId).toBe(CHAPTER_A);
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: "user-a" }, data: { lastLoginAt: expect.any(Date) } });
  });

  it.each(["signIn", "update", "refresh"])("publishes canonical grants through the real %s JWT/session and middleware callbacks", async (flow) => {
    (prisma.user.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...liveChapterAdmin, role: "LT_MEMBER", memberId: "member-a", allowedPages: ["showrunner", "/showrunner/"],
    });
    (prisma.chapter.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      slug: "kronos", pptSetupCompletedAt: new Date(), updatedAt: liveChapterAdmin.updatedAt,
    });
    mockLoadEntitlements.mockResolvedValue({ planKeys: ["ppt"], modules: [], serviceKeys: [], services: [], renewalDate: null });
    mockUserCanAccessChapter.mockResolvedValue(false);
    const token = await capturedConfig.callbacks.jwt({
      token: { id: "user-a", role: "CHAPTER_ADMIN", chapterId: CHAPTER_A, allowedPages: ["/members"] },
      ...(flow === "signIn" ? { user: { id: "user-a", allowedPages: ["/admin"] } } : {}),
      ...(flow === "update" ? { trigger: "update", session: { chapterId: CHAPTER_B, allowedPages: ["/members"], planKeys: ["reports"] } } : {}),
    });
    const session = await capturedConfig.callbacks.session({ session: { user: {} }, token });
    expect(session.user.role).toBe("LT_MEMBER");
    expect(session.user.chapterId).toBe(CHAPTER_A);
    expect(session.user.planKeys).toEqual(["ppt"]);
    const authorized = (path: string, user = session.user) => capturedConfig.callbacks.authorized({
      auth: { user }, request: { nextUrl: new URL(`http://localhost${path}`) },
    });
    expect(await authorized("/kronos/showrunner")).toBe(true);
    expect(await authorized("/kronos/showrunner/meeting-1")).toBe(true);
    for (const path of ["/dashboard", "/kronos/seating", "/kronos/slide-manager", "/another/showrunner"]) {
      const result = await authorized(path);
      expect(result.headers.get("location")).toBe("http://localhost/kronos/showrunner");
    }
    expect(await authorized("/admin")).toBe(false);
    const revoked = await authorized("/kronos/showrunner", { ...session.user, planKeys: [] });
    expect(revoked.status).toBe(403);
    const disabled = await authorized("/kronos/showrunner", { ...session.user, pagePlanMap: { "/showrunner": "off" } });
    expect(disabled.status).toBe(403);
    expect(session.user.allowedPages).toEqual(["/showrunner"]);
  });

  it.each(["/", "unknown-page", "//evil.example", "showrunner/../../members", "/showrunner/%2e%2e/members"])("fails closed on invalid-only stored LT grants: %s", async (page) => {
    (prisma.user.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...liveChapterAdmin, role: "LT_MEMBER", allowedPages: [page], email: "lt@example.com", passwordHash: "test-hash",
    });
    vi.mocked(verifyPassword).mockResolvedValue(true);
    vi.mocked(verifyAutoLoginToken).mockReturnValue(true);
    for (const flow of ["password", "autoLoginToken"]) {
      expect(await capturedConfig.providers[0].authorize({ email: "lt@example.com", [flow]: "test-value" })).toBeNull();
    }
    expect(prisma.user.update).not.toHaveBeenCalled();
    const token = await capturedConfig.callbacks.jwt({ token: { id: "user-a", chapterId: CHAPTER_A } });
    const session = await capturedConfig.callbacks.session({ session: { user: {} }, token });
    expect(token.isActive).toBe(false);
    expect(session.user).toBeUndefined();
    expect(mockUserCanAccessChapter).not.toHaveBeenCalled();
  });

  it("drops unsafe legacy entries without widening a valid descendant grant", async () => {
    (prisma.user.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...liveChapterAdmin, role: "LT_MEMBER", allowedPages: ["/showrunner/meeting-1/", "/showrunner/../members", "unknown-page"],
    });
    mockLoadEntitlements.mockResolvedValue({ planKeys: ["ppt"], modules: [], serviceKeys: [], services: [], renewalDate: null });
    const token = await capturedConfig.callbacks.jwt({ token: { id: "user-a" } });
    const session = await capturedConfig.callbacks.session({ session: { user: {} }, token });
    expect(session.user.allowedPages).toEqual(["/showrunner/meeting-1"]);
    const authorized = (path: string) => capturedConfig.callbacks.authorized({ auth: session, request: { nextUrl: new URL(`http://localhost${path}`) } });
    expect(await authorized("/chapter-a/showrunner/meeting-1")).toBe(true);
    expect((await authorized("/chapter-a/showrunner")).headers.get("location")).toBe("http://localhost/chapter-a/showrunner/meeting-1");
  });

  it("retains the existing empty-grant account behavior", async () => {
    (prisma.user.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({ ...liveChapterAdmin, role: "LT_MEMBER", allowedPages: [] });
    const token = await capturedConfig.callbacks.jwt({ token: { id: "user-a" } });
    expect(token.isActive).toBe(true);
    expect(token.allowedPages).toEqual([]);
  });

  it("keeps a retained global dashboard value out of live chapter grants and chooses the registered LT page", async () => {
    const saved = updateLtUserSchema.parse({ allowedPages: ["dashboard", "showrunner"] });
    expect(saved.allowedPages).toEqual(["/dashboard", "/showrunner"]);
    (prisma.user.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...liveChapterAdmin, role: "LT_MEMBER", allowedPages: saved.allowedPages,
    });
    mockLoadEntitlements.mockResolvedValue({ planKeys: ["ppt"], modules: [], serviceKeys: [], services: [], renewalDate: null });
    const token = await capturedConfig.callbacks.jwt({ token: { id: "user-a" } });
    const session = await capturedConfig.callbacks.session({ session: { user: {} }, token });
    expect(session.user.allowedPages).toEqual(["/showrunner"]);
    const authorize = (path: string, auth = session) => capturedConfig.callbacks.authorized({
      auth, request: { nextUrl: new URL(`http://localhost${path}`) },
    });
    expect((await authorize("/dashboard")).headers.get("location")).toBe("http://localhost/chapter-a/showrunner");
    expect((await authorize("/chapter-a/members")).headers.get("location")).toBe("http://localhost/chapter-a/showrunner");
    expect((await authorize("/chapter-a/showrunner", { ...session, user: { ...session.user, planKeys: [] } })).status).toBe(403);
  });

  it.each(["dashboard", "/dashboard"])("never treats a dashboard-only LT account as unrestricted: %s", async (page) => {
    (prisma.user.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...liveChapterAdmin, role: "LT_MEMBER", allowedPages: [page], email: "lt@example.com", passwordHash: "test-hash",
    });
    vi.mocked(verifyPassword).mockResolvedValue(true);
    vi.mocked(verifyAutoLoginToken).mockReturnValue(true);
    for (const flow of ["password", "autoLoginToken"]) {
      expect(await capturedConfig.providers[0].authorize({ email: "lt@example.com", [flow]: "test-value" })).toBeNull();
    }
    const token = await capturedConfig.callbacks.jwt({ token: { id: "user-a" } });
    expect(token.isActive).toBe(false);
    const session = await capturedConfig.callbacks.session({ session: { user: {} }, token });
    expect(session.user).toBeUndefined();
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(mockUserCanAccessChapter).not.toHaveBeenCalled();
  });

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
