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
    pptSequence: {
      findFirst: vi.fn(),
    },
  },
  buildDesignationSlides: vi.fn(),
  buildRulesBasedSlides: vi.fn(),
  buildDataDrivenSlides: vi.fn(),
  loadPublishedSeatingMembers: vi.fn(),
  applySlideStyleOverrides: vi.fn(),
  assertPptGenerationAllowed: vi.fn(),
  logPptGeneration: vi.fn(),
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
  prepareExternalPptxPayload: vi.fn(() => ({})),
  resolveAssetPathsDeep: vi.fn((payload) => payload),
  collectExternalAttachments: vi.fn(async () => []),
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
vi.mock("@/lib/ppt/generation-limits-service", () => ({
  assertPptGenerationAllowed: mocks.assertPptGenerationAllowed,
  logPptGeneration: mocks.logPptGeneration,
  PptGenerationRateLimitError: class PptGenerationRateLimitError extends Error {
    counts = {};
  },
}));

import { POST } from "../route";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function request(body: Record<string, unknown>) {
  return new NextRequest("http://localhost/api/ppt/auto-generate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ enabled: {}, slides: {}, ...body }),
  });
}

const slideDefinitions = [
  {
    slideKey: "slide_01_welcome",
    templateKey: "welcome",
    label: "Welcome Slide",
    section: "Opening",
    isCustom: false,
    isEnabled: true,
    config: {},
  },
  {
    slideKey: "slide_03_success_story",
    templateKey: "single_person",
    label: "Success Story",
    section: "Opening",
    isCustom: false,
    isEnabled: true,
    config: {},
  },
  {
    slideKey: "slide_28_global_stats",
    templateKey: "stats",
    label: "Global Stats",
    section: "Stats & Education",
    isCustom: false,
    isEnabled: true,
    config: {},
  },
];

describe.skip("POST /api/ppt/auto-generate deckType", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { chapterId: CHAPTER_ID } });
    mocks.prisma.chapter.findFirst.mockResolvedValue({
      id: CHAPTER_ID,
      meetingDay: "WEDNESDAY",
      timezone: "Asia/Kolkata",
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "21:30",
      pptLayoutOption: "CUSTOM",
    });
    mocks.prisma.chapter.findUnique.mockResolvedValue({
      id: CHAPTER_ID,
      meetingDay: "WEDNESDAY",
      timezone: "Asia/Kolkata",
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "21:30",
      pptLayoutOption: "CUSTOM",
    });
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
    mocks.prisma.member.findMany.mockResolvedValue([]);
    mocks.prisma.chapter.update.mockResolvedValue({});
    mocks.buildDesignationSlides.mockResolvedValue([]);
    mocks.buildRulesBasedSlides.mockResolvedValue(undefined);
    mocks.buildDataDrivenSlides.mockResolvedValue(undefined);
    mocks.loadPublishedSeatingMembers.mockResolvedValue(null);
    mocks.applySlideStyleOverrides.mockImplementation(() => undefined);
    mocks.assertPptGenerationAllowed.mockResolvedValue(undefined);
    mocks.logPptGeneration.mockResolvedValue(undefined);
  });

  it("returns 400 for an invalid deckType", async () => {
    const response = await POST(request({ deckType: "BROCHURE" }));
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toMatch(/deckType/i);
    expect(mocks.prisma.slideDefinition.findMany).not.toHaveBeenCalled();
  });

  it("filters enabled slide definitions to WELCOME deck slide ids", async () => {
    const persistedPayloads: Array<{ enabled: Record<string, boolean> }> = [];
    mocks.prisma.slideDefinition.findMany
      .mockResolvedValueOnce(slideDefinitions)
      .mockResolvedValueOnce(slideDefinitions);
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: { body?: string }) => {
      if (url.endsWith("/meeting-data")) {
        persistedPayloads.push(JSON.parse(init?.body ?? "{}"));
        return new Response("{}", { status: 200 });
      }
      if (url.endsWith("/generate-full")) {
        return new Response(JSON.stringify({ filename: "deck.pptx" }), { status: 200 });
      }
      return new Response(new Uint8Array([0x50, 0x4b]), { status: 200 });
    }));

    const response = await POST(request({ deckType: "WELCOME" }));

    expect(response.status).toBe(202);
    expect(persistedPayloads[0].enabled).toMatchObject({
      slide_01_welcome: true,
      slide_03_success_story: true,
      slide_28_global_stats: false,
    });
  });

  it("scopes chapter and active members to the signed-in chapter", async () => {
    mocks.prisma.slideDefinition.findMany
      .mockResolvedValueOnce(slideDefinitions)
      .mockResolvedValueOnce(slideDefinitions);
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.endsWith("/meeting-data")) {
        return new Response("{}", { status: 200 });
      }
      if (url.endsWith("/generate-full")) {
        return new Response(JSON.stringify({ filename: "deck.pptx" }), { status: 200 });
      }
      return new Response(new Uint8Array([0x50, 0x4b]), { status: 200 });
    }));

    const response = await POST(request({ deckType: "WELCOME" }));

    expect(response.status).toBe(202);
    expect(mocks.prisma.chapter.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: CHAPTER_ID },
      }),
    );
    expect(mocks.prisma.member.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { chapterId: CHAPTER_ID, status: "ACTIVE" },
      }),
    );
  });
});
