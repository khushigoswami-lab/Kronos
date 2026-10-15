import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { computeSlideStatus } from "@/lib/ppt/slide-health";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorize: vi.fn(),
  mappings: vi.fn(),
  loadRules: vi.fn(),
  slideDefinitions: vi.fn(),
  memberCardPreflight: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  authorizePptChapterAction: mocks.authorize,
  pptAuthErrorResponse: (authorization: { status: number; error: string }) =>
    NextResponse.json({ error: authorization.error }, { status: authorization.status }),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    roleSlideMapping: { findMany: mocks.mappings },
    slideDefinition: { findMany: mocks.slideDefinitions },
    chapter: { findFirst: vi.fn() },
  },
}));
vi.mock("@/lib/ppt/rules-based-counts", () => ({ loadRulesBasedCounts: mocks.loadRules }));
vi.mock("@/lib/ppt/seating-members", () => ({
  loadMemberCardRosterPreflight: mocks.memberCardPreflight,
}));

import { GET } from "../route";

const chapterId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

describe("K1.3: Custom slide linked role in slide health", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { id: "admin-1", role: "SUPER_ADMIN" } });
    mocks.authorize.mockResolvedValue({
      ok: true,
      chapterId,
      actor: { userId: "admin-1", chapterId, capabilities: ["ppt.read"] },
    });
    mocks.loadRules.mockResolvedValue({});
    mocks.memberCardPreflight.mockResolvedValue({ plannedCount: 1, zeroReason: null });
  });

  describe("computeSlideStatus helper", () => {
    it("returns linkedRole and status OK for custom slide linked to a role (SC1)", () => {
      const result = computeSlideStatus({
        slideId: "custom_pres_1",
        type: "STATIC",
        isCustom: true,
        mappings: [
          { roleId: "role-123", roleName: "Chapter President", memberCount: 1 },
        ],
      });

      expect(result.status).toBe("OK");
      expect(result.linkedRole).toEqual({
        id: "role-123",
        name: "Chapter President",
        memberCount: 1,
      });
    });

    it("returns UNMAPPED for unlinked custom designation slide (SC2)", () => {
      const result = computeSlideStatus({
        slideId: "custom_desig_1",
        type: "DESIGNATION",
        isCustom: true,
        mappings: [],
      });

      expect(result.status).toBe("UNMAPPED");
      expect(result.issue).toBe("No role linked. Link a role in the Assignments page.");
      expect(result.linkedRole).toBeUndefined();
    });

    it("returns UNMAPPED for unlinked custom static slide without mappings", () => {
      const result = computeSlideStatus({
        slideId: "custom_static_1",
        type: "STATIC",
        isCustom: true,
        mappings: [],
      });

      // Health reports the missing role; STATIC rendering remains independent.
      expect(result.status).toBe("UNMAPPED");
      expect(result.issue).toBe("No role linked. Link a role in the Assignments page.");
      expect(result.linkedRole).toBeUndefined();
    });
  });

  describe("GET /api/ppt/slide-health route", () => {
    it("includes custom slide with its linked role in health rows (SC1)", async () => {
      // 1. Role mappings query includes custom_slide_announcement
      mocks.mappings.mockResolvedValue([
        {
          slideId: "custom_slide_announcement",
          roleDefinition: {
            id: "role-vp",
            name: "Vice President",
            _count: { designations: 2 },
          },
        },
      ]);

      // 2. Custom definitions query includes custom_slide_announcement
      mocks.slideDefinitions.mockImplementation(async ({ where }: { where: { isCustom?: boolean } }) => {
        if (where?.isCustom) {
          return [
            {
              id: "uuid-custom-1",
              slideKey: "custom_slide_announcement",
              label: "VP Special Announcement",
              slideType: "STATIC",
              section: "Leadership Team",
              copyOfSlideId: null,
            },
          ];
        }
        return [];
      });

      const response = await GET(new NextRequest(`http://localhost/api/ppt/slide-health?chapterId=${chapterId}`));
      expect(response.status).toBe(200);

      const data = await response.json();
      const customRow = data.rows.find((r: { slideId: string }) => r.slideId === "custom_slide_announcement");

      expect(customRow).toBeDefined();
      expect(customRow).toMatchObject({
        slideId: "custom_slide_announcement",
        label: "VP Special Announcement",
        status: "OK",
        linkedRole: {
          id: "role-vp",
          name: "Vice President",
          memberCount: 2,
        },
      });
    });

    it.each(["DESIGNATION", "STATIC"] as const)("shows 'No role linked' for unlinked custom %s slide (SC2)", async (slideType) => {
      mocks.mappings.mockResolvedValue([]);
      mocks.slideDefinitions.mockImplementation(async ({ where }: { where: { isCustom?: boolean } }) => {
        if (where?.isCustom) {
          return [
            {
              id: "uuid-custom-2",
              slideKey: "custom_slide_unlinked",
              label: "Unlinked Role Custom",
              slideType,
              section: "Leadership Team",
              copyOfSlideId: null,
            },
          ];
        }
        return [];
      });

      const response = await GET(new NextRequest(`http://localhost/api/ppt/slide-health?chapterId=${chapterId}`));
      expect(response.status).toBe(200);
      const data = await response.json();
      const customRow = data.rows.find((r: { slideId: string }) => r.slideId === "custom_slide_unlinked");

      expect(customRow).toBeDefined();
      expect(customRow).toMatchObject({
        slideId: "custom_slide_unlinked",
        type: slideType,
        status: "UNMAPPED",
        issue: "No role linked. Link a role in the Assignments page.",
      });
      expect(customRow.linkedRole).toBeUndefined();
    });
  });
});
