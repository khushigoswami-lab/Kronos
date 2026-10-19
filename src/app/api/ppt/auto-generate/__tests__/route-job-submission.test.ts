import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import type {
  PptExternalAttachment,
  PptJobAdmission,
} from "@/lib/ppt/jobs/types";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_CHAPTER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const JOB_ID = "11111111-1111-4111-8111-111111111111";

const ATTACHMENTS: PptExternalAttachment[] = [
  {
    memberName: "presentations/external-deck.pptx",
    sourcePath: "/app/uploads/external-deck.pptx",
    size: 123,
    mtimeNs: "456000000000",
  },
];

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
    pptSequence: { findFirst: vi.fn() },
    bniFetchJob: { findMany: vi.fn() },
    layoutAsset: { findMany: vi.fn() },
    chapterTheme: { findUnique: vi.fn() },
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
vi.mock('@/lib/central-stats', async (original) => ({
  ...await original<typeof import('@/lib/central-stats')>(),
  getPlatformCentralStats: vi.fn(async () => ({ available: true, revision: 4, globalStats: [{ value: '999', label: 'Central' }] })),
}));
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
import { PptJobHttpError, PptJobTimeoutError } from "@/lib/ppt/jobs/client";

function chapterAdminSession(chapterId: string) {
  return {
    user: {
      id: "admin-1",
      role: "CHAPTER_ADMIN",
      chapterId,
      email: "admin@example.test",
    },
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

function definitions() {
  return [
    {
      slideKey: "slide_01_welcome",
      templateKey: "title_only",
      label: "Welcome",
      section: "Opening",
      isCustom: false,
      isEnabled: true,
      config: { title: "Welcome" },
    },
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

function queuedSubmission(
  overrides: Partial<PptJobAdmission> = {},
): PptJobAdmission {
  return {
    jobId: JOB_ID,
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
    ...overrides,
  };
}

describe.skip("POST /api/ppt/auto-generate job submission", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue(chapterAdminSession(CHAPTER_ID));
    mocks.authorizePptChapterAction.mockResolvedValue({ ok: true, chapterId: CHAPTER_ID });
    mocks.prisma.chapter.findFirst.mockResolvedValue(chapter());
    mocks.prisma.chapter.findUnique.mockResolvedValue(chapter());
    mocks.prisma.member.findMany.mockResolvedValue([]);
    mocks.prisma.slideDefinition.findMany.mockResolvedValue(definitions());
    mocks.buildDesignationSlides.mockResolvedValue([]);
    mocks.buildRulesBasedSlides.mockResolvedValue(undefined);
    mocks.buildDataDrivenSlides.mockResolvedValue(undefined);
    mocks.loadPublishedSeatingMembers.mockResolvedValue(null);
    mocks.applySlideStyleOverrides.mockImplementation(() => undefined);
    mocks.prepareExternalPptxPayload.mockReturnValue({
      "external-deck": "/app/uploads/external-deck.pptx",
    });
    mocks.resolveAssetPathsDeep.mockImplementation((value) => value);
    mocks.collectExternalAttachments.mockResolvedValue(ATTACHMENTS);
    mocks.submitPptJob.mockResolvedValue(queuedSubmission());
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.endsWith("/meeting-data")) {
        return new Response("{}", { status: 200 });
      }
      if (url.endsWith("/generate-full")) {
        return new Response(JSON.stringify({ filename: "deck.pptx" }), {
          status: 200,
        });
      }
      return new Response(new Uint8Array([0x50, 0x4b]), { status: 200 });
    }));
  });

  it.each([false, true])(
    "returns public 202 job URLs for deduplicated=%s",
    async (deduplicated) => {
      mocks.submitPptJob.mockResolvedValue(queuedSubmission({ deduplicated }));

      const response = await POST(validRequest());

      expect(response.status).toBe(202);
      expect(await response.json()).toMatchObject({
        jobId: JOB_ID,
        status: "QUEUED",
        deduplicated,
        statusUrl: `/api/ppt/jobs/${JOB_ID}?chapterId=${CHAPTER_ID}`,
        downloadUrl: `/api/ppt/jobs/${JOB_ID}/download?chapterId=${CHAPTER_ID}`,
      });
      expect(mocks.submitPptJob).toHaveBeenCalledWith(expect.objectContaining({
        chapterId: CHAPTER_ID,
        downloadFilename: expect.stringMatching(/\.zip$/),
        payload: expect.objectContaining({
          slides: expect.any(Object),
          enabled: expect.any(Object),
        }),
        attachments: ATTACHMENTS,
        contractVersion: 1,
      }));
    },
  );

  it("rejects unauthenticated requests before chapter or slide data queries", async () => {
    mocks.auth.mockResolvedValue(null);

    const response = await POST(validRequest());

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Unauthorized" });
    expect(mocks.prisma.chapter.findFirst).not.toHaveBeenCalled();
    expect(mocks.prisma.chapter.findUnique).not.toHaveBeenCalled();
    expect(mocks.prisma.member.findMany).not.toHaveBeenCalled();
    expect(mocks.prisma.slideDefinition.findMany).not.toHaveBeenCalled();
  });

  it("rejects a chapter admin's cross-chapter request before payload queries", async () => {
    mocks.authorizePptChapterAction.mockResolvedValueOnce({
      ok: false,
      status: 403,
      error: "Forbidden",
    });
    const response = await POST(validRequest({ chapterId: OTHER_CHAPTER_ID }));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Forbidden" });
    expect(mocks.prisma.chapter.findUnique).not.toHaveBeenCalled();
    expect(mocks.prisma.member.findMany).not.toHaveBeenCalled();
  });

  it("scopes active member payload data to the authorized chapter", async () => {
    await POST(validRequest());

    expect(mocks.prisma.member.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: "ACTIVE", chapterId: CHAPTER_ID },
      }),
    );
  });

  it("submits the same fingerprint for identical effective snapshots", async () => {
    await POST(validRequest());
    await POST(validRequest());

    const first = mocks.submitPptJob.mock.calls[0][0];
    const second = mocks.submitPptJob.mock.calls[1][0];
    expect(first.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(second.fingerprint).toBe(first.fingerprint);
  });

  it("saves meeting data but never invokes synchronous generation or download", async () => {
    await POST(validRequest());

    const fetchUrls = vi.mocked(fetch).mock.calls.map(([url]) => String(url));
    expect(fetchUrls).toEqual([expect.stringMatching(/\/meeting-data$/)]);
    expect(fetchUrls).not.toEqual(expect.arrayContaining([
      expect.stringContaining("/generate-full"),
      expect.stringContaining("/static/downloads/"),
    ]));
  });

  it.each([
    { status: 400, expected: 400, retryAfter: null },
    { status: 507, expected: 507, retryAfter: null },
  ])("preserves internal admission HTTP $status without leaking details", async ({
    status,
    expected,
    retryAfter,
  }) => {
    mocks.submitPptJob.mockRejectedValue(
      new PptJobHttpError("private upstream diagnostic", status, retryAfter),
    );

    const response = await POST(validRequest());

    expect(response.status).toBe(expected);
    expect(JSON.stringify(await response.json())).not.toContain("private");
  });

  it("preserves Retry-After for queue admission failures", async () => {
    mocks.submitPptJob.mockRejectedValue(
      new PptJobHttpError("private queue detail", 429, 7),
    );

    const response = await POST(validRequest());

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("7");
    expect(JSON.stringify(await response.json())).not.toContain("private");
  });

  it("maps network and parser failures to a non-leaking 502", async () => {
    mocks.submitPptJob.mockRejectedValue(
      new TypeError("private ppt-service response body"),
    );

    const response = await POST(validRequest());

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "PPT service unavailable" });
  });

  it("maps meeting-data network failures to a non-leaking 502", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("private meeting-data network detail")),
    );

    const response = await POST(validRequest());

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "PPT service unavailable" });
    expect(mocks.submitPptJob).not.toHaveBeenCalled();
  });
});

describe("POST /api/ppt/auto-generate layout linkage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prisma.pptSequence.findFirst.mockResolvedValue(null);
    mocks.prisma.bniFetchJob.findMany.mockResolvedValue([]);
    mocks.auth.mockResolvedValue(chapterAdminSession(CHAPTER_ID));
    mocks.authorizePptChapterAction.mockResolvedValue({ ok: true, chapterId: CHAPTER_ID });
    mocks.prisma.chapter.findUnique.mockResolvedValue(chapter());
    mocks.prisma.slideDefinition.findMany.mockResolvedValue(definitions());
    mocks.prisma.masterLayout.findMany.mockResolvedValue([]);
    mocks.prisma.layoutAsset.findMany.mockResolvedValue([]);
    mocks.prisma.chapterTheme.findUnique.mockResolvedValue(null);
    mocks.buildChapterGeneratedSlides.mockResolvedValue({
      slides: { slide_01_welcome: { title: "Welcome" } },
      warnings: [],
    });
    mocks.applySlideStyleOverrides.mockImplementation(() => undefined);
    mocks.prepareExternalPptxPayload.mockReturnValue({});
    mocks.resolveAssetPathsDeep.mockImplementation((value) => value);
    mocks.collectExternalAttachments.mockResolvedValue([]);
    mocks.submitPptJob.mockResolvedValue(queuedSubmission());
  });

  it('cards_warning_paths auto generation carries counts only beside existing warnings', async () => {
    const key = 'slide_28_global_stats';
    const config = { _cards: [{ stats: 'PRIVATE' }], stats: 'malformed root' };
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([{ ...definitions()[0], slideKey: key, templateKey: 'stats', config }]);
    mocks.buildChapterGeneratedSlides.mockResolvedValue({ slides: { [key]: config }, warnings: [] });
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect((await POST(validRequest())).status).toBe(202);
      const warnings = mocks.submitPptJob.mock.calls[0][0].payload.warnings;
      expect(warnings).toContainEqual({ code: 'STATS_CARDS_PRESENT', slideCount: 1, cardCount: 1 });
      expect(log.mock.calls).toContainEqual([{ code: 'STATS_CARDS_PRESENT', slideCount: 1, cardCount: 1 }]);
      expect(JSON.stringify(warnings)).not.toContain('PRIVATE');
    } finally { log.mockRestore(); }
  });

  it("keeps an unselected flag-false chapter payload free of inventory layouts", async () => {
    const inventoryDocument = {
      version: 1,
      size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "color", value: "#7C2D12" },
      elements: [],
      slots: [],
    };
    mocks.prisma.masterLayout.findMany.mockResolvedValue([
      { id: "inventory-layout", name: "Default — title_only", document: inventoryDocument },
    ]);

    const response = await POST(validRequest());

    expect(response.status).toBe(202);
    const payload = mocks.submitPptJob.mock.calls[0][0].payload;
    expect(payload).not.toHaveProperty("chapter_id");
    expect(payload).not.toHaveProperty("resolved_layouts");
    expect(payload).not.toHaveProperty("linked_layout_keys");
  });

  it("sends an explicitly linked reference layout and exact origin key", async () => {
    const selectedDocument = {
      version: 1,
      size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "color", value: "#1D4ED8" },
      elements: [],
      slots: [],
    };
    mocks.prisma.chapter.findUnique.mockResolvedValue({
      ...chapter(),
      isReferenceChapter: true,
    });
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([{
      ...definitions()[0],
      masterLayoutId: "layout-selected",
    }]);
    mocks.prisma.masterLayout.findMany.mockResolvedValue([
      { id: "layout-selected", name: "Explicit", document: selectedDocument },
    ]);

    const response = await POST(validRequest());

    expect(response.status).toBe(202);
    expect(mocks.submitPptJob.mock.calls[0][0].payload).toMatchObject({
      chapter_id: CHAPTER_ID,
      linked_layout_keys: ["slide_01_welcome"],
      resolved_layouts: {
        slide_01_welcome: { ...selectedDocument, templateKey: "title_only" },
      },
    });
  });
});

describe("POST /api/ppt/auto-generate submit timeout and retry safety", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prisma.pptSequence.findFirst.mockResolvedValue(null);
    mocks.prisma.bniFetchJob.findMany.mockResolvedValue([]);
    mocks.auth.mockResolvedValue(chapterAdminSession(CHAPTER_ID));
    mocks.authorizePptChapterAction.mockResolvedValue({ ok: true, chapterId: CHAPTER_ID });
    mocks.prisma.chapter.findUnique.mockResolvedValue(chapter());
    mocks.prisma.slideDefinition.findMany.mockResolvedValue(definitions());
    mocks.prisma.masterLayout.findMany.mockResolvedValue([]);
    mocks.prisma.layoutAsset.findMany.mockResolvedValue([]);
    mocks.prisma.chapterTheme.findUnique.mockResolvedValue(null);
    mocks.buildChapterGeneratedSlides.mockResolvedValue({
      slides: { slide_01_welcome: { title: "Welcome" } },
      warnings: [],
    });
    mocks.applySlideStyleOverrides.mockImplementation(() => undefined);
    mocks.prepareExternalPptxPayload.mockReturnValue({});
    mocks.resolveAssetPathsDeep.mockImplementation((value) => value);
    mocks.collectExternalAttachments.mockResolvedValue([]);
    mocks.submitPptJob.mockResolvedValue(queuedSubmission());
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("answers a ppt-service submit timeout with a non-leaking 504 the UI maps to the retry message", async () => {
    mocks.submitPptJob.mockRejectedValue(new PptJobTimeoutError());

    const response = await POST(validRequest());

    expect(response.status).toBe(504);
    expect(await response.json()).toEqual({ error: "PPT service timed out" });
  });

  it("keeps the same fingerprint when a user retries after a timeout, even though the timestamped filename changes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-13T05:49:51.000Z"));
    mocks.submitPptJob.mockRejectedValueOnce(new PptJobTimeoutError());
    const timedOut = await POST(validRequest());

    vi.setSystemTime(new Date("2026-10-13T05:51:31.000Z"));
    const retried = await POST(validRequest());

    expect(timedOut.status).toBe(504);
    expect(retried.status).toBe(202);
    const first = mocks.submitPptJob.mock.calls[0][0];
    const retry = mocks.submitPptJob.mock.calls[1][0];
    // The per-call, second-resolution filename differs ...
    expect(first.downloadFilename).not.toBe(retry.downloadFilename);
    // ... but it is not an input to the fingerprint, which ppt-service dedupes on.
    expect(retry.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(retry.fingerprint).toBe(first.fingerprint);
  });
});
