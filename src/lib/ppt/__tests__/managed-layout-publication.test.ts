import { afterEach, describe, expect, it, vi } from "vitest";

import { createManagedLayoutDocument } from "../managed-layout-catalog";
import {
  planManagedLayoutPublication,
} from "../managed-layout-publication";
import { defaultLayoutDocument } from "../layout-defaults";

const video = createManagedLayoutDocument("bni-video-centred");

const slides = [
  { id: "video", slideKey: "video", slideType: "STATIC", templateKey: "video" },
  { id: "mapped", slideKey: "mapped", slideType: "DATA_DRIVEN", templateKey: "single_person" },
  { id: "member", slideKey: "member", slideType: "DATA_DRIVEN", templateKey: "single_person" },
];

describe("planManagedLayoutPublication", () => {
  it("applies ALL only to compatible renderer families and gives mapping.templateKey precedence", () => {
    const plan = planManagedLayoutPublication({
      document: video,
      scope: "ALL",
      slides,
      roleMappings: [{ slideId: "mapped", templateKey: "video" }],
    });

    expect(plan?.slideKeys).toEqual(["video", "mapped"]);
    expect(plan?.snapshot).toEqual(video);
  });

  it("keeps MEMBER_SLIDES and STATIC_SLIDES within their requested compatible scopes", () => {
    const memberPlan = planManagedLayoutPublication({
      document: video,
      scope: "MEMBER_SLIDES",
      slides,
      roleMappings: [{ slideId: "mapped", templateKey: "video" }],
    });
    const staticPlan = planManagedLayoutPublication({
      document: video,
      scope: "STATIC_SLIDES",
      slides,
      roleMappings: [{ slideId: "mapped", templateKey: "video" }],
    });

    expect(memberPlan?.slideKeys).toEqual(["mapped"]);
    expect(staticPlan?.slideKeys).toEqual(["video"]);
  });

  it("fails CUSTOM opaquely when a selected slide is not an unarchived chapter slide", () => {
    expect(() => planManagedLayoutPublication({
      document: video,
      scope: "CUSTOM",
      selectedSlideKeys: ["missing"],
      slides,
      roleMappings: [],
    })).toThrowError(expect.objectContaining({ status: 404 }));
  });

  it("fails CUSTOM with an actionable error for an incompatible owned slide", () => {
    expect(() => planManagedLayoutPublication({
      document: video,
      scope: "CUSTOM",
      selectedSlideKeys: ["member"],
      slides,
      roleMappings: [],
    })).toThrow(/compatible slides/i);
  });

  it("requires a nonempty, exact CUSTOM selection", () => {
    expect(() => planManagedLayoutPublication({
      document: video,
      scope: "CUSTOM",
      selectedSlideKeys: [],
      slides,
      roleMappings: [],
    })).toThrow(/at least one compatible slide/i);
  });

  it("fails a requested scope with no compatible slides", () => {
    expect(() => planManagedLayoutPublication({
      document: video,
      scope: "STATIC_SLIDES",
      slides: [slides[2]!],
      roleMappings: [],
    })).toThrow(/no compatible slides/i);
  });

  it("validates the actual chapter geometry before producing a plan", () => {
    expect(() => planManagedLayoutPublication({
      document: video,
      scope: "ALL",
      slides,
      roleMappings: [],
      theme: { headerEnabled: true, headerHeightIn: 7.5 },
    })).toThrowError(expect.objectContaining({ status: 400 }));
  });

  it("preserves the stored chrome-free base snapshot while suppressing chapter chrome", () => {
    const fullSlide = createManagedLayoutDocument("bni-video-full-slide");
    const plan = planManagedLayoutPublication({
      document: fullSlide,
      scope: "ALL",
      slides: [slides[0]!],
      roleMappings: [],
      theme: {
        headerEnabled: true,
        headerHeightIn: 7.5,
        logos: [{ assetId: "suppressed-logo", xIn: -1, yIn: -1, widthIn: 0 }],
      },
    });

    expect(plan?.suppressChapterChrome).toBe(true);
    expect(plan?.snapshot).toEqual(fullSlide);
  });

  it("rejects a managed document that omits its registered renderer family", () => {
    const withoutTemplate = structuredClone(video) as { templateKey?: string };
    delete withoutTemplate.templateKey;

    expect(() => planManagedLayoutPublication({
      document: withoutTemplate,
      scope: "ALL",
      slides,
      roleMappings: [],
    })).toThrow(/registered renderer family/i);
  });

  it("does not route legacy documents into managed publication", () => {
    expect(planManagedLayoutPublication({
      document: defaultLayoutDocument("video"),
      scope: "ALL",
      slides,
      roleMappings: [],
    })).toBeNull();
  });
});

describe("chrome-free managed publication", () => {
  afterEach(() => {
    vi.doUnmock("@/lib/auth");
    vi.doUnmock("@/lib/authorization/chapter-action");
    vi.doUnmock("@/lib/prisma");
    vi.resetModules();
  });

  it("does not read or validate suppressed ChapterTheme assets", async () => {
    const document = createManagedLayoutDocument("bni-video-full-slide");
    const updatedAt = new Date("2026-10-04T00:00:00.000Z");
    const mocks = {
      layout: vi.fn().mockResolvedValue({ id: "layout-owned", document, updatedAt }),
      queryRaw: vi.fn().mockResolvedValue([]),
      theme: vi.fn(),
      assets: vi.fn(),
      slides: vi.fn().mockResolvedValue([
        { slideKey: "video", slideType: "STATIC", templateKey: "video" },
      ]),
      mappings: vi.fn().mockResolvedValue([]),
      updateSlides: vi.fn().mockResolvedValue({ count: 1 }),
      updateChapter: vi.fn(),
    };
    const tx = {
      $queryRaw: mocks.queryRaw,
      masterLayout: { findFirst: mocks.layout },
      chapterTheme: { findUnique: mocks.theme },
      layoutAsset: { findMany: mocks.assets },
      slideDefinition: { findMany: mocks.slides, updateMany: mocks.updateSlides },
      roleSlideMapping: { findMany: mocks.mappings },
      chapter: { update: mocks.updateChapter },
    };

    vi.resetModules();
    vi.doMock("@/lib/auth", () => ({ auth: vi.fn().mockResolvedValue({}) }));
    vi.doMock("@/lib/authorization/chapter-action", () => ({
      authorizeChapterAction: vi.fn().mockResolvedValue({ ok: true }),
    }));
    vi.doMock("@/lib/prisma", () => ({
      prisma: {
        masterLayout: { findFirst: mocks.layout },
        $transaction: async (callback: (value: typeof tx) => unknown) => callback(tx),
      },
    }));

    const { POST } = await import("@/app/api/chapters/[chapterId]/slide-definitions/target-layout/route");
    const response = await POST(new Request("http://test/target-layout", {
      method: "POST",
      body: JSON.stringify({
        masterLayoutId: "layout-owned",
        scope: "ALL",
        expectedUpdatedAt: updatedAt.toISOString(),
      }),
    }) as never, { params: Promise.resolve({ chapterId: "chapter-owned" }) });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, applied: 1 });
    expect(mocks.theme).not.toHaveBeenCalled();
    expect(mocks.assets).not.toHaveBeenCalled();
    expect(mocks.queryRaw.mock.calls.some(([parts]) =>
      Array.isArray(parts) && parts.join("").includes("ChapterTheme"),
    )).toBe(false);
    expect(mocks.updateChapter).not.toHaveBeenCalled();
    expect(mocks.updateSlides).toHaveBeenCalledWith(expect.objectContaining({
      data: { masterLayoutId: "layout-owned", appliedLayoutSnapshot: document },
    }));
  });
});
