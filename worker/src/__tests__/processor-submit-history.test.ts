// @vitest-environment node
import { vi, describe, test, expect, beforeEach, afterEach } from "vitest";

// Mock database (prisma)
vi.mock("../db/prisma", () => ({
  prisma: {
    bniCredential: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    bniFetchHistory: {
      findMany: vi.fn(),
      create: vi.fn(),
    },
    bniFetchJob: {
      findUnique: vi.fn(),
    },
    bniFetchSchedule: {
      upsert: vi.fn(),
    },
  },
}));

// Mock logger
vi.mock("../utils/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock config with synthetic values
vi.mock("../config", () => ({
  config: {
    api: {
      baseUrl: "https://worker-api.synthetic.local",
      workerApiKey: "synthetic-worker-api-key-123",
    },
    workerId: "synthetic-worker-1",
    retry: {
      baseDelayMs: 1000,
      backoffMultiplier: 2,
      maxDelayMs: 10000,
    },
  },
}));

// Mock browser login and session validation
vi.mock("../browser/bni-login", () => ({
  loginToBniConnect: vi.fn(),
  isSessionValid: vi.fn(),
}));

// Mock report download
vi.mock("../browser/report-download", () => ({
  downloadReport: vi.fn(),
}));

// Mock crypto credentials
vi.mock("../crypto/credentials", () => ({
  decryptCredentials: vi.fn(),
}));

// Mock chapter name resolution
vi.mock("../bni-connect-chapter-name", () => ({
  resolveBniConnectChapterName: vi.fn(),
}));

// Mock queue poller
vi.mock("../queue/poller", () => ({
  completeJob: vi.fn(),
  rescheduleJob: vi.fn(),
}));

import { prisma } from "../db/prisma";
import { processJob } from "../queue/processor";
import { loginToBniConnect, isSessionValid } from "../browser/bni-login";
import { downloadReport } from "../browser/report-download";
import { decryptCredentials } from "../crypto/credentials";
import { resolveBniConnectChapterName } from "../bni-connect-chapter-name";
import type { ClaimedJob } from "../queue/poller";
import type { BrowserManager } from "../browser/manager";
import type { BniReportType } from "@prisma/client";
import type { Page } from "playwright";

const mockFetch = vi.fn();

function makeJob(overrides: Partial<ClaimedJob> = {}): ClaimedJob {
  return {
    id: "job-synthetic-1",
    chapterId: "chapter-synthetic-1",
    reportTypes: ["PALMS"] as BniReportType[],
    reportMonth: "2026-03",
    priority: 100,
    status: "PROCESSING",
    attempts: 1,
    maxAttempts: 3,
    lastError: null,
    scheduledFor: new Date("2026-03-01T00:00:00Z"),
    startedAt: new Date("2026-03-01T00:00:00Z"),
    completedAt: null,
    lockedAt: new Date("2026-03-01T00:00:00Z"),
    lockedBy: "synthetic-worker-1",
    resultData: null,
    createdAt: new Date("2026-03-01T00:00:00Z"),
    updatedAt: new Date("2026-03-01T00:00:00Z"),
    triggeredBy: "cron",
    triggerType: "SCHEDULED",
    chapter: {
      id: "chapter-synthetic-1",
      name: "Synthetic Chapter",
      timezone: "Asia/Kolkata",
      meetingDay: "WEDNESDAY",
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "21:30",
    },
    ...overrides,
  } as ClaimedJob;
}

describe("processJob — report download and submission history handling", () => {
  const mockPage = {
    goto: vi.fn(),
    close: vi.fn(),
  } as unknown as Page;

  const mockBrowserManager = {
    getPage: vi.fn().mockResolvedValue(mockPage),
  } as unknown as BrowserManager;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", mockFetch);

    // Default credential mock
    vi.mocked(prisma.bniCredential.findUnique).mockResolvedValue({
      id: "cred-synthetic-1",
      chapterId: "chapter-synthetic-1",
      encryptedUsername: "synthetic-enc-user",
      encryptedPassword: "synthetic-enc-pass",
      iv: "synthetic-iv",
      bniConnectChapterName: "Synthetic BNI Chapter",
      isValidated: true,
      validationError: null,
    } as never);
    vi.mocked(prisma.bniCredential.update).mockResolvedValue({} as never);

    // Default credentials decrypt
    vi.mocked(decryptCredentials).mockReturnValue({
      username: "synthetic-user",
      password: "synthetic-pass",
    });

    // Default session and login mocks
    vi.mocked(isSessionValid).mockResolvedValue(true);
    vi.mocked(loginToBniConnect).mockResolvedValue({ success: true });

    // Default chapter resolution
    vi.mocked(resolveBniConnectChapterName).mockReturnValue("Synthetic BNI Chapter");

    // Default history and jobs mocks
    vi.mocked(prisma.bniFetchHistory.findMany).mockResolvedValue([]);
    vi.mocked(prisma.bniFetchHistory.create).mockResolvedValue({} as never);
    vi.mocked(prisma.bniFetchJob.findUnique).mockResolvedValue({ resultData: null } as never);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("HTTP submission failure handling", () => {
    test("a 200 response that refuses the import is not recorded as completed", async () => {
      const job = makeJob({ reportTypes: ["PALMS"] });
      vi.mocked(downloadReport).mockResolvedValue({ success: true, reportType: "PALMS", htmlContent: "<table><tr><td>Synthetic refused import</td></tr></table>" });
      mockFetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ success: false, errors: ["Synthetic refused import"] }) } as Response);
      const result = await processJob(job, mockBrowserManager);
      expect(result.success).toBe(false);
      expect(result.results.get("PALMS")?.success).toBe(false);
      expect(result.results.get("PALMS")?.error).toContain("Synthetic refused import");
      const calls = vi.mocked(prisma.bniFetchHistory.create).mock.calls;
      expect(calls[calls.length - 1][0].data.success).toBe(false);
    });

    test("successful report download followed by HTTP 500 submission failure produces a later false history row and false per-report result", async () => {
      const job = makeJob({ reportTypes: ["PALMS"] });

      vi.mocked(downloadReport).mockResolvedValue({
        success: true,
        reportType: "PALMS",
        htmlContent: "<table><tr><td>Synthetic PALMS Data</td></tr></table>",
        fileBuffer: Buffer.from("synthetic-palms"),
      });

      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: () => Promise.resolve("Internal Server Error: database connection timeout"),
      } as Response);

      const result = await processJob(job, mockBrowserManager);

      // Overall job must fail
      expect(result.success).toBe(false);

      // Per-report result in results map must be marked false so caller/caller loop recognizes failure
      const palmsResult = result.results.get("PALMS");
      expect(palmsResult).toBeDefined();
      expect(palmsResult?.success).toBe(false);
      expect(palmsResult?.error).toMatch(/HTTP 500|Internal Server Error/i);

      // prisma.bniFetchHistory.create calls:
      // An initial history row may have recorded download success, but a later history row must record false
      // so subsequent retry queries (which sort by createdAt desc) observe the failure.
      const historyCreateCalls = vi.mocked(prisma.bniFetchHistory.create).mock.calls;
      const palmsHistoryCalls = historyCreateCalls.filter(
        (call) => call[0]?.data?.reportType === "PALMS"
      );
      expect(palmsHistoryCalls.length).toBeGreaterThanOrEqual(2);

      const latestPalmsHistory = palmsHistoryCalls[palmsHistoryCalls.length - 1][0].data;
      expect(latestPalmsHistory.success).toBe(false);
      expect(latestPalmsHistory.errorMessage).toMatch(/HTTP 500|Internal Server Error/i);
    });

    test("successful report download followed by HTTP network error during submission produces a later false history row and false per-report result", async () => {
      const job = makeJob({ reportTypes: ["PALMS"] });

      vi.mocked(downloadReport).mockResolvedValue({
        success: true,
        reportType: "PALMS",
        htmlContent: "<table><tr><td>Synthetic PALMS Data</td></tr></table>",
        fileBuffer: Buffer.from("synthetic-palms"),
      });

      mockFetch.mockRejectedValueOnce(new Error("fetch failed: ECONNREFUSED"));

      const result = await processJob(job, mockBrowserManager);

      expect(result.success).toBe(false);

      const palmsResult = result.results.get("PALMS");
      expect(palmsResult).toBeDefined();
      expect(palmsResult?.success).toBe(false);
      expect(palmsResult?.error).toMatch(/ECONNREFUSED/i);

      const historyCreateCalls = vi.mocked(prisma.bniFetchHistory.create).mock.calls;
      const palmsHistoryCalls = historyCreateCalls.filter(
        (call) => call[0]?.data?.reportType === "PALMS"
      );
      expect(palmsHistoryCalls.length).toBeGreaterThanOrEqual(2);

      const latestPalmsHistory = palmsHistoryCalls[palmsHistoryCalls.length - 1][0].data;
      expect(latestPalmsHistory.success).toBe(false);
      expect(latestPalmsHistory.errorMessage).toMatch(/ECONNREFUSED/i);
    });
  });

  describe("successful submission handling", () => {
    test("successful download and successful HTTP submission does not fabricate failure and produces only successful history", async () => {
      const job = makeJob({ reportTypes: ["PALMS"] });

      vi.mocked(downloadReport).mockResolvedValue({
        success: true,
        reportType: "PALMS",
        htmlContent: "<table><tr><td>Synthetic PALMS Data</td></tr></table>",
        fileBuffer: Buffer.from("synthetic-palms"),
      });

      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          success: true,
          membersProcessed: 25,
          membersMatched: 25,
        }),
      } as Response);

      const result = await processJob(job, mockBrowserManager);

      expect(result.success).toBe(true);

      const palmsResult = result.results.get("PALMS");
      expect(palmsResult).toBeDefined();
      expect(palmsResult?.success).toBe(true);
      expect(palmsResult?.error).toBeUndefined();

      // Ensure fetch was called with synthetic endpoint and auth header
      expect(mockFetch).toHaveBeenCalledWith(
        "https://worker-api.synthetic.local/api/internal/bni-fetch/submit",
        expect.objectContaining({
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": "synthetic-worker-api-key-123",
          },
          body: JSON.stringify({
            jobId: "job-synthetic-1",
            reportType: "PALMS",
            htmlContent: "<table><tr><td>Synthetic PALMS Data</td></tr></table>",
            reportMonth: "2026-03",
            workerId: "synthetic-worker-1",
          }),
        })
      );

      // Verify no failure history row is fabricated
      const historyCreateCalls = vi.mocked(prisma.bniFetchHistory.create).mock.calls;
      const palmsHistoryCalls = historyCreateCalls.filter(
        (call) => call[0]?.data?.reportType === "PALMS"
      );
      expect(palmsHistoryCalls.length).toBeGreaterThanOrEqual(1);
      for (const call of palmsHistoryCalls) {
        expect(call[0].data.success).toBe(true);
      }
    });
  });

  describe("retry and history-based skipping logic", () => {
    test("latest prior false history causes real download and submission rather than skipping", async () => {
      const job = makeJob({ reportTypes: ["PALMS"], attempts: 2 });

      // Simulate prior attempt: findMany returns descending rows by createdAt where latest is false
      vi.mocked(prisma.bniFetchHistory.findMany).mockResolvedValue([
        { reportType: "PALMS", success: false }, // latest history from prior submit failure
        { reportType: "PALMS", success: true },  // earlier history from prior download
      ] as never);

      vi.mocked(downloadReport).mockResolvedValue({
        success: true,
        reportType: "PALMS",
        htmlContent: "<table><tr><td>Retried PALMS Data</td></tr></table>",
        fileBuffer: Buffer.from("retried-palms"),
      });

      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          success: true,
          membersProcessed: 25,
          membersMatched: 25,
        }),
      } as Response);

      const result = await processJob(job, mockBrowserManager);

      // PALMS was NOT skipped — download was called
      expect(downloadReport).toHaveBeenCalledWith(
        mockPage,
        "PALMS",
        "2026-03",
        null,
        "WEDNESDAY",
        "Synthetic BNI Chapter"
      );

      // Submission was called with newly retried content
      expect(mockFetch).toHaveBeenCalledWith(
        "https://worker-api.synthetic.local/api/internal/bni-fetch/submit",
        expect.objectContaining({
          method: "POST",
          body: expect.stringContaining("Retried PALMS Data"),
        })
      );

      expect(result.success).toBe(true);
      expect(result.results.get("PALMS")?.success).toBe(true);
      expect(result.results.get("PALMS")?.htmlContent).toBe(
        "<table><tr><td>Retried PALMS Data</td></tr></table>"
      );
    });

    test("latest prior true history causes skipping without downloading or submitting", async () => {
      const job = makeJob({ reportTypes: ["PALMS"], attempts: 2 });

      // Prior attempt completely succeeded
      vi.mocked(prisma.bniFetchHistory.findMany).mockResolvedValue([
        { reportType: "PALMS", success: true },
      ] as never);

      const result = await processJob(job, mockBrowserManager);

      expect(downloadReport).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();

      expect(result.success).toBe(true);
      expect(result.results.get("PALMS")?.success).toBe(true);
      expect(result.results.get("PALMS")?.htmlContent).toBe("(already fetched)");
    });

    test("multi-report retry re-downloads and re-submits only the report whose latest prior history failed while skipping already-succeeded reports", async () => {
      const job = makeJob({
        reportTypes: ["PALMS", "SPONSOR"] as BniReportType[],
        attempts: 2,
      });

      // PALMS latest is true; SPONSOR latest is false (after earlier download success)
      vi.mocked(prisma.bniFetchHistory.findMany).mockResolvedValue([
        { reportType: "PALMS", success: true },
        { reportType: "SPONSOR", success: false },
        { reportType: "SPONSOR", success: true },
      ] as never);

      vi.mocked(downloadReport).mockResolvedValue({
        success: true,
        reportType: "SPONSOR",
        htmlContent: "<table><tr><td>Synthetic SPONSOR Data</td></tr></table>",
        fileBuffer: Buffer.from("synthetic-sponsor"),
      });

      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ success: true, membersProcessed: 5, membersMatched: 5 }),
      } as Response);

      const result = await processJob(job, mockBrowserManager);

      // PALMS was skipped
      expect(result.results.get("PALMS")?.htmlContent).toBe("(already fetched)");
      expect(result.results.get("PALMS")?.success).toBe(true);

      // SPONSOR was downloaded and submitted
      expect(downloadReport).toHaveBeenCalledTimes(1);
      expect(downloadReport).toHaveBeenCalledWith(
        mockPage,
        "SPONSOR",
        "2026-03",
        null,
        "WEDNESDAY",
        "Synthetic BNI Chapter"
      );

      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch).toHaveBeenCalledWith(
        "https://worker-api.synthetic.local/api/internal/bni-fetch/submit",
        expect.objectContaining({
          body: expect.stringContaining("Synthetic SPONSOR Data"),
        })
      );

      expect(result.results.get("SPONSOR")?.success).toBe(true);
      expect(result.success).toBe(true);
    });
  });

describe("profile submission retry history", () => {
  const profileDownload = (reportType: BniReportType) => ({
    success: true,
    reportType,
    htmlContent: `<table><tr><td>Synthetic ${reportType} data</td></tr></table>`,
    fileBuffer: Buffer.from(`synthetic-${reportType}`),
  });

  test("records a later failure for every profile report whose HTML reached the profile submit", async () => {
    const job = makeJob({
      reportTypes: ["CHAPTER_ROSTER", "MEMBER_TRAINING"] as BniReportType[],
    });
    vi.mocked(downloadReport).mockImplementation(async (_page, reportType) => profileDownload(reportType));
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: () => Promise.resolve("Synthetic profile service failure"),
    } as Response);

    const result = await processJob(job, mockBrowserManager);

    expect(result.success).toBe(false);
    for (const reportType of ["CHAPTER_ROSTER", "MEMBER_TRAINING"] as BniReportType[]) {
      expect(result.results.get(reportType)?.success).toBe(false);
      const rows = vi.mocked(prisma.bniFetchHistory.create).mock.calls.filter(
        ([args]) => args.data.reportType === reportType
      );
      expect(rows).toHaveLength(2);
      expect(rows.at(-1)?.[0].data).toMatchObject({
        success: false,
        errorMessage: expect.stringMatching(/HTTP 500|Synthetic profile service failure/),
      });
    }
  });

  test("does not overwrite a direct download failure for profile HTML that was never sent", async () => {
    const job = makeJob({
      reportTypes: ["CHAPTER_ROSTER", "MEMBER_TRAINING"] as BniReportType[],
    });
    vi.mocked(downloadReport).mockImplementation(async (_page, reportType) =>
      reportType === "CHAPTER_ROSTER"
        ? { success: false, reportType, error: "Synthetic roster download failure" }
        : profileDownload(reportType)
    );
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: () => Promise.resolve("Synthetic profile service failure"),
    } as Response);

    const result = await processJob(job, mockBrowserManager);

    expect(result.results.get("CHAPTER_ROSTER")).toMatchObject({
      success: false,
      error: "Synthetic roster download failure",
    });
    const rosterRows = vi.mocked(prisma.bniFetchHistory.create).mock.calls.filter(
      ([args]) => args.data.reportType === "CHAPTER_ROSTER"
    );
    expect(rosterRows).toHaveLength(1);
    expect(result.results.get("MEMBER_TRAINING")?.success).toBe(false);
  });

  test("retries only failed profile reports and never sends a completed placeholder", async () => {
    const job = makeJob({
      reportTypes: ["CHAPTER_ROSTER", "MEMBER_TRAINING"] as BniReportType[],
      attempts: 2,
    });
    vi.mocked(prisma.bniFetchHistory.findMany).mockResolvedValue([
      { reportType: "CHAPTER_ROSTER", success: false },
      { reportType: "MEMBER_TRAINING", success: true },
    ] as never);
    vi.mocked(downloadReport).mockImplementation(async (_page, reportType) => profileDownload(reportType));
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ success: true }),
    } as Response);

    const result = await processJob(job, mockBrowserManager);

    expect(downloadReport).toHaveBeenCalledTimes(1);
    expect(downloadReport).toHaveBeenCalledWith(
      mockPage,
      "CHAPTER_ROSTER",
      "2026-03",
      null,
      "WEDNESDAY",
      "Synthetic BNI Chapter"
    );
    const submitted = JSON.parse(vi.mocked(mockFetch).mock.calls[0][1].body as string);
    expect(submitted.rosterHtml).toContain("CHAPTER_ROSTER");
    expect(submitted.trainingHtml).toBeUndefined();
    expect(result.success).toBe(true);
  });

  test("does not submit profile placeholders when every profile report already completed", async () => {
    const job = makeJob({
      reportTypes: ["CHAPTER_ROSTER", "MEMBER_TRAINING"] as BniReportType[],
      attempts: 2,
    });
    vi.mocked(prisma.bniFetchHistory.findMany).mockResolvedValue([
      { reportType: "CHAPTER_ROSTER", success: true },
      { reportType: "MEMBER_TRAINING", success: true },
    ] as never);

    const result = await processJob(job, mockBrowserManager);

    expect(downloadReport).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
    expect(result.success).toBe(true);
  });
});
});
