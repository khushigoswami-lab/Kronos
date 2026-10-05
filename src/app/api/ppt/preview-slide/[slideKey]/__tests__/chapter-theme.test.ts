import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const CHAPTER_ID = "chapter-a";
const OTHER_CHAPTER_ID = "chapter-b";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorizePptChapterAction: vi.fn(),
  findSlide: vi.fn(),
  findChapter: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  authorizePptChapterAction: mocks.authorizePptChapterAction,
}));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: vi.fn() }));
vi.mock("@/lib/ppt/build-chapter-generated-slides", () => ({
  buildChapterGeneratedSlides: vi.fn(),
  applyGeneratedSlideDefinitionConfig: vi.fn(),
}));
vi.mock("@/lib/prisma", async () => {
  const { fakeThemeDb } = await import("@/lib/ppt/__tests__/fake-theme-db");
  const delegates = fakeThemeDb.client as Record<string, unknown>;
  return {
    prisma: {
      slideDefinition: { findFirst: mocks.findSlide },
      chapter: { findUnique: mocks.findChapter },
      chapterTheme: delegates.chapterTheme,
      chapterThemePreset: delegates.chapterThemePreset,
      layoutAsset: delegates.layoutAsset,
      masterLayout: delegates.masterLayout,
    },
  };
});

import { GET, POST } from "../route";
import { fakeThemeDb } from "@/lib/ppt/__tests__/fake-theme-db";

const emptyDocument = {
  version: 1,
  size: { w: 13.333, h: 7.5, unit: "in" },
  background: { type: "color", value: "#FFFFFF" },
  elements: [],
  slots: [],
};

const LT20_BRAND = {
  colorPrimary: "#3B48AE",
  bgEnabled: true,
  bgAssetId: "bg-lt20",
  bgFit: "fill",
  settings: { chromeMode: "BASE_LAYOUT", fontFamily: "Arial", pageNumber: null, replaceBackgroundAssetIds: [], layoutOverrides: {} },
};

let render: ReturnType<typeof vi.fn>;
const sentPayload = () => JSON.parse(render.mock.calls[0][1].body as string) as Record<string, unknown>;

function getRequest(query = "") {
  return new NextRequest(`http://x/api/ppt/preview-slide/welcome?chapterId=${CHAPTER_ID}${query}`);
}
const params = () => ({ params: Promise.resolve({ slideKey: "welcome" }) });

function draftRequest(extra: Record<string, unknown> = {}) {
  return new NextRequest("http://x/api/ppt/preview-slide/welcome", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chapterId: CHAPTER_ID, slideId: "slide-owned", previewMode: "draft", document: emptyDocument, ...extra }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  fakeThemeDb.reset();
  mocks.auth.mockResolvedValue({ user: { id: "u1" } });
  mocks.authorizePptChapterAction.mockImplementation(async (_s: unknown, chapterId: string) => ({
    ok: true,
    chapterId,
    actor: { userId: "u1", chapterId, permissionRevision: "r" },
  }));
  mocks.findSlide.mockResolvedValue({
    slideKey: "welcome",
    slideType: "STATIC",
    isArchived: false,
    isCustom: true,
    templateKey: "title_only",
    label: "Welcome",
    config: { title: "Hello" },
    masterLayoutId: null,
    appliedLayoutSnapshot: null,
  });
  mocks.findChapter.mockResolvedValue({
    isReferenceChapter: false,
    name: "Chapter A",
    tagline: "",
    meetingDay: "WEDNESDAY",
    pptLayoutOption: "CUSTOM",
    activeLayoutSnapshot: null,
    activeMasterLayoutId: null,
  });
  render = vi.fn().mockResolvedValue(new Response(new ArrayBuffer(3), { status: 200 }));
  vi.stubGlobal("fetch", render);
});

describe("GET /api/ppt/preview-slide chapter theme", () => {
  it("sends the minimal LEGACY chapter_theme for the active theme", async () => {
    fakeThemeDb.theme = { id: "t", chapterId: CHAPTER_ID, colorPrimary: "#C8102E", headerEnabled: true, footerEnabled: true, settings: null };

    const response = await GET(getRequest(), params());

    expect(response.status).toBe(200);
    expect(sentPayload().chapter_theme).toEqual({ id: "chapter-theme", name: "Chapter theme", chromeMode: "LEGACY" });
  });

  it("?themePresetId= previews that preset in memory with its assets resolvable", async () => {
    fakeThemeDb.addAsset("bg-lt20", CHAPTER_ID);
    fakeThemeDb.addPreset({ chapterId: CHAPTER_ID, name: "LT19", isActive: true });
    const lt20 = fakeThemeDb.addPreset({ chapterId: CHAPTER_ID, name: "LT20", brand: LT20_BRAND });
    fakeThemeDb.theme = { id: "t", chapterId: CHAPTER_ID, colorPrimary: "#C8102E", headerEnabled: true, footerEnabled: true, settings: null };
    const before = JSON.stringify({ theme: fakeThemeDb.theme, presets: fakeThemeDb.presets });

    const response = await GET(getRequest(`&themePresetId=${lt20.id}`), params());

    expect(response.status).toBe(200);
    const payload = sentPayload();
    expect(payload.chapter_theme).toMatchObject({
      id: lt20.id,
      name: "LT20",
      chromeMode: "BASE_LAYOUT",
      background: { assetId: "bg-lt20", fit: "stretch" },
      palette: { primary: "#3B48AE" },
    });
    expect((payload.asset_lookup as Record<string, string>)["bg-lt20"]).toMatch(/bg-lt20\.png$/);
    expect(JSON.stringify({ theme: fakeThemeDb.theme, presets: fakeThemeDb.presets })).toBe(before);
  });

  it("404s another chapter's preset before any rendering", async () => {
    const foreign = fakeThemeDb.addPreset({ chapterId: OTHER_CHAPTER_ID, name: "Foreign", brand: LT20_BRAND });

    const response = await GET(getRequest(`&themePresetId=${foreign.id}`), params());

    expect(response.status).toBe(404);
    expect(render).not.toHaveBeenCalled();
  });
});

describe("POST /api/ppt/preview-slide draft chapter theme", () => {
  it("sends chapter_theme for the active theme (LEGACY adds nothing else)", async () => {
    const response = await POST(draftRequest(), params());

    expect(response.status).toBe(200);
    const payload = sentPayload();
    expect(payload.chapter_theme).toEqual({ id: "none", name: "No theme", chromeMode: "LEGACY" });
    expect(Object.keys(payload).sort()).toEqual(
      ["asset_lookup", "chapter_id", "chapter_theme", "customSlideDef", "data", "linked_layout_keys", "previewMode", "resolved_layouts", "slideKey"].sort(),
    );
  });

  it("themePresetId in the body previews that preset in memory and resolves its assets", async () => {
    fakeThemeDb.addAsset("bg-lt20", CHAPTER_ID);
    const lt20 = fakeThemeDb.addPreset({ chapterId: CHAPTER_ID, name: "LT20", brand: LT20_BRAND });

    const response = await POST(draftRequest({ themePresetId: lt20.id }), params());

    expect(response.status).toBe(200);
    const payload = sentPayload();
    expect(payload.chapter_theme).toMatchObject({ id: lt20.id, chromeMode: "BASE_LAYOUT", background: { assetId: "bg-lt20" } });
    expect((payload.asset_lookup as Record<string, string>)["bg-lt20"]).toMatch(/bg-lt20\.png$/);
  });

  it("404s another chapter's preset before rendering", async () => {
    const foreign = fakeThemeDb.addPreset({ chapterId: OTHER_CHAPTER_ID, name: "Foreign", brand: LT20_BRAND });

    const response = await POST(draftRequest({ themePresetId: foreign.id }), params());

    expect(response.status).toBe(404);
    expect(render).not.toHaveBeenCalled();
  });
});
