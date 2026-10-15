import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorize: vi.fn(),
  mappings: vi.fn(),
  loadRules: vi.fn(),
  enabledMemberCards: vi.fn(),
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
    slideDefinition: { findMany: mocks.enabledMemberCards },
    chapter: { findFirst: vi.fn() },
  },
}));
vi.mock("@/lib/ppt/rules-based-counts", () => ({ loadRulesBasedCounts: mocks.loadRules }));
vi.mock("@/lib/ppt/seating-members", () => ({
  loadMemberCardRosterPreflight: mocks.memberCardPreflight,
}));

import { GET } from "./route";

const chapterId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("GET /api/ppt/slide-health", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { id: "old-sa", role: "SUPER_ADMIN" } });
    mocks.authorize.mockResolvedValue({
      ok: true,
      chapterId,
      actor: { userId: "live-reader", chapterId, capabilities: ["ppt.read"] },
    });
    mocks.mappings.mockResolvedValue([]);
    mocks.loadRules.mockResolvedValue({});
    mocks.enabledMemberCards.mockResolvedValue([]);
    mocks.memberCardPreflight.mockResolvedValue({ plannedCount: 1, zeroReason: null });
  });

  it('omits archived catalog slides and does not preflight archived member cards as enabled', async () => {
    const definitions = [
      { slideKey: 'slide_46_weekly_presentation', isEnabled: true, isArchived: true },
      { slideKey: 'slide_66_referrals_testimonials', isEnabled: true, isArchived: true },
      { slideKey: 'slide_46a_power_slots', isEnabled: true, isArchived: true },
    ];
    mocks.enabledMemberCards.mockImplementation(async ({ where }) => {
      if (where.isCustom || where.copyOfSlideId) return [];
      return definitions.filter(def => where.isArchived !== false || !def.isArchived);
    });
    const response = await GET(new NextRequest(`http://localhost/api/ppt/slide-health?chapterId=${chapterId}`));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.rows.some((row: { slideId: string }) => definitions.some(def => def.slideKey === row.slideId))).toBe(false);
    expect(mocks.memberCardPreflight).not.toHaveBeenCalled();
  });

  it("requires an explicit live chapter context before it reads any health data", async () => {
    mocks.authorize.mockResolvedValueOnce({ ok: false, status: 400, error: "An explicit chapter context is required" });

    const response = await GET(new NextRequest("http://localhost/api/ppt/slide-health"));

    expect(response.status).toBe(400);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), null, "ppt.read");
    expect(mocks.mappings).not.toHaveBeenCalled();
  });

  it("uses the requested chapter only after live ppt.read authorization", async () => {
    const response = await GET(new NextRequest(`http://localhost/api/ppt/slide-health?chapterId=${chapterId}`));

    expect(response.status).toBe(200);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "ppt.read");
    expect(mocks.mappings).toHaveBeenCalledWith(expect.objectContaining({ where: { chapterId } }));
    expect(mocks.loadRules).toHaveBeenCalledWith(chapterId);
  });

  it("does not expose health data to a revoked super-admin session", async () => {
    mocks.authorize.mockResolvedValueOnce({ ok: false, status: 403, error: "Forbidden" });

    const response = await GET(new NextRequest(`http://localhost/api/ppt/slide-health?chapterId=${chapterId}`));

    expect(response.status).toBe(403);
    expect(mocks.mappings).not.toHaveBeenCalled();
  });

  it("explains an enabled Weekly member-card section with no planned roster", async () => {
    mocks.enabledMemberCards.mockResolvedValue([
      { slideKey: "slide_46_weekly_presentation", isEnabled: true },
    ]);
    mocks.memberCardPreflight.mockResolvedValue({
      plannedCount: 0,
      zeroReason: "No active members or seated members are available for Weekly Presentation and Referrals & Testimonials.",
    });

    const response = await GET(new NextRequest(`http://localhost/api/ppt/slide-health?chapterId=${chapterId}`));
    const payload = await response.json();
    const weekly = payload.rows.find((row: { slideId: string }) => row.slideId === "slide_46_weekly_presentation");

    expect(weekly).toMatchObject({
      status: "NO_DATA",
      issue: "No active members or seated members are available for Weekly Presentation and Referrals & Testimonials.",
    });
    expect(mocks.memberCardPreflight).toHaveBeenCalledWith(chapterId);
  });

  it("preflights a default-enabled member-card section even if its row is not persisted", async () => {
    mocks.enabledMemberCards.mockResolvedValue([]);
    mocks.memberCardPreflight.mockResolvedValue({
      plannedCount: 0,
      zeroReason: "No active members or seated members are available for Weekly Presentation and Referrals & Testimonials.",
    });

    const response = await GET(new NextRequest(`http://localhost/api/ppt/slide-health?chapterId=${chapterId}`));
    const payload = await response.json();
    const weekly = payload.rows.find((row: { slideId: string }) => row.slideId === "slide_46_weekly_presentation");

    expect(weekly).toMatchObject({ status: "NO_DATA" });
    expect(mocks.memberCardPreflight).toHaveBeenCalledWith(chapterId);
  });

  it("does not preflight an explicitly disabled member-card section", async () => {
    mocks.enabledMemberCards.mockResolvedValue([
      { slideKey: "slide_46_weekly_presentation", isEnabled: false },
      { slideKey: "slide_66_referrals_testimonials", isEnabled: false },
    ]);

    await GET(new NextRequest(`http://localhost/api/ppt/slide-health?chapterId=${chapterId}`));

    expect(mocks.memberCardPreflight).not.toHaveBeenCalled();
  });

  describe.each(["catalog", "custom-key", "custom-id"])("%s mapped role active count", mappingKind => {
    const local = { chapterId, status: "ACTIVE", waitingForBni: false };
    it.each([
      { name: "inactive-only", members: [{ ...local, status: "INACTIVE" }], count: 0 },
      { name: "mixed", members: [local, { ...local, status: "INACTIVE" },
        { ...local, status: "ON_LEAVE" }], count: 1 },
      { name: "zero-active", members: [], count: 0 },
      { name: "ACTIVE WaitingForBNI", members: [{ ...local, waitingForBni: true }], count: 1 },
      { name: "foreign member", members: [{ ...local, chapterId: "another-chapter" }], count: 0 },
      { name: "foreign assignment", members: [local], assignmentChapter: "another-chapter", count: 0 },
    ])("$name yields $count holders", async ({ members, count, assignmentChapter = chapterId }) => {
      const custom = { id: "custom-uuid", slideKey: "custom_active_role", label: "Custom role",
        slideType: "STATIC", section: "Leadership Team", isCustom: true, isArchived: false,
        copyOfSlideId: null };
      const slideId = mappingKind === "catalog" ? "slide_05_title_sponsor" : custom.slideKey;
      mocks.enabledMemberCards.mockImplementation(async ({ where }) => where.isCustom ? [custom] : []);
      // Model Prisma's filtered relation count, so dropping either ownership
      // predicate or ACTIVE changes the visible HTTP result.
      mocks.mappings.mockImplementation(async ({ include }) => {
        const where = include.roleDefinition.include._count.select.designations.where;
        const eligible = members.filter(member =>
          (!where.chapterId || assignmentChapter === where.chapterId) &&
          (!where.member?.chapterId || member.chapterId === where.member.chapterId) &&
          (!where.member?.status || member.status === where.member.status));
        return [{ slideId: mappingKind === "custom-id" ? custom.id : slideId,
          roleDefinition: { id: "role-fixture", name: "Fixture role",
            _count: { designations: eligible.length } } }];
      });

      const response = await GET(new NextRequest(`http://localhost/api/ppt/slide-health?chapterId=${chapterId}`));
      expect(response.status).toBe(200);
      const payload = await response.json();
      expect(payload.rows.find((row: { slideId: string }) => row.slideId === slideId)).toMatchObject({
        status: count ? "OK" : "EMPTY_ROLE",
        linkedRole: { id: "role-fixture", name: "Fixture role", memberCount: count },
      });
    });
  });

  it("excludes archived catalog/custom role rows even when their ACTIVE count is positive", async () => {
    const definitions = [
      { id: "archived-custom", slideKey: "custom_archived_role", isCustom: true, isArchived: true },
      { id: "live-custom", slideKey: "custom_live_role", isCustom: true, isArchived: false },
      { slideKey: "slide_05_title_sponsor", isCustom: false, isArchived: true },
    ].map(definition => ({ label: "Role", slideType: "DESIGNATION", section: "Sponsors",
      copyOfSlideId: null, ...definition }));
    mocks.enabledMemberCards.mockImplementation(async ({ where }) => definitions.filter(definition =>
      (!where.isCustom || definition.isCustom) &&
      (!where.slideKey?.in || where.slideKey.in.includes(definition.slideKey)) &&
      (where.isArchived !== false || !definition.isArchived)));
    mocks.mappings.mockResolvedValue(definitions.map(definition => ({ slideId: definition.slideKey,
      roleDefinition: { id: definition.slideKey, name: "Role", _count: { designations: 3 } } })));
    const response = await GET(new NextRequest(`http://localhost/api/ppt/slide-health?chapterId=${chapterId}`));
    const payload = await response.json();
    const ids = payload.rows.map((row: { slideId: string }) => row.slideId);
    expect(ids).not.toContain("slide_05_title_sponsor");
    expect(ids).not.toContain("custom_archived_role");
    expect(ids.filter((id: string) => id.startsWith("custom_"))).toEqual(["custom_live_role"]);
    expect(payload.rows.find((row: { slideId: string }) => row.slideId === "custom_live_role"))
      .toMatchObject({ status: "OK", linkedRole: { memberCount: 3 } });
  });

});
