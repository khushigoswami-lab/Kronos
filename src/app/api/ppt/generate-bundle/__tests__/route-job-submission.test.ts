import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DeckWarnings } from "@/components/ppt/DeckWarnings";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import * as generatedSlides from "@/lib/ppt/build-chapter-generated-slides";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import type {
  PptExternalAttachment,
  PptJobAdmission,
} from "@/lib/ppt/jobs/types";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_CHAPTER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const JOB_ID = "11111111-1111-4111-8111-111111111111";

const ATTACHMENTS: PptExternalAttachment[] = [
  {
    memberName: "presentations/slide_9.pptx",
    sourcePath: "/app/uploads/slide_9.pptx",
    size: 123,
    mtimeNs: "456000000000",
  },
];

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  prisma: {
    chapter: { findFirst: vi.fn(), findUnique: vi.fn() },
    slideDefinition: { findMany: vi.fn() },
    masterLayout: { findMany: vi.fn() },
    layoutAsset: { findMany: vi.fn() },
    chapterTheme: { findUnique: vi.fn() },
  },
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
vi.mock("@/lib/ppt/bundle", () => ({
  prepareExternalPptxPayload: mocks.prepareExternalPptxPayload,
  resolveAssetPathsDeep: mocks.resolveAssetPathsDeep,
  collectExternalAttachments: mocks.collectExternalAttachments,
}));
vi.mock("@/lib/ppt/jobs/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ppt/jobs/client")>()),
  submitPptJob: mocks.submitPptJob,
}));

import { PptJobHttpError, PptJobTimeoutError } from "@/lib/ppt/jobs/client";
import { POST } from "../route";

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

function manualRequest(body: Record<string, unknown> = {}) {
  return new NextRequest("http://localhost/api/ppt/generate-bundle", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      slides: {},
      enabled: {},
      chapterId: CHAPTER_ID,
      ...body,
    }),
  });
}

function definitions() {
  return [
    {
      slideKey: "slide_01_welcome",
      isEnabled: true,
      templateKey: "title_only",
      config: {},
    },
    {
      slideKey: "slide_20a_triple_diamond_club",
      isEnabled: true,
      templateKey: "multi_person",
      config: {},
    },
    {
      slideKey: "slide_46a_power_slots",
      isEnabled: true,
      templateKey: "power_slot",
      config: { power_slots: [{ media_path: "/uploads/video.mp4" }] },
    },
  ];
}

describe("POST /api/ppt/generate-bundle job submission", () => {
  it.each([
    { name: "UTC", report_cutoff: "2026-08-25T16:00:00.000Z", cutoff: "2026-08-25T16:00:00.000Z" },
    { name: "explicit offset", report_cutoff: "2026-08-25T21:30:00+05:30", cutoff: "2026-08-25T21:30:00+05:30" },
    { name: "absent", cutoff: undefined },
    { name: "null", report_cutoff: null, cutoff: undefined },
    ...["", "2026-08-25", "2026-02-30T16:00:00Z", "2026-08-25T16:00:00", "2026-08-25T16:00:00Z /private/member.jpg", "Traceback C:\\private\\member.jpg", 42, {}].map((report_cutoff) => ({ name: `invalid ${JSON.stringify(report_cutoff)}`, report_cutoff, cutoff: undefined })),
  ])("uses only a valid explicit cutoff for manual omissions ($name)", async (entry) => {
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      { slideKey: "test_image", label: "Test Image", isEnabled: true, templateKey: "image_slide", config: {} },
      { slideKey: "slide_9", label: "Test Linked Deck", isEnabled: true, templateKey: "external_pptx", config: {} },
      { slideKey: "neighbor", label: "Neighbor", isEnabled: true, templateKey: "title_only", config: {} },
    ]);
    mocks.collectExternalAttachments.mockRejectedValue(Object.assign(new Error("private /app/uploads/slide_9.pptx"), { code: "ENOENT" }));
    const input = {
      meetingDate: "2026-08-26T00:00:00.000Z",
      ...(Object.hasOwn(entry, "report_cutoff") ? { report_cutoff: entry.report_cutoff } : {}),
      slides: { slide_9: { pptx_path: "/uploads/slide_9.pptx", pptx_rel_target: "./presentations/slide_9.pptx" }, neighbor: { title: "Before and after" } },
      slide_order: ["neighbor", "test_image", "slide_9"],
    };
    expect((await POST(manualRequest(input))).status).toBe(202);
    const submitted = mocks.submitPptJob.mock.calls[0][0];
    const context = entry.cutoff ? { cutoffDate: entry.cutoff } : {};
    expect(submitted.payload.warnings).toEqual([
      { code: "SLIDE_SKIPPED_MISSING_MEDIA", slideKey: "test_image", label: "Test Image", reason: "Its required media is missing.", ...context },
      { code: "ATTACHMENT_MISSING", slideKey: "slide_9", label: "Test Linked Deck", reason: "Its linked PowerPoint file is missing.", ...context },
    ]);
    expect(submitted.attachments).toEqual([]);
    expect(submitted.payload.enabled).toEqual({ test_image: false, slide_9: true, neighbor: true });
    expect(submitted.payload.slide_order).toEqual(input.slide_order);
    expect(submitted.payload.slides.neighbor).toEqual(input.slides.neighbor);
    if (entry.cutoff) expect(submitted.payload.report_cutoff).toBe(entry.cutoff);
    else if (Object.hasOwn(entry, "report_cutoff") && entry.report_cutoff === null) expect(submitted.payload.report_cutoff).toBeNull();
    else expect(submitted.payload).not.toHaveProperty("report_cutoff");
  });

  it.each(["live", "saved"])("excludes archived ordinary/custom/role/copy definitions from the submitted %s snapshot", async (context) => {
    const actual = await vi.importActual<typeof import("@/lib/ppt/bundle")>("@/lib/ppt/bundle");
    mocks.prepareExternalPptxPayload.mockImplementation(actual.prepareExternalPptxPayload);
    mocks.resolveAssetPathsDeep.mockImplementation(actual.resolveAssetPathsDeep);
    mocks.collectExternalAttachments.mockResolvedValue([]);
    const archived = [
      { slideKey: "ordinary", templateKey: "title_only", config: { title: "Archived Ordinary" } },
      { slideKey: "custom", templateKey: "external_pptx", config: { pptx_path: "/uploads/archived.pptx" } },
      { slideKey: "role", templateKey: "multi_person", config: { sourceType: "DESIGNATION", people: [{ name: "Archived Holder" }] } },
      { slideKey: "ordinary__copy1", templateKey: "title_only", config: { title: "Archived Copy", copyOf: "ordinary" } },
      { slideKey: "missing_image", templateKey: "image_slide", config: {} },
    ].map((definition) => ({ ...definition, isArchived: true, isEnabled: true }));
    const visible = [
      { slideKey: "valid_static", templateKey: "multi_person", config: { sourceType: "STATIC", people: [{ name: "Static Person" }] }, isEnabled: true },
      { slideKey: "valid_custom", templateKey: "title_only", config: { title: "Valid Custom" }, isEnabled: true },
      { slideKey: "valid_image", templateKey: "image_slide", config: { image: "/uploads/valid.png" }, isEnabled: true },
      { slideKey: "disabled_source", templateKey: "title_only", config: { title: "Disabled Source" }, isEnabled: false },
      { slideKey: "disabled_source__copy1", templateKey: "title_only", config: { title: "Enabled Copy", copyOf: "disabled_source" }, isEnabled: true },
    ].map((definition) => ({ ...definition, isArchived: false }));
    const catalog = [...archived, ...visible];
    mocks.prisma.slideDefinition.findMany.mockResolvedValue(catalog);
    const slideOrder = ["custom", "valid_static", "ordinary", "disabled_source", "disabled_source__copy1", "role", "valid_custom", "ordinary__copy1", "missing_image", "valid_image", "client_custom"];
    const response = await POST(manualRequest({
      slides: {
        ...(context === "live" ? Object.fromEntries(catalog.map((definition) => [definition.slideKey, definition.config])) : {}),
        client_custom: { title: "Client Custom" },
      },
      // Stale live/saved flags must lose to catalog state in both directions.
      enabled: Object.fromEntries([...catalog.map((definition) => [definition.slideKey, !definition.isEnabled || definition.isArchived]), ["client_custom", true]]),
      custom_slide_defs: catalog.map((definition) => ({ id: definition.slideKey, template: definition.templateKey })),
      slide_order: slideOrder,
    }));
    expect(response.status).toBe(202);
    expect(mocks.submitPptJob).toHaveBeenCalledTimes(1);
    const submitted = mocks.submitPptJob.mock.calls[0][0];
    const payload = submitted.payload;
    if (process.env.K14_MANUAL_EVIDENCE) {
      writeFileSync(path.join(process.env.K14_MANUAL_EVIDENCE, `manual-${context}.json`), JSON.stringify(submitted, null, 2));
    }
    expect(payload.enabled).toEqual({
      ordinary: false, custom: false, role: false, ordinary__copy1: false, missing_image: false,
      valid_static: true, valid_custom: true, valid_image: true,
      disabled_source: false, disabled_source__copy1: true, client_custom: true,
    });
    expect(payload.slide_order).toEqual(slideOrder);
    expect(payload.slide_order.filter((key: string) => payload.enabled[key])).toEqual([
      "valid_static", "disabled_source__copy1", "valid_custom", "valid_image", "client_custom",
    ]);
    expect(payload.custom_slide_defs).toEqual(catalog.map((definition) => ({ id: definition.slideKey, template: definition.templateKey })));
    expect(payload.warnings).toEqual([]);
    expect(submitted.attachments).toEqual([]);
    expect(mocks.prepareExternalPptxPayload.mock.results[0].value).toEqual({});
    expect(mocks.prisma.slideDefinition.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { chapterId: CHAPTER_ID }, select: expect.objectContaining({ isArchived: true }),
    }));
  });

  it("skips a missing manual attachment with a named warning and preserves download submission", async () => {
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      { slideKey: "slide_9", label: "Test Linked Deck", isEnabled: true, templateKey: "external_pptx", config: {} },
    ]);
    mocks.collectExternalAttachments.mockRejectedValue(Object.assign(new Error("private /app/uploads/slide_9.pptx"), { code: "ENOENT" }));
    const response = await POST(manualRequest({ slides: {
      slide_9: { pptx_path: "/uploads/slide_9.pptx", pptx_rel_target: "./presentations/slide_9.pptx" },
    } }));
    expect(response.status).toBe(202);
    expect(mocks.submitPptJob.mock.calls[0][0]).toMatchObject({
      attachments: [], payload: { slide_labels: { slide_9: "Test Linked Deck" }, enabled: { slide_9: true }, warnings: [{
        code: "ATTACHMENT_MISSING", slideKey: "slide_9", label: "Test Linked Deck",
        reason: "Its linked PowerPoint file is missing.",
      }] },
    });
  });

  it.each([
    { context: "utc", report_cutoff: "2026-08-25T16:00:00.000Z", cutoffDate: "2026-08-25T16:00:00.000Z" },
    { context: "offset", report_cutoff: "2026-08-25T21:30:00+05:30", cutoffDate: "2026-08-25T21:30:00+05:30" },
    { context: "absent", report_cutoff: undefined, cutoffDate: undefined },
    { context: "invalid", report_cutoff: "2026-08-25", cutoffDate: undefined },
  ])("submits no-upload callback warnings through the real preparation helper ($context)", async ({ context, report_cutoff, cutoffDate }) => {
    const actual = await vi.importActual<typeof import("@/lib/ppt/bundle")>("@/lib/ppt/bundle");
    mocks.prepareExternalPptxPayload.mockImplementation(actual.prepareExternalPptxPayload);
    mocks.resolveAssetPathsDeep.mockImplementation(actual.resolveAssetPathsDeep);
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      { slideKey: "linked", label: "Test Linked Deck", isEnabled: true, templateKey: "external_pptx", config: {} },
      { slideKey: "weekly", label: "Weekly Members", isEnabled: true, templateKey: "weekly_presentation", config: {} },
      { slideKey: "off", label: "Off", isEnabled: false, templateKey: "external_pptx", config: {} },
    ]);
    expect((await POST(manualRequest({ report_cutoff, meetingDate: "2026-08-26", slides: {
      linked: { templateKey: "external_pptx" },
      weekly: { _cards: [{ name: "Before" }, { __unit: "power_slot", media_type: "pptx" }, { name: "After" }] },
      off: { templateKey: "external_pptx" },
    }, slide_order: ["linked", "weekly", "off"], custom_slide_defs: [
      { id: "linked", template: "external_pptx", fields: [] },
      { id: "weekly", template: "weekly_presentation", fields: [] },
      { id: "off", template: "external_pptx", fields: [] },
    ] }))).status).toBe(202);
    const payload = mocks.submitPptJob.mock.calls[0][0].payload;
    const cutoffContext = cutoffDate ? { cutoffDate } : {};
    expect(payload.warnings).toEqual([
      { code: "ATTACHMENT_MISSING", slideKey: "linked", label: "Test Linked Deck", reason: "No presentation uploaded.", ...cutoffContext },
      { code: "ATTACHMENT_MISSING", slideKey: "weekly", label: "Weekly Members (Power Slot)", reason: "No presentation uploaded.", ...cutoffContext },
    ]);
    if (cutoffDate) expect(payload.report_cutoff).toBe(cutoffDate);
    else expect(payload).not.toHaveProperty("report_cutoff");
    expect(payload.enabled).toMatchObject({ linked: true, weekly: true, off: false });
    expect(payload.slides.weekly._cards).toHaveLength(3);
    const display = renderToStaticMarkup(createElement(DeckWarnings, { warnings: payload.warnings }));
    expect(display).toContain("No presentation uploaded.");
    expect(display).toContain("Weekly Members (Power Slot)");
    if (cutoffDate) expect(display.split(`Report cutoff: ${cutoffDate}`)).toHaveLength(3);
    else expect(display).not.toContain("Report cutoff:");
    expect(display).not.toContain("Left Out");
    if (process.env.K456_FOLLOWUP_CAPTURE_DIR) {
      writeFileSync(path.join(process.env.K456_FOLLOWUP_CAPTURE_DIR, `${context}-manual-submission.json`), JSON.stringify(payload, null, 2), { flag: "wx" });
    }
    if (process.env.K447_CAPTURE_SUBMISSION === "1") {
      const folder = path.join(process.cwd(), "artifacts/pathway-K/KFIX-447");
      mkdirSync(folder, { recursive: true });
      writeFileSync(path.join(folder, "actual-manual-submission.json"), JSON.stringify(payload, null, 2));
    }

  });

  it.each(["/uploads/chapter/image.png", "/uploads/chapter/video.mp4", "https://example.test/presentation.pptx"])("rejects malformed manual presentation references before submission: %s", async source => {
    const actual = await vi.importActual<typeof import("@/lib/ppt/bundle")>("@/lib/ppt/bundle");
    mocks.prepareExternalPptxPayload.mockImplementation(actual.prepareExternalPptxPayload);
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([{ slideKey: "linked", label: "Linked", isEnabled: true, templateKey: "external_pptx", config: {} }]);
    expect((await POST(manualRequest({ slides: { linked: { pptx_path: source } } }))).status).not.toBe(202);
    expect(mocks.submitPptJob).not.toHaveBeenCalled();
    expect(mocks.collectExternalAttachments).not.toHaveBeenCalled();
  });
  it("warns when the manual catalog enables a slide with missing required media", async () => {
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      { slideKey: "test_image", label: "Test Image", isEnabled: true, templateKey: "image_slide", config: {} },
      { slideKey: "off_image", label: "Off Image", isEnabled: false, templateKey: "image_slide", config: {} },
    ]);
    mocks.prepareExternalPptxPayload.mockReturnValue({});
    expect((await POST(manualRequest())).status).toBe(202);
    expect(mocks.submitPptJob.mock.calls[0][0].payload.warnings).toEqual([{
      code: "SLIDE_SKIPPED_MISSING_MEDIA", slideKey: "test_image", label: "Test Image",
      reason: "Its required media is missing.",
    }]);
  });

  it.each(["EACCES", "EPERM"])("does not skip a forbidden manual attachment (%s)", async (code) => {
    mocks.collectExternalAttachments.mockRejectedValue(Object.assign(new Error("forbidden"), { code }));
    expect((await POST(manualRequest())).status).toBe(400);
    expect(mocks.submitPptJob).not.toHaveBeenCalled();
  });
  it("does not downgrade a traversal path to a missing-attachment success", async () => {
    const actual = await vi.importActual<typeof import("@/lib/ppt/bundle")>("@/lib/ppt/bundle");
    mocks.prepareExternalPptxPayload.mockImplementation(actual.prepareExternalPptxPayload);
    const response = await POST(manualRequest({ slides: { escape: { pptx_path: "/uploads/../secret.pptx" } }, enabled: { escape: true } }));
    expect(response.status).not.toBe(202);
    expect(mocks.collectExternalAttachments).not.toHaveBeenCalled();
    expect(mocks.submitPptJob).not.toHaveBeenCalled();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue(chapterAdminSession(CHAPTER_ID));
    mocks.authorizePptChapterAction.mockResolvedValue({ ok: true, chapterId: CHAPTER_ID });
    mocks.prisma.slideDefinition.findMany.mockResolvedValue(definitions());
    mocks.prisma.chapter.findUnique.mockResolvedValue({
      name: "Fixture chapter",
      pptLayoutOption: "CUSTOM",
      activeLayoutSnapshot: null,
      activeMasterLayoutId: null,
      isReferenceChapter: false,
    });
    mocks.prisma.masterLayout.findMany.mockResolvedValue([]);
    mocks.prisma.layoutAsset.findMany.mockResolvedValue([]);
    mocks.prisma.chapterTheme.findUnique.mockResolvedValue(null);
    mocks.prepareExternalPptxPayload.mockReturnValue({
      slide_9: "/app/uploads/slide_9.pptx",
    });
    mocks.resolveAssetPathsDeep.mockImplementation((value) => value);
    mocks.collectExternalAttachments.mockResolvedValue(ATTACHMENTS);
    mocks.submitPptJob.mockResolvedValue(queuedSubmission());
    vi.stubGlobal("fetch", vi.fn());
  });

  it("forwards each stored stats config version to the generator definitions", async () => {
    const globalKey = "slide_28_global_stats";
    const indiaKey = "slide_29_india_stats";
    const globalConfig = { hasOverride: true, stats: [{ value: "123", label: "Global" }] };
    const indiaConfig = { hasOverride: true, stats: [{ value: "456", label: "India" }] };
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      { ...definitions()[0], slideKey: indiaKey, config: {}, statsConfigVersion: 11 },
      { ...definitions()[0], slideKey: globalKey, config: {}, statsConfigVersion: 7 },
    ]);
    mocks.prepareExternalPptxPayload.mockReturnValue({});
    const applyConfig = vi.spyOn(generatedSlides, "applyGeneratedSlideDefinitionConfig");
    try {
      const response = await POST(manualRequest({
        slides: { [globalKey]: globalConfig, [indiaKey]: indiaConfig },
      }));

      expect(response.status).toBe(202);
      expect(applyConfig).toHaveBeenCalledWith(expect.any(Object), [
        { slideKey: globalKey, config: globalConfig, statsConfigVersion: 7 },
        { slideKey: indiaKey, config: indiaConfig, statsConfigVersion: 11 },
      ], expect.any(Object));
      expect(mocks.prisma.slideDefinition.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { chapterId: CHAPTER_ID },
          select: expect.objectContaining({ statsConfigVersion: true }),
        }),
      );
      expect(mocks.submitPptJob.mock.calls[0][0].payload.slides).toMatchObject({
        [globalKey]: { stats: globalConfig.stats, _k61_complete_stats: true },
        [indiaKey]: { stats: indiaConfig.stats, _k61_complete_stats: true },
      });
    } finally {
      applyConfig.mockRestore();
    }
  });

  it('cards_warning_paths manual generation preserves card content and emits counts only', async () => {
    const key = 'slide_28_global_stats', config = { _cards: [{ stats: 'PRIVATE' }], stats: 'bad root' };
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([{ ...definitions()[0], slideKey: key, templateKey: 'stats', config }]);
    mocks.prepareExternalPptxPayload.mockReturnValue({});
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect((await POST(manualRequest({ slides: { [key]: config } }))).status).toBe(202);
      const payload = mocks.submitPptJob.mock.calls[0][0].payload;
      expect(payload.slides[key]._cards).toEqual(config._cards);
      expect(payload.warnings).toContainEqual({ code: 'STATS_CARDS_PRESENT', slideCount: 1, cardCount: 1 });
      expect(log.mock.calls).toContainEqual([{ code: 'STATS_CARDS_PRESENT', slideCount: 1, cardCount: 1 }]);
      expect(JSON.stringify(payload.warnings)).not.toContain('PRIVATE');
    } finally { log.mockRestore(); }
  });

  it("submits the enriched manual payload and always requests a ZIP", async () => {
    const response = await POST(manualRequest({
      slides: {
        slide_20a_triple_diamond_club: { title: "Triple Diamond Club", people: [] },
        slide_46a_power_slots: {
          power_slots: [{ media_path: "/uploads/video.mp4" }],
        },
      },
      enabled: { custom_slide: true },
    }));

    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({
      jobId: JOB_ID,
      status: "QUEUED",
      statusUrl: `/api/ppt/jobs/${JOB_ID}?chapterId=${CHAPTER_ID}`,
      downloadUrl: `/api/ppt/jobs/${JOB_ID}/download?chapterId=${CHAPTER_ID}`,
    });
    expect(mocks.prisma.slideDefinition.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { chapterId: CHAPTER_ID } }),
    );
    expect(mocks.collectExternalAttachments).toHaveBeenCalledWith({
      slide_9: "/app/uploads/slide_9.pptx",
    });
    expect(mocks.submitPptJob).toHaveBeenCalledWith(expect.objectContaining({
      fingerprint: expect.stringMatching(/^[a-f0-9]{64}$/),
      chapterId: CHAPTER_ID,
      downloadFilename: expect.stringMatching(/\.zip$/),
      payload: expect.objectContaining({
        slides: expect.any(Object),
        enabled: {
          slide_01_welcome: true,
          slide_20a_triple_diamond_club: false,
          slide_46a_power_slots: false,
          custom_slide: true,
        },
      }),
      attachments: ATTACHMENTS,
      contractVersion: 1,
    }));
    expect(mocks.submitPptJob.mock.calls[0][0].payload).not.toHaveProperty("chapterId");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps an unselected flag-false chapter free of catalog layouts", async () => {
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

    const response = await POST(manualRequest());

    expect(response.status).toBe(202);
    const payload = mocks.submitPptJob.mock.calls[0][0].payload;
    expect(payload).not.toHaveProperty("chapter_id");
    expect(payload).not.toHaveProperty("resolved_layouts");
    expect(payload).not.toHaveProperty("linked_layout_keys");
  });

  it("sends a selected per-slide layout and its exact renderer origin key", async () => {
    const selectedDocument = {
      version: 1,
      size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "color", value: "#0F766E" },
      elements: [],
      slots: [],
    };
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([{
      ...definitions()[0],
      masterLayoutId: "layout-selected",
    }]);
    mocks.prisma.masterLayout.findMany.mockResolvedValue([
      { id: "layout-selected", name: "Explicit", document: selectedDocument },
    ]);

    const response = await POST(manualRequest({
      slides: { slide_01_welcome: { title: "Welcome" } },
    }));

    expect(response.status).toBe(202);
    expect(mocks.submitPptJob.mock.calls[0][0].payload).toMatchObject({
      chapter_id: CHAPTER_ID,
      linked_layout_keys: ["slide_01_welcome"],
      resolved_layouts: {
        slide_01_welcome: { ...selectedDocument, templateKey: "title_only" },
      },
    });
  });

  it("rejects unauthenticated requests before parsing or querying payload data", async () => {
    mocks.auth.mockResolvedValue(null);

    const response = await POST(manualRequest());

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Unauthorized" });
    expect(mocks.prisma.chapter.findFirst).not.toHaveBeenCalled();
    expect(mocks.prisma.slideDefinition.findMany).not.toHaveBeenCalled();
    expect(mocks.submitPptJob).not.toHaveBeenCalled();
  });

  it("rejects a chapter admin's cross-chapter request before slide queries", async () => {
    mocks.authorizePptChapterAction.mockResolvedValueOnce({
      ok: false,
      status: 403,
      error: "Forbidden",
    });
    const response = await POST(manualRequest({ chapterId: OTHER_CHAPTER_ID }));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Forbidden" });
    expect(mocks.prisma.slideDefinition.findMany).not.toHaveBeenCalled();
    expect(mocks.submitPptJob).not.toHaveBeenCalled();
    expect(mocks.authorizePptChapterAction).toHaveBeenCalledWith(
      chapterAdminSession(CHAPTER_ID),
      OTHER_CHAPTER_ID,
      "ppt.generate",
    );
  });

  it("rejects a declared external deck that disappeared before submission", async () => {
    mocks.collectExternalAttachments.mockRejectedValue(
      new Error("External PPT missing: slide_9"),
    );

    const response = await POST(manualRequest({
      slides: { slide_9: { pptx_path: "/uploads/slide_9.pptx" } },
    }));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid external PPT attachment" });
    expect(mocks.submitPptJob).not.toHaveBeenCalled();
  });

  it("uses a stable fingerprint for identical effective manual snapshots", async () => {
    await POST(manualRequest());
    await POST(manualRequest());

    expect(mocks.submitPptJob.mock.calls[1][0].fingerprint).toBe(
      mocks.submitPptJob.mock.calls[0][0].fingerprint,
    );
  });

  it.each([
    { upstream: 400, expected: 400 },
    { upstream: 507, expected: 507 },
  ])("maps admission HTTP $upstream without leaking internal details", async ({
    upstream,
    expected,
  }) => {
    mocks.submitPptJob.mockRejectedValue(
      new PptJobHttpError("private upstream diagnostic", upstream, null),
    );

    const response = await POST(manualRequest());

    expect(response.status).toBe(expected);
    expect(JSON.stringify(await response.json())).not.toContain("private");
  });

  it("preserves Retry-After for queue admission failures", async () => {
    mocks.submitPptJob.mockRejectedValue(
      new PptJobHttpError("private queue detail", 429, 7),
    );

    const response = await POST(manualRequest());

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("7");
    expect(JSON.stringify(await response.json())).not.toContain("private");
  });

  it("maps a ppt-service submit timeout to a non-leaking 504", async () => {
    mocks.submitPptJob.mockRejectedValue(new PptJobTimeoutError());

    const response = await POST(manualRequest());

    expect(response.status).toBe(504);
    expect(await response.json()).toEqual({ error: "PPT service timed out" });
  });

  it("maps job-service network failures to a non-leaking 502", async () => {
    mocks.submitPptJob.mockRejectedValue(new TypeError("private response body"));

    const response = await POST(manualRequest());

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "PPT service unavailable" });
  });
});
