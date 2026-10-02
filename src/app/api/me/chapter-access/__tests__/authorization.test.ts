import { describe, expect, it, vi } from "vitest";

const { mockAuth, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockPrisma: {
    chapter: { findFirst: vi.fn() },
    user: { findUnique: vi.fn(), findFirst: vi.fn() },
    userChapterAccess: { findUnique: vi.fn(), create: vi.fn(), upsert: vi.fn(), findMany: vi.fn() },
    bniCredential: { findUnique: vi.fn(), create: vi.fn() },
    bniFetchSchedule: { upsert: vi.fn() },
    chapterModuleSubscription: { findMany: vi.fn(), create: vi.fn() },
    roleDefinition: { count: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/chapter-access", () => ({
  ensurePrimaryChapterAccess: vi.fn(),
  listAccessibleChapters: vi.fn(),
  copyBniCredentialsIfMissing: vi.fn(),
  copyModuleSubscriptionsIfMissing: vi.fn(),
  healAllSupportingChaptersForUser: vi.fn(),
}));
vi.mock("@/lib/seedRoleDefaults", () => ({ seedDefaultRoles: vi.fn(), seedDefaultSlides: vi.fn() }));

import { POST } from "../route";

describe("POST /api/me/chapter-access", () => {
  it("does not let a chapter admin create a supporting grant or copy credentials", async () => {
    mockAuth.mockResolvedValue({ user: { id: "admin-a", role: "CHAPTER_ADMIN" } });

    const response = await POST();

    expect(response.status).toBe(403);
    expect(mockPrisma.chapter.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.userChapterAccess.create).not.toHaveBeenCalled();
    expect(mockPrisma.bniCredential.create).not.toHaveBeenCalled();
  });

  it("uses the current database role instead of an old super-admin JWT", async () => {
    mockAuth.mockResolvedValue({ user: { id: "admin-a", role: "SUPER_ADMIN" } });
    mockPrisma.user.findUnique.mockResolvedValue({
      id: "admin-a",
      role: "CHAPTER_ADMIN",
      status: "ACTIVE",
      chapterId: "chapter-a",
      memberId: null,
      updatedAt: new Date("2026-10-03T00:00:00.000Z"),
    });

    const response = await POST();

    expect(response.status).toBe(403);
    expect(mockPrisma.chapter.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.userChapterAccess.create).not.toHaveBeenCalled();
  });
});
