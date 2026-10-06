// T2 wiring: POST /api/ppt/auto-generate hands the generator the R&T lock's completion
// time as its cutoff when an effective lock exists for the requested meeting, and the
// computed slip cutoff otherwise. The helper itself is covered by resolve-deck-cutoff.test.ts;
// this suite proves the route uses it (and keeps the 400 / 500 split).
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import type { PptJobAdmission } from "@/lib/ppt/jobs/types";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SLIDE_A = "11111111-1111-4111-8111-111111111111";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  prisma: {
    chapter: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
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

const ok = { v: 1, payloadHash: "h", result: { success: true } };

function effectiveLock(completedAt: string) {
  return {
    id: "lock-job-1",
    completedAt: new Date(completedAt),
    triggerType: "RT_LOCK",
    resultData: {
      rtLock: { v: 1, meetingDate: "2026-10-07", slipsMeetingDate: "2026-10-07", slipsOutcome: "IMPORTED" },
      bniWorkerSubmissionReceipts: { PALMS: ok, SLIPS_AUDIT: ok },
    },
  };
}

function request(body: Record<string, unknown>) {
  return new NextRequest("http://localhost/api/ppt/auto-generate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ weeklyMembers: [], slides: {}, enabled: {}, ...body }),
  });
}

function builtWithCutoff(): Date | undefined {
  expect(mocks.buildChapterGeneratedSlides).toHaveBeenCalledTimes(1);
  return mocks.buildChapterGeneratedSlides.mock.calls[0][2] as Date | undefined;
}

describe("POST /api/ppt/auto-generate deck cutoff (T2)", () => {
  let info: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    mocks.auth.mockResolvedValue({
      user: { id: "admin-1", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID, email: "admin@example.test" },
      expires: "2026-10-07T00:00:00.000Z",
    });
    mocks.authorizePptChapterAction.mockResolvedValue({ ok: true, chapterId: CHAPTER_ID });
    mocks.prisma.chapter.findUnique.mockResolvedValue({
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
    });
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      {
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
      },
    ]);
    mocks.prisma.masterLayout.findMany.mockResolvedValue([]);
    mocks.prisma.layoutAsset.findMany.mockResolvedValue([]);
    mocks.prisma.chapterTheme.findUnique.mockResolvedValue(null);
    mocks.prisma.pptSequence.findFirst.mockResolvedValue(null);
    mocks.prisma.bniFetchJob.findMany.mockResolvedValue([]);
    mocks.buildChapterGeneratedSlides.mockResolvedValue({ slides: { slide_a: { title: "A" } }, warnings: [] });
    mocks.applySlideStyleOverrides.mockImplementation(() => undefined);
    mocks.prepareExternalPptxPayload.mockReturnValue({});
    mocks.resolveAssetPathsDeep.mockImplementation((value) => value);
    mocks.collectExternalAttachments.mockResolvedValue([]);
    mocks.submitPptJob.mockResolvedValue({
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
      createdAt: "2026-10-06T16:30:00.000Z",
      startedAt: null,
      completedAt: null,
      expiresAt: null,
      error: null,
      deduplicated: false,
    } satisfies PptJobAdmission);
  });

  afterEach(() => {
    info.mockRestore();
  });

  it("an effective R&T lock for the meeting makes its completion time the generator's cutoff", async () => {
    mocks.prisma.bniFetchJob.findMany.mockResolvedValue([effectiveLock("2026-10-06T16:11:00Z")]);

    const response = await POST(request({ meetingDate: "07 October 2026" }));

    expect(response.status).toBe(202);
    expect(builtWithCutoff()?.toISOString()).toBe("2026-10-06T16:11:00.000Z");
    // The lock is looked up for THIS chapter and THIS meeting, on the chapter's own calendar.
    expect(mocks.prisma.bniFetchJob.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          chapterId: CHAPTER_ID,
          status: "COMPLETED",
          resultData: { path: ["rtLock", "meetingDate"], equals: "2026-10-07" },
        }),
      }),
    );
    // The log line says where the cutoff came from, so an operator can tell a locked deck from a computed one.
    expect(info).toHaveBeenCalledWith(
      "[ppt] applying slip-cutoff filter",
      expect.objectContaining({
        meetingDate: "07 October 2026",
        cutoff: "2026-10-06T16:11:00.000Z",
        source: "RT_LOCK",
        lockJobId: "lock-job-1",
      }),
    );
  });

  it("no lock: the generator gets the computed slip cutoff, Tue 21:30 IST", async () => {
    const response = await POST(request({ meetingDate: "07 October 2026" }));

    expect(response.status).toBe(202);
    expect(builtWithCutoff()?.toISOString()).toBe("2026-10-06T16:00:00.000Z");
    expect(info).toHaveBeenCalledWith(
      "[ppt] applying slip-cutoff filter",
      expect.objectContaining({ cutoff: "2026-10-06T16:00:00.000Z", source: "COMPUTED" }),
    );
  });

  it("a request without a meetingDate stays unfiltered and never touches the job table", async () => {
    const response = await POST(request({}));

    expect(response.status).toBe(202);
    expect(builtWithCutoff()).toBeUndefined();
    expect(mocks.prisma.bniFetchJob.findMany).not.toHaveBeenCalled();
  });

  it("an unparseable meetingDate is still a 400 and nothing is generated", async () => {
    const response = await POST(request({ meetingDate: "not-a-date" }));

    expect(response.status).toBe(400);
    expect(mocks.buildChapterGeneratedSlides).not.toHaveBeenCalled();
    expect(mocks.submitPptJob).not.toHaveBeenCalled();
  });

  it("a failing lock lookup is a 500, not a silently different deck and not a 400", async () => {
    mocks.prisma.bniFetchJob.findMany.mockRejectedValue(new Error("connection reset"));
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const response = await POST(request({ meetingDate: "2026-10-07" }));

    expect(response.status).toBe(500);
    expect(mocks.buildChapterGeneratedSlides).not.toHaveBeenCalled();
    expect(mocks.submitPptJob).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
