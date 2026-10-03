import { describe, it, expect, vi, beforeEach } from "vitest";
import { createLtUserSchema, updateLtUserSchema } from "@/lib/validations/lt-user";
import { resolveChapterUserPermissions } from "@/lib/authorization";

vi.mock("@/lib/prisma", () => ({ prisma: { member: { findFirst: vi.fn() } } }));
import { prisma } from "@/lib/prisma";

describe("LT User Granular Page Permissions", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: "member-1" } as never);
  });
  it("validates createLtUserSchema with allowedPages", () => {
    const validData = {
      memberId: "123e4567-e89b-12d3-a456-426614174000",
      email: "vp@chapter.com",
      roleDefinitionIds: ["123e4567-e89b-12d3-a456-426614174001"],
      allowedPages: ["/attendance", "/profile-reviews", "/traffic-lights"],
    };

    const parsed = createLtUserSchema.safeParse(validData);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.allowedPages).toEqual([
        "/attendance",
        "/profile-reviews",
        "/traffic-lights",
      ]);
    }
  });

  it("validates updateLtUserSchema with allowedPages", () => {
    const updateData = {
      allowedPages: ["/attendance"],
    };

    const parsed = updateLtUserSchema.safeParse(updateData);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.allowedPages).toEqual(["/attendance"]);
    }
  });

  it("resolves user permissions strictly based on allowedPages when specified", async () => {
    const userWithSpecificPages = {
      id: "user-123",
      memberId: "member-1",
      role: "LT_MEMBER",
      chapterId: "chapter-1",
      allowedPages: ["/attendance", "/profile-reviews"],
    };

    const perms = await resolveChapterUserPermissions(userWithSpecificPages, "chapter-1");
    expect(prisma.member.findFirst).toHaveBeenCalledWith({
      where: { id: "member-1", chapterId: "chapter-1", status: "ACTIVE" }, select: { id: true },
    });
    expect(perms.canManageAttendance).toBe(true);
    expect(perms.canReviewProfiles).toBe(true);
    expect(perms.canCompleteMeeting).toBe(false);
    expect(perms.canManageShowrunner).toBe(false);
  });
  it("does not let page grants restore an inactive or foreign member's private permissions", async () => {
    vi.mocked(prisma.member.findFirst).mockResolvedValue(null);
    const permissions = await resolveChapterUserPermissions({
      id: "user-123", role: "LT_MEMBER", chapterId: "chapter-1", memberId: "member-1",
      allowedPages: ["/attendance", "/profile-reviews"],
    }, "chapter-1");
    expect(permissions.canManageAttendance).toBe(false);
    expect(permissions.canReviewProfiles).toBe(false);
  });
});
