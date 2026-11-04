import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { PptJobAdmission } from "@/lib/ppt/jobs/types";

const CHAPTER_ID = "chapter-numbering";
const JOB_ID = "11111111-1111-4111-8111-111111111111";
const SAMPLE_FILE = "Sample_BNI_Fixture_Meeting_2026-10-15_08-00-00.zip";
const mocks = vi.hoisted(() => ({
  definitions: vi.fn(), chapter: vi.fn(), transaction: vi.fn(),
  generatedSlides: vi.fn(), submit: vi.fn(), job: vi.fn(), sequence: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "fixture-admin" } }) }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: async () => ({ ok: true }),
}));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  authorizePptChapterAction: async () => ({ ok: true, chapterId: "chapter-numbering" }),
  isValidPptJobId: () => true,
}));
vi.mock("@/lib/prisma", () => ({ prisma: {
  $transaction: mocks.transaction,
  chapter: { findUnique: mocks.chapter },
  slideDefinition: { count: async () => 3, findMany: mocks.definitions },
  roleSlideMapping: { findMany: async () => [] },
  chapterDesignation: { findMany: async () => [] },
  masterLayout: { findMany: async () => [] }, layoutAsset: { findMany: async () => [] },
  chapterTheme: { findUnique: async () => null },
  pptSequence: { findFirst: mocks.sequence }, bniFetchJob: { findMany: async () => [] },
} }));
vi.mock("@/lib/ppt/build-chapter-generated-slides", async importOriginal => ({
  ...(await importOriginal<typeof import("@/lib/ppt/build-chapter-generated-slides")>()),
  buildChapterGeneratedSlides: mocks.generatedSlides,
}));
vi.mock("@/lib/ppt/bundle", async importOriginal => ({
  ...(await importOriginal<typeof import("@/lib/ppt/bundle")>()),
  prepareExternalPptxPayload: () => ({}),
}));
vi.mock("@/lib/ppt/jobs/client", async importOriginal => ({
  ...(await importOriginal<typeof import("@/lib/ppt/jobs/client")>()),
  submitPptJob: mocks.submit, getPptJob: mocks.job,
}));

import { POST } from "../route";
import { GET as readJob } from "../../jobs/[jobId]/route";

function definition(slideKey: string, displayOrder: number) {
  return {
    id: `id-${slideKey}`, chapterId: CHAPTER_ID, slideKey, displayOrder,
    section: "Opening", templateKey: "title_only", label: slideKey,
    isEnabled: true, isArchived: false, isCustom: true, copyOfSlideId: null,
    slideType: "STATIC", config: {}, updatedBy: null,
    createdAt: new Date("2026-10-01T00:00:00Z"), updatedAt: new Date("2026-10-01T00:00:00Z"),
    masterLayoutId: null, appliedLayoutSnapshot: null,
  };
}
function admission(overrides: Partial<PptJobAdmission> = {}): PptJobAdmission {
  return {
    jobId: JOB_ID, chapterId: CHAPTER_ID, status: "QUEUED", phase: "queued",
    queuePosition: 1, slidesCount: null, slideKeys: [], filename: null,
    artifactSize: null, etag: null, createdAt: "2026-10-15T08:00:00.000Z",
    startedAt: null, completedAt: null, expiresAt: null, error: null,
    deduplicated: false, ...overrides,
  };
}
function ready(filename: string) {
  return admission({ status: "READY", phase: "ready", queuePosition: null,
    slidesCount: 2, slideKeys: ["a", "b"], filename,
    artifactSize: 123, etag: "fixture", completedAt: "2026-10-15T08:01:00.000Z",
    expiresAt: "2026-10-16T08:01:00.000Z" });
}
let stored: unknown;
function generate(body: Record<string, unknown> = {}) {
  return POST(new NextRequest("http://fixture/api/ppt/auto-generate", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ chapterId: CHAPTER_ID, ...body }),
  }));
}
async function poll() {
  const response = await readJob(new Request(`http://fixture/api/ppt/jobs/${JOB_ID}?chapterId=${CHAPTER_ID}`), {
    params: Promise.resolve({ jobId: JOB_ID }),
  });
  expect(response.status).toBe(200);
}

beforeEach(() => {
  vi.clearAllMocks(); stored = null;
  mocks.definitions.mockImplementation(async () => [definition("a", 1), definition("b", 2)]);
  mocks.chapter.mockImplementation(async ({ select }: { select?: Record<string, unknown> }) =>
    select?.lastDeckNumbering ? { lastDeckNumbering: stored } : {
      id: CHAPTER_ID, name: "Fixture", slug: "fixture", meetingDay: "WEDNESDAY",
      timezone: "Asia/Kolkata", slipCutoffDayOffset: -1, slipCutoffTimeOfDay: "21:30",
      isReferenceChapter: false,
    });
  mocks.transaction.mockImplementation(async callback => callback({
    $queryRaw: async () => [{ id: CHAPTER_ID }],
    chapter: {
      findUnique: async () => ({ lastDeckNumbering: stored }),
      update: async ({ data }: { data: { lastDeckNumbering: unknown } }) => {
        stored = JSON.parse(JSON.stringify(data.lastDeckNumbering));
        return data;
      },
    },
  }));
  // A fresh object per call: the route edits `slides` in place, and the fingerprint test makes two calls.
  mocks.generatedSlides.mockImplementation(async () => ({ slides: { a: { title: "A" }, b: { title: "B" } }, warnings: [] }));
  mocks.sequence.mockResolvedValue(null);
  mocks.submit.mockResolvedValue(admission());
  mocks.job.mockResolvedValue(ready("fixture.zip"));
});

describe("RSAMPLE sample decks through the real route, status route and numbering", () => {
  it("RSAMPLE a sample asks for placeholders, is named Sample_, and never touches numbering (POST then poll)", async () => {
    mocks.job.mockResolvedValue(ready(SAMPLE_FILE));
    expect((await generate({ sample: true })).status).toBe(202);
    const builderCall = mocks.generatedSlides.mock.calls[0];
    expect(builderCall[0]).toBe(CHAPTER_ID);
    expect(builderCall[1]).toMatchObject({ sample: true });
    expect(builderCall[3]).toEqual({ samplePlaceholders: true });
    const sent = mocks.submit.mock.calls[0][0];
    expect(sent.downloadFilename).toMatch(/^Sample_BNI_Fixture_Meeting_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.zip$/);
    expect(sent.payload).not.toHaveProperty("sampleDeck");
    expect(mocks.transaction).not.toHaveBeenCalled();
    await poll();
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(stored).toBeNull();
  });

  it("RSAMPLE a normal request keeps the three-argument builder call and still publishes numbering (control)", async () => {
    expect((await generate()).status).toBe(202);
    expect(mocks.generatedSlides.mock.calls[0]).toHaveLength(3);
    expect(mocks.submit.mock.calls[0][0].downloadFilename).toMatch(/^BNI_Fixture_Meeting_/);
    await poll();
    expect(mocks.transaction).toHaveBeenCalled();
    expect(stored).not.toBeNull();
  });

  it("RSAMPLE the poll alone cannot publish numbering for a sample job, but does for a normal job (new chapter, no numbering yet)", async () => {
    mocks.job.mockResolvedValue(ready(SAMPLE_FILE));
    await poll();
    expect(stored).toBeNull();
    mocks.job.mockResolvedValue(ready("BNI_Fixture_Meeting_2026-10-15_08-00-00.zip"));
    await poll();
    expect(stored).not.toBeNull();
  });

  it("RSAMPLE a sample and a normal request never share a fingerprint", async () => {
    await generate();
    await generate({ sample: true });
    const [normal, sample] = mocks.submit.mock.calls.map(([request]) => request.fingerprint);
    expect(normal).toMatch(/^[0-9a-f]{64}$/);
    expect(sample).toMatch(/^[0-9a-f]{64}$/);
    expect(sample).not.toBe(normal);
  });

  it.each(["yes", 1, null, {}])("RSAMPLE a non-boolean sample (%j) is a 400 before any work", async (value) => {
    expect((await generate({ sample: value })).status).toBe(400);
    expect(mocks.generatedSlides).not.toHaveBeenCalled();
    expect(mocks.submit).not.toHaveBeenCalled();
  });
});
