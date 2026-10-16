import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { RoleSlideLinkError } from "@/lib/ppt/role-slide-link-preview";
import { createManagedLayoutDocument } from "@/lib/ppt/managed-layout-catalog";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  findSlide: vi.fn(),
  findChapter: vi.fn(),
  findFirstChapter: vi.fn(),
  findTheme: vi.fn(),
  findAssets: vi.fn(),
  findMasterLayout: vi.fn(),
  findMasterLayouts: vi.fn(),
  findNamedLayout: vi.fn(),
  buildChapterGeneratedSlides: vi.fn(),
  applyGeneratedSlideDefinitionConfig: vi.fn(),
  authorizePptChapterAction: vi.fn(),
  authorizeChapterAction: vi.fn(),
  buildReviewedDraftRoleMappingSlides: vi.fn(),
  findSlides: vi.fn(), findMappings: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  authorizePptChapterAction: mocks.authorizePptChapterAction,
}));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mocks.authorizeChapterAction,
}));
vi.mock("@/lib/ppt/draft-role-mapping-preview", () => ({
  buildReviewedDraftRoleMappingSlides: mocks.buildReviewedDraftRoleMappingSlides,
}));
vi.mock("@/lib/ppt/build-chapter-generated-slides", () => ({
  buildChapterGeneratedSlides: mocks.buildChapterGeneratedSlides,
  applyGeneratedSlideDefinitionConfig: mocks.applyGeneratedSlideDefinitionConfig,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    slideDefinition: { findFirst: mocks.findSlide, findMany: mocks.findSlides },
    roleSlideMapping: { findMany: mocks.findMappings },
    chapter: { findUnique: mocks.findChapter, findFirst: mocks.findFirstChapter },
    chapterTheme: { findUnique: mocks.findTheme },
    layoutAsset: { findMany: mocks.findAssets },
    masterLayout: {
      findUnique: mocks.findMasterLayout,
      findFirst: mocks.findNamedLayout,
      findMany: mocks.findMasterLayouts,
    },
  },
}));

import { GET, POST } from "../route";
import { getPptLayoutPresetDocument } from "@/lib/ppt/layout-options";

const document = {
  version: 1,
  size: { w: 13.333, h: 7.5, unit: "in" },
  background: { type: "color", value: "#FFFFFF" },
  elements: [],
  slots: [],
};

function request(body: Record<string, unknown>, pathKey = "welcome") {
  return new NextRequest(`http://x/api/ppt/preview-slide/${pathKey}`, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

describe("POST /api/ppt/preview-slide/[slideKey]", () => {
  it.each(["bni-video-branded-large", "bni-video-full-slide"])("resolves managed %s for an unsaved reference-chapter preview", async id => {
    mocks.findChapter.mockResolvedValueOnce({isReferenceChapter:true,name:"Chapter A",tagline:"Grow",meetingDay:"WEDNESDAY"});
    mocks.findSlide.mockResolvedValueOnce({slideKey:"welcome",slideType:"STATIC",isArchived:false,isCustom:true,templateKey:"video",label:"Video",config:{title:"Meeting video"}});
    mocks.findTheme.mockResolvedValueOnce({headerEnabled:false,headerHeightIn:1,headerText:"Chapter header",footerEnabled:false,footerHeightIn:0.5,footerText:"Chapter footer"});
    const render = vi.fn<(url:RequestInfo|URL,init?:RequestInit)=>Promise<Response>>().mockResolvedValue(new Response(new ArrayBuffer(3),{status:200}));
    vi.stubGlobal("fetch",render);
    const draft = createManagedLayoutDocument(id);
    const response = await POST(request({chapterId:"chapter-a",slideId:"slide-owned",previewMode:"draft",document:draft}),{params:Promise.resolve({slideKey:"welcome"})});
    expect(response.status).toBe(200);
    const resolved = JSON.parse(render.mock.calls[0][1]!.body as string).resolved_layouts.welcome;
    const video = resolved.slots.find((slot:{name:string})=>slot.name==="video_path");
    if (id.endsWith("full-slide")) {
      expect(resolved.elements).toEqual([]);
      expect(video.bbox).toEqual({x:0,y:0,w:13.333,h:7.5});
      expect(resolved.background).toEqual({type:"color",value:"#000000"});
    } else {
      expect(resolved.elements.some((element:{id:string})=>element.id==="chapter-theme-header-text")).toBe(true);
      expect(video.bbox.y).toBeGreaterThanOrEqual(1);
      expect(video.bbox.y+video.bbox.h).toBeLessThanOrEqual(7);
    }
  });

  it("refuses impossible managed branding before rendering an unsaved preview", async () => {
    mocks.findSlide.mockResolvedValueOnce({slideKey:"welcome",slideType:"STATIC",isArchived:false,isCustom:true,templateKey:"video",label:"Video",config:{}});
    mocks.findTheme.mockResolvedValueOnce({headerEnabled:true,headerHeightIn:4,footerEnabled:true,footerHeightIn:4});
    const render=vi.fn();vi.stubGlobal("fetch",render);
    const response=await POST(request({chapterId:"chapter-a",slideId:"slide-owned",previewMode:"draft",document:createManagedLayoutDocument("bni-video-centred")}),{params:Promise.resolve({slideKey:"welcome"})});
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/content area|header|footer/i);
    expect(render).not.toHaveBeenCalled();
  });
  it("renders a new role's owned effective template with empty data, without a persisted role or member lookup", async () => {
    mocks.findSlide.mockResolvedValue({ slideKey: "welcome", slideType: "DESIGNATION", isArchived: false, isCustom: true, templateKey: "single_person", label: "Owned designation", config: {} });
    mocks.findSlides.mockResolvedValue([{ slideKey: "welcome", slideType: "DESIGNATION", isArchived: false }]); mocks.findMappings.mockResolvedValue([]);
    mocks.findChapter.mockResolvedValueOnce({ isReferenceChapter: false, name: "Chapter A", tagline: "Grow", meetingDay: "WEDNESDAY", pptLayoutOption: "CUSTOM", activeLayoutSnapshot: document });
    const render = vi.fn<(url: RequestInfo | URL, init?: RequestInit) => Promise<Response>>().mockResolvedValue(new Response(new ArrayBuffer(3), { status: 200 })); vi.stubGlobal("fetch", render);
    const response = await POST(request({ chapterId: "chapter-a", slideId: "slide-owned", previewMode: "draft", proposedNewRole: { metadata: { name: "New sponsor", allowMultiple: true, frequency: "WEEKLY" }, mappings: [{ slideId: "welcome", templateKey: "sponsor_card", displayOrder: 0, displayMode: "COMPANY_INFO" }], slideKey: "welcome", templateKey: "sponsor_card" } }), { params: Promise.resolve({ slideKey: "welcome" }) });
    expect(response.status).toBe(200); expect(mocks.authorizeChapterAction).toHaveBeenCalledWith(expect.anything(), "chapter-a", "assignments.manage");
    expect(mocks.buildChapterGeneratedSlides).not.toHaveBeenCalled(); expect(mocks.buildReviewedDraftRoleMappingSlides).not.toHaveBeenCalled();
    const payload = JSON.parse(render.mock.calls[0][1]!.body as string); expect(payload.data).toEqual({}); expect(payload.customSlideDef.template).toBe("sponsor_card"); expect(payload.resolved_layouts.welcome.templateKey).toBe("sponsor_card");
    expect(response.headers.get("X-Ppt-Preview-Content")).toBe("unassigned-template");
    expect(payload).not.toHaveProperty("linked_layout_keys");
    expect(mocks.findNamedLayout).not.toHaveBeenCalled();
  });
  it("renders sponsor sequence empty chrome without changing its selected mapping or inventing a unit", async () => {
    mocks.findSlide.mockResolvedValue({ slideKey: "welcome", slideType: "DESIGNATION", isArchived: false, isCustom: true, templateKey: "single_person", label: "Owned sequence", config: {} });
    mocks.findSlides.mockResolvedValue([{ slideKey: "welcome", slideType: "DESIGNATION", isArchived: false }]); mocks.findMappings.mockResolvedValue([]); mocks.findChapter.mockResolvedValueOnce({ isReferenceChapter: false, name: "Chapter A", tagline: "Grow", meetingDay: "WEDNESDAY", pptLayoutOption: "CUSTOM", activeLayoutSnapshot: document });
    const render = vi.fn<(url: RequestInfo | URL, init?: RequestInit) => Promise<Response>>().mockResolvedValue(new Response(new ArrayBuffer(3), { status: 200 })); vi.stubGlobal("fetch", render);
    const response = await POST(request({ chapterId: "chapter-a", slideId: "slide-owned", previewMode: "draft", proposedNewRole: { metadata: { name: "Sponsor", allowMultiple: true, frequency: "WEEKLY" }, mappings: [{ slideId: "welcome", templateKey: "sponsor_video_sequence", displayOrder: 0, displayMode: "COMPANY_INFO" }], slideKey: "welcome", templateKey: "sponsor_video_sequence" } }), { params: Promise.resolve({ slideKey: "welcome" }) });
    expect(response.status).toBe(200); const payload = JSON.parse(render.mock.calls[0][1]!.body as string);
    expect(payload.customSlideDef.template).toBe("title_only"); expect(payload.data).toEqual({}); expect(payload.resolved_layouts.welcome.templateKey).toBe("sponsor_video_sequence");
    expect(response.headers.get("X-Ppt-Preview-Template")).toBe("sponsor_video_sequence"); expect(mocks.buildChapterGeneratedSlides).not.toHaveBeenCalled(); expect(mocks.buildReviewedDraftRoleMappingSlides).not.toHaveBeenCalled();
    expect(payload).not.toHaveProperty("linked_layout_keys");
  });
  it.each(["foreign", "archived", "static", "owned"])("rejects a %s mapping anywhere in a new role's complete set before rendering", async (failure) => {
    mocks.findSlide.mockResolvedValue({ slideKey: "welcome", slideType: "DESIGNATION", isArchived: false, isCustom: true, templateKey: "single_person", label: "Owned", config: {} });
    const selected = { slideKey: "welcome", slideType: "DESIGNATION", isArchived: false };
    const second = { slideKey: "second", slideType: failure === "static" ? "STATIC" : "DESIGNATION", isArchived: failure === "archived" };
    mocks.findSlides.mockResolvedValue(failure === "foreign" ? [selected] : [selected, second]); mocks.findMappings.mockResolvedValue(failure === "owned" ? [{ slideId: "second" }] : []);
    const render = vi.fn(); vi.stubGlobal("fetch", render);
    const response = await POST(request({ chapterId: "chapter-a", slideId: "slide-owned", previewMode: "draft", proposedNewRole: { metadata: { name: "New sponsor", allowMultiple: true, frequency: "WEEKLY" }, mappings: ["welcome", "second"].map((slideId) => ({ slideId, templateKey: "sponsor_card", displayOrder: 0, displayMode: "COMPANY_INFO" })), slideKey: "welcome", templateKey: "sponsor_card" } }), { params: Promise.resolve({ slideKey: "welcome" }) });
    expect(response.status).toBe(failure === "owned" ? 409 : 404); expect(render).not.toHaveBeenCalled(); expect(mocks.buildChapterGeneratedSlides).not.toHaveBeenCalled();
  });
  it("rejects invented identity or caller layout in new-role mode before domain reads", async () => {
    const render = vi.fn(); vi.stubGlobal("fetch", render);
    const proposedNewRole = { metadata: { name: "New sponsor", allowMultiple: true, frequency: "WEEKLY" }, roleId: "invented", mappings: [{ slideId: "welcome", templateKey: "sponsor_card", displayOrder: 0, displayMode: "COMPANY_INFO" }], slideKey: "welcome", templateKey: "sponsor_card" };
    const response = await POST(request({ chapterId: "chapter-a", slideId: "slide-owned", previewMode: "draft", proposedNewRole, document }), { params: Promise.resolve({ slideKey: "welcome" }) });
    expect(response.status).toBe(400); expect(mocks.findSlide).not.toHaveBeenCalled(); expect(mocks.findSlides).not.toHaveBeenCalled(); expect(render).not.toHaveBeenCalled();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { id: "user-a", role: "SUPER_ADMIN", chapterId: null } });
    const actor = {
      userId: "user-a",
      role: "SUPER_ADMIN",
      chapterId: "chapter-a",
      memberId: null,
      capabilities: ["ppt.edit", "assignments.manage"],
      permissionRevision: "live-revision",
    };
    mocks.authorizePptChapterAction.mockResolvedValue({ ok: true, chapterId: "chapter-a", actor });
    mocks.authorizeChapterAction.mockResolvedValue({ ok: true, actor });
    mocks.buildReviewedDraftRoleMappingSlides.mockImplementation(
      async ({ proposedRoleMapping }: { proposedRoleMapping: unknown }) => {
        if (
          !proposedRoleMapping ||
          typeof proposedRoleMapping !== "object" ||
          typeof (proposedRoleMapping as { previewToken?: unknown }).previewToken !== "string"
        ) {
          throw new RoleSlideLinkError("Invalid reviewed role mapping preview", 400);
        }
        return { welcome: { name: "Reviewed role data" } };
      },
    );
    mocks.findSlide.mockResolvedValue({
      slideKey: "welcome",
      slideType: "STATIC",
      isCustom: false,
      templateKey: "welcome",
      label: "Welcome",
      config: {},
    });
    mocks.findChapter.mockResolvedValue({
      isReferenceChapter: false,
      name: "Chapter A",
      tagline: "Grow",
      meetingDay: "WEDNESDAY",
    });
    mocks.findTheme.mockResolvedValue(null);
    mocks.findFirstChapter.mockResolvedValue({ id: "chapter-a" });
    mocks.findAssets.mockResolvedValue([]);
    mocks.findMasterLayout.mockResolvedValue(null);
    mocks.findMasterLayouts.mockResolvedValue([]);
    mocks.findNamedLayout.mockResolvedValue(null);
    mocks.buildChapterGeneratedSlides.mockResolvedValue({
      slides: { welcome: { chapter_name: "Chapter A generated", marker: "chapter-a" } },
      warnings: [],
    });
  });

  it.each(["", "?chapterId=%20%20"])(
    "rejects a normal preview without explicit chapter context before any lookup or rendering (%s)",
    async (query) => {
      const render = vi.fn(async () => new Response(new ArrayBuffer(3), { status: 200 }));
      vi.stubGlobal("fetch", render);
      const response = await GET(
        new NextRequest(`http://x/api/ppt/preview-slide/welcome${query}`),
        { params: Promise.resolve({ slideKey: "welcome" }) },
      );
      expect(response.status).toBe(400);
      expect(mocks.findFirstChapter).not.toHaveBeenCalled();
      expect(mocks.findChapter).not.toHaveBeenCalled();
      expect(mocks.findSlide).not.toHaveBeenCalled();
      expect(mocks.findTheme).not.toHaveBeenCalled();
      expect(mocks.findAssets).not.toHaveBeenCalled();
      expect(render).not.toHaveBeenCalled();
    },
  );

  it("rejects a foreign normal preview before slide, layout, asset, or renderer work", async () => {
    mocks.authorizePptChapterAction.mockResolvedValueOnce({
      ok: false,
      status: 403,
      error: "Forbidden",
    });
    const render = vi.fn(async () => new Response(new ArrayBuffer(3), { status: 200 }));
    vi.stubGlobal("fetch", render);

    const response = await GET(
      new NextRequest("http://x/api/ppt/preview-slide/welcome?chapterId=chapter-b"),
      { params: Promise.resolve({ slideKey: "welcome" }) },
    );

    expect(response.status).toBe(403);
    expect(mocks.authorizePptChapterAction).toHaveBeenCalledWith(
      expect.objectContaining({ user: expect.objectContaining({ id: "user-a" }) }),
      "chapter-b",
      "ppt.read",
    );
    expect(mocks.findSlide).not.toHaveBeenCalled();
    expect(mocks.findChapter).not.toHaveBeenCalled();
    expect(mocks.findAssets).not.toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
  });

  it("rejects a foreign draft before slide, layout, asset, or renderer work", async () => {
    mocks.authorizePptChapterAction.mockResolvedValueOnce({
      ok: false,
      status: 403,
      error: "Forbidden",
    });
    const render = vi.fn(async () => new Response(new ArrayBuffer(3), { status: 200 }));
    vi.stubGlobal("fetch", render);

    const response = await POST(
      request({ chapterId: "chapter-b", slideId: "slide-b", document, previewMode: "draft" }),
      { params: Promise.resolve({ slideKey: "welcome" }) },
    );

    expect(response.status).toBe(403);
    expect(mocks.authorizePptChapterAction).toHaveBeenCalledWith(
      expect.objectContaining({ user: expect.objectContaining({ id: "user-a" }) }),
      "chapter-b",
      "ppt.edit",
    );
    expect(mocks.findSlide).not.toHaveBeenCalled();
    expect(mocks.findChapter).not.toHaveBeenCalled();
    expect(mocks.findAssets).not.toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
  });

  it("rejects a raw proposed role/template selector before any renderer work", async () => {
    const render = vi.fn(async () => new Response(new ArrayBuffer(3), { status: 200 }));
    vi.stubGlobal("fetch", render);

    const response = await POST(
      request({
        chapterId: "chapter-a",
        slideId: "slide-a",
        document,
        previewMode: "draft",
        proposedRoleMapping: {
          roleId: "11111111-1111-4111-8111-111111111111",
          slideKey: "slide_04_president_announcement_1",
          templateKey: "sponsor_card",
        },
      }),
      { params: Promise.resolve({ slideKey: "welcome" }) },
    );

    expect(response.status).toBe(400);
    expect(render).not.toHaveBeenCalled();
  });

  it("requires the live assignments.manage guard before a reviewed role-mapping preview lookup", async () => {
    mocks.authorizeChapterAction.mockResolvedValueOnce({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });
    const render = vi.fn(async () => new Response(new ArrayBuffer(3), { status: 200 }));
    vi.stubGlobal("fetch", render);

    const response = await POST(
      request({
        chapterId: "chapter-a",
        slideId: "slide-a",
        document,
        previewMode: "draft",
        proposedRoleMapping: {
          previewToken: "reviewed-token",
          operations: [],
          confirmedRoleIds: [],
          roleId: "11111111-1111-4111-8111-111111111111",
          slideKey: "welcome",
          templateKey: "sponsor_card",
        },
      }),
      { params: Promise.resolve({ slideKey: "welcome" }) },
    );

    expect(response.status).toBe(403);
    expect(mocks.authorizeChapterAction).toHaveBeenCalledWith(
      expect.objectContaining({ user: expect.objectContaining({ id: "user-a" }) }),
      "chapter-a",
      "assignments.manage",
    );
    expect(mocks.findSlide).not.toHaveBeenCalled();
    expect(mocks.buildReviewedDraftRoleMappingSlides).not.toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
  });

  it("passes a signed reviewed mapping through the live ppt and roles actor gates", async () => {
    let payload: Record<string, unknown> | null = null;
    global.fetch = vi.fn(async (_url: string, init?: RequestInit) => {
      payload = JSON.parse(String(init?.body));
      return new Response(new ArrayBuffer(3), { status: 200 });
    }) as typeof fetch;
    const proposedRoleMapping = {
      previewToken: "reviewed-token",
      operations: [],
      confirmedRoleIds: [],
      roleId: "11111111-1111-4111-8111-111111111111",
      slideKey: "welcome",
      templateKey: "sponsor_card",
    };

    const response = await POST(
      request({
        chapterId: "chapter-a",
        slideId: "slide-a",
        document,
        previewMode: "draft",
        proposedRoleMapping,
      }),
      { params: Promise.resolve({ slideKey: "welcome" }) },
    );

    expect(response.status).toBe(200);
    expect(mocks.authorizePptChapterAction).toHaveBeenCalledWith(
      expect.anything(),
      "chapter-a",
      "ppt.edit",
    );
    expect(mocks.authorizeChapterAction).toHaveBeenCalledWith(
      expect.anything(),
      "chapter-a",
      "assignments.manage",
    );
    expect(mocks.buildReviewedDraftRoleMappingSlides).toHaveBeenCalledWith(
      expect.objectContaining({
        chapterId: "chapter-a",
        routeSlide: expect.objectContaining({ slideKey: "welcome" }),
        proposedRoleMapping,
      }),
    );
    expect(payload).toMatchObject({ data: { name: "Reviewed role data" } });
    expect(payload).not.toHaveProperty("linked_layout_keys");
  });

  it("uses the saved current chapter layout when a reviewed mapping has no draft document", async () => {
    mocks.findChapter.mockResolvedValueOnce({
      isReferenceChapter: false,
      name: "Chapter A",
      tagline: "Grow",
      meetingDay: "WEDNESDAY",
      pptLayoutOption: "CUSTOM",
      activeLayoutSnapshot: document,
    });
    let payload: Record<string, unknown> | null = null;
    global.fetch = vi.fn(async (_url: string, init?: RequestInit) => {
      payload = JSON.parse(String(init?.body));
      return new Response(new ArrayBuffer(3), { status: 200 });
    }) as typeof fetch;

    const response = await POST(
      request({
        chapterId: "chapter-a",
        slideId: "slide-a",
        previewMode: "draft",
        proposedRoleMapping: {
          previewToken: "reviewed-token",
          operations: [],
          confirmedRoleIds: [],
          roleId: "11111111-1111-4111-8111-111111111111",
          slideKey: "welcome",
          templateKey: "sponsor_card",
        },
      }),
      { params: Promise.resolve({ slideKey: "welcome" }) },
    );

    expect(response.status).toBe(200);
    if (!payload) throw new Error("Expected preview payload");
    expect(payload).toMatchObject({
      resolved_layouts: {
        welcome: { ...document, templateKey: "welcome" },
      },
      data: { name: "Reviewed role data" },
    });
    expect(payload).not.toHaveProperty("linked_layout_keys");
  });

  it("uses an applied slide snapshot instead of a later editable master save for a document-less reviewed mapping", async () => {
    const appliedDocument = {
      ...document,
      background: { type: "color", value: "#0F766E" },
    };
    const laterEditableDocument = {
      ...document,
      background: { type: "color", value: "#B91C1C" },
    };
    mocks.findSlide.mockResolvedValueOnce({
      slideKey: "welcome",
      slideType: "DESIGNATION",
      isCustom: false,
      isArchived: false,
      templateKey: "sponsor_card",
      label: "President",
      config: {},
      masterLayoutId: "layout-a",
      appliedLayoutSnapshot: appliedDocument,
    });
    mocks.findMasterLayout.mockResolvedValue({
      chapterId: "chapter-a",
      document: laterEditableDocument,
    });
    const payloads: Array<Record<string, any>> = [];
    global.fetch = vi.fn(async (_url: string, init?: RequestInit) => {
      payloads.push(JSON.parse(String(init?.body)));
      return new Response(new ArrayBuffer(3), { status: 200 });
    }) as typeof fetch;

    const response = await POST(
      request({
        chapterId: "chapter-a",
        slideId: "slide-a",
        previewMode: "draft",
        proposedRoleMapping: {
          previewToken: "reviewed-token",
          operations: [],
          confirmedRoleIds: [],
          roleId: "11111111-1111-4111-8111-111111111111",
          slideKey: "welcome",
          templateKey: "sponsor_card",
        },
      }),
      { params: Promise.resolve({ slideKey: "welcome" }) },
    );

    expect(response.status).toBe(200);
    expect(payloads[0]?.resolved_layouts.welcome.background.value).toBe("#0F766E");
    expect(mocks.findMasterLayout).not.toHaveBeenCalled();
  });

  it("keeps a document mandatory for an ordinary layout draft", async () => {
    const render = vi.fn(async () => new Response(new ArrayBuffer(3), { status: 200 }));
    vi.stubGlobal("fetch", render);

    const response = await POST(
      request({ chapterId: "chapter-a", slideId: "slide-a", previewMode: "draft" }),
      { params: Promise.resolve({ slideKey: "welcome" }) },
    );

    expect(response.status).toBe(400);
    expect(mocks.findSlide).not.toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
  });

  it("hides a foreign saved layout before a document-less reviewed mapping can render", async () => {
    mocks.findSlide.mockResolvedValueOnce({
      slideKey: "welcome",
      slideType: "DESIGNATION",
      isCustom: false,
      isArchived: false,
      templateKey: "sponsor_card",
      label: "President",
      config: {},
      masterLayoutId: "layout-b",
    });
    mocks.findMasterLayout.mockResolvedValueOnce({
      chapterId: "chapter-b",
      document,
    });
    const render = vi.fn(async () => new Response(new ArrayBuffer(3), { status: 200 }));
    vi.stubGlobal("fetch", render);

    const response = await POST(
      request({
        chapterId: "chapter-a",
        slideId: "slide-a",
        previewMode: "draft",
        proposedRoleMapping: {
          previewToken: "reviewed-token",
          operations: [],
          confirmedRoleIds: [],
          roleId: "11111111-1111-4111-8111-111111111111",
          slideKey: "welcome",
          templateKey: "sponsor_card",
        },
      }),
      { params: Promise.resolve({ slideKey: "welcome" }) },
    );

    expect(response.status).toBe(404);
    expect(mocks.buildReviewedDraftRoleMappingSlides).not.toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
  });

  it("does not render when current reviewed mapping proof is stale", async () => {
    mocks.buildReviewedDraftRoleMappingSlides.mockRejectedValueOnce(
      new RoleSlideLinkError("Default suggestions changed. Refresh the review.", 409),
    );
    const render = vi.fn(async () => new Response(new ArrayBuffer(3), { status: 200 }));
    vi.stubGlobal("fetch", render);

    const response = await POST(
      request({
        chapterId: "chapter-a",
        slideId: "slide-a",
        document,
        previewMode: "draft",
        proposedRoleMapping: {
          previewToken: "reviewed-token",
          operations: [],
          confirmedRoleIds: [],
          roleId: "11111111-1111-4111-8111-111111111111",
          slideKey: "welcome",
          templateKey: "sponsor_card",
        },
      }),
      { params: Promise.resolve({ slideKey: "welcome" }) },
    );

    expect(response.status).toBe(409);
    expect(render).not.toHaveBeenCalled();
  });

  it("renders a validated draft in memory and makes no persistence request", async () => {
    let payload: Record<string, unknown> | null = null;
    global.fetch = vi.fn(async (_url: string, init?: RequestInit) => {
      payload = JSON.parse(String(init?.body));
      return new Response(new ArrayBuffer(3), { status: 200 });
    }) as typeof fetch;

    const response = await POST(
      request({ chapterId: "chapter-a", slideId: "slide-a", document, previewMode: "draft" }),
      { params: Promise.resolve({ slideKey: "welcome" }) },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Ppt-Preview-Mode")).toBe("draft");
    expect(payload).toMatchObject({
      chapter_id: "chapter-a",
      previewMode: "draft",
      resolved_layouts: { welcome: { ...document, templateKey: "welcome" } },
      linked_layout_keys: ["welcome"],
    });
  });

  it("uses the same chapter-scoped generated facts for a draft preview", async () => {
    let payload: Record<string, unknown> | null = null;
    global.fetch = vi.fn(async (_url: string, init?: RequestInit) => {
      payload = JSON.parse(String(init?.body));
      return new Response(new ArrayBuffer(3), { status: 200 });
    }) as typeof fetch;

    const response = await POST(
      request({ chapterId: "chapter-a", slideId: "slide-a", document, previewMode: "draft" }),
      { params: Promise.resolve({ slideKey: "welcome" }) },
    );

    expect(response.status).toBe(200);
    expect(mocks.buildChapterGeneratedSlides).toHaveBeenCalledWith("chapter-a", {});
    expect(payload).toMatchObject({
      data: expect.objectContaining({ marker: "chapter-a", chapter_name: "Chapter A" }),
    });
  });
  it("uses the concrete chapter preset for a compatible title-only preview instead of a stale custom snapshot", async () => {
    const slideKey = "slide_45_weekly_presentation_title";
    mocks.findSlide.mockResolvedValueOnce({
      slideKey,
      slideType: "DATA_DRIVEN",
      isCustom: false,
      templateKey: "title_only",
      label: "Weekly Presentation",
      config: {},
      masterLayoutId: null,
      appliedLayoutSnapshot: null,
    });
    mocks.buildChapterGeneratedSlides.mockResolvedValueOnce({
      slides: { [slideKey]: { title: "Weekly Presentation", marker: "chapter-a" } },
      warnings: [],
    });
    mocks.findChapter.mockResolvedValueOnce({
      isReferenceChapter: false,
      name: "Chapter A",
      tagline: "Grow",
      meetingDay: "WEDNESDAY",
      pptLayoutOption: "EXECUTIVE_VIEW",
      activeLayoutSnapshot: { ...document, background: { type: "color", value: "#FF0000" } },
    });
    let payload: Record<string, unknown> | null = null;
    global.fetch = vi.fn(async (_url: string, init?: RequestInit) => {
      payload = JSON.parse(String(init?.body));
      return new Response(new ArrayBuffer(3), { status: 200 });
    }) as typeof fetch;

    const response = await GET(
      new NextRequest(`http://x/api/ppt/preview-slide/${slideKey}?chapterId=chapter-a`),
      { params: Promise.resolve({ slideKey }) },
    );

    expect(response.status).toBe(200);
    expect(payload).not.toBeNull();
    if (!payload) throw new Error("Expected preview payload");
    const captured = payload as {
      resolved_layouts: Record<string, unknown>;
    };
    expect(captured.resolved_layouts[slideKey]).toEqual({
      ...getPptLayoutPresetDocument("EXECUTIVE_VIEW"),
      templateKey: "title_only",
    });
    expect(payload).toMatchObject({
      slideKey,
      data: { title: "Weekly Presentation", marker: "chapter-a" },
      linked_layout_keys: [slideKey],
      resolved_layouts: { [slideKey]: { background: { type: "color", value: "#0B1220" } } },
    });
    expect(mocks.buildChapterGeneratedSlides).toHaveBeenCalledWith("chapter-a", {});
    expect(vi.mocked(global.fetch).mock.calls.map(([url]) => String(url))).not.toEqual(
      expect.arrayContaining([expect.stringContaining("/meeting-data")]),
    );
  });

  it("keeps builtin welcome data and chapter branding when the concrete preset has incompatible slots", async () => {
    mocks.findChapter.mockResolvedValueOnce({
      isReferenceChapter: false,
      name: "Chapter A",
      tagline: "Grow",
      meetingDay: "WEDNESDAY",
      pptLayoutOption: "EXECUTIVE_VIEW",
      activeLayoutSnapshot: { ...document, background: { type: "color", value: "#FF0000" } },
    });
    mocks.findTheme.mockResolvedValueOnce({
      colorPrimary: "#3B48AE",
      settings: { chromeMode: "BASE_LAYOUT", fontFamily: "Arial" },
    });
    const payloads: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      payloads.push(JSON.parse(String(init?.body)));
      return new Response(new ArrayBuffer(3), { status: 200 });
    }));

    const response = await GET(
      new NextRequest("http://x/api/ppt/preview-slide/welcome?chapterId=chapter-a"),
      { params: Promise.resolve({ slideKey: "welcome" }) },
    );

    expect(response.status).toBe(200);
    expect(payloads).toHaveLength(1);
    const payload = payloads[0];
    expect(payload).not.toHaveProperty("resolved_layouts");
    expect(payload).not.toHaveProperty("linked_layout_keys");
    expect(payload).toMatchObject({
      slideKey: "welcome",
      data: { chapter_name: "Chapter A", tagline: "Grow", marker: "chapter-a" },
      chapter_theme: {
        chromeMode: "BASE_LAYOUT",
        fontFamily: "Arial",
        palette: { primary: "#3B48AE" },
      },
    });
    expect(mocks.buildChapterGeneratedSlides).toHaveBeenCalledWith("chapter-a", {});
  });

  it("uses the selected generated overflow page for normal preview without reading shared service state", async () => {
    mocks.findSlide.mockResolvedValueOnce({
      slideKey: "slide_37_champions",
      slideType: "RULES_BASED",
      isCustom: false,
      templateKey: "champions_auto",
      label: "Champions",
      config: {},
    });
    mocks.buildChapterGeneratedSlides.mockResolvedValueOnce({
      slides: {
        slide_37_champions: { marker: "base-page" },
        slide_37_champions__2: { marker: "overflow-page" },
      },
      warnings: [],
    });
    let payload: Record<string, unknown> | null = null;
    global.fetch = vi.fn(async (_url: string, init?: RequestInit) => {
      payload = JSON.parse(String(init?.body));
      return new Response(new ArrayBuffer(3), { status: 200 });
    }) as typeof fetch;

    const response = await GET(
      new NextRequest("http://x/api/ppt/preview-slide/slide_37_champions?chapterId=chapter-a&page=2"),
      { params: Promise.resolve({ slideKey: "slide_37_champions" }) },
    );

    expect(response.status).toBe(200);
    expect(mocks.buildChapterGeneratedSlides).toHaveBeenCalledWith("chapter-a", {});
    expect(payload).toMatchObject({ data: { marker: "overflow-page" } });
    expect(vi.mocked(global.fetch).mock.calls.map(([url]) => String(url))).not.toEqual(
      expect.arrayContaining([expect.stringContaining("/meeting-data")]),
    );
  });

  it("rejects an invalid draft before reading slide data or calling the renderer", async () => {
    const response = await POST(
      request({ chapterId: "chapter-a", slideId: "slide-a", document: { version: 9 }, previewMode: "draft" }),
      { params: Promise.resolve({ slideKey: "welcome" }) },
    );

    expect(response.status).toBe(400);
    expect(mocks.findSlide).not.toHaveBeenCalled();
  });

  it("hides foreign layout assets and never sends them to ppt-service", async () => {
    mocks.findAssets.mockResolvedValueOnce([
      { id: "foreign-asset", chapterId: "chapter-b", filename: "other.png", width: 100, height: 100 },
    ]);
    global.fetch = vi.fn(async () => new Response(new ArrayBuffer(3), { status: 200 })) as typeof fetch;
    const response = await POST(
      request({
        chapterId: "chapter-a",
        slideId: "slide-a",
        previewMode: "draft",
        document: { ...document, elements: [{ id: "foreign", type: "image", bbox: { x: 1, y: 1, w: 2, h: 2 }, assetId: "foreign-asset" }] },
      }),
      { params: Promise.resolve({ slideKey: "welcome" }) },
    );

    expect(response.status).toBe(404);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("hides a foreign saved layout before normal preview reaches ppt-service", async () => {
    mocks.findSlide.mockResolvedValueOnce({
      slideKey: "welcome",
      slideType: "STATIC",
      isCustom: false,
      templateKey: "welcome",
      label: "Welcome",
      config: {},
      masterLayoutId: "layout-b",
    });
    mocks.findMasterLayout.mockResolvedValueOnce({ chapterId: "chapter-b", document });
    global.fetch = vi.fn(async () => new Response(new ArrayBuffer(3), { status: 200 })) as typeof fetch;

    const response = await GET(
      new NextRequest("http://x/api/ppt/preview-slide/welcome?chapterId=chapter-a"),
      { params: Promise.resolve({ slideKey: "welcome" }) },
    );

    expect(response.status).toBe(404);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("renders a published slide snapshot after its editable master is no longer in the catalog", async () => {
    const appliedDocument = {
      ...document,
      background: { type: "color", value: "#0F766E" },
    };
    mocks.findSlide.mockResolvedValueOnce({
      slideKey: "welcome",
      slideType: "STATIC",
      isCustom: false,
      templateKey: "welcome",
      label: "Welcome",
      config: {},
      masterLayoutId: "archived-layout",
      appliedLayoutSnapshot: appliedDocument,
    });
    global.fetch = vi.fn(async () => new Response(new ArrayBuffer(3), { status: 200 })) as typeof fetch;

    const response = await GET(
      new NextRequest("http://x/api/ppt/preview-slide/welcome?chapterId=chapter-a"),
      { params: Promise.resolve({ slideKey: "welcome" }) },
    );

    expect(response.status).toBe(200);
    expect(global.fetch).toHaveBeenCalled();
  });

  it("hides a foreign saved-layout asset before normal preview reaches ppt-service", async () => {
    const documentWithAsset = {
      ...document,
      elements: [
        { id: "foreign-image", type: "image", bbox: { x: 1, y: 1, w: 2, h: 2 }, assetId: "asset-b" },
      ],
    };
    mocks.findSlide.mockResolvedValueOnce({
      slideKey: "welcome",
      slideType: "STATIC",
      isCustom: false,
      templateKey: "welcome",
      label: "Welcome",
      config: {},
      masterLayoutId: "layout-a",
    });
    mocks.findMasterLayouts.mockResolvedValueOnce([
      { id: "layout-a", name: "Owned", document: documentWithAsset },
    ]);
    mocks.findAssets.mockResolvedValueOnce([
      { id: "asset-b", chapterId: "chapter-b", filename: "other.png", width: 100, height: 100 },
    ]);
    global.fetch = vi.fn(async () => new Response(new ArrayBuffer(3), { status: 200 })) as typeof fetch;

    const response = await GET(
      new NextRequest("http://x/api/ppt/preview-slide/welcome?chapterId=chapter-a"),
      { params: Promise.resolve({ slideKey: "welcome" }) },
    );

    expect(response.status).toBe(404);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  describe("ordinary draft selected layout parity", () => {
    it.each([
      {
        slideKey: "slide_blank",
        templateKey: "title_only",
        label: "Blank Title",
        slideType: "STATIC",
        data: { title: "Custom Title Fact" },
        editedBbox: { x: 2.0, y: 1.5, w: 9.0, h: 2.5 },
      },
      {
        slideKey: "slide_video_feature",
        templateKey: "video",
        label: "Video Feature",
        slideType: "STATIC",
        data: { title: "Featured Video" },
        editedBbox: { x: 1.2, y: 0.8, w: 10.5, h: 1.5 },
      },
      {
        slideKey: "slide_photo_display",
        templateKey: "image_slide",
        label: "Photo Display",
        slideType: "STATIC",
        data: { title: "Chapter Photo" },
        editedBbox: { x: 1.0, y: 0.6, w: 11.0, h: 1.8 },
      },
      {
        slideKey: "slide_37_champions",
        templateKey: "champions_auto",
        label: "Champions",
        slideType: "RULES_BASED",
        data: { title: "Monthly Champions", top_givers: ["Alice", "Bob"] },
        editedBbox: { x: 0.8, y: 0.5, w: 11.7, h: 1.4 },
      },
    ])(
      "forwards exact selected key and stamped edited document for ordinary draft $templateKey",
      async ({ slideKey, templateKey, label, slideType, data, editedBbox }) => {
        const draftDocument = {
          ...document,
          slots: [
            {
              id: "slot-title",
              name: "title",
              kind: "title" as const,
              bbox: editedBbox,
              defaultFont: { family: "Arial", size: 30, weight: 600 as const, color: "#111111" },
              align: "center" as const,
            },
          ],
        };
        mocks.findSlide.mockResolvedValueOnce({
          slideKey,
          slideType,
          isCustom: false,
          isArchived: false,
          templateKey,
          label,
          config: data,
        });
        mocks.buildChapterGeneratedSlides.mockResolvedValueOnce({
          slides: { [slideKey]: data },
          warnings: [],
        });

        let capturedPayload: Record<string, unknown> | null = null;
        global.fetch = vi.fn(async (_url: string, init?: RequestInit) => {
          capturedPayload = JSON.parse(String(init?.body));
          return new Response(new ArrayBuffer(3), { status: 200 });
        }) as typeof fetch;

        const response = await POST(
          request(
            { chapterId: "chapter-a", slideId: `slide-${slideKey}`, document: draftDocument, previewMode: "draft" },
            slideKey,
          ),
          { params: Promise.resolve({ slideKey }) },
        );

        expect(response.status).toBe(200);
        expect(response.headers.get("X-Ppt-Preview-Mode")).toBe("draft");
        expect(capturedPayload).not.toBeNull();
        expect(capturedPayload).toMatchObject({
          chapter_id: "chapter-a",
          previewMode: "draft",
          linked_layout_keys: [slideKey],
          resolved_layouts: {
            [slideKey]: {
              ...draftDocument,
              templateKey,
            },
          },
        });
        const resolvedLayout = (capturedPayload as unknown as { resolved_layouts: Record<string, { slots: Array<{ bbox: unknown }> }> }).resolved_layouts[slideKey];
        expect(resolvedLayout.slots[0].bbox).toEqual(editedBbox);
        expect(mocks.buildChapterGeneratedSlides).toHaveBeenCalledWith("chapter-a", {});
      },
    );

    it("preserves chapter layout assets in asset_lookup when ordinary draft references approved asset", async () => {
      const docWithAsset = {
        ...document,
        elements: [
          {
            id: "draft-img-1",
            type: "image" as const,
            bbox: { x: 1, y: 1, w: 3, h: 2 },
            assetId: "asset-approved-1",
          },
        ],
      };
      mocks.findAssets.mockResolvedValueOnce([
        { id: "asset-approved-1", chapterId: "chapter-a", filename: "approved.png", width: 300, height: 200 },
      ]);
      let capturedPayload: Record<string, unknown> | null = null;
      global.fetch = vi.fn(async (_url: string, init?: RequestInit) => {
        capturedPayload = JSON.parse(String(init?.body));
        return new Response(new ArrayBuffer(3), { status: 200 });
      }) as typeof fetch;

      const response = await POST(
        request({ chapterId: "chapter-a", slideId: "slide-a", document: docWithAsset, previewMode: "draft" }),
        { params: Promise.resolve({ slideKey: "welcome" }) },
      );

      expect(response.status).toBe(200);
      expect(capturedPayload).toMatchObject({
        chapter_id: "chapter-a",
        previewMode: "draft",
        linked_layout_keys: ["welcome"],
        resolved_layouts: {
          welcome: { ...docWithAsset, templateKey: "welcome" },
        },
      });
      expect((capturedPayload as unknown as { asset_lookup: Record<string, unknown> }).asset_lookup).toHaveProperty("asset-approved-1");
    });
  });
});

