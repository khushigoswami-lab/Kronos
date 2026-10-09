import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockWithClaimedSubmission, mockTx, mockRecalculate } = vi.hoisted(() => ({
  mockWithClaimedSubmission: vi.fn(),
  mockRecalculate: vi.fn().mockResolvedValue(undefined),
  mockTx: {
    chapter: { findUnique: vi.fn() },
    bniFetchHistory: { findFirst: vi.fn(), create: vi.fn() },
    // R&T lock guard: findEffectiveRtLock reads the chapter's completed lock jobs.
    bniFetchJob: { findMany: vi.fn() },
  },
}));

vi.mock("@/lib/internal-bni-fetch-job-claim", () => ({
  withClaimedBniSubmission: mockWithClaimedSubmission,
  InternalBniSubmissionConflictError: class InternalBniSubmissionConflictError extends Error {
    status = 409 as const;
  },
  isInternalBniSubmissionError: (error: unknown) =>
    Boolean(error && typeof error === "object" && "status" in error),
}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/import/html-parser", () => ({
  parseHtmlPalmsReport: vi.fn(() => ({ success: false, error: "Failed to parse HTML content" })),
  parseHtmlSponsorReport: vi.fn(),
  parseHtmlVisitorReport: vi.fn(),
}));
vi.mock("@/lib/bni-fetch-alerts", () => ({ checkFetchTransitionAndAlert: vi.fn() }));
vi.mock("@/lib/scoring/calculator", () => ({
  recalculateAllScores: mockRecalculate,
  getRolling6Months: vi.fn(() => ["2026-07", "2026-06", "2026-05", "2026-04", "2026-03", "2026-02"]),
}));

import { checkFetchTransitionAndAlert } from "@/lib/bni-fetch-alerts";

let POST: typeof import("../route").POST;
beforeAll(async () => {
  process.env.WORKER_API_KEY = "test-worker-key";
  ({ POST } = await import("../route"));
});

const JOB_ID = "11111111-1111-4111-8111-111111111111";

function buildRequest(body: Record<string, unknown>): NextRequest {
  return new NextRequest("http://localhost/api/internal/bni-fetch/submit", {
    method: "POST",
    headers: { "x-api-key": "test-worker-key", "content-type": "application/json" },
    body: JSON.stringify({
      jobId: JOB_ID,
      reportType: "PALMS",
      htmlContent: "x".repeat(150),
      workerId: "worker-one",
      ...body,
    }),
  });
}

// Live Kronos: Asia/Kolkata, WEDNESDAY, offset -1, "21:30".
const KRONOS_ROW = {
  name: "Kronos",
  timezone: "Asia/Kolkata",
  meetingDay: "WEDNESDAY",
  slipCutoffDayOffset: -1,
  slipCutoffTimeOfDay: "21:30",
};

beforeEach(() => {
  vi.clearAllMocks();
  mockTx.chapter.findUnique.mockResolvedValue(KRONOS_ROW);
  mockTx.bniFetchJob.findMany.mockResolvedValue([]);
  mockTx.bniFetchHistory.findFirst.mockResolvedValue(null);
  mockTx.bniFetchHistory.create.mockResolvedValue({});
  mockWithClaimedSubmission.mockImplementation(async (_input: unknown, apply: (context: unknown) => Promise<unknown>) => ({
    chapterId: "chapter-1",
    replayed: false,
    result: await apply({
      tx: mockTx,
      job: {
        id: JOB_ID,
        chapterId: "chapter-1",
        reportTypes: ["PALMS"],
        reportMonth: "2026-07",
        triggeredBy: "BNI_WORKER",
      },
    }),
  }));
});

describe("POST /api/internal/bni-fetch/submit — claimed report receipt boundary", () => {
  it("requires the worker claim before parsing or importing a report", async () => {
    mockWithClaimedSubmission.mockRejectedValue({ status: 409, message: "claim mismatch" });

    const response = await POST(buildRequest({}));

    expect(response.status).toBe(409);
    expect(mockTx.chapter.findUnique).not.toHaveBeenCalled();
    expect(mockWithClaimedSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        jobId: JOB_ID,
        workerId: "worker-one",
        reportType: "PALMS",
        expectedReportTypes: ["PALMS"],
      }),
      expect.any(Function),
    );
  });

  it("still returns a normal accepted response when checkFetchTransitionAndAlert throws", async () => {
    (checkFetchTransitionAndAlert as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("SMTP misconfigured"));
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await POST(buildRequest({}));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toMatchObject({ success: false, replayed: false });
    expect(checkFetchTransitionAndAlert).toHaveBeenCalledTimes(1);
    expect(errSpy).toHaveBeenCalledWith("Fetch transition alert failed:", expect.any(Error));
  });

  it("uses the persisted job month and rejects a mixed report-month body", async () => {
    const mixedResponse = await POST(buildRequest({ reportMonth: "2026-08" }));

    expect(mixedResponse.status).toBe(409);
    expect(mockTx.bniFetchHistory.create).not.toHaveBeenCalled();
  });

  it("passes previous history success to the transition alert", async () => {
    mockTx.bniFetchHistory.findFirst.mockResolvedValue({ success: true });
    (checkFetchTransitionAndAlert as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

    await POST(buildRequest({}));

    expect(checkFetchTransitionAndAlert).toHaveBeenCalledWith(expect.objectContaining({
      chapterId: "chapter-1",
      chapterName: "Kronos",
      reportType: "PALMS",
      previousSuccess: true,
      currentSuccess: false,
    }));
  });

  it("triggers recalculateAllScores when SPONSOR report succeeds", async () => {
    mockWithClaimedSubmission.mockImplementation(async () => ({
      chapterId: "chapter-1",
      replayed: false,
      result: {
        success: true,
        response: { success: true },
        alert: { chapterId: "chapter-1", chapterName: "Kronos", reportType: "SPONSOR", previousSuccess: null, errorMessage: null },
        recalculate: "SPONSOR",
      },
    }));

    const response = await POST(buildRequest({ reportType: "SPONSOR" }));
    expect(response.status).toBe(200);
    expect(mockRecalculate).toHaveBeenCalledWith("chapter-1");
  });
});

// ---------------------------------------------------------------------------
// R&T lock (T3): the last line of defence. Even if a job slipped past the worker's claim filter, its
// PALMS / SLIPS_AUDIT submit is refused once the lock for the meeting is effective, until the meeting
// day ends. Refusal is a 409 and writes nothing (the guard runs before the import starts).
// ---------------------------------------------------------------------------
describe("POST /api/internal/bni-fetch/submit — R&T lock guard", () => {
  const LOCK_DONE = new Date("2026-10-06T16:05:00Z"); // Tue 21:35 IST
  const ok = { v: 1, payloadHash: "h", result: { success: true } };
  const effectiveLockRow = (id = "lock-1") => ({
    id,
    completedAt: LOCK_DONE,
    triggerType: "RT_LOCK",
    resultData: {
      rtLock: { v: 1, meetingDate: "2026-10-07", slipsMeetingDate: "2026-10-07", slipsOutcome: "IMPORTED" },
      bniWorkerSubmissionReceipts: { PALMS: ok, SLIPS_AUDIT: ok },
    },
  });

  function submitAt(iso: string) {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(iso));
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(["PALMS", "SLIPS_AUDIT"])("refuses a %s submit from a non-lock job inside the window once the lock is effective: 409, nothing written", async (reportType) => {
    submitAt("2026-10-07T06:00:30Z"); // Wed 11:30 IST
    mockTx.bniFetchJob.findMany.mockResolvedValue([effectiveLockRow()]);

    const response = await POST(buildRequest({ reportType }));
    const json = await response.json();

    expect(response.status).toBe(409);
    expect(json.error).toMatch(/locked for Wed 7 Oct/);
    expect(json.error).toContain(reportType);
    expect(mockTx.bniFetchHistory.create).not.toHaveBeenCalled();
    expect(checkFetchTransitionAndAlert).not.toHaveBeenCalled();
  });

  it("looks for the lock of THIS chapter and THIS meeting", async () => {
    submitAt("2026-10-07T06:00:30Z");
    await POST(buildRequest({ reportType: "PALMS" }));

    expect(mockTx.bniFetchJob.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ chapterId: "chapter-1", resultData: { path: ["rtLock", "meetingDate"], equals: "2026-10-07" } }),
      }),
    );
  });

  it("allows SPONSOR (it is not R&T data) even with an effective lock", async () => {
    submitAt("2026-10-07T06:00:30Z");
    mockTx.bniFetchJob.findMany.mockResolvedValue([effectiveLockRow()]);
    mockWithClaimedSubmission.mockImplementationOnce(async (_input: unknown, apply: (context: unknown) => Promise<unknown>) => ({
      chapterId: "chapter-1",
      replayed: false,
      result: await apply({
        tx: mockTx,
        job: { id: JOB_ID, chapterId: "chapter-1", reportTypes: ["SPONSOR"], reportMonth: "2026-07", triggeredBy: "BNI_WORKER" },
      }),
    }));
    const { parseHtmlSponsorReport } = await import("@/lib/import/html-parser");
    (parseHtmlSponsorReport as ReturnType<typeof vi.fn>).mockReturnValue({ success: false, error: "stub" });

    const response = await POST(buildRequest({ reportType: "SPONSOR" }));

    expect(response.status).not.toBe(409);
    expect(mockTx.bniFetchJob.findMany).not.toHaveBeenCalled();
  });

  it("never blocks the lock job's own submits", async () => {
    submitAt("2026-10-06T16:05:00Z");
    mockTx.bniFetchJob.findMany.mockResolvedValue([effectiveLockRow(JOB_ID)]);

    const response = await POST(buildRequest({ reportType: "PALMS" }));

    expect(response.status).toBe(200);
    expect(mockTx.bniFetchHistory.create).toHaveBeenCalledTimes(1);
  });

  it("does not block when no lock is effective (it failed): the first successful run may become the lock", async () => {
    submitAt("2026-10-07T06:00:30Z");
    mockTx.bniFetchJob.findMany.mockResolvedValue([]);

    const response = await POST(buildRequest({ reportType: "PALMS" }));

    expect(response.status).toBe(200);
  });

  it("does not look at the lock before the cutoff or after the meeting day", async () => {
    for (const iso of ["2026-10-06T15:59:59.999Z", "2026-10-07T18:30:00.000Z"]) {
      submitAt(iso);
      mockTx.bniFetchJob.findMany.mockResolvedValue([effectiveLockRow()]);
      const response = await POST(buildRequest({ reportType: "PALMS" }));
      expect(response.status).toBe(200);
    }
    expect(mockTx.bniFetchJob.findMany).not.toHaveBeenCalled();
  });

  it("a replayed submission is answered from its receipt and never reaches the guard", async () => {
    submitAt("2026-10-07T06:00:30Z");
    mockTx.bniFetchJob.findMany.mockResolvedValue([effectiveLockRow()]);
    mockWithClaimedSubmission.mockResolvedValueOnce({
      chapterId: "chapter-1",
      replayed: true,
      result: { success: true, response: { success: true }, alert: {}, recalculate: null },
    });

    const response = await POST(buildRequest({ reportType: "PALMS" }));

    expect(response.status).toBe(200);
    expect(mockTx.bniFetchJob.findMany).not.toHaveBeenCalled();
  });
});
