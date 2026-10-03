import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockWithClaimedSubmission, mockTx } = vi.hoisted(() => ({
  mockWithClaimedSubmission: vi.fn(),
  mockTx: {
    chapter: { findUnique: vi.fn() },
    bniFetchHistory: { findFirst: vi.fn(), create: vi.fn() },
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

beforeEach(() => {
  vi.clearAllMocks();
  mockTx.chapter.findUnique.mockResolvedValue({ name: "Kronos" });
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
});
