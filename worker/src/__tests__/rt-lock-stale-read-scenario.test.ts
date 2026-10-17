import { capturedClaim } from "./helpers/fake-job-db";
// @vitest-environment node
//
// R&T lock - review finding: "Promotion can lock PALMS data fetched BEFORE the cutoff, because the
// retry-skip defeats the lockedAt guard." This is the scenario of the finding run end to end through
// the REAL claim filter, processJob and the completion/promotion path, against the in-memory job
// table, with a fake of the app's submit route that keeps the app's receipt semantics
// (internal-bni-fetch-job-claim.ts: the same payload replays the stored result, a different payload
// for an already-receipted report is a 409).
//
//   (1) [PALMS,SPONSOR,SLIPS_AUDIT,VISITOR] is claimed at 15:30Z (21:00 IST). PALMS imports: a history
//       success row and a PALMS success receipt exist. Slips Audit fails, the job is rescheduled.
//   (2) The RT_LOCK job fails on every attempt.
//   (3) The retry is claimed at 16:40Z, inside the window with no lock: a promotion candidate.
//   (4) The Slips Audit is read strictly for M and stamped. Before the fix PALMS was skipped as "already
//       fetched" (its 21:00 IST data never re-read) and the row was promoted: a lock whose PALMS
//       predates 21:30 IST.
//
// Live Kronos: Asia/Kolkata, WEDNESDAY, offset -1, "21:30". Meeting Wed 2026-10-07:
//   cutoffAt = 2026-10-06T16:00:00.000Z (Tue 21:30 IST)
import { createHash } from "node:crypto";
import { vi, describe, test, expect, beforeEach, afterEach } from "vitest";

vi.mock("../db/prisma", async () => ({
  prisma: (await import("./helpers/fake-job-db")).fakeDb.prisma,
}));
vi.mock("../utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock("../browser/manager", () => ({ BrowserManager: class {} }));
vi.mock("../browser/bni-login", () => ({ loginToBniConnect: vi.fn(), isSessionValid: vi.fn() }));
vi.mock("../browser/report-download", () => ({ downloadReport: vi.fn() }));
vi.mock("../crypto/credentials", () => ({ decryptCredentials: vi.fn() }));

import type { BniReportType } from "@prisma/client";
import type { DownloadResult } from "../browser/report-download";
import type { BrowserManager } from "../browser/manager";
import type { ClaimedJob } from "../queue/poller";
import { config } from "../config";
import { logger } from "../utils/logger";
import { loginToBniConnect, isSessionValid } from "../browser/bni-login";
import { downloadReport } from "../browser/report-download";
import { decryptCredentials } from "../crypto/credentials";
import { handleJobResult, processJob } from "../queue/processor";
import { applyRtLockToClaimedJob, findEffectiveRtLock, isEffectiveRtLockRow } from "../queue/rt-lock";
import { fakeDb, KRONOS_CHAPTER, rtLockJob } from "./helpers/fake-job-db";

const LEGACY_LEASE = config.lockTimeoutMs;
const M = "2026-10-07";
const at = (iso: string) => new Date(iso);
const ALL4: BniReportType[] = ["PALMS", "SPONSOR", "SLIPS_AUDIT", "VISITOR"];
const browserManager = { getPage: vi.fn(async () => ({})) } as unknown as BrowserManager;

const palmsAt2100 = "<palms read at 21:00 IST/>";
const palmsAfterCutoff = "<palms read after 21:30 IST/>";
const hashOf = (reportType: string, html: string) => createHash("sha256").update(`${reportType}:${html}`).digest("hex");

interface HistoryRow {
  id?: string;
  chapterId?: string;
  jobId: string;
  reportType: string;
  success: boolean;
  startedAt: Date | null;
}
let history: HistoryRow[] = [];
let submits: Array<{ reportType: string; html: string; status: number }> = [];

/** The app's submit route, reduced to its receipt semantics. */
function fakeAppSubmit() {
  return vi.fn(async (_url: string, init: { body: string }) => {
    const body = JSON.parse(init.body) as { jobId: string; reportType: string; htmlContent: string };
    const row = fakeDb.state.jobs.find((j) => j.id === body.jobId);
    const hash = hashOf(body.reportType, body.htmlContent);
    const receipts = (row?.resultData?.bniWorkerSubmissionReceipts ?? {}) as Record<string, { payloadHash: string; result: unknown }>;
    const previous = receipts[body.reportType];
    if (previous) {
      if (previous.payloadHash !== hash) {
        submits.push({ reportType: body.reportType, html: body.htmlContent, status: 409 });
        return { ok: false, status: 409, text: async () => "This job report has already been accepted with a different canonical payload." };
      }
      submits.push({ reportType: body.reportType, html: body.htmlContent, status: 200 });
      return { ok: true, status: 200, json: async () => previous.result };
    }
    const result = { success: true, membersProcessed: 3, membersMatched: 3 };
    const receiptResult = { success: true, recalculate: body.reportType, response: result, alert: { chapterId: row.chapterId, reportType: body.reportType } };
    row.resultData = {
      ...(row.resultData ?? {}),
      bniWorkerSubmissionReceipts: { ...receipts, [body.reportType]: { v: 1, payloadHash: hash, result: receiptResult } },
    };
    submits.push({ reportType: body.reportType, html: body.htmlContent, status: 200 });
    return { ok: true, status: 200, json: async () => result };
  });
}

function slipsImported(): DownloadResult {
  return { success: true, reportType: "SLIPS_AUDIT", htmlContent: "<slips/>", slipsOutcome: "IMPORTED", slipsMeetingDate: M };
}

function downloads(byType: Partial<Record<BniReportType, DownloadResult>>) {
  vi.mocked(downloadReport).mockImplementation(
    async (_page, reportType) => byType[reportType as BniReportType] ?? { success: false, reportType: reportType as BniReportType, error: "not mocked" },
  );
}
const allOk = (palmsHtml: string): Partial<Record<BniReportType, DownloadResult>> => ({
  PALMS: { success: true, reportType: "PALMS", htmlContent: palmsHtml },
  SPONSOR: { success: true, reportType: "SPONSOR", htmlContent: "<sponsor/>" },
  SLIPS_AUDIT: slipsImported(),
  VISITOR: { success: true, reportType: "VISITOR", htmlContent: "<visitor/>" },
});

/** The 21:00 IST job after its first attempt: PALMS read and imported (history row + receipt), Slips Audit failed. */
function addJobAfterFirstAttempt() {
  const row: any = {
    id: "manual-1",
    chapterId: KRONOS_CHAPTER.id,
    triggerType: "MANUAL",
    status: "FAILED",
    attempts: 1,
    maxAttempts: 3,
    priority: 100,
    reportTypes: [...ALL4],
    reportMonth: "2026-10",
    scheduledFor: at("2026-10-06T15:30:00Z"),
    createdAt: at("2026-10-06T15:29:00Z"),
    updatedAt: at("2026-10-06T15:31:00Z"),
    startedAt: at("2026-10-06T15:30:00Z"),
    completedAt: null,
    lockedAt: null,
    lockedBy: null,
    lastError: "Slips Audit failed",
    resultData: {
      bniWorkerSubmissionReceipts: {
        PALMS: { v: 1, payloadHash: hashOf("PALMS", palmsAt2100), result: { success: true } },
        SPONSOR: { v: 1, payloadHash: hashOf("SPONSOR", "<sponsor/>"), result: { success: true, recalculate: "SPONSOR",
          response: { success: true, sponsorsProcessed: 1, membersUpdated: 1 },
          alert: { reportType: "SPONSOR", chapterId: KRONOS_CHAPTER.id } } },
      },
    },
    triggeredBy: "user-1",
  };
  fakeDb.state.jobs.push(row);
  history.push(
    { jobId: "manual-1", reportType: "PALMS", success: true, startedAt: at("2026-10-06T15:30:05Z") },
    { jobId: "manual-1", reportType: "SPONSOR", success: true, startedAt: at("2026-10-06T15:30:20Z") },
    { jobId: "manual-1", reportType: "SLIPS_AUDIT", success: false, startedAt: at("2026-10-06T15:30:40Z") },
  );
  return row;
}

/** What claimNextJob does for a retry, then the main loop's claim filter. */
async function claim(row: any, nowIso: string): Promise<ClaimedJob> {
  Object.assign(row, { status: "PROCESSING", attempts: row.attempts + 1, lockedAt: at(nowIso), lockedBy: config.workerId });
  const claimed = capturedClaim({ ...row, chapter: KRONOS_CHAPTER }) as ClaimedJob;
  expect(await applyRtLockToClaimedJob(claimed, at(nowIso))).toBe("RUN");
  return claimed;
}

beforeEach(() => {
  fakeDb.reset();
  config.lockTimeoutMs = 24 * 60 * 60_000;
  history = [];
  submits = [];
  vi.useFakeTimers();
  vi.clearAllMocks();
  config.api.workerApiKey = "test-key";
  Object.assign(fakeDb.prisma, {
    bniCredential: {
      findUnique: vi.fn(async () => ({ id: "cred-1", encryptedUsername: "u", encryptedPassword: "p", iv: "i", bniConnectChapterName: null })),
      update: vi.fn(async () => ({})),
    },
    bniFetchHistory: {
      findMany: vi.fn(async ({ where }: { where: { jobId: string } }) => [...history].reverse().filter((h) => h.jobId === where.jobId)),
      create: vi.fn(async ({ data }: { data: any }) => {
        const row = { ...data, id: `scrape-${history.length}`, startedAt: data.startedAt ?? null };
        history.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: {
        where: Pick<HistoryRow, "id" | "jobId" | "chapterId" | "reportType">;
        data: Partial<HistoryRow>;
      }) => {
        const row = history.find(row => row.id === where.id && row.jobId === where.jobId
          && row.chapterId === where.chapterId && row.reportType === where.reportType);
        if (!row) throw new Error("Unknown scrape history");
        Object.assign(row, data);
        return row;
      }),
    },
  });
  vi.mocked(decryptCredentials).mockReturnValue({ username: "user", password: "pw" } as never);
  vi.mocked(loginToBniConnect).mockResolvedValue({ success: true } as never);
  vi.mocked(isSessionValid).mockResolvedValue(true);
  vi.stubGlobal("fetch", fakeAppSubmit());
  // (2) the RT_LOCK job failed on every attempt
  fakeDb.state.jobs.push(rtLockJob({ id: "lock-failed", status: "FAILED", attempts: 3, completedAt: at("2026-10-06T16:30:00Z") }));
});

afterEach(() => {
  config.lockTimeoutMs = LEGACY_LEASE;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a PALMS read from 21:00 IST can never become the lock (review scenario, end to end)", () => {
  test("the retry claimed at 16:40Z re-reads PALMS after the cutoff; the lock is built from THAT read", async () => {
    const row = addJobAfterFirstAttempt();
    vi.setSystemTime(at("2026-10-06T16:40:10Z"));
    downloads(allOk(palmsAfterCutoff));

    const claimed = await claim(row, "2026-10-06T16:40:05Z");
    expect(claimed.rtLockTarget).toBe(M); // (3) a promotion candidate
    const out = await processJob(claimed, browserManager);

    // PALMS was re-read (not skipped as "already fetched") and re-submitted without a 409
    expect(vi.mocked(downloadReport).mock.calls.filter((c) => c[1] === "PALMS")).toHaveLength(1);
    expect(out.results.get("PALMS")?.htmlContent).toBe(palmsAfterCutoff);
    expect(submits.find((s) => s.reportType === "PALMS")).toEqual({ reportType: "PALMS", html: palmsAfterCutoff, status: 200 });
    expect(out.success).toBe(true);

    vi.setSystemTime(at("2026-10-06T16:50:00Z"));
    await handleJobResult(claimed, out);

    expect(row.status).toBe("COMPLETED");
    expect(isEffectiveRtLockRow(row.resultData, M)).toBe(true);
    expect((await findEffectiveRtLock(fakeDb.prisma, KRONOS_CHAPTER.id, M))?.id).toBe("manual-1");
    // the PALMS receipt that makes it a lock belongs to the post-cutoff read, not to the 21:00 IST one
    expect(row.resultData.bniWorkerSubmissionReceipts.PALMS.payloadHash).toBe(hashOf("PALMS", palmsAfterCutoff));
    expect(row.resultData.bniWorkerSubmissionReceipts.PALMS.payloadHash).not.toBe(hashOf("PALMS", palmsAt2100));
    // an unrelated report (SPONSOR) is not part of the lock and keeps today's skip-on-retry
    expect(vi.mocked(downloadReport).mock.calls.some((c) => c[1] === "SPONSOR")).toBe(false);
  });

  test("if PALMS cannot be re-read after the cutoff the job fails: no lock, and the 21:00 IST receipt is not left behind as proof", async () => {
    const row = addJobAfterFirstAttempt();
    vi.setSystemTime(at("2026-10-06T16:40:10Z"));
    downloads({ ...allOk(palmsAfterCutoff), PALMS: { success: false, reportType: "PALMS", error: "BNI Connect timed out" } });

    const claimed = await claim(row, "2026-10-06T16:40:05Z");
    const out = await processJob(claimed, browserManager);

    expect(out.success).toBe(false);
    expect(out.results.get("PALMS")?.htmlContent).not.toBe("(already fetched)");
    expect(row.resultData.bniWorkerSubmissionReceipts.PALMS).toBeUndefined();
    expect(await findEffectiveRtLock(fakeDb.prisma, KRONOS_CHAPTER.id, M)).toBeNull();
    expect(isEffectiveRtLockRow(row.resultData, M)).toBe(false);
  });

  test("a legitimate retry still works: PALMS imported after the cutoff in attempt 2 is carried over in attempt 3, and promoted", async () => {
    const row = addJobAfterFirstAttempt();

    // attempt 2 (16:40Z): PALMS re-read and imported, Slips Audit fails again
    vi.setSystemTime(at("2026-10-06T16:40:10Z"));
    downloads({ ...allOk(palmsAfterCutoff), SLIPS_AUDIT: { success: false, reportType: "SLIPS_AUDIT", error: "no row" } });
    const second = await claim(row, "2026-10-06T16:40:05Z");
    const secondOut = await processJob(second, browserManager);
    expect(secondOut.success).toBe(false);
    Object.assign(row, { status: "FAILED", lockedAt: null, lockedBy: null });

    // attempt 3 (16:55Z): PALMS began after the cutoff, so it is carried over; Slips Audit succeeds
    vi.setSystemTime(at("2026-10-06T16:55:10Z"));
    vi.mocked(downloadReport).mockClear();
    downloads(allOk(palmsAfterCutoff));
    const third = await claim(row, "2026-10-06T16:55:05Z");
    const thirdOut = await processJob(third, browserManager);

    expect(vi.mocked(downloadReport).mock.calls.some((c) => c[1] === "PALMS")).toBe(false);
    expect(thirdOut.results.get("PALMS")?.htmlContent).toBe("(already fetched)");
    expect(thirdOut.success).toBe(true);

    vi.setSystemTime(at("2026-10-06T17:00:00Z"));
    await handleJobResult(third, thirdOut);

    expect(isEffectiveRtLockRow(row.resultData, M)).toBe(true);
    expect(row.resultData.bniWorkerSubmissionReceipts.PALMS.payloadHash).toBe(hashOf("PALMS", palmsAfterCutoff));
    expect(logger.warn).not.toHaveBeenCalledWith("R&T lock not promoted: a report was carried over from before the cutoff", expect.anything());
  });

  test("backstop: even if a pre-cutoff PALMS placeholder reached promotion with its old receipt, there is no effective lock", async () => {
    const row = addJobAfterFirstAttempt();
    vi.setSystemTime(at("2026-10-06T16:50:00Z"));
    const claimed = await claim(row, "2026-10-06T16:40:05Z");
    row.resultData = {
      ...row.resultData,
      bniWorkerSubmissionReceipts: {
        PALMS: { v: 1, payloadHash: hashOf("PALMS", palmsAt2100), result: { success: true } },
        SLIPS_AUDIT: { v: 1, payloadHash: hashOf("SLIPS_AUDIT", "<slips/>"), result: { success: true } },
      },
    };
    const placeholder: DownloadResult = { success: true, reportType: "PALMS", htmlContent: "(already fetched)" };

    await handleJobResult(claimed, { success: true, results: new Map<BniReportType, DownloadResult>([["PALMS", placeholder], ["SLIPS_AUDIT", slipsImported()]]) });

    expect(row.status).toBe("COMPLETED");
    expect(await findEffectiveRtLock(fakeDb.prisma, KRONOS_CHAPTER.id, M)).toBeNull();
    expect(isEffectiveRtLockRow(row.resultData, M)).toBe(false);
  });
});
