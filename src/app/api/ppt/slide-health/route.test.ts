import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { SLIDE_CATALOG } from "@/lib/ppt-slides";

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

  it("returns the linked role and OK health for a custom DESIGNATION slide", async () => {
    mocks.enabledMemberCards.mockResolvedValue([
      {
        slideKey: "slide_custom_1791279488892",
        label: "Test Annoucement",
        slideType: "DESIGNATION",
        section: "Announcements",
        templateKey: "single_person",
      },
    ]);
    mocks.mappings.mockResolvedValue([
      {
        slideId: "slide_custom_1791279488892",
        roleDefinition: {
          id: "role-test",
          name: "Test",
          isActive: true,
          _count: { designations: 1 },
        },
      },
    ]);

    const response = await GET(new NextRequest(`http://localhost/api/ppt/slide-health?chapterId=${chapterId}`));
    const payload = await response.json();

    expect(payload.rows).toContainEqual(expect.objectContaining({
      slideId: "slide_custom_1791279488892",
      label: "Test Annoucement",
      type: "DESIGNATION",
      status: "OK",
      linkedRole: { id: "role-test", name: "Test", memberCount: 1 },
    }));
  });

  it("keeps every built-in health row identical to the catalog contract", async () => {
    const response = await GET(new NextRequest(`http://localhost/api/ppt/slide-health?chapterId=${chapterId}`));
    const payload = await response.json();

    expect(payload.rows).toHaveLength(SLIDE_CATALOG.length);
    expect(payload.rows.map((row: { slideId: string; label: string; type: string; section: string }) => ({
      slideId: row.slideId,
      label: row.label,
      type: row.type,
      section: row.section,
    }))).toEqual(SLIDE_CATALOG.map((spec) => ({
      slideId: spec.id,
      label: spec.label,
      type: spec.type,
      section: spec.section,
    })));
  });

  it("does not warn about an unmapped custom STATIC slide", async () => {
    mocks.enabledMemberCards.mockResolvedValue([
      {
        slideKey: "slide_custom_static",
        label: "Sponsor Artwork",
        slideType: "STATIC",
        section: "Sponsors",
        templateKey: "image_slide",
        isEnabled: true,
      },
    ]);

    const response = await GET(new NextRequest(`http://localhost/api/ppt/slide-health?chapterId=${chapterId}`));
    const payload = await response.json();

    expect(payload.rows).toContainEqual(expect.objectContaining({
      slideId: "slide_custom_static",
      label: "Sponsor Artwork",
      type: "STATIC",
      status: "OK",
    }));
  });

});
