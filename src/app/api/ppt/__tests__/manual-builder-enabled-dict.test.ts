// Integration test for the manual-builder enabled-dict enrichment.
//
// Why this exists (Task C10 follow-up): the spec reviewer flagged that the
// auto-generate path is sealed but the manual /ppt-builder pass-through
// routes still leak disabled SlideDefinition rows because they forward
// `body.enabled` (often `{}`) untouched. Python's should_render_slide
// treats an empty dict as legacy "render-all" — so disabled slides render.
//
// This test asserts the routes now enrich body.enabled against the
// SlideDefinition catalog before forwarding, so the dict Python receives
// is non-empty AND has explicit `false` for each disabled slide_id.

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// ── Mocks (hoisted before route imports) ────────────────────────────────────

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
    },
    slideDefinition: {
      findMany: vi.fn(),
    },
    masterLayout: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    chapterTheme: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
    pptGenerationLog: {
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn().mockResolvedValue({ id: "log-1" }),
    },
  },
}));

const jobMocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorizePptChapterAction: vi.fn(),
  submitPptJob: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: jobMocks.auth }));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  authorizePptChapterAction: jobMocks.authorizePptChapterAction,
}));
vi.mock("@/lib/ppt/jobs/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ppt/jobs/client")>()),
  submitPptJob: jobMocks.submitPptJob,
}));

import { prisma } from "@/lib/prisma";

// We import the routes AFTER the mocks so they pick up the mocked prisma.
import { POST as bundlePOST } from "../generate-bundle/route";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const JOB_ID = "11111111-1111-4111-8111-111111111111";

function submittedBundlePayload(): { enabled: Record<string, boolean> } {
  return jobMocks.submitPptJob.mock.calls[0][0].payload;
}

beforeEach(() => {
  jobMocks.authorizePptChapterAction.mockResolvedValue({
    ok: true,
    chapterId: CHAPTER_ID,
    actor: { chapterId: CHAPTER_ID },
  });
  jobMocks.auth.mockResolvedValue({
    user: {
      id: "admin-1",
      role: "CHAPTER_ADMIN",
      chapterId: CHAPTER_ID,
      email: "admin@example.test",
    },
    expires: "2026-08-27T00:00:00.000Z",
  });
  jobMocks.submitPptJob.mockResolvedValue({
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
  });
});

// Capture the body that the route forwards to the Python ppt-service so we
// can assert its `enabled` dict shape.
function installFetchSpy(): {
  lastForwardedBody: () => unknown;
  fetchCalls: () => number;
} {
  let captured: unknown = null;
  const fetchMock = vi.fn(async (url: unknown, init?: { body?: string }) => {
    if (typeof url === "string" && url.includes("/generate-full")) {
      captured = init?.body ? JSON.parse(init.body) : null;
      // ppt-service /generate-full returns a filename
      return new Response(JSON.stringify({ filename: "out.pptx" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (typeof url === "string" && url.includes("/static/downloads/")) {
      // The bundle route fetches the rendered file back; return tiny payload.
      return new Response(new Uint8Array([0x50, 0x4b]), {
        status: 200,
        headers: { "Content-Type": "application/octet-stream" },
      });
    }
    if (typeof url === "string" && url.includes("/generate")) {
      // /api/ppt?action=generate returns JSON
      captured = init?.body ? JSON.parse(init.body) : null;
      return new Response(JSON.stringify({ filename: "out.pptx" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (typeof url === "string" && url.includes("/meeting-data")) {
      // /api/ppt?action=save and the secondary save in auto-generate
      captured = init?.body ? JSON.parse(init.body) : null;
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response("{}", { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return {
    lastForwardedBody: () => captured,
    fetchCalls: () => fetchMock.mock.calls.length,
  };
}

function makeJsonRequest(url: string, body: unknown): NextRequest {
  return new NextRequest(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

// ── /api/ppt/generate-bundle ────────────────────────────────────────────────

describe("POST /api/ppt/generate-bundle — enabled-dict enrichment", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.chapter.findFirst as any).mockResolvedValue({ id: CHAPTER_ID });
  });

  it("forwards body with enabled dict containing every catalog slide, including disabled ones as false", async () => {
    // Catalog: one enabled, one disabled slide. The classic C10-leak shape.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.slideDefinition.findMany as any).mockResolvedValue([
      { slideKey: "slide_01_welcome", isEnabled: true },
      { slideKey: "slide_99_disabled", isEnabled: false },
    ]);

    installFetchSpy();
    const req = makeJsonRequest("http://localhost/api/ppt/generate-bundle", {
      chapterId: CHAPTER_ID,
      slides: {},
      enabled: {}, // The bug-shape: stale meeting-data.json with empty toggles
    });

    const res = await bundlePOST(req);
    expect(res.status).toBe(202);

    const forwarded = submittedBundlePayload();
    expect(forwarded.enabled).toEqual({
      slide_01_welcome: true,
      slide_99_disabled: false, // <-- explicit false closes the leak
    });
  });

  it("catalog wins over stale body override for KNOWN slide IDs (re-activation bug)", async () => {
    // The /slide-manager catalog is the canonical source of truth. Stale
    // body.enabled values from older meeting_data.json must NOT override the
    // catalog. Otherwise re-enabling a slide via /slide-manager has no effect
    // when generating through /ppt-builder, because the stale `false`
    // overrides the catalog's now-true value.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.slideDefinition.findMany as any).mockResolvedValue([
      { slideKey: "slide_01_welcome", isEnabled: true },
      { slideKey: "slide_02_agenda", isEnabled: true }, // user just re-enabled
    ]);

    installFetchSpy();
    const req = makeJsonRequest("http://localhost/api/ppt/generate-bundle", {
      chapterId: CHAPTER_ID,
      slides: {},
      enabled: { slide_02_agenda: false }, // STALE: from older meeting_data.json
    });

    const res = await bundlePOST(req);
    expect(res.status).toBe(202);

    const forwarded = submittedBundlePayload();
    // Catalog wins: re-activation takes effect.
    expect(forwarded.enabled.slide_02_agenda).toBe(true);
    expect(forwarded.enabled.slide_01_welcome).toBe(true);
  });

  it("body override is preserved for UNKNOWN slide IDs (custom slides not in catalog)", async () => {
    // Body override only takes effect for slide IDs that are NOT in the
    // catalog — defensive escape hatch for custom / unknown slides.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.slideDefinition.findMany as any).mockResolvedValue([
      { slideKey: "slide_01_welcome", isEnabled: true },
    ]);

    installFetchSpy();
    const req = makeJsonRequest("http://localhost/api/ppt/generate-bundle", {
      chapterId: CHAPTER_ID,
      slides: {},
      enabled: { custom_slide_xyz: true }, // not in the catalog
    });

    const res = await bundlePOST(req);
    expect(res.status).toBe(202);

    const forwarded = submittedBundlePayload();
    expect(forwarded.enabled.slide_01_welcome).toBe(true);
    expect(forwarded.enabled.custom_slide_xyz).toBe(true);
  });

  it("still works when body has no enabled key at all", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.slideDefinition.findMany as any).mockResolvedValue([
      { slideKey: "slide_01_welcome", isEnabled: true },
      { slideKey: "slide_99_disabled", isEnabled: false },
    ]);

    installFetchSpy();
    const req = makeJsonRequest("http://localhost/api/ppt/generate-bundle", {
      chapterId: CHAPTER_ID,
      slides: {},
      // no `enabled` field
    });

    const res = await bundlePOST(req);
    expect(res.status).toBe(202);

    const forwarded = submittedBundlePayload();
    expect(forwarded.enabled.slide_99_disabled).toBe(false);
    expect(forwarded.enabled.slide_01_welcome).toBe(true);
  });

  it("suppresses empty Diamond data but keeps non-empty manual people and non-target slides", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.slideDefinition.findMany as any).mockResolvedValue([
      { slideKey: "slide_20a_triple_diamond_club", isEnabled: true, templateKey: "multi_person", config: {} },
      { slideKey: "slide_20b_four_diamonds_club", isEnabled: true, templateKey: "multi_person", config: {} },
      { slideKey: "slide_21b_5_consecutive_months", isEnabled: true, templateKey: "big_value", config: {} },
    ]);

    installFetchSpy();
    const request = makeJsonRequest("http://localhost/api/ppt/generate-bundle", {
      chapterId: CHAPTER_ID,
      slides: {
        slide_20a_triple_diamond_club: { title: "Triple Diamond Club", people: [] },
        slide_20b_four_diamonds_club: { title: "Four Diamonds Club", people: [{ name: "Manual member" }] },
        slide_21b_5_consecutive_months: {},
      },
      enabled: {},
    });

    const response = await bundlePOST(request);
    expect(response.status).toBe(202);
    const forwarded = submittedBundlePayload();
    expect(forwarded.enabled.slide_20a_triple_diamond_club).toBe(false);
    expect(forwarded.enabled.slide_20b_four_diamonds_club).toBe(true);
    expect(forwarded.enabled.slide_21b_5_consecutive_months).toBe(true);
  });
});
