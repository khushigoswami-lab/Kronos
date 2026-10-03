import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  findSlide: vi.fn(),
  findChapter: vi.fn(),
  findFirstChapter: vi.fn(),
  findTheme: vi.fn(),
  findAssets: vi.fn(),
  findMasterLayout: vi.fn(),
  findNamedLayout: vi.fn(),
  buildChapterGeneratedSlides: vi.fn(),
  applyGeneratedSlideDefinitionConfig: vi.fn(),
  authorizePptChapterAction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  authorizePptChapterAction: mocks.authorizePptChapterAction,
}));
vi.mock("@/lib/ppt/build-chapter-generated-slides", () => ({
  buildChapterGeneratedSlides: mocks.buildChapterGeneratedSlides,
  applyGeneratedSlideDefinitionConfig: mocks.applyGeneratedSlideDefinitionConfig,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    slideDefinition: { findFirst: mocks.findSlide },
    chapter: { findUnique: mocks.findChapter, findFirst: mocks.findFirstChapter },
    chapterTheme: { findUnique: mocks.findTheme },
    layoutAsset: { findMany: mocks.findAssets },
    masterLayout: { findUnique: mocks.findMasterLayout, findFirst: mocks.findNamedLayout },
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

function request(body: Record<string, unknown>) {
  return new NextRequest("http://x/api/ppt/preview-slide/welcome", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

describe("POST /api/ppt/preview-slide/[slideKey]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { id: "user-a", role: "SUPER_ADMIN", chapterId: null } });
    mocks.authorizePptChapterAction.mockResolvedValue({ ok: true, chapterId: "chapter-a" });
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
  it("uses the concrete chapter preset for normal preview instead of a stale custom snapshot", async () => {
    mocks.findChapter.mockResolvedValueOnce({
      isReferenceChapter: false,
      name: "Chapter A",
      tagline: "Grow",
      meetingDay: "WEDNESDAY",
      pptLayoutOption: "EXECUTIVE_VIEW",
      activeLayoutSnapshot: { ...document, background: { type: "color", value: "#FF0000" } },
    });
    let payload: Record<string, any> | null = null;
    global.fetch = vi.fn(async (_url: string, init?: RequestInit) => {
      payload = JSON.parse(String(init?.body));
      return new Response(new ArrayBuffer(3), { status: 200 });
    }) as typeof fetch;

    const response = await GET(
      new NextRequest("http://x/api/ppt/preview-slide/welcome?chapterId=chapter-a"),
      { params: Promise.resolve({ slideKey: "welcome" }) },
    );

    expect(response.status).toBe(200);
    expect(payload).not.toBeNull();
    const captured = payload as unknown as Record<string, any>;
    expect(captured.resolved_layouts.welcome).toEqual({
      ...getPptLayoutPresetDocument("EXECUTIVE_VIEW"),
      templateKey: "welcome",
    });
    expect(mocks.buildChapterGeneratedSlides).toHaveBeenCalledWith("chapter-a", {});
    expect(vi.mocked(global.fetch).mock.calls.map(([url]) => String(url))).not.toEqual(
      expect.arrayContaining([expect.stringContaining("/meeting-data")]),
    );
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
    mocks.findMasterLayout.mockResolvedValueOnce({ chapterId: "chapter-a", document: documentWithAsset });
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
});
