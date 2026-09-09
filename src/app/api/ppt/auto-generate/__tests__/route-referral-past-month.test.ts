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

function request(body: Record<string, unknown> = {}) {
  return new NextRequest("http://localhost/api/ppt/auto-generate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ enabled: {}, slides: {}, ...body }),
  });
}

describe.skip("POST /api/ppt/auto-generate — Referral Passed Last Month (Auto-Fetch vs Manual)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({
      user: {
        id: "user-1",
        email: "admin@example.com",
        role: "CHAPTER_ADMIN",
        chapterId: CHAPTER_ID,
      },
    });
    mocks.prisma.chapter.findFirst.mockResolvedValue({
      id: CHAPTER_ID,
      name: "BNI Test Chapter",
      timezone: "Asia/Kolkata",
      meetingDay: "WEDNESDAY",
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "21:30",
    });
    mocks.prisma.chapter.findUnique.mockResolvedValue({
      id: CHAPTER_ID,
      name: "BNI Test Chapter",
      timezone: "Asia/Kolkata",
      meetingDay: "WEDNESDAY",
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "21:30",
    });
    mocks.prisma.member.findMany.mockResolvedValue([]);
    mocks.loadPublishedSeatingMembers.mockResolvedValue(null);
    mocks.buildDesignationSlides.mockResolvedValue([]);
    mocks.buildDataDrivenSlides.mockResolvedValue(undefined);
    mocks.applySlideStyleOverrides.mockImplementation(() => undefined);
    mocks.assertPptGenerationAllowed.mockResolvedValue(undefined);
    mocks.logPptGeneration.mockResolvedValue(undefined);
    mocks.prisma.chapter.update.mockResolvedValue({});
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
  });

  it("preserves auto-generated PALMS referrals count when fetchMode is auto", async () => {
    mocks.buildRulesBasedSlides.mockImplementation(async (slides: Record<string, any>) => {
      slides["slide_58_referral_last_month"] = {
        title: "Referral Passed Last Month",
        value: "185",
      };
    });

    const definitions = [
      {
        id: "s-58",
        slideKey: "slide_58_referral_last_month",
        label: "Referral Passed Last Month",
        section: "VP Report",
        isCustom: false,
        isEnabled: true,
        config: { fetchMode: "auto", value: "999" }, // Old manual value ignored in auto mode
      },
    ];

    mocks.prisma.slideDefinition.findMany
      .mockResolvedValueOnce(definitions) // slideDefsWithContent
      .mockResolvedValueOnce(definitions); // allSlideDefs

    const persistedPayloads: Array<{ slides: Record<string, any> }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: { body?: string }) => {
        if (url.endsWith("/meeting-data")) {
          persistedPayloads.push(JSON.parse(init?.body ?? "{}"));
          return new Response("{}", { status: 200 });
        }
        if (url.endsWith("/generate-full")) {
          return new Response(JSON.stringify({ filename: "deck.pptx" }), { status: 200 });
        }
        return new Response("{}", { status: 200 });
      })
    );

    const res = await POST(request());
    expect(res.status).toBe(202);

    expect(persistedPayloads.length).toBeGreaterThan(0);
    const referralSlide = persistedPayloads[0].slides["slide_58_referral_last_month"];
    expect(referralSlide.value).toBe("185"); // Auto-calculated PALMS value kept!
  });

  it("overrides PALMS referrals count when fetchMode is manual", async () => {
    mocks.buildRulesBasedSlides.mockImplementation(async (slides: Record<string, any>) => {
      slides["slide_58_referral_last_month"] = {
        title: "Referral Passed Last Month",
        value: "185",
      };
    });

    const definitions = [
      {
        id: "s-58",
        slideKey: "slide_58_referral_last_month",
        label: "Referral Passed Last Month",
        section: "VP Report",
        isCustom: false,
        isEnabled: true,
        config: { fetchMode: "manual", value: "340" },
      },
    ];

    mocks.prisma.slideDefinition.findMany
      .mockResolvedValueOnce(definitions)
      .mockResolvedValueOnce(definitions);

    const persistedPayloads: Array<{ slides: Record<string, any> }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: { body?: string }) => {
        if (url.endsWith("/meeting-data")) {
          persistedPayloads.push(JSON.parse(init?.body ?? "{}"));
          return new Response("{}", { status: 200 });
        }
        if (url.endsWith("/generate-full")) {
          return new Response(JSON.stringify({ filename: "deck.pptx" }), { status: 200 });
        }
        return new Response("{}", { status: 200 });
      })
    );

    const res = await POST(request());
    expect(res.status).toBe(202);

    expect(persistedPayloads.length).toBeGreaterThan(0);
    const referralSlide = persistedPayloads[0].slides["slide_58_referral_last_month"];
    expect(referralSlide.value).toBe("340"); // Overridden with manual count!
  });
});
