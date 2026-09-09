import { describe, it, expect } from "vitest";
import { createLtUserSchema, updateLtUserSchema } from "@/lib/validations/lt-user";
import { resolveChapterUserPermissions } from "@/lib/authorization";

describe("LT User Granular Page Permissions", () => {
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
      role: "LT_MEMBER",
      chapterId: "chapter-1",
      allowedPages: ["/attendance", "/profile-reviews"],
    };

    const perms = await resolveChapterUserPermissions(userWithSpecificPages, "chapter-1");
    expect(perms.canManageAttendance).toBe(true);
    expect(perms.canReviewProfiles).toBe(true);
    expect(perms.canCompleteMeeting).toBe(false);
    expect(perms.canManageShowrunner).toBe(false);
  });
});
