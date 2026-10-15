import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DeckWarnings } from "@/components/ppt/DeckWarnings";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { PptJobAdmission } from "@/lib/ppt/jobs/types";
import type { MemberForSlide } from "@/lib/ppt/types";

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
    slideDefinition: { findMany: vi.fn(), findUnique: vi.fn() },
    chapterDesignation: { findMany: vi.fn() },
    roleDefinition: { findMany: vi.fn().mockResolvedValue([]) },
    roleSlideMapping: { findMany: vi.fn() },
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
  loadMemberCardRosterPreflight: vi.fn().mockResolvedValue({ plannedCount: 0 }),
}));
vi.mock("@/lib/ppt/rules-based-counts", () => ({
  loadRulesBasedCounts: vi.fn().mockResolvedValue({}),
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
vi.mock("@/lib/ppt/slide-style-overrides", () => ({
  applySlideStyleOverrides: mocks.applySlideStyleOverrides,
}));
vi.mock("@/lib/ppt/clone-title-helper", () => ({
  deriveCloneTitle: vi.fn(() => ""),
  looksLikeClone: vi.fn(() => false),
}));

import { POST } from "../route";
import { resolveDeckCutoff } from "../cutoff";
import { fetchSlideNumbering } from "@/lib/ppt/slide-numbering.ts";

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
    copyOfSlideId: null as string | null,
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

const ROLE_KEY = "slide_12_membership_committee";

function roleMember(index: number, status = "ACTIVE"): MemberForSlide & { id: string } {
  return {
    id: `member-${index}`, status, firstName: status === "ACTIVE" ? "Active" : "Departed",
    lastName: `Holder ${index}`, company: "Fixture Company", category: "Fixture Category",
    profile: { memberPhotoUrl: null, productServiceVideo: null },
  };
}

// Keep the actual chapter generator, designation wrapper/core and config fallback.
// Only database/roster I/O, unrelated generators, asset I/O and job admission are fake.
async function roleFixture(templateKey: string, members: ReturnType<typeof roleMember>[], rootEnabled = true) {
  const generated = await vi.importActual<typeof import("@/lib/ppt/build-chapter-generated-slides")>("@/lib/ppt/build-chapter-generated-slides");
  const bundle = await vi.importActual<typeof import("@/lib/ppt/bundle")>("@/lib/ppt/bundle");
  const designation = await import("@/lib/ppt/generators/designation");
  const mocked = await import("@/lib/ppt/build-chapter-generated-slides");
  vi.mocked(mocked.applyGeneratedSlideDefinitionConfig).mockImplementationOnce(generated.applyGeneratedSlideDefinitionConfig);
  mocks.buildChapterGeneratedSlides.mockImplementation(generated.buildChapterGeneratedSlides);
  mocks.prepareExternalPptxPayload.mockImplementation(bundle.prepareExternalPptxPayload);
  mocks.resolveAssetPathsDeep.mockImplementation(bundle.resolveAssetPathsDeep);
  mocks.buildDesignationSlides.mockImplementation(designation.buildDesignationSlides);
  mocks.buildRulesBasedSlides.mockResolvedValue([]);
  mocks.buildDataDrivenSlides.mockResolvedValue(undefined);
  mocks.loadPublishedSeatingMembers.mockResolvedValue(null);
  mocks.prisma.member.findMany.mockResolvedValue(members.filter(member => member.status === "ACTIVE"));
  mocks.prisma.slideDefinition.findUnique.mockResolvedValue(null);
  const role = { id: "fixture-role", name: "Fixture Role", displayOrder: 0, maxPerSlide: 6,
    maxSlidePages: null, displayMode: "COMPANY_INFO", fieldsUnderPhoto: null,
    slideMappings: [{ slideId: ROLE_KEY, templateKey, displayOrder: 0 }] };
  const rows = members.map((member, order) => ({ member, memberId: member.id, order, title: null,
    chapterId: CHAPTER_ID, roleDefinitionId: role.id, roleDefinition: role }));
  mocks.prisma.chapterDesignation.findMany.mockImplementation(async query =>
    rows.filter(row => !query.where?.member?.status || row.member.status === query.where.member.status));
  mocks.prisma.roleSlideMapping.findMany.mockResolvedValue([{
    slideId: ROLE_KEY, templateKey, roleDefinitionId: role.id,
    roleDefinition: { ...role, _count: { designations: members.filter(member => member.status === "ACTIVE").length } },
  }]);
  const catalog = [
    definition(SLIDE_A, "opening", true, { isCustom: true, config: { title: "Opening" } }),
    definition(SLIDE_B, ROLE_KEY, rootEnabled, { templateKey, config: {
      title: "Saved Role Title",
      ...(templateKey === "multi_person" ? { people: [{ name: "Departed Saved Holder", photo: "" }] } :
        templateKey === "champions_auto" ? { members: [{ name: "Departed Saved Holder", photo: "" }] } :
          { name: "Departed Saved Holder", photo: "" }),
    } }),
    definition(SLIDE_C, "role_copy", true, { isCustom: true, copyOfSlideId: SLIDE_B,
      config: { people: [{ name: "Departed Copy Holder" }] } }),
    definition("00000001-0000-4000-8000-000000000000", "custom_static", true, {
      isCustom: true, templateKey: "multi_person", config: { title: "Static", people: [{ name: "Static Guest", photo: "" }] },
    }),
    // Missing assignment source keeps the established saved-config fallback.
    definition("00000002-0000-4000-8000-000000000000", "slide_03_success_story", true, {
      templateKey: "single_person", config: { name: "Configured Guest", photo: "" },
    }),
    definition("00000003-0000-4000-8000-000000000000", "archived_role_copy", true, {
      isCustom: true, isArchived: true, copyOfSlideId: SLIDE_B,
    }),
    definition("00000004-0000-4000-8000-000000000000", "closing", true, { isCustom: true, config: { title: "Closing" } }),
  ].map((def, displayOrder) => ({ ...def, chapterId: CHAPTER_ID, displayOrder, copyOfSlideId: def.copyOfSlideId ?? null }));
  mocks.prisma.slideDefinition.findMany.mockImplementation(async query => catalog.filter(def =>
    query.where?.isArchived === false ? !def.isArchived && !def.copyOfSlideId :
      query.where?.slideKey?.in ? query.where.slideKey.in.includes(def.slideKey) : true));
  return catalog;
}

function captureRoleSubmission(label: string, numbering: unknown) {
  const payload = mocks.submitPptJob.mock.calls[0][0].payload;
  if (process.env.K449_AUTO_EVIDENCE) {
    mkdirSync(process.env.K449_AUTO_EVIDENCE, { recursive: true });
    writeFileSync(path.join(process.env.K449_AUTO_EVIDENCE, `${label}.json`), JSON.stringify({ payload, numbering }, null, 2));
  }
  return payload;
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
    expect(submittedPayload().enabled.slide_a).toBe(true);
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

  it.each([
    { context: "computed", cutoffDate: "2026-08-25T16:00:00.000Z" },
    { context: "locked", cutoffDate: "2026-08-26T00:11:00.000Z" },
    { context: "legacy", cutoffDate: undefined },
  ])("submits actual no-upload and Power Slot callback warnings with definition labels ($context)", async ({ context, cutoffDate }) => {
    if (context === "locked") {
      const receipt = { v: 1, payloadHash: "fixture", result: { success: true } };
      mocks.prisma.bniFetchJob.findMany.mockResolvedValue([{
        id: "fixture-lock", chapterId: CHAPTER_ID, status: "COMPLETED", triggerType: "RT_LOCK",
        completedAt: new Date("2026-08-26T00:11:00Z"), resultData: {
          rtLock: { v: 1, meetingDate: "2026-08-26", role: "LOCK", seq: 1, slipsMeetingDate: "2026-08-26", slipsOutcome: "IMPORTED" },
          bniWorkerSubmissionReceipts: { PALMS: receipt, SLIPS_AUDIT: receipt },
        },
      }]);
    }
    const actual = await vi.importActual<typeof import("@/lib/ppt/bundle")>("@/lib/ppt/bundle");
    mocks.prepareExternalPptxPayload.mockImplementation(actual.prepareExternalPptxPayload);
    mocks.resolveAssetPathsDeep.mockImplementation(actual.resolveAssetPathsDeep);
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      definition(SLIDE_A, "slide_a", true, { isCustom: true, templateKey: "external_pptx", label: "Test Linked Deck", config: {} }),
      definition(SLIDE_B, "slide_b", true, { isCustom: true, templateKey: "weekly_presentation", label: "Weekly Members" }),
      definition(SLIDE_C, "slide_c", false, { isCustom: true, templateKey: "external_pptx", label: "Off" }),
    ]);
    mocks.buildChapterGeneratedSlides.mockResolvedValue({ slides: {
      slide_a: { templateKey: "external_pptx" },
      slide_b: { _cards: [{ name: "Before" }, { __unit: "power_slot", media_type: "pptx", pptx_rel_target: "./stale.pptx" }, { name: "After" }] },
      slide_c: { templateKey: "external_pptx" },
    }, warnings: [] });
    expect((await POST(validRequest(context === "legacy" ? { meetingDate: undefined } : {}))).status).toBe(202);
    const payload = mocks.submitPptJob.mock.calls[0][0].payload;
    const cutoffContext = cutoffDate ? { cutoffDate } : {};
    expect(payload.warnings).toEqual([
      { code: "ATTACHMENT_MISSING", slideKey: "slide_a", label: "Test Linked Deck", reason: "No presentation uploaded.", ...cutoffContext },
      { code: "ATTACHMENT_MISSING", slideKey: "slide_b", label: "Weekly Members (Power Slot)", reason: "No presentation uploaded.", ...cutoffContext },
    ]);
    if (cutoffDate) expect(payload.report_cutoff).toBe(cutoffDate);
    else expect(payload).not.toHaveProperty("report_cutoff");
    expect(payload.enabled).toMatchObject({ slide_a: true, slide_b: true, slide_c: false });
    expect(payload.slides.slide_b._cards).toHaveLength(3);
    expect(payload.slides.slide_b._cards[1]).not.toHaveProperty("pptx_rel_target");
    const display = renderToStaticMarkup(createElement(DeckWarnings, { warnings: payload.warnings }));
    expect(display).toContain("No presentation uploaded.");
    expect(display).toContain("Weekly Members (Power Slot)");
    if (cutoffDate) expect(display.split(`Report cutoff: ${cutoffDate}`)).toHaveLength(3);
    else expect(display).not.toContain("Report cutoff:");
    expect(display).not.toContain("Left Out");
    if (process.env.K456_FOLLOWUP_CAPTURE_DIR) {
      writeFileSync(path.join(process.env.K456_FOLLOWUP_CAPTURE_DIR, `${context}-auto-submission.json`), JSON.stringify(payload, null, 2), { flag: "wx" });
    }
    if (process.env.K447_CAPTURE_SUBMISSION === "1") {
      const folder = path.join(process.cwd(), "artifacts/pathway-K/KFIX-447");
      mkdirSync(folder, { recursive: true });
      writeFileSync(path.join(folder, "actual-auto-submission.json"), JSON.stringify(payload, null, 2));
    }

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

  // Removing either route guard must fail a POST-level assertion below:
  // saved sources otherwise remain enabled; live sources otherwise publish departed data.
  it.each(["single_person", "multi_person", "champions_auto", "sponsor_video_sequence", "sponsor_card"].flatMap(template =>
    ["saved", "live"].map(context => ({ template, context }))))(
    "suppresses explicitly empty $template designation roots/copies ($context)", async ({ template, context }) => {
      const catalog = await roleFixture(template, [roleMember(9, "INACTIVE")]);
      const numbering = await fetchSlideNumbering(CHAPTER_ID, [
        { slideKey: "opening", slideType: "STATIC", templateKey: "title_only", isEnabled: true },
        { slideKey: ROLE_KEY, slideType: "DESIGNATION", templateKey: template, isEnabled: true },
        { slideKey: "closing", slideType: "STATIC", templateKey: "title_only", isEnabled: true },
      ]);
      expect((await POST(validRequest({ sequenceId: null,
        enabled: { [ROLE_KEY]: true, role_copy: true, archived_role_copy: true },
        slides: context === "live" ? {
          [ROLE_KEY]: { title: "Stale Client Role", name: "Departed Live Holder", photo: "",
            people: [{ name: "Departed Live Holder" }], members: [{ name: "Departed Live Holder" }] },
          [`${ROLE_KEY}__2`]: { name: "Departed Overflow Holder" },
          role_copy: { name: "Departed Copy Holder" },
        } : {},
      }))).status).toBe(202);
      const payload = captureRoleSubmission(`empty-${template}-${context}`, numbering);
      expect(payload.enabled).toMatchObject({ [ROLE_KEY]: false, role_copy: false, archived_role_copy: false,
        opening: true, custom_static: true, slide_03_success_story: true, closing: true });
      expect(payload.slide_order).toEqual(catalog.map(def => def.slideKey));
      expect(payload.slides).not.toHaveProperty(ROLE_KEY);
      expect(payload.slides).not.toHaveProperty(`${ROLE_KEY}__2`);
      expect(payload.slides).not.toHaveProperty("role_copy");
      expect(JSON.stringify(payload.slides)).not.toContain("Departed");
      expect(payload.slides.custom_static.people).toEqual([{ name: "Static Guest", photo: "" }]);
      expect(payload.slides.slide_03_success_story.name).toBe("Configured Guest");
      expect(payload.slide_order.filter((key: string) => payload.enabled[key])).toEqual([
        "opening", "custom_static", "slide_03_success_story", "closing",
      ]);
      expect(numbering).toEqual({ opening: { start: 1, end: 1 }, [ROLE_KEY]: { start: 0, end: 0 }, closing: { start: 2, end: 2 } });
    },
  );

  it.each(["multi_person", "champions_auto"].flatMap(template =>
    [{ count: 4, sizes: template === "champions_auto" ? [2, 2] : [4] }, { count: 7, sizes: [4, 3] }, { count: 8, sizes: [4, 4] }].flatMap(page =>
      [true, false].map(rootEnabled => ({ template, ...page, rootEnabled }))))) (
    "retains mixed $template $count balanced holders and enabled copies (root=$rootEnabled)",
    async ({ template, count, sizes, rootEnabled }) => {
      const catalog = await roleFixture(template, [...Array.from({ length: count }, (_, index) => roleMember(index + 1)), roleMember(9, "INACTIVE")], rootEnabled);
      const numbering = await fetchSlideNumbering(CHAPTER_ID, [
        { slideKey: ROLE_KEY, slideType: "DESIGNATION", templateKey: template, isEnabled: true },
        { slideKey: "closing", slideType: "STATIC", templateKey: "title_only", isEnabled: true },
      ]);
      expect((await POST(validRequest({ sequenceId: null, slides: {
        custom_static: { title: "Live Static Title" },
        role_copy: { name: "Departed Copy Holder" },
        archived_role_copy: { name: "Departed Archived Holder" },
      } }))).status).toBe(202);
      const payload = captureRoleSubmission(`mixed-${template}-${count}-${rootEnabled}`, numbering);
      const peopleField = template === "champions_auto" ? "members" : "people";
      expect(payload.enabled).toMatchObject({ [ROLE_KEY]: rootEnabled, role_copy: true, archived_role_copy: false });
      expect(payload.slide_order).toEqual(catalog.map(def => def.slideKey));
      const pages = sizes.map((_, index) => payload.slides[index === 0 ? ROLE_KEY : `${ROLE_KEY}__${index + 1}`]);
      expect(pages.flatMap(page => page[peopleField].map((person: { name: string }) => person.name)))
        .toEqual(Array.from({ length: count }, (_, index) => `Active Holder ${index + 1}`));
      expect(payload.slides.role_copy).toEqual(payload.slides[ROLE_KEY]);
      if (sizes.length === 1) {
        // Ordinary roles retain four holders on one page at capacity six.
        expect(payload.slides[ROLE_KEY][peopleField]).toHaveLength(4);
        expect([payload.slides[ROLE_KEY][peopleField].length]).toEqual(sizes);
        expect(payload.slides[`${ROLE_KEY}__2`]).toBeUndefined();
        expect(payload.slides.role_copy__2).toBeUndefined();
        expect(payload.slides).not.toHaveProperty(`${ROLE_KEY}__2`);
        expect(payload.slides).not.toHaveProperty("role_copy__2");
        expect(payload.slides[ROLE_KEY]._designation_layout_count).toBeUndefined();
        expect(payload.slides.role_copy._designation_layout_count).toBeUndefined();
        expect(numbering).toEqual({ [ROLE_KEY]: { start: 1, end: 1 }, closing: { start: 2, end: 2 } });
      } else {
        expect([payload.slides[ROLE_KEY][peopleField].length, payload.slides[`${ROLE_KEY}__2`][peopleField].length]).toEqual(sizes);
        expect([payload.slides[ROLE_KEY]._designation_layout_count, payload.slides[`${ROLE_KEY}__2`]._designation_layout_count]).toEqual([4, 4]);
        expect(payload.slides.role_copy__2).toEqual(payload.slides[`${ROLE_KEY}__2`]);
        expect(numbering).toEqual({
          [ROLE_KEY]: { start: 1, end: 2 }, [`${ROLE_KEY}__2`]: { start: 2, end: 2 }, closing: { start: 3, end: 3 },
        });
      }
      expect(payload.slides).not.toHaveProperty(`${ROLE_KEY}__3`);
      expect(payload.slides).not.toHaveProperty("role_copy__3");
      expect(payload.slides.custom_static.title).toBe("Live Static Title");
      expect(JSON.stringify(payload.slides)).not.toContain("Departed");
      expect(numbering).toMatchObject({ [ROLE_KEY]: { start: 1, end: sizes.length }, closing: { start: sizes.length + 1, end: sizes.length + 1 } });
    },
  );
});
