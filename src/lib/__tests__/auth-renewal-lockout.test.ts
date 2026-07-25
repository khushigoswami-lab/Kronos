import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn(), update: vi.fn() },
    chapterModuleSubscription: { findMany: vi.fn() },
    chapter: { findUnique: vi.fn() },
    platformSettings: { upsert: vi.fn() },
  },
}));

vi.mock("@/lib/auth-utils", () => ({ verifyPassword: vi.fn() }));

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

beforeEach(() => vi.clearAllMocks());

describe("auth.ts jwt callback — renewalLockoutAt", () => {
  it("is null when the chapter has no renewalPaymentFailedAt", async () => {
    await import("../auth");
    (prisma.chapterModuleSubscription.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    (prisma.chapter.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      renewalPaymentFailedAt: null,
    });
    (prisma.platformSettings.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({
      gracePeriodDays: 2,
    });

    const user = { id: "u1", role: "CHAPTER_ADMIN", chapterId: "chapter-1", firstName: "A", lastName: "B" };
    const result = await capturedConfig.callbacks.jwt({ token: {}, user });

    expect(result.renewalLockoutAt).toBeNull();
  });

  it("is renewalPaymentFailedAt + gracePeriodDays when overdue", async () => {
    await import("../auth");
    (prisma.chapterModuleSubscription.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    (prisma.chapter.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      renewalPaymentFailedAt: new Date("2026-07-20T00:00:00.000Z"),
    });
    (prisma.platformSettings.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({
      gracePeriodDays: 2,
    });

    const user = { id: "u1", role: "CHAPTER_ADMIN", chapterId: "chapter-1", firstName: "A", lastName: "B" };
    const result = await capturedConfig.callbacks.jwt({ token: {}, user });

    expect(result.renewalLockoutAt).toBe("2026-07-22T00:00:00.000Z");
  });

  it("is always null for SUPER_ADMIN, without querying the chapter", async () => {
    await import("../auth");

    const user = { id: "u2", role: "SUPER_ADMIN", chapterId: null, firstName: "Super", lastName: "Admin" };
    const result = await capturedConfig.callbacks.jwt({ token: {}, user });

    expect(result.renewalLockoutAt).toBeNull();
    expect(prisma.chapter.findUnique).not.toHaveBeenCalled();
  });
});

describe("auth.ts session callback — renewalLockoutAt", () => {
  it("copies renewalLockoutAt from the token onto session.user", async () => {
    await import("../auth");
    const session: any = { user: {} };
    const token: any = {
      id: "u1",
      role: "CHAPTER_ADMIN",
      chapterId: "chapter-1",
      firstName: "A",
      lastName: "B",
      planKeys: [],
      renewalLockoutAt: "2026-07-22T00:00:00.000Z",
    };
    const result = await capturedConfig.callbacks.session({ session, token });
    expect(result.user.renewalLockoutAt).toBe("2026-07-22T00:00:00.000Z");
  });
});
