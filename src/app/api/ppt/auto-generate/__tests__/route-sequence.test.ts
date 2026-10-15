import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import unusedAssetContracts from "../../../../../../tests/fixtures/ppt-unused-assets-route-payloads.json";

import type { PptJobAdmission } from "@/lib/ppt/jobs/types";

// This suite belongs to the Node-only CI job. Fail on any subprocess rather
// than accidentally depending on Python (or another locally installed tool).
vi.mock("node:child_process", async importOriginal => {
  const actual = await importOriginal<typeof import("node:child_process")>();
  const forbidden = () => { throw new Error("Node-only route unit tests must not invoke subprocesses"); };
  const blocked = {
    exec: forbidden,
    execSync: forbidden,
    execFile: forbidden,
    execFileSync: forbidden,
    spawn: forbidden,
    spawnSync: forbidden,
    fork: forbidden,
  };
  return { ...actual, ...blocked, default: { ...actual, ...blocked } };
});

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
vi.mock("@/lib/ppt/build-chapter-generated-slides", async importOriginal => ({
  buildChapterGeneratedSlides: mocks.buildChapterGeneratedSlides,
  applyGeneratedSlideDefinitionConfig: (await importOriginal<typeof import('@/lib/ppt/build-chapter-generated-slides')>()).applyGeneratedSlideDefinitionConfig,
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
vi.mock("@/lib/ppt-slides", () => ({ SLIDE_SPEC_MAP: new Map(), SLIDE_CATALOG: [], SLIDE_TEMPLATE_MAP: {} }));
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
    slides: Record<string, Record<string, unknown>>;
    slide_copies: { id: string; copy_of: string }[];
    custom_slide_defs: { id: string }[];
    slide_labels: Record<string, string>;
    warnings: Array<{ code: string; slideKey: string; label: string; reason?: string }>;
    resolved_layouts: Record<string, unknown>;
    linked_layout_keys: string[];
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

  it('sends built-in and new copies separately, overwrites stale payload after manual overrides, and permits them when root is in saved deck', async () => {
    const root = definition(SLIDE_A, 'slide_a', false, { displayOrder: 1 });
    const repeat = definition(SLIDE_B, 'slide_10_president_announcement_2', true, { copyOfSlideId: SLIDE_A, displayOrder: 2 });
    const custom = definition(SLIDE_C, 'slide_copy_abcdef123456', true, { copyOfSlideId: SLIDE_B, displayOrder: 3, isCustom: true });
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([root, repeat, custom]);
    mocks.prisma.pptSequence.findFirst.mockResolvedValue({ orderedSlideDefinitionIds: [SLIDE_A], updatedAt: new Date('2026-10-08'), deckType: 'DEFAULT_MEETING_SEQUENCE' });
    const response = await POST(validRequest({ slides: { slide_a: { title: 'Final Root', media: ['fixture.mp4'] }, slide_10_president_announcement_2: { title: 'Stale Copy' } } }));
    expect(response.status).toBe(202);
    const payload = submittedPayload();
    expect(payload.slide_copies).toEqual([
      expect.objectContaining({ id: repeat.slideKey, copy_of: root.slideKey }),
      expect.objectContaining({ id: custom.slideKey, copy_of: root.slideKey }),
    ]);
    expect(payload.custom_slide_defs).toEqual([]);
    expect(payload.slides[repeat.slideKey]).toEqual(payload.slides[root.slideKey]);
    expect(payload.slides[custom.slideKey]).toEqual(payload.slides[root.slideKey]);
    expect(payload.enabled).toMatchObject({ slide_a: false, [repeat.slideKey]: true, [custom.slideKey]: true });
    expect(payload.slide_order).toEqual([root.slideKey, repeat.slideKey, custom.slideKey]);
    expect(mocks.prisma.slideDefinition.findMany.mock.calls[0][0].where.isEnabled).toBeUndefined();
  });

  it('keeps each copy switch independent and disables invalid links', async () => {
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      definition(SLIDE_A, 'slide_a', true),
      definition(SLIDE_B, 'repeat', false, { copyOfSlideId: SLIDE_A }),
      definition(SLIDE_C, 'broken', true, { copyOfSlideId: 'absent' }),
    ]);
    expect((await POST(validRequest({ slides: { broken: { name: 'Stale Invalid Content' }, broken__2: { name: 'Stale Invalid Overflow' } } }))).status).toBe(202);
    expect(submittedPayload().enabled).toMatchObject({ slide_a: true, repeat: false, broken: false });
    expect(submittedPayload().slide_copies).toContainEqual(expect.objectContaining({ id: 'broken', copy_of: '' }));
    expect(submittedPayload().slides.broken).toBeUndefined(); expect(submittedPayload().slides.broken__2).toBeUndefined();
  });

  // These committed payloads were captured from real POST calls with the real
  // preparation/path helpers, without normalizing any paths, dates or fields.
  // The Python suite validates these same payloads with the actual validator.
  it.each(unusedAssetContracts.cases)('excludes unused disabled original assets in the shared renderer contract ($id)', async ({ copyEnabled, selected, asset, payload: expectedPayload }) => {
    const actualBundle = await vi.importActual<typeof import('@/lib/ppt/bundle')>('@/lib/ppt/bundle');
    mocks.prepareExternalPptxPayload.mockImplementation(actualBundle.prepareExternalPptxPayload);
    mocks.resolveAssetPathsDeep.mockImplementation(actualBundle.resolveAssetPathsDeep);
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      definition(SLIDE_A, 'slide_a', true),
      definition(SLIDE_B, 'unused_root', false, { isCustom: true, templateKey: 'external_pptx', config: { pptx_path: asset } }),
      definition(SLIDE_C, 'unused_copy', copyEnabled, { copyOfSlideId: SLIDE_B }),
    ]);
    mocks.prisma.pptSequence.findFirst.mockResolvedValue({ orderedSlideDefinitionIds: selected ? [SLIDE_A, SLIDE_B] : [SLIDE_A], updatedAt: new Date('2026-10-08'), deckType: 'DEFAULT_MEETING_SEQUENCE' });
    expect((await POST(validRequest({ sequenceId: SEQUENCE_ID }))).status).toBe(202);
    const payload = submittedPayload();
    expect(payload).toStrictEqual({ ...expectedPayload,
      report_cutoff: '2026-08-25T16:00:00.000Z',
      warnings: expectedPayload.warnings.map(warning => ({ ...warning, cutoffDate: '2026-08-25T16:00:00.000Z' })),
    });
    expect(payload.slides.unused_root).toBeUndefined();
    expect(payload.slides.unused_copy).toBeUndefined();
    expect(mocks.submitPptJob.mock.calls[0][0].attachments).toEqual([]);
  });

  it('rejects a malformed disabled original asset when its selected copy actually needs it', async () => {
    const actualBundle = await vi.importActual<typeof import('@/lib/ppt/bundle')>('@/lib/ppt/bundle');
    mocks.prepareExternalPptxPayload.mockImplementation(actualBundle.prepareExternalPptxPayload);
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      definition(SLIDE_A, 'slide_a'),
      definition(SLIDE_B, 'needed_root', false, { isCustom: true, templateKey: 'external_pptx', config: { pptx_path: '/uploads/../foreign.pptx' } }),
      definition(SLIDE_C, 'needed_copy', true, { copyOfSlideId: SLIDE_B }),
    ]);
    expect((await POST(validRequest())).status).toBe(502);
    expect(mocks.submitPptJob).not.toHaveBeenCalled();
  });

  it.each([false, true])('preserves National Anthem media exemption on the selected copy and original enabled=%s', async rootEnabled => {
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      definition(SLIDE_A, 'slide_02_national_anthem', rootEnabled, { templateKey: 'video', config: {}, displayOrder: 1 }),
      definition(SLIDE_B, 'anthem_again', true, { copyOfSlideId: SLIDE_A, label: 'Anthem Again', displayOrder: 2 }),
    ]);
    expect((await POST(validRequest())).status).toBe(202);
    const payload = submittedPayload();
    expect(payload.enabled).toMatchObject({ slide_02_national_anthem: rootEnabled, anthem_again: true });
    expect(payload.slide_order).toEqual(['slide_02_national_anthem', 'anthem_again']);
    expect(payload.slide_labels.anthem_again).toBe('Anthem Again');
    expect(payload.warnings).toEqual([]);
  });

  it.each(['slide_03a_birthdays', 'slide_20a_triple_diamond_club', 'slide_20b_four_diamonds_club'])('applies %s empty-people suppression to a selected nested copy while retaining its own switch', async rootKey => {
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      definition(SLIDE_A, rootKey, false, { displayOrder: 1 }),
      definition(SLIDE_B, 'off_copy', false, { copyOfSlideId: SLIDE_A, displayOrder: 2 }),
      definition(SLIDE_C, 'people_again', true, { copyOfSlideId: SLIDE_B, label: 'People Again', displayOrder: 3 }),
    ]);
    expect((await POST(validRequest({ slides: { [rootKey]: { people: [] } } }))).status).toBe(202);
    expect(submittedPayload().enabled).toMatchObject({ [rootKey]: false, off_copy: false, people_again: false });
    mocks.submitPptJob.mockClear();
    expect((await POST(validRequest({ slides: { [rootKey]: { people: [{ name: 'Synthetic Person' }] } } }))).status).toBe(202);
    expect(submittedPayload().enabled).toMatchObject({ [rootKey]: false, off_copy: false, people_again: true });
  });

  it('warns for an enabled unavailable original without leaking its identity or warning for a disabled copy', async () => {
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      definition(SLIDE_A, 'slide_a'),
      definition(SLIDE_B, 'broken', true, { copyOfSlideId: 'private-foreign-id', label: 'Unavailable Repeat' }),
      definition(SLIDE_C, 'off', false, { copyOfSlideId: 'private-foreign-id' }),
    ]);
    expect((await POST(validRequest({ slides: { broken: { title: 'Stale Content' } } }))).status).toBe(202);
    expect(submittedPayload().warnings).toEqual([{
      code: 'SLIDE_OMITTED', slideKey: 'broken', label: 'Unavailable Repeat',
      reason: 'Its original slide is unavailable.',
      cutoffDate: '2026-08-25T16:00:00.000Z',
    }]);
    expect(submittedPayload().enabled.broken).toBe(false);
    expect(JSON.stringify(submittedPayload().warnings)).not.toContain('private-foreign-id');
  });

  it('keeps copy-specific labels and warns for missing root media instead of incorrectly excluding the copy from its saved deck', async () => {
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      definition(SLIDE_A, 'slide_a', false, { templateKey: 'video', config: {}, displayOrder: 1 }),
      definition(SLIDE_B, 'repeat', true, { copyOfSlideId: SLIDE_A, label: 'Video Again', config: {}, displayOrder: 2 }),
    ]);
    mocks.prisma.pptSequence.findFirst.mockResolvedValue({ orderedSlideDefinitionIds: [SLIDE_A], updatedAt: new Date('2026-10-08'), deckType: 'DEFAULT_MEETING_SEQUENCE' });
    expect((await POST(validRequest())).status).toBe(202);
    expect(submittedPayload().slide_labels.repeat).toBe('Video Again');
    expect(submittedPayload().warnings).toEqual([{
      code: 'SLIDE_SKIPPED_MISSING_MEDIA', slideKey: 'repeat', label: 'Video Again',
      reason: 'Its required media is missing.',
      cutoffDate: '2026-08-25T16:00:00.000Z',
    }]);
    expect(submittedPayload().enabled).toMatchObject({ slide_a: false, repeat: false });
  });

  it('preserves L4 memberFields, exact root layouts and overflow through a disabled root and nested copy', async () => {
    const snapshot = { version: 1, size: { w: 13.333, h: 7.5, unit: 'in' }, background: { type: 'theme' }, elements: [], slots: [], templateKey: 'multi_person' };
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      definition(SLIDE_A, 'slide_a', false, { chapterId: CHAPTER_ID, templateKey: 'multi_person', appliedLayoutSnapshot: snapshot, displayOrder: 1 }),
      definition(SLIDE_B, 'repeat', true, { chapterId: CHAPTER_ID, copyOfSlideId: SLIDE_A, displayOrder: 2 }),
      definition(SLIDE_C, 'nested', true, { chapterId: CHAPTER_ID, copyOfSlideId: SLIDE_B, displayOrder: 3 }),
    ]);
    const fields = { role: false, category: true, company: true };
    const data = { title: 'Synthetic Team', _template_key: 'multi_person', memberFields: fields, people: [{ name: 'Synthetic Person', role: 'Fixture Role', category: 'Fixture Category', company: 'Hidden Company' }] };
    expect((await POST(validRequest({ slides: { slide_a: data, slide_a__2: data, nested: { memberFields: { company: true } } } }))).status).toBe(202);
    const payload = submittedPayload();
    for (const key of ['repeat', 'nested', 'repeat__2', 'nested__2']) {
      expect(payload.slides[key]).toMatchObject({ memberFields: fields, people: data.people });
    }
    expect(payload.resolved_layouts.repeat).toEqual(snapshot);
    expect(payload.resolved_layouts.nested).toEqual(snapshot);
    expect(payload.linked_layout_keys).toEqual(expect.arrayContaining(['repeat', 'nested', 'repeat__2', 'nested__2']));
    expect(payload.slide_copies).toEqual([
      expect.objectContaining({ id: 'repeat', copy_of: 'slide_a' }),
      expect.objectContaining({ id: 'nested', copy_of: 'slide_a' }),
    ]);
  });

  it.each([false, true])('shares the disabled original linked target and reports every enabled copy when the attachment is missing=%s', async missing => {
    const actualBundle = await vi.importActual<typeof import('@/lib/ppt/bundle')>('@/lib/ppt/bundle');
    mocks.prepareExternalPptxPayload.mockImplementation(actualBundle.prepareExternalPptxPayload);
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      definition(SLIDE_A, 'slide_a', false, { templateKey: 'external_pptx', isCustom: true, chapterId: CHAPTER_ID, displayOrder: 1 }),
      definition(SLIDE_B, 'repeat', true, { copyOfSlideId: SLIDE_A, label: 'Linked Again', chapterId: CHAPTER_ID, displayOrder: 2 }),
      definition(SLIDE_C, 'nested', true, { copyOfSlideId: SLIDE_B, label: 'Linked Third', chapterId: CHAPTER_ID, displayOrder: 3 }),
    ]);
    if (missing) mocks.collectExternalAttachments.mockRejectedValue(Object.assign(new Error('private path'), { code: 'ENOENT' }));
    else mocks.collectExternalAttachments.mockImplementation(async (map: Record<string, string>) => Object.entries(map).map(([key, sourcePath]) => ({ memberName: `presentations/${key}.pptx`, sourcePath, size: 1, mtimeNs: '1' })));
    expect((await POST(validRequest({ slides: { slide_a: { pptx_path: '/uploads/synthetic-linked.pptx' } } }))).status).toBe(202);
    const payload = submittedPayload();
    expect(payload.enabled).toMatchObject({ slide_a: false, repeat: true, nested: true });
    if (missing) {
      expect(payload.warnings).toEqual(expect.arrayContaining([
        expect.objectContaining({ code: 'ATTACHMENT_MISSING', slideKey: 'repeat', label: 'Linked Again' }),
        expect.objectContaining({ code: 'ATTACHMENT_MISSING', slideKey: 'nested', label: 'Linked Third' }),
      ]));
      expect(payload.slides.repeat.pptx_path).toBeUndefined();
      expect(payload.slides.nested.pptx_rel_target).toBeUndefined();
      expect(mocks.submitPptJob.mock.calls[0][0].attachments).toEqual([]);
    } else {
      expect(payload.warnings).toEqual([]);
      expect(payload.slides.repeat.pptx_rel_target).toBe('./presentations/slide_a.pptx');
      expect(payload.slides.nested.pptx_rel_target).toBe('./presentations/slide_a.pptx');
      expect(mocks.submitPptJob.mock.calls[0][0].attachments.map((a: { memberName: string }) => a.memberName)).toEqual(['presentations/slide_a.pptx']);
    }
  });

  it.each([
    { off: 'repeat', active: 'nested', label: 'Linked Third' },
    { off: 'nested', active: 'repeat', label: 'Linked Again' },
  ])('names enabled attachment users while omitting the disabled $off copy warning', async ({ off, active, label }) => {
    const actualBundle = await vi.importActual<typeof import('@/lib/ppt/bundle')>('@/lib/ppt/bundle');
    mocks.prepareExternalPptxPayload.mockImplementation(actualBundle.prepareExternalPptxPayload);
    mocks.collectExternalAttachments.mockRejectedValue(Object.assign(new Error('private path'), { code: 'ENOENT' }));
    mocks.prisma.slideDefinition.findMany.mockResolvedValue([
      definition(SLIDE_A, 'slide_a', true, { templateKey: 'external_pptx', label: 'Linked Original', displayOrder: 1 }),
      definition(SLIDE_B, 'repeat', off !== 'repeat', { copyOfSlideId: SLIDE_A, label: 'Linked Again', displayOrder: 2 }),
      definition(SLIDE_C, 'nested', off !== 'nested', { copyOfSlideId: SLIDE_B, label: 'Linked Third', displayOrder: 3 }),
    ]);
    expect((await POST(validRequest({ slides: { slide_a: { pptx_path: '/uploads/synthetic-linked.pptx' } } }))).status).toBe(202);
    expect(submittedPayload().warnings).toEqual([
      { code: 'ATTACHMENT_MISSING', slideKey: 'slide_a', label: 'Linked Original', reason: 'Its linked PowerPoint file is missing.', cutoffDate: '2026-08-25T16:00:00.000Z' },
      { code: 'ATTACHMENT_MISSING', slideKey: active, label, reason: 'Its linked PowerPoint file is missing.', cutoffDate: '2026-08-25T16:00:00.000Z' },
    ]);
    expect(submittedPayload().enabled).toMatchObject({ slide_a: true, repeat: off !== 'repeat', nested: off !== 'nested' });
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

  it("K1.1: follows the live Slide Manager order when sequenceId is omitted, even if a default deck exists", async () => {
    mocks.prisma.pptSequence.findFirst.mockResolvedValue({
      orderedSlideDefinitionIds: [SLIDE_B, SLIDE_A],
      deckType: "DEFAULT_MEETING_SEQUENCE",
    });

    const response = await POST(validRequest());

    expect(response.status).toBe(202);
    expect(mocks.prisma.pptSequence.findFirst).not.toHaveBeenCalled();
    const payload = submittedPayload();
    expect(payload.slide_order).toEqual(["slide_a", "slide_b", "slide_c"]);
    expect(payload.enabled).toMatchObject({ slide_a: true, slide_b: true, slide_c: false });
  });

  it("does not re-add a pre-existing enabled slide deliberately omitted from a saved deck", async () => {
    mocks.prisma.pptSequence.findFirst.mockResolvedValue({
      orderedSlideDefinitionIds: [SLIDE_A],
      deckType: "DEFAULT_MEETING_SEQUENCE",
      updatedAt: new Date("2026-10-06T08:00:00.000Z"),
    });

    const response = await POST(validRequest({ sequenceId: SEQUENCE_ID }));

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

  it("merges enabled custom external and designation slides missing from an explicitly chosen deck", async () => {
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

    const response = await POST(validRequest({ sequenceId: SEQUENCE_ID }));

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

  it("K1.1: SC1 with no saved deck chosen, uses all slides in displayOrder", async () => {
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
