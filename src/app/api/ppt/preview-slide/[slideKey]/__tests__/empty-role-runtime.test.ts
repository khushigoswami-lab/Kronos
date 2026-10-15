import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const db = vi.hoisted(() => ({
  auth: vi.fn(), authorize: vi.fn(), designations: vi.fn(), emptyRoles: vi.fn(),
  definitions: vi.fn(), definition: vi.fn(), chapter: vi.fn(), members: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: db.auth }));
vi.mock("@/lib/ppt/jobs/authorization", () => ({ authorizePptChapterAction: db.authorize }));
vi.mock("@/lib/prisma", async () => {
  const { fakeThemeDb } = await import("@/lib/ppt/__tests__/fake-theme-db");
  return { prisma: {
    ...fakeThemeDb.client,
    chapterDesignation: { findMany: db.designations },
    roleDefinition: { findMany: db.emptyRoles },
    slideDefinition: { findFirst: db.definition, findMany: db.definitions },
    chapter: { findUnique: db.chapter }, member: { findMany: db.members },
  } };
});
// Exercise the real wrapper, core, config application and HTTP handlers.
// Only DB/auth, unrelated generators and the external PNG renderer are replaced.
vi.mock("@/lib/ppt", async () => ({
  buildDesignationSlides: (await import("@/lib/ppt/generators/designation")).buildDesignationSlides,
  buildRulesBasedSlides: vi.fn().mockResolvedValue([]),
  buildDataDrivenSlides: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/ppt/seating-members", () => ({ loadPublishedSeatingMembers: vi.fn().mockResolvedValue(null) }));

import { GET, POST } from "../route";
import { fakeThemeDb } from "@/lib/ppt/__tests__/fake-theme-db";
import { applyGeneratedSlideDefinitionConfig, buildChapterGeneratedSlides } from "@/lib/ppt/build-chapter-generated-slides";

const slideKey = "slide_03_success_story";
const role = { id: "role", name: "Success Story", maxPerSlide: 6, maxSlidePages: null,
  displayOrder: 1, displayMode: "COMPANY_INFO", fieldsUnderPhoto: null,
  slideMappings: [{ slideId: slideKey, templateKey: "single_person", displayOrder: 0 }] };
const departed = { id: "departed", firstName: "Departed", lastName: "Holder", status: "INACTIVE",
  company: "Old company", category: "Fixture", profile: { memberPhotoUrl: "/uploads/departed.jpg" } };
const config = { name: "Departed Holder", photo: "/uploads/departed.jpg", title: "Saved role title" };
const document = { version: 1, size: { w: 13.333, h: 7.5, unit: "in" },
  background: { type: "color", value: "#FFFFFF" }, elements: [], slots: [] };
let definition: Record<string, unknown>;
let render: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks(); fakeThemeDb.reset();
  db.auth.mockResolvedValue({ user: { id: "admin" } });
  db.authorize.mockResolvedValue({ ok: true, actor: { userId: "admin", chapterId: "fixture", permissionRevision: "r" } });
  db.chapter.mockResolvedValue({ name: "Fixture", settings: {}, isReferenceChapter: false, pptLayoutOption: "CUSTOM" });
  db.members.mockResolvedValue([]); db.emptyRoles.mockResolvedValue([]);
  db.designations.mockResolvedValue([{ roleDefinitionId: role.id, roleDefinition: role, member: departed, title: null }]);
  definition = { id: "definition", slideKey, slideType: "DESIGNATION", isCustom: false,
    isArchived: false, templateKey: "single_person", label: "Success Story", config };
  db.definition.mockImplementation(async () => definition);
  db.definitions.mockImplementation(async () => [definition]);
  render = vi.fn().mockImplementation(async () => new Response(new Uint8Array([1, 2, 3]), { status: 200 }));
  vi.stubGlobal("fetch", render);
});

describe("empty designation runtime preview fallback", () => {
  it.each([false, true])("omits saved departed fields after the last assignment is removed (zero rows=%s)", async zeroRows => {
    if (zeroRows) { db.designations.mockResolvedValue([]); db.emptyRoles.mockResolvedValue([role]); }
    const generated = await buildChapterGeneratedSlides("fixture", {});
    applyGeneratedSlideDefinitionConfig(generated.slides, [definition as { slideKey: string; config: unknown }]);
    expect(Object.keys(generated.slides)).toEqual([]);
    if (zeroRows) expect(db.emptyRoles).toHaveBeenCalledWith(expect.objectContaining({
      where: { chapterId: "fixture", slideMappings: { some: { chapterId: "fixture" } }, designations: { none: {} } },
    }));
  });

  it.each(["GET", "POST"] as const)("%s skips runtime saved-config fallback for an all-departed role", async method => {
    const params = { params: Promise.resolve({ slideKey }) };
    const response = method === "GET"
      ? await GET(new NextRequest(`http://x/api/ppt/preview-slide/${slideKey}?chapterId=fixture`), params)
      : await POST(new NextRequest(`http://x/api/ppt/preview-slide/${slideKey}`, { method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chapterId: "fixture", slideId: "definition", previewMode: "draft", document }) }), params);
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: "No active role holders" });
    expect(render).not.toHaveBeenCalled();
  });

  it.each([false, true])("custom=%s layout draft cannot bypass holder generation", async isCustom => {
    definition.isCustom = isCustom;
    const response = await POST(new NextRequest(`http://x/api/ppt/preview-slide/${slideKey}`, { method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chapterId: "fixture", slideId: "definition", previewMode: "draft", document }) }),
    { params: Promise.resolve({ slideKey }) });
    expect(response.status).toBe(404);
    expect(render).not.toHaveBeenCalled();
  });

  it.each(["GET", "POST"] as const)("%s omits a mapped role with zero rows", async method => {
    db.designations.mockResolvedValue([]); db.emptyRoles.mockResolvedValue([role]);
    const params = { params: Promise.resolve({ slideKey }) };
    const response = method === "GET"
      ? await GET(new NextRequest(`http://x/api/ppt/preview-slide/${slideKey}?chapterId=fixture`), params)
      : await POST(new NextRequest(`http://x/api/ppt/preview-slide/${slideKey}`, { method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chapterId: "fixture", slideId: "definition", previewMode: "draft", document }) }), params);
    expect(response.status).toBe(404);
    expect(render).not.toHaveBeenCalled();
  });

  it("renders only the active holder in a mixed role through the real GET route", async () => {
    db.designations.mockResolvedValue([
      { roleDefinitionId: role.id, roleDefinition: role, member: departed, title: null },
      { roleDefinitionId: role.id, roleDefinition: role,
        member: { ...departed, id: "active", firstName: "Active", status: "ACTIVE", profile: null }, title: null },
    ]);
    const response = await GET(new NextRequest(`http://x/api/ppt/preview-slide/${slideKey}?chapterId=fixture`),
      { params: Promise.resolve({ slideKey }) });
    expect(response.status).toBe(200);
    const payload = JSON.parse(render.mock.calls[0][1].body as string);
    expect(payload.data.name).toBe("Active Holder");
    expect(JSON.stringify(payload.data)).not.toContain("Departed");
    expect(JSON.stringify(payload.data)).not.toContain("departed.jpg");
  });

  it("retains factual saved config when there is no role mapping", async () => {
    db.designations.mockResolvedValue([]);
    definition.config = { name: "Configured Guest", photo: "/uploads/guest.jpg" };
    const response = await GET(new NextRequest(`http://x/api/ppt/preview-slide/${slideKey}?chapterId=fixture`),
      { params: Promise.resolve({ slideKey }) });
    expect(response.status).toBe(200);
    expect(JSON.parse(render.mock.calls[0][1].body as string).data).toMatchObject({ name: "Configured Guest" });
  });
});
