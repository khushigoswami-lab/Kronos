import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    user: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { resolvePresidentAccess } from "../authorization";

const CHAPTER_ID = "chapter-1";

describe("resolvePresidentAccess", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("grants full access to SUPER_ADMIN", async () => {
    const access = await resolvePresidentAccess(CHAPTER_ID, {
      id: "u1",
      role: "SUPER_ADMIN",
      chapterId: null,
    });
    expect(access).toEqual({ canManage: true, canViewRoleHolders: true, canView: true });
  });

  it("denies everything without a session", async () => {
    const access = await resolvePresidentAccess(CHAPTER_ID, null);
    expect(access).toEqual({ canManage: false, canViewRoleHolders: false, canView: false });
  });

  it("denies users of other chapters", async () => {
    const access = await resolvePresidentAccess(CHAPTER_ID, {
      id: "u1",
      role: "CHAPTER_ADMIN",
      chapterId: "other-chapter",
    });
    expect(access).toEqual({ canManage: false, canViewRoleHolders: false, canView: false });
  });

  it("grants manage access to chapter operator accounts (no member link)", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ memberId: null, member: null });
    const access = await resolvePresidentAccess(CHAPTER_ID, {
      id: "u1",
      role: "CHAPTER_ADMIN",
      chapterId: CHAPTER_ID,
    });
    expect(access).toEqual({ canManage: true, canViewRoleHolders: true, canView: true });
  });

  it("grants manage access to role holders (member with designations)", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      memberId: "m1",
      member: { designations: [{ id: "d1" }] },
    });
    const access = await resolvePresidentAccess(CHAPTER_ID, {
      id: "u1",
      role: "CHAPTER_ADMIN",
      chapterId: CHAPTER_ID,
    });
    expect(access).toEqual({ canManage: true, canViewRoleHolders: true, canView: true });
  });

  it("gives plain members view-only access", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      memberId: "m2",
      member: { designations: [] },
    });
    const access = await resolvePresidentAccess(CHAPTER_ID, {
      id: "u1",
      role: "CHAPTER_ADMIN",
      chapterId: CHAPTER_ID,
    });
    expect(access).toEqual({ canManage: false, canViewRoleHolders: false, canView: true });
  });
});
