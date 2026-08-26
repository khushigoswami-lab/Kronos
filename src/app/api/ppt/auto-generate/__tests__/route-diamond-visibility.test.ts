import { describe, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  prisma: {
    chapter: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    member: {
      findMany: vi.fn(),
    },
    slideDefinition: {
      findMany: vi.fn(),
    },
  },
  buildDesignationSlides: vi.fn(),
  buildRulesBasedSlides: vi.fn(),
  buildDataDrivenSlides: vi.fn(),
  loadPublishedSeatingMembers: vi.fn(),
  applySlideStyleOverrides: vi.fn(),
  submitPptJob: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/ppt", () => ({
  buildDesignationSlides: mocks.buildDesignationSlides,
  buildRulesBasedSlides: mocks.buildRulesBasedSlides,
  buildDataDrivenSlides: mocks.buildDataDrivenSlides,
}));
vi.mock("@/lib/ppt/seating-members", () => ({
  loadPublishedSeatingMembers: mocks.loadPublishedSeatingMembers,
}));
vi.mock("@/lib/ppt/bundle", () => ({
  buildBundleResponse: vi.fn(async () => new Response("pptx")),
  collectExternalAttachments: vi.fn(async () => []),
  prepareExternalPptxPayload: vi.fn(() => ({})),
  resolveAssetPathsDeep: vi.fn((payload) => payload),
}));
vi.mock("@/lib/ppt/jobs/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ppt/jobs/client")>()),
  submitPptJob: mocks.submitPptJob,
}));
vi.mock("@/lib/ppt-slides", () => ({ SLIDE_SPEC_MAP: new Map() }));
vi.mock("@/lib/ppt/slide-style-overrides", () => ({
  applySlideStyleOverrides: mocks.applySlideStyleOverrides,
}));
vi.mock("@/lib/ppt/clone-title-helper", () => ({
  deriveCloneTitle: vi.fn(() => ""),
  looksLikeClone: vi.fn(() => false),
}));

import { POST } from "../route";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TRIPLE = "slide_20a_triple_diamond_club";
const FOUR = "slide_20b_four_diamonds_club";
const NON_TARGET = "slide_21b_5_consecutive_months";

function definitions() {
  return [
    {
      slideKey: TRIPLE,
      templateKey: "multi_person",
      label: "Triple Diamond Club",
      section: "Recognition",
      isCustom: false,
      isEnabled: true,
      // The config merge supplies people before manual data replaces it.
      config: { people: [{ name: "Saved member" }] },
    },
    {
      slideKey: FOUR,
      templateKey: "multi_person",
      label: "Four Diamonds Club",
      section: "Recognition",
      isCustom: false,
      isEnabled: true,
      config: {},
    },
    {
      slideKey: NON_TARGET,
      templateKey: "big_value",
      label: "Five Consecutive Months",
      section: "Recognition",
      isCustom: false,
      isEnabled: true,
      config: {},
    },
  ];
}

function configureDefinitions() {
  // The first query supplies config merge data; the second is the full catalog
  // used by allSlideDefs.map to construct the enabled dictionary.
  mocks.prisma.slideDefinition.findMany
    .mockResolvedValueOnce(definitions())
    .mockResolvedValueOnce(definitions());
}

function request(slides: Record<string, unknown>) {
  return new NextRequest("http://localhost/api/ppt/auto-generate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ slides, enabled: {} }),
  });
}

describe("POST /api/ppt/auto-generate — Diamond final-payload visibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({
      user: {
        id: "admin-1",
        role: "CHAPTER_ADMIN",
        chapterId: CHAPTER_ID,
        email: "admin@example.test",
      },
      expires: "2026-08-27T00:00:00.000Z",
    });
    mocks.prisma.chapter.findUnique.mockResolvedValue({
      id: CHAPTER_ID,
      meetingDay: "WEDNESDAY",
      timezone: "Asia/Kolkata",
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "21:30",
    });
    mocks.prisma.member.findMany.mockResolvedValue([]);
    mocks.buildDesignationSlides.mockResolvedValue([]);
    mocks.buildDataDrivenSlides.mockResolvedValue(undefined);
    mocks.loadPublishedSeatingMembers.mockResolvedValue(null);
    mocks.applySlideStyleOverrides.mockImplementation(() => undefined);
    mocks.submitPptJob.mockResolvedValue({
      jobId: "11111111-1111-4111-8111-111111111111",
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
    });
    mocks.buildRulesBasedSlides.mockImplementation(async (slides: Record<string, unknown>) => {
      // This is generator output that config/manual merging must supersede.
      slides[TRIPLE] = { people: [{ name: "Generated member" }] };
      slides[NON_TARGET] = { value: "Generated rules-based value" };
    });
  });

  it("suppresses final empty Diamond payloads after generator/config/manual merging", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    configureDefinitions();

    const response = await POST(request({
      [TRIPLE]: { title: "Triple Diamond Club" },
      [FOUR]: { people: [] },
    }));

    expect(response.status).toBe(202);
    const submittedPayload = mocks.submitPptJob.mock.calls[0][0].payload;
    expect(submittedPayload.enabled).toMatchObject({
      [TRIPLE]: false,
      [FOUR]: false,
      [NON_TARGET]: true,
    });
  });

  it("keeps a final non-empty manual Diamond people override enabled", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    configureDefinitions();

    const response = await POST(request({
      [FOUR]: { people: [{}] },
    }));

    expect(response.status).toBe(202);
    const submittedPayload = mocks.submitPptJob.mock.calls[0][0].payload;
    expect(submittedPayload.enabled[FOUR]).toBe(true);
  });
});
