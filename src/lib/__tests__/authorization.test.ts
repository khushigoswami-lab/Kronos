import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    chapterDesignation: { count: vi.fn() },
  },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

vi.mock("@/lib/chapter-access", () => ({
  userCanAccessChapter: vi.fn(),
}));

import { userCanAccessChapter } from "@/lib/chapter-access";
import {
  isChapterOperator,
  hasDesignation,
  resolveChapterUserPermissions,
  ROLE_SLUGS,
} from "../authorization";

const CHAPTER_ID = "chapter-1";
const OTHER_CHAPTER_ID = "chapter-2";

describe("isChapterOperator", () => {
  beforeEach(() => {
    vi.mocked(userCanAccessChapter).mockImplementation(
      async (_userId, _role, chapterId, homeChapterId) => homeChapterId === chapterId,
    );
  });

  it("returns true for SUPER_ADMIN regardless of chapterId", async () => {
    await expect(
      isChapterOperator(
        { id: "u-super", role: "SUPER_ADMIN", chapterId: null },
        CHAPTER_ID,
      ),
    ).resolves.toBe(true);
  });

  it("returns true for CHAPTER_ADMIN with access to the chapter", async () => {
    await expect(
      isChapterOperator(
        { id: "u-admin", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID },
        CHAPTER_ID,
      ),
    ).resolves.toBe(true);
  });

  it("returns false for CHAPTER_ADMIN without access to the chapter", async () => {
    await expect(
      isChapterOperator(
        { id: "u-admin", role: "CHAPTER_ADMIN", chapterId: OTHER_CHAPTER_ID },
        CHAPTER_ID,
      ),
    ).resolves.toBe(false);
  });

  it("returns false for LT_MEMBER", async () => {
    await expect(
      isChapterOperator(
        { id: "u-lt", role: "LT_MEMBER", chapterId: CHAPTER_ID, memberId: "m1" },
        CHAPTER_ID,
      ),
    ).resolves.toBe(false);
  });

  it("returns false for null / undefined user", async () => {
    await expect(isChapterOperator(null, CHAPTER_ID)).resolves.toBe(false);
  });
});

describe("hasDesignation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(userCanAccessChapter).mockImplementation(
      async (_userId, _role, chapterId, homeChapterId) => homeChapterId === chapterId,
    );
  });

  it("returns true for SUPER_ADMIN", async () => {
    const result = await hasDesignation(
      { id: "u-super", role: "SUPER_ADMIN", chapterId: null },
      CHAPTER_ID,
      ROLE_SLUGS.VP,
    );
    expect(result).toBe(true);
  });

  it("returns true for Chapter Admin operator (no linked member)", async () => {
    const result = await hasDesignation(
      { id: "u-admin", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID, memberId: null },
      CHAPTER_ID,
      ROLE_SLUGS.PRESIDENT,
    );
    expect(result).toBe(true);
  });

  it("returns false for users of a different chapter", async () => {
    const result = await hasDesignation(
      { id: "u-admin", role: "CHAPTER_ADMIN", chapterId: OTHER_CHAPTER_ID },
      CHAPTER_ID,
      ROLE_SLUGS.VP,
    );
    expect(result).toBe(false);
  });

  it("resolves true from session designations array without DB query", async () => {
    const result = await hasDesignation(
      {
        id: "u-lt",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
        memberId: "m1",
        designations: ["vice-president", "showrunner"],
      },
      CHAPTER_ID,
      ROLE_SLUGS.VP,
    );
    expect(result).toBe(true);
    expect(mockPrisma.chapterDesignation.count).not.toHaveBeenCalled();
  });

  it("resolves multi-designation support correctly", async () => {
    const user = {
      id: "u-lt",
      role: "LT_MEMBER",
      chapterId: CHAPTER_ID,
      memberId: "m1",
      designations: ["vice-president", "showrunner"],
    };

    // User is VP
    expect(await hasDesignation(user, CHAPTER_ID, ROLE_SLUGS.VP)).toBe(true);
    // User is Showrunner
    expect(await hasDesignation(user, CHAPTER_ID, ROLE_SLUGS.SHOWRUNNER)).toBe(true);
    // User is NOT President
    expect(await hasDesignation(user, CHAPTER_ID, ROLE_SLUGS.PRESIDENT)).toBe(false);
  });

  it("queries DB when designations array is empty or not in session", async () => {
    mockPrisma.chapterDesignation.count.mockResolvedValue(1);

    const result = await hasDesignation(
      {
        id: "u-lt",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
        memberId: "m1",
        designations: [],
      },
      CHAPTER_ID,
      "secretary-treasurer",
    );

    expect(result).toBe(true);
    expect(mockPrisma.chapterDesignation.count).toHaveBeenCalledWith({
      where: {
        chapterId: CHAPTER_ID,
        memberId: "m1",
        roleDefinition: {
          slug: { in: ["secretary-treasurer"] },
          isActive: true,
        },
      },
    });
  });

  it("returns false if DB finds 0 matching designations", async () => {
    mockPrisma.chapterDesignation.count.mockResolvedValue(0);

    const result = await hasDesignation(
      {
        id: "u-lt",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
        memberId: "m1",
        designations: [],
      },
      CHAPTER_ID,
      "president",
    );

    expect(result).toBe(false);
  });
});

describe("resolveChapterUserPermissions", () => {
  beforeEach(() => {
    vi.mocked(userCanAccessChapter).mockResolvedValue(true);
  });

  it("grants full permissions to Chapter Admin operator", async () => {
    const perms = await resolveChapterUserPermissions(
      { id: "u-admin", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID, memberId: null },
      CHAPTER_ID,
    );

    expect(perms.canManageChapter).toBe(true);
    expect(perms.canManageLtUsers).toBe(true);
    expect(perms.canReviewProfiles).toBe(true);
    expect(perms.canManageAttendance).toBe(true);
    expect(perms.canCompleteMeeting).toBe(true);
    expect(perms.canManageShowrunner).toBe(true);
    expect(perms.canManagePresidentDashboard).toBe(true);
  });

  it("grants only VP permissions to a user with vice-president designation", async () => {
    const perms = await resolveChapterUserPermissions(
      {
        id: "u-vp",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
        memberId: "m-vp",
        designations: ["vice-president"],
      },
      CHAPTER_ID,
    );

    expect(perms.canManageChapter).toBe(false);
    expect(perms.canManageLtUsers).toBe(false);
    expect(perms.canReviewProfiles).toBe(true);
    expect(perms.canManageAttendance).toBe(true);
    expect(perms.canCompleteMeeting).toBe(false);
    expect(perms.canManageShowrunner).toBe(false);
  });

  it("grants only President permissions to a user with president designation", async () => {
    const perms = await resolveChapterUserPermissions(
      {
        id: "u-pres",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
        memberId: "m-pres",
        designations: ["president"],
      },
      CHAPTER_ID,
    );

    expect(perms.canManageChapter).toBe(false);
    expect(perms.canManageLtUsers).toBe(false);
    expect(perms.canReviewProfiles).toBe(false);
    expect(perms.canCompleteMeeting).toBe(true);
    expect(perms.canManagePresidentDashboard).toBe(true);
  });
});
