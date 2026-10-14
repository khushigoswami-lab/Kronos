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
import { resolveDeckCutoff } from "../cutoff";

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
    warnings: Array<Record<string, unknown>>;
    slide_order: string[];
    enabled: Record<string, boolean>;
  };
}

describe("POST /api/ppt/auto-generate skip-safe warnings", () => {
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

  it("warns about enabled missing media without treating user-disabled slides as failures", async () => {
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      definition(SLIDE_A, "slide_a", true, { templateKey: "image_slide", config: {}, label: "Test Image" }),
      definition(SLIDE_B, "slide_b", false, { templateKey: "video", config: {}, label: "Intentionally Off" }),
      definition(SLIDE_C, "slide_c", true, { isArchived: true, templateKey: "image_slide", config: {} }),
    ]);
    expect((await POST(validRequest())).status).toBe(202);
    expect(submittedPayload().warnings).toEqual([{
      code: "SLIDE_SKIPPED_MISSING_MEDIA", slideKey: "slide_a", label: "Test Image",
      reason: "Its required media is missing.",
      cutoffDate: "2026-08-25T16:00:00.000Z",
    }]);
    expect(submittedPayload().enabled).toMatchObject({ slide_a: false, slide_b: false, slide_c: false });
    expect(mocks.submitPptJob.mock.calls[0][0].payload.slide_labels.slide_a).toBe("Test Image");
  });

  it("names enabled slides excluded by the saved deck order", async () => {
    mocks.prisma.pptSequence.findFirst.mockResolvedValue({ orderedSlideDefinitionIds: [SLIDE_A], deckType: "DEFAULT_MEETING_SEQUENCE", updatedAt: new Date("2026-10-08T08:00:00Z") });
    expect((await POST(validRequest({ sequenceId: SEQUENCE_ID }))).status).toBe(202);
    expect(submittedPayload().warnings).toEqual([{
      code: "SLIDE_NOT_IN_DECK_ORDER", slideKey: "slide_b", label: "slide_b",
      reason: "It is not in the selected deck order.",
      cutoffDate: "2026-08-25T16:00:00.000Z",
    }]);
  });

  it("missing linked PPT is visible in the final payload and has no broken hyperlink slide", async () => {
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      definition(SLIDE_A, "slide_a", true, { templateKey: "external_pptx", label: "Test Linked Deck", config: { pptx_path: "/uploads/missing.pptx" } }),
      definition(SLIDE_B, "slide_b"),
    ]);
    mocks.prepareExternalPptxPayload.mockImplementation((payload) => {
      payload.slides.slide_a.pptx_rel_target = "./presentations/slide_a.pptx";
      return { slide_a: "/app/uploads/missing.pptx" };
    });
    mocks.collectExternalAttachments.mockRejectedValue(Object.assign(new Error("private /app/uploads/missing.pptx"), { code: "ENOENT" }));
    expect((await POST(validRequest())).status).toBe(202);
    expect(submittedPayload().warnings).toEqual([{
      code: "ATTACHMENT_MISSING", slideKey: "slide_a", label: "Test Linked Deck",
      reason: "Its linked PowerPoint file is missing.",
      cutoffDate: "2026-08-25T16:00:00.000Z",
    }]);
    expect(submittedPayload().enabled.slide_a).toBe(false);
    expect(mocks.submitPptJob.mock.calls[0][0].attachments).toEqual([]);
    expect(JSON.stringify(submittedPayload().warnings)).not.toContain("/app/");
  });

  it("keeps champion warnings when adding a media warning", async () => {
    const champion = { code: "CHAMPION_PAGE_CAP_EXCEEDED", slideKey: "champions", configuredCap: 1, requiredPages: 2 };
    mocks.buildChapterGeneratedSlides.mockResolvedValue({ slides: {}, warnings: [champion] });
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([definition(SLIDE_A, "slide_a", true, { templateKey: "video", config: {} })]);
    expect((await POST(validRequest())).status).toBe(202);
    expect(submittedPayload().warnings).toEqual([champion, expect.objectContaining({ code: "SLIDE_SKIPPED_MISSING_MEDIA" })]);
  });

  it.each([
    ["2027-01-01", "Asia/Kolkata", "2026-12-31T16:00:00.000Z"],
    ["2026-03-01T12:00:00-05:00", "America/New_York", "2026-03-01T02:30:00.000Z"],
    ["2026-03-01", "America/New_York", "2026-02-28T02:30:00.000Z"],
  ])("uses the real computed cutoff across calendar boundaries: %s", async (meetingDate, timezone, expected) => {
    const config = { ...chapter(), timezone };
    mocks.prisma.chapter.findUnique.mockResolvedValue(config);
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      definition(SLIDE_A, "slide_a", true, { templateKey: "image_slide", config: {} }),
    ]);
    const resolved = await resolveDeckCutoff({ meetingDate }, config as never, mocks.prisma as never);
    expect(resolved.cutoff?.toISOString()).toBe(expected);
    expect((await POST(validRequest({ meetingDate }))).status).toBe(202);
    expect(submittedPayload().warnings[0].cutoffDate).toBe(expected);
    expect(mocks.submitPptJob.mock.calls[0][0].payload.report_cutoff).toBe(expected);
    expect(mocks.buildChapterGeneratedSlides.mock.calls[0][2]?.toISOString()).toBe(expected);
  });

  it("warns with the effective R&T lock completion, rather than meeting or computed date", async () => {
    const receipt = { v: 1, payloadHash: "fixture", result: { success: true } };
    mocks.prisma.bniFetchJob.findMany.mockResolvedValue([{
      id: "fixture-lock", chapterId: CHAPTER_ID, status: "COMPLETED", triggerType: "RT_LOCK",
      completedAt: new Date("2026-08-26T00:11:00Z"), resultData: {
        rtLock: { v: 1, meetingDate: "2026-08-26", role: "LOCK", seq: 1, slipsMeetingDate: "2026-08-26", slipsOutcome: "IMPORTED" },
        bniWorkerSubmissionReceipts: { PALMS: receipt, SLIPS_AUDIT: receipt },
      },
    }]);
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      definition(SLIDE_A, "slide_a", true, { templateKey: "image_slide", config: {} }),
    ]);
    expect((await POST(validRequest())).status).toBe(202);
    expect(submittedPayload().warnings[0].cutoffDate).toBe("2026-08-26T00:11:00.000Z");
  });

  it("legacy request without a meeting date does not fabricate a report cutoff", async () => {
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      definition(SLIDE_A, "slide_a", true, { templateKey: "image_slide", config: {} }),
    ]);
    expect((await POST(validRequest({ meetingDate: undefined }))).status).toBe(202);
    expect(submittedPayload().warnings[0]).not.toHaveProperty("cutoffDate");
    expect(mocks.submitPptJob.mock.calls[0][0].payload).not.toHaveProperty("report_cutoff");
  });

  it.each([401, 403])("retains authorization status %s without preparing assets", async (status) => {
    mocks.authorizePptChapterAction.mockResolvedValue({ ok: false, status, error: "Forbidden" });
    expect((await POST(validRequest())).status).toBe(status);
    expect(mocks.prepareExternalPptxPayload).not.toHaveBeenCalled();
    expect(mocks.submitPptJob).not.toHaveBeenCalled();
  });

  it("does not downgrade forbidden files into successful missing warnings", async () => {
    mocks.prepareExternalPptxPayload.mockReturnValue({ slide_a: "/app/uploads/forbidden.pptx" });
    mocks.collectExternalAttachments.mockRejectedValue(Object.assign(new Error("forbidden"), { code: "EACCES" }));
    expect((await POST(validRequest())).status).not.toBe(202);
    expect(mocks.submitPptJob).not.toHaveBeenCalled();
  });
  it("does not admit an unauthenticated request", async () => {
    mocks.auth.mockResolvedValue(null);
    expect((await POST(validRequest())).status).toBe(401);
    expect(mocks.authorizePptChapterAction).not.toHaveBeenCalled();
    expect(mocks.submitPptJob).not.toHaveBeenCalled();
  });
  it("disposable data-only fixture survives normal route enrichment and reaches the renderer", async () => {
    const actual = await vi.importActual<typeof import("@/lib/ppt/build-chapter-generated-slides")>("@/lib/ppt/build-chapter-generated-slides");
    const mocked = await import("@/lib/ppt/build-chapter-generated-slides");
    vi.mocked(mocked.applyGeneratedSlideDefinitionConfig).mockImplementationOnce(actual.applyGeneratedSlideDefinitionConfig);
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      definition(SLIDE_A, "fixture_bad", true, { isCustom: true, config: { title: { fixture: "N01" } }, label: "Test Broken Slide" }),
      definition(SLIDE_B, "fixture_good", true, { isCustom: true }),
    ]);
    mocks.buildChapterGeneratedSlides.mockResolvedValue({ slides: {}, warnings: [] });
    expect((await POST(validRequest({ sequenceId: null }))).status).toBe(202);
    const payload = mocks.submitPptJob.mock.calls[0][0].payload;
    expect(payload.slides.fixture_bad).toEqual({ title: { fixture: "N01" } });
    expect(payload.enabled.fixture_bad).toBe(true);
    expect(payload.custom_slide_defs).toContainEqual(expect.objectContaining({ id: "fixture_bad", template: "title_only", label: "Test Broken Slide" }));
    expect(payload.warnings).toEqual([]);
  });
});
