import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PptJobStatus } from "@/lib/ppt/jobs/types";

const JOB_ID = "11111111-1111-4111-8111-111111111111";
const CHAPTER_A = "chapter-a";
const CHAPTER_B = "chapter-b";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorizePptChapterAction: vi.fn(),
  getPptJob: vi.fn(),
  cacheDeckNumberingIfNewer: vi.fn(),
  captureDeckNumberingSelection: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  isValidPptJobId: (value: string) => value === JOB_ID,
  authorizePptChapterAction: mocks.authorizePptChapterAction,
}));
vi.mock("@/lib/ppt/jobs/client", () => ({ getPptJob: mocks.getPptJob }));
vi.mock("@/lib/ppt/jobs/numbering", () => ({
  cacheDeckNumberingIfNewer: mocks.cacheDeckNumberingIfNewer,
  captureDeckNumberingSelection: mocks.captureDeckNumberingSelection,
}));

import { GET } from "../route";

function activeSession() {
  return {
    user: { id: "user-a", role: "SUPER_ADMIN", chapterId: "stale-session-chapter" },
    expires: "2026-10-04T00:00:00.000Z",
  };
}

function granted(chapterId = CHAPTER_A) {
  return { ok: true, chapterId };
}

function readyJob(overrides: Partial<PptJobStatus> = {}): PptJobStatus {
  return {
    jobId: JOB_ID,
    chapterId: CHAPTER_A,
    status: "READY",
    phase: "ready",
    queuePosition: null,
    slidesCount: 2,
    slideKeys: ["opening", null],
    filename: "weekly-meeting.zip",
    artifactSize: 456,
    etag: "etag-value",
    createdAt: "2026-08-26T08:30:00.000Z",
    startedAt: "2026-08-26T08:30:01.000Z",
    completedAt: "2026-08-26T08:30:02.000Z",
    expiresAt: "2026-08-27T08:30:02.000Z",
    error: null,
    ...overrides,
  };
}

function callRoute(chapterId: string | null = CHAPTER_A, jobId = JOB_ID) {
  const query = chapterId === null ? "" : `?chapterId=${encodeURIComponent(chapterId)}`;
  return GET(new Request(`http://localhost/api/ppt/jobs/${jobId}${query}`), {
    params: Promise.resolve({ jobId }),
  });
}

describe("GET /api/ppt/jobs/[jobId] live actor boundary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue(activeSession());
    mocks.authorizePptChapterAction.mockResolvedValue(granted());
    mocks.getPptJob.mockResolvedValue(readyJob());
    mocks.cacheDeckNumberingIfNewer.mockResolvedValue(true);
    mocks.captureDeckNumberingSelection.mockResolvedValue(null);
  });

  it("requires chapter context and makes no job lookup when it is absent", async () => {
    mocks.authorizePptChapterAction.mockResolvedValue({
      ok: false,
      status: 400,
      error: "An explicit chapter context is required",
    });

    const response = await callRoute(null);

    expect(response.status).toBe(400);
    expect(mocks.authorizePptChapterAction).toHaveBeenCalledWith(
      activeSession(),
      null,
      "ppt.read",
    );
    expect(mocks.getPptJob).not.toHaveBeenCalled();
  });

  it("denies a stale or foreign actor before requesting the job", async () => {
    mocks.authorizePptChapterAction.mockResolvedValue({
      ok: false,
      status: 403,
      error: "Forbidden",
    });

    const response = await callRoute(CHAPTER_B);

    expect(response.status).toBe(403);
    expect(mocks.authorizePptChapterAction).toHaveBeenCalledWith(
      activeSession(),
      CHAPTER_B,
      "ppt.read",
    );
    expect(mocks.getPptJob).not.toHaveBeenCalled();
    expect(mocks.cacheDeckNumberingIfNewer).not.toHaveBeenCalled();
    expect(mocks.captureDeckNumberingSelection).not.toHaveBeenCalled();
  });

  it("does not use a foreign returned job to select caller context", async () => {
    mocks.getPptJob.mockResolvedValue(readyJob({ chapterId: CHAPTER_B }));

    const response = await callRoute(CHAPTER_A);

    expect(response.status).toBe(404);
    expect(mocks.authorizePptChapterAction).toHaveBeenCalledWith(
      activeSession(),
      CHAPTER_A,
      "ppt.read",
    );
    expect(mocks.cacheDeckNumberingIfNewer).not.toHaveBeenCalled();
  });

  it("returns chapter-bound same-origin polling URLs after authorized lookup", async () => {
    const response = await callRoute();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).toMatchObject({
      jobId: JOB_ID,
      statusUrl: `/api/ppt/jobs/${JOB_ID}?chapterId=${CHAPTER_A}`,
      downloadUrl: `/api/ppt/jobs/${JOB_ID}/download?chapterId=${CHAPTER_A}`,
    });
    expect(mocks.cacheDeckNumberingIfNewer).toHaveBeenCalledWith({
      chapterId: CHAPTER_A,
      jobId: JOB_ID,
      slideKeys: ["opening", null],
      slidesCount: 2,
      generatedAt: "2026-08-26T08:30:02.000Z",
    }, { pollToken: null });
  });

  it("forwards a merged custom slide from a READY job to deck numbering", async () => {
    mocks.getPptJob.mockResolvedValue(readyJob({
      slidesCount: 3,
      slideKeys: ["slide_success_story", "slide_custom_x", "slide_president_announcement"],
    }));

    const response = await callRoute();

    expect(response.status).toBe(200);
    expect(mocks.cacheDeckNumberingIfNewer).toHaveBeenCalledWith(expect.objectContaining({
      slideKeys: ["slide_success_story", "slide_custom_x", "slide_president_announcement"],
      slidesCount: 3,
    }), { pollToken: null });
  });

  it("returns authorized status but skips numbering publication when its selection read fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      mocks.captureDeckNumberingSelection.mockRejectedValueOnce(new Error("Synthetic selection read failure"));
      const response = await callRoute();
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ status: "READY", jobId: JOB_ID });
      expect(mocks.cacheDeckNumberingIfNewer).not.toHaveBeenCalled();
    } finally { log.mockRestore(); }
  });

  it.each(["QUEUED", "FAILED"] as const)("does not publish %s origins", async status => {
    mocks.getPptJob.mockResolvedValue(readyJob({ status }));
    expect((await callRoute()).status).toBe(200);
    expect(mocks.cacheDeckNumberingIfNewer).not.toHaveBeenCalled();
  });
});
