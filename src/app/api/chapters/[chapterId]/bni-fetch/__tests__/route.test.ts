// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { prisma, authorizeChapterAction } = vi.hoisted(() => ({
  prisma: {
    chapter: { findUnique: vi.fn() },
    bniFetchJob: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn() },
  },
  authorizeChapterAction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction }));
vi.mock("@/lib/bni-fetch-job-cleanup", () => ({
  BNI_FETCH_STALE_MS: 60_000,
  failStaleChapterFetchJobs: vi.fn(),
}));

import { auth } from "@/lib/auth";
import { failStaleChapterFetchJobs } from "@/lib/bni-fetch-job-cleanup";
import { POST } from "../route";

const M = "2026-10-07";
const LOCK_DONE = new Date("2026-10-06T16:05:00Z"); // Tue 21:35 IST
const ok = { v: 1, payloadHash: "h", result: { success: true } };

// Live Kronos: Asia/Kolkata, WEDNESDAY, offset -1, "21:30".
const CHAPTER = {
  id: "chapter-1",
  name: "Kronos",
  timezone: "Asia/Kolkata",
  meetingDay: "WEDNESDAY",
  slipCutoffDayOffset: -1,
  slipCutoffTimeOfDay: "21:30",
  bniCredential: { id: "cred-1" },
};

function effectiveLock(overrides: Record<string, unknown> = {}) {
  return {
    id: "lock-1",
    chapterId: "chapter-1",
    triggerType: "RT_LOCK",
    status: "COMPLETED",
    attempts: 1,
    maxAttempts: 3,
    completedAt: LOCK_DONE,
    resultData: {
      rtLock: { v: 1, meetingDate: M, slipsMeetingDate: M, slipsOutcome: "IMPORTED" },
      bniWorkerSubmissionReceipts: { PALMS: ok, SLIPS_AUDIT: ok },
    },
    ...overrides,
  };
}

/** The job rows the lock helpers' findMany calls see. */
function seedJobs(rows: Array<Record<string, any>>) {
  prisma.bniFetchJob.findMany.mockImplementation(async (args: any = {}) => {
    const where = args.where ?? {};
    return rows.filter((r) => {
      if (where.chapterId !== undefined && r.chapterId !== where.chapterId) return false;
      if (where.triggerType !== undefined && r.triggerType !== where.triggerType) return false;
      if (where.status !== undefined) {
        if (typeof where.status === "string" ? r.status !== where.status : !where.status.in.includes(r.status)) return false;
      }
      if (where.completedAt?.not === null && r.completedAt === null) return false;
      const path = where.resultData?.path;
      if (path && r.resultData?.[path[0]]?.[path[1]] !== where.resultData.equals) return false;
      return true;
    });
  });
}

function post(body: unknown) {
  return POST(
    new NextRequest("http://localhost/api/chapters/chapter-1/bni-fetch", { method: "POST", body: JSON.stringify(body) }),
    { params: Promise.resolve({ chapterId: "chapter-1" }) },
  );
}

describe("POST /api/chapters/:chapterId/bni-fetch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "stale-session-admin" } } as never);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test("checks the typed chapter.manage capability before looking up or queuing work", async () => {
    authorizeChapterAction.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await POST(
      new NextRequest("http://localhost/api/chapters/chapter-1/bni-fetch", {
        method: "POST",
        body: JSON.stringify({ reportTypes: ["PALMS"] }),
      }),
      { params: Promise.resolve({ chapterId: "chapter-1" }) },
    );

    expect(response.status).toBe(403);
    expect(authorizeChapterAction).toHaveBeenCalledWith(expect.anything(), "chapter-1", "chapter.manage");
    expect(prisma.chapter.findUnique).not.toHaveBeenCalled();
    expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
  });

  describe("R&T lock (T3)", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.mocked(failStaleChapterFetchJobs).mockResolvedValue(0);
      authorizeChapterAction.mockResolvedValue({ ok: true, actor: { userId: "user-1" } });
      prisma.chapter.findUnique.mockResolvedValue(CHAPTER);
      prisma.bniFetchJob.findFirst.mockResolvedValue(null);
      prisma.bniFetchJob.create.mockImplementation(async ({ data }: any) => ({ id: "job-new", ...data }));
      seedJobs([]);
    });

    test("before the cutoff nothing changes: the job is queued as requested with the usual message", async () => {
      vi.setSystemTime(new Date("2026-10-06T10:00:00Z"));
      seedJobs([effectiveLock()]); // cannot exist yet; proves the window decides, not the row

      const response = await post({ reportTypes: ["PALMS", "SLIPS_AUDIT", "SPONSOR"] });
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json).toMatchObject({ success: true, jobId: "job-new", message: "Fetch job created successfully", reportTypes: ["PALMS", "SLIPS_AUDIT", "SPONSOR"] });
      expect(json.rtLock).toBeUndefined();
      const data = prisma.bniFetchJob.create.mock.calls[0][0].data;
      expect(data.reportTypes).toEqual(["PALMS", "SLIPS_AUDIT", "SPONSOR"]);
      expect(data.resultData).toBeUndefined();
    });

    test("locked, mixed request: only [SPONSOR, VISITOR] is queued, the drop is recorded on the job, and the owner is told", async () => {
      vi.setSystemTime(new Date("2026-10-07T06:00:30Z"));
      seedJobs([effectiveLock()]);

      const response = await post({ reportTypes: ["PALMS", "SPONSOR", "SLIPS_AUDIT", "VISITOR"] });
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json).toMatchObject({
        success: true,
        jobId: "job-new",
        reportTypes: ["SPONSOR", "VISITOR"],
        droppedReportTypes: ["PALMS", "SLIPS_AUDIT"],
        rtLock: { state: "LOCKED", meetingDate: M },
      });
      expect(json.message).toMatch(/^R&T locked at Tue 6 Oct, 21:35 IST\. /);
      expect(json.message).toContain("Sponsor and Visitor were queued");
      const data = prisma.bniFetchJob.create.mock.calls[0][0].data;
      expect(data.reportTypes).toEqual(["SPONSOR", "VISITOR"]);
      expect(data.triggerType).toBe("MANUAL");
      expect(data.resultData.rtLockSkipped).toMatchObject({ v: 1, stage: "CREATE", meetingDate: M, lockJobId: "lock-1", dropped: ["PALMS", "SLIPS_AUDIT"] });
    });

    test("locked, only frozen types requested: 409 RT_LOCKED, nothing is created", async () => {
      vi.setSystemTime(new Date("2026-10-07T06:00:30Z"));
      seedJobs([effectiveLock()]);

      const response = await post({ reportTypes: ["SLIPS_AUDIT"] });
      const json = await response.json();

      expect(response.status).toBe(409);
      expect(json.code).toBe("RT_LOCKED");
      expect(json.error).toBe("R&T locked at Tue 6 Oct, 21:35 IST. Slips Audit cannot be re-fetched for the Wed 7 Oct meeting until the meeting day ends.");
      expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
    });

    test("locked, the last millisecond of the meeting day: still refused; one millisecond later it is allowed again", async () => {
      seedJobs([effectiveLock()]);

      vi.setSystemTime(new Date("2026-10-07T18:29:59.999Z"));
      expect((await post({ reportTypes: ["PALMS"] })).status).toBe(409);

      vi.setSystemTime(new Date("2026-10-07T18:30:00.000Z"));
      const after = await post({ reportTypes: ["PALMS"] });
      expect(after.status).toBe(200);
      expect(prisma.bniFetchJob.create.mock.calls.at(-1)![0].data.reportTypes).toEqual(["PALMS"]);
    });

    test("the lock failed: a manual fetch of PALMS and Slips Audit is queued untouched, so it can become the lock", async () => {
      vi.setSystemTime(new Date("2026-10-06T17:00:00Z"));
      seedJobs([effectiveLock({ id: "lock-failed", status: "FAILED", attempts: 3, completedAt: new Date("2026-10-06T16:30:00Z"), resultData: { rtLock: { v: 1, meetingDate: M } } })]);

      const response = await post({ reportTypes: ["PALMS", "SLIPS_AUDIT", "SPONSOR"] });
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.message).toBe("Fetch job created successfully");
      expect(prisma.bniFetchJob.create.mock.calls[0][0].data.reportTypes).toEqual(["PALMS", "SLIPS_AUDIT", "SPONSOR"]);
    });

    test("quiet period (21:15 IST): queued unchanged, with a 'queued behind the lock' message", async () => {
      vi.setSystemTime(new Date("2026-10-06T15:45:00Z"));

      const response = await post({ reportTypes: ["PALMS", "SPONSOR"] });
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.message).toBe("Queued behind the R&T lock for Wed 7 Oct (21:30 IST). If the lock succeeds, Slips Audit and PALMS will be skipped.");
      expect(json.rtLock).toMatchObject({ state: "PENDING", meetingDate: M });
      expect(prisma.bniFetchJob.create.mock.calls[0][0].data.reportTypes).toEqual(["PALMS", "SPONSOR"]);
    });

    test("the lock job is running right now: 409 that says so (and names the meeting), not a generic 'in progress'", async () => {
      vi.setSystemTime(new Date("2026-10-06T16:03:00Z"));
      const running = { id: "lock-run", chapterId: "chapter-1", triggerType: "RT_LOCK", status: "PROCESSING", attempts: 1, maxAttempts: 3, completedAt: null, resultData: { rtLock: { v: 1, meetingDate: M } } };
      seedJobs([running]);
      prisma.bniFetchJob.findFirst.mockResolvedValue(running);

      const response = await post({ reportTypes: ["SPONSOR"] });
      const json = await response.json();

      expect(response.status).toBe(409);
      expect(json.error).toBe("The R&T lock fetch for Wed 7 Oct is running now. Try again after it finishes.");
      expect(json.jobId).toBe("lock-run");
      expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
    });

    test("any other active job keeps the generic message", async () => {
      vi.setSystemTime(new Date("2026-10-06T10:00:00Z"));
      prisma.bniFetchJob.findFirst.mockResolvedValue({ id: "job-busy", triggerType: "SCHEDULED", resultData: null });

      const response = await post({ reportTypes: ["SPONSOR"] });

      expect(response.status).toBe(409);
      expect((await response.json()).error).toBe("A fetch job is already in progress for this chapter");
    });

    test("locked and a job already in progress: the reduced fetch waits like any fetch (409), nothing is created", async () => {
      vi.setSystemTime(new Date("2026-10-07T06:00:30Z"));
      seedJobs([effectiveLock()]);
      prisma.bniFetchJob.findFirst.mockResolvedValue({ id: "job-busy", triggerType: "SCHEDULED", resultData: null });

      const response = await post({ reportTypes: ["PALMS", "SPONSOR"] });

      expect(response.status).toBe(409);
      expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
    });

    test("an invalid request is still a 400 before any lock lookup", async () => {
      vi.setSystemTime(new Date("2026-10-07T06:00:30Z"));
      const response = await post({ reportTypes: [] });
      expect(response.status).toBe(400);
      expect(prisma.bniFetchJob.findMany).not.toHaveBeenCalled();
    });
  });
});
