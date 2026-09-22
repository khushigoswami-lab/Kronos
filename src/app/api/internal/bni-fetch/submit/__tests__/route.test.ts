import { describe, it, expect, vi, beforeEach, beforeAll } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    bniFetchJob: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    bniFetchHistory: {
      findFirst: vi.fn(),
      create: vi.fn(),
    },
  },
}));

vi.mock("@/lib/import/html-parser", () => ({
  parseHtmlPalmsReport: vi.fn(() => ({
    success: false,
    error: "Failed to parse HTML content",
  })),
  parseHtmlSponsorReport: vi.fn(),
}));

vi.mock("@/lib/bni-fetch-alerts", () => ({
  checkFetchTransitionAndAlert: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { checkFetchTransitionAndAlert } from "@/lib/bni-fetch-alerts";

// The route module reads WORKER_API_KEY into a module-level const at import
// time, and static imports are hoisted above plain statements — so the env
// var must be set before a dynamic import, not a static one.
let POST: typeof import("../route").POST;
beforeAll(async () => {
  process.env.WORKER_API_KEY = "test-worker-key";
  ({ POST } = await import("../route"));
});

function buildRequest(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/internal/bni-fetch/submit", {
    method: "POST",
    headers: { "x-api-key": "test-worker-key", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  (prisma.bniFetchJob.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
    id: "job-1",
    chapterId: "chapter-1",
    status: "PROCESSING",
    reportTypes: ["PALMS"],
    reportMonth: "2026-07",
    triggeredBy: "BNI_WORKER",
    chapter: { id: "chapter-1", name: "Kronos" },
  });
  (prisma.bniFetchHistory.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(null);
  (prisma.bniFetchHistory.create as ReturnType<typeof vi.fn>).mockResolvedValue({});
  (prisma.bniFetchJob.update as ReturnType<typeof vi.fn>).mockResolvedValue({});
});

describe("POST /api/internal/bni-fetch/submit — alert isolation", () => {
  it("still returns a normal response when checkFetchTransitionAndAlert throws", async () => {
    (checkFetchTransitionAndAlert as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error("SMTP misconfigured"),
    );
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await POST(
      buildRequest({
        jobId: "11111111-1111-4111-8111-111111111111",
        reportType: "PALMS",
        htmlContent: "x".repeat(150),
      }),
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(false);
    expect(checkFetchTransitionAndAlert).toHaveBeenCalledTimes(1);
    expect(errSpy).toHaveBeenCalledWith(
      "Fetch transition alert failed:",
      expect.any(Error),
    );
  });

  it("calls checkFetchTransitionAndAlert with the previous history's success value", async () => {
    (prisma.bniFetchHistory.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
    });
    (checkFetchTransitionAndAlert as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

    await POST(
      buildRequest({
        jobId: "11111111-1111-4111-8111-111111111111",
        reportType: "PALMS",
        htmlContent: "x".repeat(150),
      }),
    );

    expect(checkFetchTransitionAndAlert).toHaveBeenCalledWith(
      expect.objectContaining({
        chapterId: "chapter-1",
        chapterName: "Kronos",
        reportType: "PALMS",
        previousSuccess: true,
        currentSuccess: false,
      }),
    );
  });
});
