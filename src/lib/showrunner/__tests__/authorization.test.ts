import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    user: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import {
  resolveShowrunnerAccess,
  resolvePresidentApprover,
  hasDesignationBySlug,
} from "../authorization";

const CHAPTER_ID = "chapter-1";

function memberRecord(designationSlugs: string[]): { memberId: string; member: { designations: { roleDefinition: { slug: string } }[] } } {
  return {
    memberId: "m1",
    member: {
      designations: designationSlugs.map((slug) => ({ roleDefinition: { slug } })),
    },
  };
}

describe("hasDesignationBySlug", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns false for users without a linked member", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ memberId: null, member: null });
    expect(await hasDesignationBySlug("u1", "showrunner")).toBe(false);
  });

  it("returns true when the member holds the designation", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(memberRecord(["showrunner"]));
    expect(await hasDesignationBySlug("u1", "showrunner")).toBe(true);
  });

  it("returns false when the member holds a different designation", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(memberRecord(["president"]));
    expect(await hasDesignationBySlug("u1", "showrunner")).toBe(false);
  });
});

describe("resolveShowrunnerAccess", () => {
  beforeEach(() => vi.clearAllMocks());

  it("grants full access to SUPER_ADMIN", async () => {
    const access = await resolveShowrunnerAccess(CHAPTER_ID, {
      id: "u1",
      role: "SUPER_ADMIN",
      chapterId: null,
    });
    expect(access).toEqual({ canManage: true, canView: true, isPresident: true });
  });

  it("denies everything without a session", async () => {
    const access = await resolveShowrunnerAccess(CHAPTER_ID, null);
    expect(access).toEqual({ canManage: false, canView: false, isPresident: false });
  });

  it("denies users of other chapters", async () => {
    const access = await resolveShowrunnerAccess(CHAPTER_ID, {
      id: "u1",
      role: "CHAPTER_ADMIN",
      chapterId: "other-chapter",
    });
    expect(access).toEqual({ canManage: false, canView: false, isPresident: false });
  });

  it("grants manage to the chapter operator (no member link)", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ memberId: null, member: null });
    const access = await resolveShowrunnerAccess(CHAPTER_ID, {
      id: "u1",
      role: "CHAPTER_ADMIN",
      chapterId: CHAPTER_ID,
    });
    expect(access).toEqual({ canManage: true, canView: true, isPresident: false });
  });

  it("grants manage to a member with the showrunner designation", async () => {
    mockPrisma.user.findUnique
      .mockResolvedValueOnce(memberRecord(["showrunner"]))
      .mockResolvedValueOnce(memberRecord(["showrunner"]));
    const access = await resolveShowrunnerAccess(CHAPTER_ID, {
      id: "u1",
      role: "LT_MEMBER",
      chapterId: CHAPTER_ID,
    });
    expect(access).toEqual({ canManage: true, canView: true, isPresident: false });
  });

  it("marks the president designation holder as isPresident (view, not manage)", async () => {
    mockPrisma.user.findUnique
      .mockResolvedValueOnce(memberRecord(["president"]))
      .mockResolvedValueOnce(memberRecord(["president"]));
    const access = await resolveShowrunnerAccess(CHAPTER_ID, {
      id: "u1",
      role: "LT_MEMBER",
      chapterId: CHAPTER_ID,
    });
    expect(access).toEqual({ canManage: false, canView: true, isPresident: true });
  });

  it("gives plain chapter members read-only access", async () => {
    mockPrisma.user.findUnique
      .mockResolvedValueOnce(memberRecord([]))
      .mockResolvedValueOnce(memberRecord([]));
    const access = await resolveShowrunnerAccess(CHAPTER_ID, {
      id: "u1",
      role: "LT_MEMBER",
      chapterId: CHAPTER_ID,
    });
    expect(access).toEqual({ canManage: false, canView: true, isPresident: false });
  });
});

describe("resolvePresidentApprover", () => {
  beforeEach(() => vi.clearAllMocks());

  it("allows SUPER_ADMIN", async () => {
    expect(
      await resolvePresidentApprover(CHAPTER_ID, {
        id: "u1",
        role: "SUPER_ADMIN",
        chapterId: null,
      }),
    ).toBe(true);
  });

  it("rejects users of other chapters", async () => {
    expect(
      await resolvePresidentApprover(CHAPTER_ID, {
        id: "u1",
        role: "CHAPTER_ADMIN",
        chapterId: "other-chapter",
      }),
    ).toBe(false);
  });

  it("allows the chapter operator (no member link)", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ memberId: null });
    expect(
      await resolvePresidentApprover(CHAPTER_ID, {
        id: "u1",
        role: "CHAPTER_ADMIN",
        chapterId: CHAPTER_ID,
      }),
    ).toBe(true);
  });

  it("allows the president-designation holder", async () => {
    mockPrisma.user.findUnique
      .mockResolvedValueOnce({ memberId: "m1" })
      .mockResolvedValueOnce(memberRecord(["president"]));
    expect(
      await resolvePresidentApprover(CHAPTER_ID, {
        id: "u1",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
      }),
    ).toBe(true);
  });

  it("rejects a showrunner-designation holder (no approval power)", async () => {
    mockPrisma.user.findUnique
      .mockResolvedValueOnce({ memberId: "m1" })
      .mockResolvedValueOnce(memberRecord(["showrunner"]));
    expect(
      await resolvePresidentApprover(CHAPTER_ID, {
        id: "u1",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
      }),
    ).toBe(false);
  });
});
