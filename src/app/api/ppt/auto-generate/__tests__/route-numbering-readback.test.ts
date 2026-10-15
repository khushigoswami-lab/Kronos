import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { PptJobAdmission } from "@/lib/ppt/jobs/types";
import { buildDesignationSlidesCore } from "@/lib/ppt/generators/designation-core.mjs";
import { buildSlideData, type DisplayMode } from "@/lib/ppt/types";

const CHAPTER_ID = "chapter-numbering";
const JOB_ID = "11111111-1111-4111-8111-111111111111";
const SECOND_JOB_ID = "22222222-2222-4222-8222-222222222222";
const SEQUENCE_ID = "33333333-3333-4333-8333-333333333333";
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

// Keep the producer, omission core, locked JSON persistence, status reader and
// Slide Manager GET real. Only external I/O and unrelated chapter data are faked.
import { POST } from "../route";
import { GET as readJob } from "../../jobs/[jobId]/route";
import { GET as readDefinitions } from "../../../chapters/[chapterId]/slide-definitions/route";

function definition(slideKey: string, displayOrder: number, isEnabled = true) {
  return {
    id: `id-${slideKey}`, chapterId: CHAPTER_ID, slideKey, displayOrder,
    section: "Opening", templateKey: "title_only", label: slideKey,
    isEnabled, isArchived: false, isCustom: true, copyOfSlideId: null,
    slideType: "STATIC", config: {}, updatedBy: null,
    createdAt: new Date("2026-10-01T00:00:00Z"), updatedAt: new Date("2026-10-01T00:00:00Z"),
    masterLayoutId: null, appliedLayoutSnapshot: null,
  };
}
const SNAPSHOT = [
  { slideKey: "a", section: "Opening" },
  { slideKey: "empty_role", section: "Opening" },
  { slideKey: "b", section: "Opening" },
];
function admission(overrides: Partial<PptJobAdmission> = {}): PptJobAdmission {
  return {
    jobId: JOB_ID, chapterId: CHAPTER_ID, status: "QUEUED", phase: "queued",
    queuePosition: 1, slidesCount: null, slideKeys: [], filename: null,
    artifactSize: null, etag: null, createdAt: "2026-10-15T08:00:00.000Z",
    startedAt: null, completedAt: null, expiresAt: null, error: null,
    deduplicated: false, ...overrides,
  };
}
function ready(overrides: Partial<PptJobAdmission> = {}) {
  return admission({ status: "READY", phase: "ready", queuePosition: null,
    slidesCount: 2, slideKeys: ["a", "b"], filename: "fixture.zip",
    artifactSize: 123, etag: "fixture", completedAt: "2026-10-15T08:01:00.000Z",
    expiresAt: "2026-10-16T08:01:00.000Z", ...overrides });
}
let live: ReturnType<typeof definition>[];
let stored: unknown;
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

function reuseReadyArtifacts() {
  const jobs = new Map<string, PptJobAdmission>();
  mocks.submit.mockImplementation(async ({ fingerprint }: { fingerprint: string }) => {
    const existing = jobs.get(fingerprint);
    if (existing) return { ...existing, deduplicated: true };
    const job = jobs.size === 0 ? ready() : ready({ jobId: SECOND_JOB_ID,
      completedAt: "2026-10-15T08:02:00.000Z", slideKeys: [null, "a", "b"], slidesCount: 3 });
    jobs.set(fingerprint, job);
    return job;
  });
}
function generate(body: Record<string, unknown> = {}) {
  return POST(new NextRequest("http://fixture/api/ppt/auto-generate", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ chapterId: CHAPTER_ID, ...body }),
  }));
}
async function poll(jobId = JOB_ID) {
  const response = await readJob(new Request(`http://fixture/api/ppt/jobs/${jobId}?chapterId=${CHAPTER_ID}`), {
    params: Promise.resolve({ jobId }),
  });
  expect(response.status).toBe(200);
}
async function read(query = "") {
  const response = await readDefinitions(new NextRequest(`http://fixture/api/chapters/${CHAPTER_ID}/slide-definitions${query}`), {
    params: Promise.resolve({ chapterId: CHAPTER_ID }),
  });
  expect(response.status).toBe(200);
  return response.json();
}

describe("K443 generation snapshot through real producer, persistence and GET", () => {
  beforeEach(() => {
    vi.clearAllMocks(); stored = null;
    live = [definition("a", 1), { ...definition("empty_role", 2), isCustom: false, templateKey: "multi_person", slideType: "DESIGNATION" },
      definition("b", 3), definition("off", 4, false)];
    mocks.definitions.mockImplementation(async ({ where }: { where: Record<string, unknown> }) =>
      live.filter(d => (!where.section || where.section === d.section) &&
        (!where.isEnabled || d.isEnabled)).map(d => ({ ...d })));
    mocks.chapter.mockImplementation(async ({ select }: { select?: Record<string, unknown> }) =>
      select?.lastDeckNumbering ? { lastDeckNumbering: stored } : {
        id: CHAPTER_ID, name: "Fixture", slug: "fixture", meetingDay: "WEDNESDAY",
        timezone: "Asia/Kolkata", slipCutoffDayOffset: -1, slipCutoffTimeOfDay: "21:30",
        isReferenceChapter: false,
      });
    let lockTail = Promise.resolve();
    mocks.transaction.mockImplementation(async callback => {
      const previous = lockTail;
      let release!: () => void;
      lockTail = new Promise<void>(done => { release = done; });
      try { return await callback({
      $queryRaw: async () => { await previous; return [{ id: CHAPTER_ID }]; },
      chapter: {
        findUnique: async () => ({ lastDeckNumbering: stored }),
        update: async ({ data }: { data: { lastDeckNumbering: unknown } }) => {
          stored = JSON.parse(JSON.stringify(data.lastDeckNumbering));
          return data;
        },
      },
      }); } finally { release(); }
    });
    mocks.generatedSlides.mockImplementation(async () => {
      const slides = { a: { title: "A" }, b: { title: "B" } };
      buildDesignationSlidesCore(slides, [{
        role: { name: "Empty role", maxPerSlide: 4, slideMappings: [{ slideId: "empty_role", templateKey: "multi_person" }] },
        members: [{ id: "departed", status: "INACTIVE", firstName: "Departed", lastName: "Holder" }],
      }], {
        buildSlideData: (template, members, role, mode, fields) =>
          buildSlideData(template, members, role, mode as DisplayMode, fields),
        resolveUploadPath: (url: string | null | undefined) => url ?? "",
        lookupCatalogTemplateKey: () => undefined,
      });
      expect(Object.keys(slides)).toEqual(["a", "b"]);
      return { slides, warnings: [] };
    });
    mocks.sequence.mockResolvedValue(null);
    mocks.submit.mockResolvedValue(admission()); mocks.job.mockResolvedValue(ready());
  });

  it("makes an intentionally omitted mapped zero-active-holder role current after READY", async () => {
    expect((await generate()).status).toBe(202);
    const payload = mocks.submit.mock.calls[0][0].payload;
    expect(payload.enabled.empty_role).toBe(false);
    expect(payload.slides.empty_role).toBeUndefined();
    expect((await read()).numberingGeneratedAt).toBeNull();
    await poll();
    const result = await read();
    expect(result.numbering).toEqual({ a: { start: 1, end: 1 }, b: { start: 2, end: 2 } });
    expect(result.numberingStale).toBe(false);
    expect(stored).toMatchObject({ enabledDefinitions: SNAPSHOT });
  });

  it("also persists numbering when submission returns an already READY job", async () => {
    mocks.submit.mockResolvedValue(ready({ deduplicated: true }));
    expect((await generate()).status).toBe(202);
    expect(await read()).toMatchObject({ numberingStale: false, numberingSlidesCount: 2,
      numbering: { b: { start: 2, end: 2 } } });
  });

  it("refreshes exact A/B/A READY reuse and rejects newer-artifact polls of superseded B", async () => {
    reuseReadyArtifacts();
    expect((await generate()).status).toBe(202);
    expect((await read()).numberingStale).toBe(false);
    live[1].section = "Leadership Team";
    expect((await generate()).status).toBe(202);
    expect(await read()).toMatchObject({ numberingStale: false, numbering: { b: { start: 3, end: 3 } } });
    live[1].section = "Opening";
    const response = await generate();
    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({ jobId: JOB_ID, deduplicated: true });
    expect(await read()).toMatchObject({ numberingStale: false,
      numberingGeneratedAt: "2026-10-15T08:01:00.000Z", numbering: { b: { start: 2, end: 2 } } });
    mocks.job.mockResolvedValue(ready({ jobId: SECOND_JOB_ID, completedAt: "2026-10-15T08:02:00.000Z" }));
    await poll(SECOND_JOB_ID); await poll(SECOND_JOB_ID);
    expect(stored).toMatchObject({ jobId: JOB_ID, enabledDefinitions: SNAPSHOT });
    expect((await read()).numberingStale).toBe(false);
  });

  it("orders selections before admission responses so a delayed earlier READY cannot win", async () => {
    const entered = deferred<void>(); const response = deferred<PptJobAdmission>();
    mocks.submit.mockImplementationOnce(() => { entered.resolve(); return response.promise; });
    const earlier = generate(); await entered.promise;
    live[1].section = "Leadership Team";
    mocks.submit.mockResolvedValue(ready({ jobId: SECOND_JOB_ID, completedAt: "2026-10-15T08:02:00.000Z" }));
    expect((await generate()).status).toBe(202);
    response.resolve(ready({ completedAt: "2026-10-15T08:03:00.000Z" }));
    expect((await earlier).status).toBe(202);
    expect(stored).toMatchObject({ jobId: SECOND_JOB_ID });
    expect((await read()).numberingStale).toBe(false);
    mocks.job.mockResolvedValue(ready({ completedAt: "2026-10-15T08:03:00.000Z" }));
    await poll();
    expect(stored).toMatchObject({ jobId: SECOND_JOB_ID });
  });

  it.each([false, true])("rejects a status lookup spanning a newer selection (same artifact: %s)", async sameArtifact => {
    reuseReadyArtifacts();
    expect((await generate()).status).toBe(202);
    const entered = deferred<void>(); const response = deferred<PptJobAdmission>();
    mocks.job.mockImplementationOnce(() => { entered.resolve(); return response.promise; });
    const oldPoll = poll(); await entered.promise;
    if (!sameArtifact) live[1].section = "Leadership Team";
    expect((await generate()).status).toBe(202);
    // Even a later reported completion for the same artifact cannot cross a selection fence.
    response.resolve(ready({ completedAt: "2026-10-15T09:00:00.000Z", slideKeys: ["b", "a"] }));
    await oldPoll;
    expect(await read()).toMatchObject({ numberingStale: false,
      numberingGeneratedAt: sameArtifact ? "2026-10-15T08:01:00.000Z" : "2026-10-15T08:02:00.000Z",
      numbering: { b: { start: sameArtifact ? 2 : 3, end: sameArtifact ? 2 : 3 } } });
  });

  it("rejects a pre-selection poll after the first explicit READY selection", async () => {
    const entered = deferred<void>(); const response = deferred<PptJobAdmission>();
    mocks.job.mockImplementationOnce(() => { entered.resolve(); return response.promise; });
    const oldPoll = poll(SECOND_JOB_ID); await entered.promise;
    mocks.submit.mockResolvedValue(ready());
    expect((await generate()).status).toBe(202);
    response.resolve(ready({ jobId: SECOND_JOB_ID, completedAt: "2026-10-15T09:00:00.000Z" }));
    await oldPoll;
    expect(stored).toMatchObject({ jobId: JOB_ID, enabledDefinitions: SNAPSHOT });
    expect((await read()).numberingStale).toBe(false);
  });

  it("retains the selected A while newer-artifact B polls during a queued A re-selection", async () => {
    reuseReadyArtifacts(); await generate();
    live[1].section = "Leadership Team"; await generate();
    live[1].section = "Opening";
    mocks.submit.mockResolvedValue(admission({ deduplicated: true }));
    expect((await generate()).status).toBe(202);
    // B is still the last successful deck until selected A is observed READY.
    expect((await read()).numberingStale).toBe(true);
    mocks.job.mockResolvedValue(ready()); await poll();
    expect((await read()).numberingStale).toBe(false);
    mocks.job.mockResolvedValue(ready({ jobId: SECOND_JOB_ID, completedAt: "2026-10-15T08:02:00.000Z" }));
    await poll(SECOND_JOB_ID);
    expect(stored).toMatchObject({ jobId: JOB_ID, enabledDefinitions: SNAPSHOT });
    expect((await read()).numberingStale).toBe(false);
  });

  it("keeps the latest same-job admission snapshot when earlier admission returns last", async () => {
    const entered = deferred<void>(); const response = deferred<PptJobAdmission>();
    mocks.submit.mockImplementationOnce(() => { entered.resolve(); return response.promise; });
    const earlier = generate(); await entered.promise;
    mocks.submit.mockResolvedValue(ready({ deduplicated: true }));
    expect((await generate()).status).toBe(202);
    const selected = structuredClone(stored);
    response.resolve(ready()); await earlier;
    expect(stored).toEqual(selected);
    expect((await read()).numberingStale).toBe(false);
  });

  it("refreshes an all-omitted successful async deck without inventing a physical page", async () => {
    live = [live[1]];
    mocks.job.mockResolvedValue(ready({ slideKeys: [], slidesCount: 0 }));
    expect((await generate()).status).toBe(202); await poll();
    expect(await read()).toMatchObject({ numberingStale: false, numberingSlidesCount: 0, numbering: {} });
    expect(stored).toMatchObject({ enabledDefinitions: [SNAPSHOT[1]], slideKeys: [] });
  });

  it("preserves the last successful numbering while another generation is queued", async () => {
    expect((await generate()).status).toBe(202); await poll();
    mocks.submit.mockResolvedValue(admission({ jobId: SECOND_JOB_ID }));
    expect((await generate()).status).toBe(202);
    expect(await read()).toMatchObject({ numberingStale: false,
      numberingGeneratedAt: "2026-10-15T08:01:00.000Z", numberingSlidesCount: 2 });
    // Equal-time repeat polls must retain the completed snapshot too.
    await poll(); expect((await read()).numberingStale).toBe(false);
  });

  it("repairs the same job if READY was polled before its admission snapshot was recorded", async () => {
    mocks.submit.mockImplementation(async () => { await poll(); return admission(); });
    expect((await generate()).status).toBe(202);
    expect((await read()).numberingStale).toBe(false);
    expect(stored).toMatchObject({ jobId: JOB_ID, enabledDefinitions: SNAPSHOT });
  });

  it("keeps unknown jobs conservative on pre-selection caches instead of inheriting another job's fresh snapshot", async () => {
    stored = { jobId: JOB_ID, slideKeys: ["a", "b"], slidesCount: 2,
      generatedAt: "2026-10-15T08:01:00.000Z", enabledDefinitions: SNAPSHOT };
    mocks.job.mockResolvedValue(ready({ jobId: SECOND_JOB_ID, completedAt: "2026-10-15T08:02:00.000Z" }));
    await poll(SECOND_JOB_ID);
    expect(await read()).toMatchObject({ numberingStale: true, numberingSlidesCount: 2 });
    expect(stored).not.toHaveProperty("enabledDefinitions");
  });

  it("prevents an unknown job poll from displacing an explicitly selected READY artifact", async () => {
    mocks.submit.mockResolvedValue(ready());
    expect((await generate()).status).toBe(202);
    const selected = structuredClone(stored);
    mocks.job.mockResolvedValue(ready({ jobId: SECOND_JOB_ID, completedAt: "2026-10-15T09:00:00.000Z" }));
    await poll(SECOND_JOB_ID);
    expect(stored).toEqual(selected);
    expect((await read()).numberingStale).toBe(false);
  });

  it("keeps numbering conservative when an input snapshot could not be persisted", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      mocks.transaction.mockRejectedValueOnce(new Error("Synthetic snapshot storage failure"));
      expect((await generate()).status).toBe(202); await poll();
      expect(await read()).toMatchObject({ numberingStale: true, numberingSlidesCount: 2 });
    } finally { errorLog.mockRestore(); }
  });

  it("keeps generation inputs when live order and sections change during submission", async () => {
    mocks.submit.mockImplementation(async () => {
      live = [{ ...live[2], displayOrder: 1, section: "Leadership Team" }, live[0], live[1], live[3]];
      return admission();
    });
    expect((await generate()).status).toBe(202);
    await poll();
    expect(stored).toMatchObject({ enabledDefinitions: SNAPSHOT });
    expect((await read()).numberingStale).toBe(true);
  });

  it.each(["new definition", "newly enabled", "deleted", "disabled", "archived", "reordered", "section move", "empty role deleted"])(
    "detects %s even when GET is filtered to another section", async change => {
      expect((await generate()).status).toBe(202); await poll();
      if (change === "new definition") live.push(definition("new", 5));
      if (change === "newly enabled") live[3].isEnabled = true;
      if (change === "deleted") live = live.filter(d => d.slideKey !== "a");
      if (change === "disabled") live[0].isEnabled = false;
      if (change === "archived") live[0].isArchived = true;
      if (change === "reordered") live[0].displayOrder = 6;
      if (change === "section move") live[1].section = "Leadership Team";
      if (change === "empty role deleted") live = live.filter(d => d.slideKey !== "empty_role");
      expect((await read("?section=Other&enabledOnly=false")).numberingStale).toBe(true);
    },
  );

  it("compares an explicitly selected saved order against the live definition order", async () => {
    mocks.sequence.mockResolvedValue({ orderedSlideDefinitionIds: ["id-b", "id-empty_role", "id-a"],
      deckType: "DEFAULT_MEETING_SEQUENCE", updatedAt: new Date("2026-10-14T00:00:00Z") });
    mocks.job.mockResolvedValue(ready({ slideKeys: ["b", "a"] }));
    expect((await generate({ sequenceId: SEQUENCE_ID })).status).toBe(202); await poll();
    expect((await read()).numberingStale).toBe(true);
    expect(stored).toMatchObject({ enabledDefinitions: [SNAPSHOT[2], SNAPSHOT[1], SNAPSHOT[0]] });
  });

  it("uses only origins for physical numbering with repeated and untraceable pages", async () => {
    mocks.job.mockResolvedValue(ready({ slideKeys: [null, "a", "a", "b"], slidesCount: 4 }));
    expect((await generate()).status).toBe(202); await poll();
    expect(await read()).toMatchObject({ numberingStale: false,
      numbering: { a: { start: 2, end: 3 }, b: { start: 4, end: 4 } } });
  });

  it("does not invent freshness for legacy cache and refreshes it on successful generation", async () => {
    live = live.filter(d => d.slideKey !== "empty_role");
    stored = { slideKeys: ["a", "b"], slidesCount: 2, generatedAt: "2026-10-14T08:00:00.000Z" };
    expect(await read()).toMatchObject({ numberingStale: true, numbering: { b: { start: 2, end: 2 } } });
    expect((await generate()).status).toBe(202); await poll();
    expect((await read()).numberingStale).toBe(false);
  });

  it("binds omitted-role enable and section changes into deduplication identity", async () => {
    expect((await generate()).status).toBe(202);
    live[1].isEnabled = false;
    expect((await generate()).status).toBe(202);
    live[1].isEnabled = true; live[1].section = "Leadership Team";
    expect((await generate()).status).toBe(202);
    const requests = mocks.submit.mock.calls.map(call => call[0]);
    expect(requests[0].payload).toEqual(requests[1].payload);
    expect(requests[0].payload).toEqual(requests[2].payload);
    expect(new Set(requests.map(request => request.fingerprint)).size).toBe(3);
  });

  it("keeps separate in-flight snapshots and prevents a delayed older completion overwriting the newer deck", async () => {
    expect((await generate()).status).toBe(202);
    live[1].section = "Leadership Team";
    mocks.submit.mockResolvedValue(admission({ jobId: SECOND_JOB_ID }));
    expect((await generate()).status).toBe(202);
    mocks.job.mockResolvedValue(ready({ jobId: SECOND_JOB_ID, completedAt: "2026-10-15T08:02:00.000Z" }));
    await poll(SECOND_JOB_ID);
    expect((await read()).numberingStale).toBe(false);
    mocks.job.mockResolvedValue(ready()); await poll();
    expect(stored).toMatchObject({ jobId: SECOND_JOB_ID,
      enabledDefinitions: [SNAPSHOT[0], { slideKey: "empty_role", section: "Leadership Team" }, SNAPSHOT[2]] });
    expect((await read()).numberingStale).toBe(false);
  });
});
