import { describe, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  prisma: {
    chapter: {
      findFirst: vi.fn(),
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
}));

vi.mock("@/lib/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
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
}));
vi.mock("@/lib/ppt-slides", () => ({
  SLIDE_CATALOG: [],
  SLIDE_SPEC_MAP: new Map(),
  TRAFFIC_LIGHT_SLIDE_KEY: "slide_traffic_lights_board",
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
    mocks.prisma.chapter.findFirst.mockResolvedValue({
      id: CHAPTER_ID,
      meetingDay: "WEDNESDAY",
      timezone: "Asia/Kolkata",
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "21:30",
      pptLayoutOption: "CUSTOM",
    });
    mocks.prisma.member.findMany.mockResolvedValue([]);
    mocks.buildDesignationSlides.mockResolvedValue([]);
    mocks.buildDataDrivenSlides.mockResolvedValue(undefined);
    mocks.loadPublishedSeatingMembers.mockResolvedValue(null);
    mocks.applySlideStyleOverrides.mockImplementation(() => undefined);
    mocks.assertPptGenerationAllowed.mockResolvedValue(undefined);
    mocks.logPptGeneration.mockResolvedValue(undefined);
    mocks.buildRulesBasedSlides.mockImplementation(async (slides: Record<string, unknown>) => {
      // This is generator output that config/manual merging must supersede.
      slides[TRIPLE] = { people: [{ name: "Generated member" }] };
      slides[NON_TARGET] = { value: "Generated rules-based value" };
    });
  });

  it("suppresses final empty Diamond payloads after generator/config/manual merging", async () => {
    const persistedPayloads: Array<{ enabled: Record<string, boolean> }> = [];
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
    configureDefinitions();

    const response = await POST(request({
      [TRIPLE]: { title: "Triple Diamond Club" },
      [FOUR]: { people: [] },
    }));

    expect(response.status).toBe(200);
    expect(persistedPayloads).toHaveLength(1);
    expect(persistedPayloads[0].enabled).toMatchObject({
      [TRIPLE]: false,
      [FOUR]: false,
      [NON_TARGET]: true,
    });
  });

  it("keeps a final non-empty manual Diamond people override enabled", async () => {
    const persistedPayloads: Array<{ enabled: Record<string, boolean> }> = [];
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
    configureDefinitions();

    const response = await POST(request({
      [FOUR]: { people: [{}] },
    }));

    expect(response.status).toBe(200);
    expect(persistedPayloads[0].enabled[FOUR]).toBe(true);
  });
});
