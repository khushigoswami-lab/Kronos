import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import type { PptJobAdmission } from "@/lib/ppt/jobs/types";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SLIDE_A = "11111111-1111-4111-8111-111111111111";
const SLIDE_B = "22222222-2222-4222-8222-222222222222";
const SLIDE_C = "33333333-3333-4333-8333-333333333333";
const SEQUENCE_ID = "44444444-4444-4444-8444-444444444444";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  prisma: {
    chapter: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    member: { findMany: vi.fn() },
    slideDefinition: { findMany: vi.fn() },
    masterLayout: { findMany: vi.fn() },
    layoutAsset: { findMany: vi.fn() },
    chapterTheme: { findUnique: vi.fn() },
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
vi.mock("@/lib/prisma", () => ({ prisma: mocks.prisma }));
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

function chapterAdminSession(chapterId: string) {
  return {
    user: { id: "admin-1", role: "CHAPTER_ADMIN", chapterId, email: "admin@example.test" },
    expires: "2026-08-27T00:00:00.000Z",
  };
}

function chapter() {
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
  };
}

function definition(
  id: string,
  slideKey: string,
  isEnabled = true,
  overrides: Record<string, unknown> = {},
) {
  return {
    id,
    slideKey,
    templateKey: "title_only",
    label: slideKey,
    section: "Opening",
    isCustom: false,
    isEnabled,
    config: { title: slideKey },
    masterLayoutId: null,
    appliedLayoutSnapshot: null,
    isArchived: false,
    createdAt: new Date("2026-10-01T08:00:00.000Z"),
    ...overrides,
  };
}

// Display order: a, b, c. Slide c is disabled in the slide manager.
function definitions() {
  return [
    definition(SLIDE_A, "slide_a"),
    definition(SLIDE_B, "slide_b"),
    definition(SLIDE_C, "slide_c", false),
  ];
}

function validRequest(overrides: Record<string, unknown> = {}) {
  return new NextRequest("http://localhost/api/ppt/auto-generate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      meetingDate: "2026-08-26",
      weeklyMembers: [],
      slides: {},
      enabled: {},
      ...overrides,
    }),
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

function submittedPayload() {
  return mocks.submitPptJob.mock.calls[0][0].payload as {
    slide_order: string[];
    enabled: Record<string, boolean>;
  };
}

describe("POST /api/ppt/auto-generate saved deck selection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue(chapterAdminSession(CHAPTER_ID));
    mocks.authorizePptChapterAction.mockResolvedValue({ ok: true, chapterId: CHAPTER_ID });
    mocks.prisma.chapter.findUnique.mockResolvedValue(chapter());
    mocks.prisma.slideDefinition.findMany.mockResolvedValue(definitions());
    mocks.prisma.masterLayout.findMany.mockResolvedValue([]);
    mocks.prisma.layoutAsset.findMany.mockResolvedValue([]);
    mocks.prisma.chapterTheme.findUnique.mockResolvedValue(null);
    mocks.prisma.pptSequence.findFirst.mockResolvedValue(null);
    mocks.prisma.bniFetchJob.findMany.mockResolvedValue([]);
    mocks.buildChapterGeneratedSlides.mockResolvedValue({
      slides: {
        slide_a: { title: "A" },
        slide_b: { title: "B" },
        slide_c: { title: "C" },
      },
      warnings: [],
    });
    mocks.applySlideStyleOverrides.mockImplementation(() => undefined);
    mocks.prepareExternalPptxPayload.mockReturnValue({});
    mocks.resolveAssetPathsDeep.mockImplementation((value) => value);
    mocks.collectExternalAttachments.mockResolvedValue([]);
    mocks.submitPptJob.mockResolvedValue(queuedSubmission());
  });

  it("generates from an explicit sequenceId in the saved order, keeping disabled slides out", async () => {
    mocks.prisma.pptSequence.findFirst.mockResolvedValue({
      orderedSlideDefinitionIds: [SLIDE_C, SLIDE_B, SLIDE_A],
      deckType: "DEFAULT_MEETING_SEQUENCE",
    });

    const response = await POST(validRequest({ sequenceId: SEQUENCE_ID }));

    expect(response.status).toBe(202);
    expect(mocks.prisma.pptSequence.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: SEQUENCE_ID, chapterId: CHAPTER_ID },
    }));
    const payload = submittedPayload();
    expect(payload.slide_order).toEqual(["slide_c", "slide_b", "slide_a"]);
    expect(payload.enabled).toMatchObject({ slide_a: true, slide_b: true, slide_c: false });
  });

  it("returns 404 when the sequenceId is not one of the chapter's decks", async () => {
    mocks.prisma.pptSequence.findFirst.mockResolvedValue(null);

    const response = await POST(validRequest({ sequenceId: SEQUENCE_ID }));

    expect(response.status).toBe(404);
    expect(mocks.submitPptJob).not.toHaveBeenCalled();
  });

  it("uses the chapter default deck when sequenceId is omitted", async () => {
    mocks.prisma.pptSequence.findFirst.mockResolvedValue({
      orderedSlideDefinitionIds: [SLIDE_B, SLIDE_A],
      deckType: "DEFAULT_MEETING_SEQUENCE",
    });

    const response = await POST(validRequest());

    expect(response.status).toBe(202);
    expect(mocks.prisma.pptSequence.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { chapterId: CHAPTER_ID, isDefault: true },
    }));
    const payload = submittedPayload();
    expect(payload.slide_order).toEqual(["slide_b", "slide_a"]);
    expect(payload.enabled).toMatchObject({ slide_a: true, slide_b: true, slide_c: false });
  });

  it("does not re-add a pre-existing enabled slide deliberately omitted from a saved deck", async () => {
    mocks.prisma.pptSequence.findFirst.mockResolvedValue({
      orderedSlideDefinitionIds: [SLIDE_A],
      deckType: "DEFAULT_MEETING_SEQUENCE",
      updatedAt: new Date("2026-10-06T08:00:00.000Z"),
    });

    const response = await POST(validRequest());

    expect(response.status).toBe(202);
    expect(mocks.prisma.slideDefinition.findMany).toHaveBeenNthCalledWith(2, expect.objectContaining({
      select: expect.objectContaining({ createdAt: true }),
    }));
    expect(mocks.prisma.pptSequence.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      select: { orderedSlideDefinitionIds: true, deckType: true, updatedAt: true },
    }));
    const payload = submittedPayload();
    expect(payload.slide_order).toEqual(["slide_a"]);
    expect(payload.enabled).toMatchObject({ slide_a: true, slide_b: false, slide_c: false });
  });

  it("merges enabled custom external and designation slides missing from the default deck", async () => {
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      definition(SLIDE_A, "slide_success_story"),
      definition(SLIDE_B, "slide_custom_external", true, {
        isCustom: true, templateKey: "external_pptx", label: "Training deck",
      }),
      definition(SLIDE_C, "slide_custom_designation", true, {
        isCustom: true, templateKey: "single_person", label: "Leadership announcement",
      }),
    ]);
    mocks.buildChapterGeneratedSlides.mockResolvedValue({
      slides: {
        slide_success_story: { title: "Success Story" },
        slide_custom_external: {},
        slide_custom_designation: {},
      },
      warnings: [],
    });
    mocks.prisma.pptSequence.findFirst.mockResolvedValue({
      orderedSlideDefinitionIds: [SLIDE_A],
      deckType: "DEFAULT_MEETING_SEQUENCE",
    });

    const response = await POST(validRequest());

    expect(response.status).toBe(202);
    const payload = mocks.submitPptJob.mock.calls[0][0].payload as {
      slide_order: string[];
      enabled: Record<string, boolean>;
      custom_slide_defs: Array<{ id: string; fields: Array<{ key: string; default?: string }> }>;
    };
    expect(payload.slide_order).toEqual([
      "slide_success_story", "slide_custom_external", "slide_custom_designation",
    ]);
    expect(payload.enabled).toMatchObject({
      slide_custom_external: true,
      slide_custom_designation: true,
    });
    expect(payload.custom_slide_defs.find((slide) => slide.id === "slide_custom_external"))
      .toEqual(expect.objectContaining({
        fields: expect.arrayContaining([{ key: "title", type: "text", default: "Training deck" }]),
      }));
  });

  it("falls back to all enabled slides by display order when the chapter has no default deck", async () => {
    mocks.prisma.pptSequence.findFirst.mockResolvedValue(null);

    const response = await POST(validRequest());

    expect(response.status).toBe(202);
    const payload = submittedPayload();
    expect(payload.slide_order).toEqual(["slide_a", "slide_b", "slide_c"]);
    expect(payload.enabled).toMatchObject({ slide_a: true, slide_b: true, slide_c: false });
  });

  it("sequenceId null opts out of the default deck and keeps the current slide order", async () => {
    mocks.prisma.pptSequence.findFirst.mockResolvedValue({
      orderedSlideDefinitionIds: [SLIDE_B],
      deckType: "DEFAULT_MEETING_SEQUENCE",
    });

    const response = await POST(validRequest({ sequenceId: null }));

    expect(response.status).toBe(202);
    expect(mocks.prisma.pptSequence.findFirst).not.toHaveBeenCalled();
    const payload = submittedPayload();
    expect(payload.slide_order).toEqual(["slide_a", "slide_b", "slide_c"]);
    expect(payload.enabled).toMatchObject({ slide_a: true, slide_b: true, slide_c: false });
  });

  it("does not apply the default deck to a Welcome or Intro deck type", async () => {
    mocks.prisma.pptSequence.findFirst.mockResolvedValue({
      orderedSlideDefinitionIds: [SLIDE_B],
      deckType: "DEFAULT_MEETING_SEQUENCE",
    });

    const response = await POST(validRequest({ deckType: "WELCOME" }));

    expect(response.status).toBe(202);
    expect(mocks.prisma.pptSequence.findFirst).not.toHaveBeenCalled();
  });

  it("rejects a malformed sequenceId", async () => {
    const response = await POST(validRequest({ sequenceId: "not-a-uuid" }));

    expect(response.status).toBe(400);
    expect(mocks.submitPptJob).not.toHaveBeenCalled();
  });
});
