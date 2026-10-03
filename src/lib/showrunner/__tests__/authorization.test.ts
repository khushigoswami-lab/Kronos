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

function memberRecord(
  designationSlugs: string[],
  options: { chapterId?: string; role?: string; status?: string; memberStatus?: string } = {},
) {
  const chapterId = options.chapterId ?? CHAPTER_ID;
  return {
    role: options.role ?? "LT_MEMBER",
    status: options.status ?? "ACTIVE",
    chapterId,
    memberId: "m1",
    member: {
      id: "m1",
      chapterId,
      status: options.memberStatus ?? "ACTIVE",
      designations: designationSlugs.map((slug) => ({ roleDefinition: { slug } })),
    },
  };
}

function operatorRecord(chapterId = CHAPTER_ID, status = "ACTIVE") {
  return { role: "CHAPTER_ADMIN", status, chapterId, memberId: null, member: null };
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
    mockPrisma.user.findUnique.mockResolvedValue({
      role: "SUPER_ADMIN", status: "ACTIVE", chapterId: null, memberId: null, member: null,
    });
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
    mockPrisma.user.findUnique.mockResolvedValue(operatorRecord("other-chapter"));
    const access = await resolveShowrunnerAccess(CHAPTER_ID, {
      id: "u1",
      role: "CHAPTER_ADMIN",
      chapterId: "other-chapter",
    });
    expect(access).toEqual({ canManage: false, canView: false, isPresident: false });
  });

  it("grants manage to the chapter operator (no member link)", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(operatorRecord());
    const access = await resolveShowrunnerAccess(CHAPTER_ID, {
      id: "u1",
      role: "CHAPTER_ADMIN",
      chapterId: CHAPTER_ID,
    });
    expect(access).toEqual({ canManage: true, canView: true, isPresident: false });
  });

  it("grants manage to a member with the showrunner designation", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(memberRecord(["showrunner"]));
    const access = await resolveShowrunnerAccess(CHAPTER_ID, {
      id: "u1",
      role: "LT_MEMBER",
      chapterId: CHAPTER_ID,
    });
    expect(access).toEqual({ canManage: true, canView: true, isPresident: false });
  });

  it("marks the president designation holder as isPresident (view, not manage)", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(memberRecord(["president"]));
    const access = await resolveShowrunnerAccess(CHAPTER_ID, {
      id: "u1",
      role: "LT_MEMBER",
      chapterId: CHAPTER_ID,
    });
    expect(access).toEqual({ canManage: false, canView: true, isPresident: true });
  });

  it("gives plain chapter members read-only access", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(memberRecord([]));
    const access = await resolveShowrunnerAccess(CHAPTER_ID, {
      id: "u1",
      role: "LT_MEMBER",
      chapterId: CHAPTER_ID,
    });
    expect(access).toEqual({ canManage: false, canView: true, isPresident: false });
  });

  it("rejects a stale SUPER_ADMIN session when the current account is inactive", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      role: "SUPER_ADMIN", status: "INACTIVE", chapterId: null, memberId: null, member: null,
    });

    const access = await resolveShowrunnerAccess(CHAPTER_ID, {
      id: "u1", role: "SUPER_ADMIN", chapterId: null,
    });

    expect(access).toEqual({ canManage: false, canView: false, isPresident: false });
  });

  it("requires the current primary chapter and active member identity, not a cached session claim", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(memberRecord(["showrunner"], {
      chapterId: "other-chapter",
      memberStatus: "INACTIVE",
    }));

    const access = await resolveShowrunnerAccess(CHAPTER_ID, {
      id: "u1", role: "LT_MEMBER", chapterId: CHAPTER_ID,
    });

    expect(access).toEqual({ canManage: false, canView: false, isPresident: false });
  });

  it("scopes active Showrunner designations to the requested chapter in the live lookup", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(memberRecord(["showrunner"]));

    await resolveShowrunnerAccess(CHAPTER_ID, {
      id: "u1", role: "LT_MEMBER", chapterId: CHAPTER_ID,
    });

    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith(expect.objectContaining({
      select: expect.objectContaining({
        member: expect.objectContaining({
          select: expect.objectContaining({
            designations: expect.objectContaining({
              where: expect.objectContaining({
                chapterId: CHAPTER_ID,
                roleDefinition: { chapterId: CHAPTER_ID, isActive: true },
              }),
            }),
          }),
        }),
      }),
    }));
  });
});

describe("resolvePresidentApprover", () => {
  beforeEach(() => vi.clearAllMocks());

  it("allows SUPER_ADMIN", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      role: "SUPER_ADMIN", status: "ACTIVE", chapterId: null, memberId: null, member: null,
    });
    expect(
      await resolvePresidentApprover(CHAPTER_ID, {
        id: "u1",
        role: "SUPER_ADMIN",
        chapterId: null,
      }),
    ).toBe(true);
  });

  it("rejects users of other chapters", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(operatorRecord("other-chapter"));
    expect(
      await resolvePresidentApprover(CHAPTER_ID, {
        id: "u1",
        role: "CHAPTER_ADMIN",
        chapterId: "other-chapter",
      }),
    ).toBe(false);
  });

  it("allows the chapter operator (no member link)", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(operatorRecord());
    expect(
      await resolvePresidentApprover(CHAPTER_ID, {
        id: "u1",
        role: "CHAPTER_ADMIN",
        chapterId: CHAPTER_ID,
      }),
    ).toBe(true);
  });

  it("allows the president-designation holder", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(memberRecord(["president"]));
    expect(
      await resolvePresidentApprover(CHAPTER_ID, {
        id: "u1",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
      }),
    ).toBe(true);
  });

  it("rejects a showrunner-designation holder (no approval power)", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(memberRecord(["showrunner"]));
    expect(
      await resolvePresidentApprover(CHAPTER_ID, {
        id: "u1",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
      }),
    ).toBe(false);
  });

  it("rejects a stale president session after the linked member is inactive", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(memberRecord(["president"], {
      memberStatus: "INACTIVE",
    }));

    await expect(resolvePresidentApprover(CHAPTER_ID, {
      id: "u1", role: "LT_MEMBER", chapterId: CHAPTER_ID,
    })).resolves.toBe(false);
  });
});
