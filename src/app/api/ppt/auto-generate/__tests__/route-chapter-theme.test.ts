import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import type { PptJobAdmission } from "@/lib/ppt/jobs/types";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_CHAPTER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SLIDE_A = "11111111-1111-4111-8111-111111111111";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  prisma: {
    chapter: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    member: { findMany: vi.fn() },
    slideDefinition: { findMany: vi.fn() },
    pptSequence: { findFirst: vi.fn() },
    bniFetchJob: { findMany: vi.fn() },
  },
  buildChapterGeneratedSlides: vi.fn(),
  buildDesignationSlides: vi.fn(),
  buildRulesBasedSlides: vi.fn(),
  buildDataDrivenSlides: vi.fn(),
  loadPublishedSeatingMembers: vi.fn(),
  applySlideStyleOverrides: vi.fn(),
  prepareExternalPptxPayload: vi.fn(),
  resolveAssetPathsDeep: vi.fn(),
  collectExternalAttachments: vi.fn(),
  submitPptJob: vi.fn(),
  authorizePptChapterAction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  authorizePptChapterAction: mocks.authorizePptChapterAction,
}));
vi.mock("@/lib/prisma", async () => {
  const { fakeThemeDb } = await import("@/lib/ppt/__tests__/fake-theme-db");
  const delegates = fakeThemeDb.client as Record<string, unknown>;
  return {
    prisma: {
      ...mocks.prisma,
      chapterTheme: delegates.chapterTheme,
      chapterThemePreset: delegates.chapterThemePreset,
      layoutAsset: delegates.layoutAsset,
      masterLayout: delegates.masterLayout,
    },
  };
});
vi.mock("@/lib/ppt", () => ({
  buildDesignationSlides: mocks.buildDesignationSlides,
  buildRulesBasedSlides: mocks.buildRulesBasedSlides,
  buildDataDrivenSlides: mocks.buildDataDrivenSlides,
}));
vi.mock("@/lib/ppt/build-chapter-generated-slides", () => ({
  buildChapterGeneratedSlides: mocks.buildChapterGeneratedSlides,
  applyGeneratedSlideDefinitionConfig: vi.fn(),
}));
vi.mock("@/lib/ppt/seating-members", () => ({
  loadPublishedSeatingMembers: mocks.loadPublishedSeatingMembers,
}));
vi.mock("@/lib/ppt/bundle", () => ({
  prepareExternalPptxPayload: mocks.prepareExternalPptxPayload,
  resolveAssetPathsDeep: mocks.resolveAssetPathsDeep,
  collectExternalAttachments: mocks.collectExternalAttachments,
}));
vi.mock("@/lib/ppt/jobs/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ppt/jobs/client")>()),
  submitPptJob: mocks.submitPptJob,
}));
vi.mock("@/lib/ppt-slides", () => ({ SLIDE_SPEC_MAP: new Map(), SLIDE_CATALOG: [] }));
vi.mock("@/lib/ppt/slide-style-overrides", () => ({
  applySlideStyleOverrides: mocks.applySlideStyleOverrides,
}));
vi.mock("@/lib/ppt/clone-title-helper", () => ({
  deriveCloneTitle: vi.fn(() => ""),
  looksLikeClone: vi.fn(() => false),
}));

import { POST } from "../route";
import { fakeThemeDb } from "@/lib/ppt/__tests__/fake-theme-db";
import { defaultLayoutDocument } from "@/lib/ppt/layout-defaults";
import {
  expandLinkedLayoutKeys,
  injectChapterLayouts,
  resolveChapterSlideLayouts,
} from "@/lib/ppt/chapter-layout-injection";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";

function chapter(overrides: Record<string, unknown> = {}) {
  return {
    id: CHAPTER_ID,
    name: "Fixture chapter",
    slug: "fixture-chapter",
    meetingDay: "WEDNESDAY",
    timezone: "Asia/Kolkata",
    slipCutoffDayOffset: -1,
    slipCutoffTimeOfDay: "21:30",
    pptLayoutOption: "CUSTOM",
    activeLayoutSnapshot: null,
    activeMasterLayoutId: null,
    isReferenceChapter: false,
    ...overrides,
  };
}

function definition() {
  return {
    id: SLIDE_A,
    slideKey: "slide_a",
    templateKey: "title_only",
    label: "slide_a",
    section: "Opening",
    isCustom: false,
    isEnabled: true,
    config: { title: "slide_a" },
    masterLayoutId: null,
    appliedLayoutSnapshot: null,
  };
}

function request(overrides: Record<string, unknown> = {}) {
  return new NextRequest("http://localhost/api/ppt/auto-generate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ meetingDate: "2026-08-26", weeklyMembers: [], slides: {}, enabled: {}, ...overrides }),
  });
}

function queuedSubmission(): PptJobAdmission {
  return {
    jobId: "55555555-5555-4555-8555-555555555555",
    chapterId: CHAPTER_ID,
    status: "QUEUED",
    phase: "queued",
    queuePosition: 1,
    slidesCount: null,
    slideKeys: [],
    filename: null,
    artifactSize: null,
    etag: null,
    createdAt: "2026-08-26T08:30:00.000Z",
    startedAt: null,
    completedAt: null,
    expiresAt: null,
    error: null,
    deduplicated: false,
  };
}

const submitted = (index = 0) => mocks.submitPptJob.mock.calls[index][0] as {
  fingerprint: string;
  payload: Record<string, unknown>;
};

const LT20_BRAND = {
  colorPrimary: "#3B48AE",
  bgEnabled: true,
  bgAssetId: "bg-lt20",
  bgFit: "fill",
  settings: { chromeMode: "BASE_LAYOUT", fontFamily: "Arial", pageNumber: null, replaceBackgroundAssetIds: [], layoutOverrides: {} },
};

beforeEach(() => {
  vi.clearAllMocks();
  fakeThemeDb.reset();
  mocks.auth.mockResolvedValue({ user: { id: "admin-1", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID, email: "a@example.test" }, expires: "2026-08-27T00:00:00.000Z" });
  mocks.authorizePptChapterAction.mockResolvedValue({ ok: true, chapterId: CHAPTER_ID });
  mocks.prisma.chapter.findUnique.mockResolvedValue(chapter());
  mocks.prisma.slideDefinition.findMany.mockResolvedValue([definition()]);
  mocks.prisma.pptSequence.findFirst.mockResolvedValue(null);
  mocks.prisma.bniFetchJob.findMany.mockResolvedValue([]);
  mocks.buildChapterGeneratedSlides.mockResolvedValue({ slides: { slide_a: { title: "A" } }, warnings: [] });
  mocks.applySlideStyleOverrides.mockImplementation(() => undefined);
  mocks.prepareExternalPptxPayload.mockReturnValue({});
  mocks.resolveAssetPathsDeep.mockImplementation((value) => value);
  mocks.collectExternalAttachments.mockResolvedValue([]);
  mocks.submitPptJob.mockResolvedValue(queuedSubmission());
});

describe("POST /api/ppt/auto-generate chapter theme", () => {
  it("always sends chapter_theme, also when no slide resolves a layout", async () => {
    const response = await POST(request());

    expect(response.status).toBe(202);
    const payload = submitted().payload;
    expect(payload.chapter_theme).toEqual({ id: "none", name: "No theme", chromeMode: "LEGACY" });
    expect(payload).not.toHaveProperty("resolved_layouts");
    expect(payload).not.toHaveProperty("asset_lookup");
  });

  it("rejects another chapter's preset (and an unknown one) with 404 before any slide data is built", async () => {
    const foreign = fakeThemeDb.addPreset({ chapterId: OTHER_CHAPTER_ID, name: "Foreign", brand: LT20_BRAND });

    const foreignResponse = await POST(request({ themePresetId: foreign.id }));
    const unknownResponse = await POST(request({ themePresetId: "99999999-9999-4999-8999-999999999999" }));

    expect(foreignResponse.status).toBe(404);
    expect(unknownResponse.status).toBe(404);
    expect(mocks.submitPptJob).not.toHaveBeenCalled();
    expect(mocks.buildChapterGeneratedSlides).not.toHaveBeenCalled();
  });

  it("LEGACY: the payload is exactly the old resolver output plus the new chapter_theme key", async () => {
    // A selected chapter layout + a header image: the full legacy merge path runs.
    fakeThemeDb.addAsset("header-1", CHAPTER_ID);
    fakeThemeDb.theme = {
      id: "t",
      chapterId: CHAPTER_ID,
      headerEnabled: true,
      headerAssetId: "header-1",
      headerHeightIn: 0.7,
      footerEnabled: false,
      bgEnabled: false,
      colorPrimary: "#C8102E",
      settings: null,
    };
    const snapshot = defaultLayoutDocument() as MasterLayoutDocument;
    mocks.prisma.chapter.findUnique.mockResolvedValue(chapter({ activeLayoutSnapshot: snapshot }));

    const response = await POST(request());
    expect(response.status).toBe(202);
    const payload = submitted().payload;

    // What the base branch computed: the same pure functions fed the raw row (no settings parse).
    const expectedResolution = resolveChapterSlideLayouts(
      {
        chapterId: CHAPTER_ID,
        isReferenceChapter: false,
        pptLayoutOption: "CUSTOM" as never,
        activeLayoutSnapshot: snapshot,
        activeMasterLayoutId: null,
        slideDefs: [{ slideKey: "slide_a", templateKey: "title_only", effectiveTemplateKey: null, label: "slide_a", masterLayoutId: null, appliedLayoutSnapshot: null }],
        masterLayouts: [],
      },
      fakeThemeDb.assets as Array<{ id: string; chapterId: string; filename: string }>,
      { chapterTheme: fakeThemeDb.theme as never, assetDimensions: {} },
    );
    expect(Object.values(expectedResolution.resolvedLayouts).some(Boolean)).toBe(true);
    const expectedBody = injectChapterLayouts({
      body: { slides: payload.slides, enabled: payload.enabled, slide_order: payload.slide_order, custom_slide_defs: payload.custom_slide_defs, slide_labels: payload.slide_labels, warnings: payload.warnings, report_cutoff: "2026-08-25T16:00:00.000Z" },
      chapterId: CHAPTER_ID,
      isReferenceChapter: false,
      resolution: { ...expectedResolution, linkedLayoutKeys: expandLinkedLayoutKeys(expectedResolution.linkedLayoutKeys, Object.keys(payload.slides as object)) },
    });

    const { chapter_theme: chapterTheme, ...rest } = payload;
    expect(chapterTheme).toEqual({ id: "chapter-theme", name: "Chapter theme", chromeMode: "LEGACY" });
    expect(rest).toEqual(expectedBody);
    expect(Object.keys(rest).sort()).toEqual(expect.arrayContaining(["resolved_layouts", "asset_lookup", "linked_layout_keys", "chapter_id"]));
  });

  it("BASE_LAYOUT from the active theme row: payload carries the theme and resolves its assets", async () => {
    fakeThemeDb.addAsset("bg-lt20", CHAPTER_ID);
    fakeThemeDb.addPreset({ chapterId: CHAPTER_ID, name: "LT20", isActive: true, brand: LT20_BRAND });
    fakeThemeDb.theme = { id: "t", chapterId: CHAPTER_ID, ...LT20_BRAND, headerEnabled: true, footerEnabled: true, settings: LT20_BRAND.settings };

    const response = await POST(request());

    expect(response.status).toBe(202);
    const payload = submitted().payload;
    expect(payload.chapter_theme).toMatchObject({
      name: "LT20",
      chromeMode: "BASE_LAYOUT",
      background: { assetId: "bg-lt20", fit: "stretch" },
      palette: { primary: "#3B48AE" },
      fontFamily: "Arial",
    });
    const lookup = payload.asset_lookup as Record<string, string>;
    expect(lookup["bg-lt20"]).toMatch(/bg-lt20\.png$/);
    expect(lookup["_seed/kronos-bg"]).toBeTruthy();
  });

  it("BASE_LAYOUT: resolved layouts carry no per-slide chrome, yet chapter_theme and its assets are sent", async () => {
    fakeThemeDb.addAsset("bg-lt20", CHAPTER_ID);
    fakeThemeDb.addAsset("header-1", CHAPTER_ID);
    fakeThemeDb.theme = {
      id: "t",
      chapterId: CHAPTER_ID,
      ...LT20_BRAND,
      headerEnabled: true,
      headerAssetId: "header-1",
      footerEnabled: false,
      settings: LT20_BRAND.settings,
    };
    mocks.prisma.chapter.findUnique.mockResolvedValue(
      chapter({ activeLayoutSnapshot: defaultLayoutDocument() as MasterLayoutDocument }),
    );

    const response = await POST(request());

    expect(response.status).toBe(202);
    const payload = submitted().payload as Record<string, unknown> & {
      resolved_layouts: Record<string, MasterLayoutDocument | null>;
    };
    const resolved = payload.resolved_layouts.slide_a;
    expect(resolved).toBeTruthy();
    expect(resolved?.elements.map((element) => element.id)).toEqual([]);
    expect(resolved?.background).toEqual({ type: "theme" });
    expect(payload.chapter_theme).toMatchObject({ chromeMode: "BASE_LAYOUT", header: { assetId: "header-1" } });
    expect(Object.keys(payload.asset_lookup as object)).toEqual(expect.arrayContaining(["bg-lt20", "header-1"]));
  });

  it("themePresetId renders that preset in memory: the active row is untouched and the fingerprint differs", async () => {
    fakeThemeDb.addAsset("bg-lt20", CHAPTER_ID);
    fakeThemeDb.addPreset({ chapterId: CHAPTER_ID, name: "LT19", isActive: true, brand: { colorPrimary: "#C8102E" } });
    const lt20 = fakeThemeDb.addPreset({ chapterId: CHAPTER_ID, name: "LT20", brand: LT20_BRAND });
    fakeThemeDb.theme = { id: "t", chapterId: CHAPTER_ID, colorPrimary: "#C8102E", headerEnabled: true, footerEnabled: true, settings: null };
    const before = JSON.stringify({ theme: fakeThemeDb.theme, presets: fakeThemeDb.presets });

    await POST(request());
    await POST(request({ themePresetId: lt20.id }));

    expect(submitted(0).payload.chapter_theme).toMatchObject({ chromeMode: "LEGACY" });
    expect(submitted(1).payload.chapter_theme).toMatchObject({
      id: lt20.id,
      name: "LT20",
      chromeMode: "BASE_LAYOUT",
      palette: { primary: "#3B48AE" },
    });
    expect(submitted(1).fingerprint).not.toBe(submitted(0).fingerprint);
    expect(JSON.stringify({ theme: fakeThemeDb.theme, presets: fakeThemeDb.presets })).toBe(before);
  });

  it("the same effective theme gives the same fingerprint (no accidental entropy)", async () => {
    fakeThemeDb.theme = { id: "t", chapterId: CHAPTER_ID, colorPrimary: "#C8102E", headerEnabled: true, footerEnabled: true, settings: null };
    await POST(request());
    await POST(request());
    expect(submitted(1).fingerprint).toBe(submitted(0).fingerprint);
  });

  it("rejects a malformed themePresetId", async () => {
    const response = await POST(request({ themePresetId: "not-a-uuid" }));
    expect(response.status).toBe(400);
    expect(mocks.submitPptJob).not.toHaveBeenCalled();
  });
});
