// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseHtmlPalmsReport, parseHtmlSponsorReport } from "@/lib/import/html-parser";

const { mockAlert, mockRecalculate } = vi.hoisted(() => ({
  mockAlert: vi.fn().mockResolvedValue(undefined),
  mockRecalculate: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/bni-fetch-alerts", () => ({ checkFetchTransitionAndAlert: mockAlert }));
vi.mock("@/lib/scoring/calculator", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/scoring/calculator")>()),
  recalculateAllScores: mockRecalculate,
}));

const fixtureUrl = process.env.BNI_WORKER_PROFILE_BOUNDARY_TEST_DATABASE_URL;
const databaseUrl = process.env.DATABASE_URL;
const fixtureEnabled = process.env.BNI_WORKER_PROFILE_BOUNDARY_PG === "1";

function isLoopbackFixture(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "postgresql:"
      && ["127.0.0.1", "localhost", "::1"].includes(parsed.hostname)
      && parsed.port === "55438";
  } catch {
    return false;
  }
}

if (fixtureEnabled && (!isLoopbackFixture(fixtureUrl) || fixtureUrl !== databaseUrl)) {
  throw new Error("BNI report-submit PostgreSQL tests require the dedicated loopback fixture URL.");
}

const pgDescribe = fixtureEnabled ? describe : describe.skip;
const WORKER_ID = "fixture-worker-submit-boundary";
const API_KEY = "fixture-worker-submit-api-key";

type ReportType = "PALMS" | "SPONSOR" | "SLIPS_AUDIT";
type FixtureState = {
  chapterId: string;
  chapterName: string;
  memberId: string;
  jobId: string;
  claim: Readonly<{ id: string; lockedBy: string; lockedAtMs: number; attempts: number }>;
  triggerName: string;
  createdWorker: boolean;
};

let POST: typeof import("../route").POST;
let state: FixtureState | null = null;

function palmsHtml(chapterName: string): string {
  return [
    "<table>",
    "<tr><td>Chapter:</td><td>" + chapterName + "</td></tr>",
    "<tr><th>Member Name</th><th>P</th><th>A</th><th>RGI</th><th>RGO</th><th>RRI</th><th>RRO</th><th>V</th><th>1-2-1</th><th>TYFCB</th><th>CEU</th></tr>",
    "<tr><td>Nikunj Trivedi</td><td>1</td><td>0</td><td>2</td><td>0</td><td>1</td><td>0</td><td>1</td><td>1</td><td>100</td><td>1</td></tr>",
    "</table>",
  ].join("");
}

function sponsorHtml(chapterName: string): string {
  return [
    "<div>SPONSOR REPORT</div>",
    "<table><tr><td>Chapter:</td><td>" + chapterName + "</td></tr></table>",
    '<table id="__bookmark_1">',
    "<tr><th>Sponsor Name</th><th>Count</th></tr>",
    '<tr id="__TOC_1"><td>Nikunj Trivedi</td><td></td><td>1</td></tr>',
    "<tr><td></td><td></td><td></td><td>Sponsored Member</td><td>Ahmedabad</td><td>Fixture Chapter</td><td>01/10/2026</td></tr>",
    "</table>",
  ].join("");
}

function slipsHtml(chapterName: string): string {
  return [
    "<!-- SLIPS AUDIT REPORT -->",
    "<!-- Meeting Date: 2026-10-07 -->",
    "<!-- Status: Draft -->",
    "<table>",
    "<tr><td>Chapter:</td><td>" + chapterName + "</td></tr>",
    "<tr><th>Member Name</th><th>PALMS</th><th>RGI</th><th>RGO</th><th>RRI</th><th>RRO</th><th>V</th><th>1-2-1</th><th>TYFCB</th><th>CEU</th></tr>",
    "<tr><td>Nikunj Trivedi</td><td>P</td><td>1</td><td>0</td><td>0</td><td>0</td><td>1</td><td>1</td><td>10</td><td>1</td></tr>",
    "</table>",
  ].join("");
}

function htmlFor(type: ReportType, chapterName: string): string {
  switch (type) {
    case "PALMS": return palmsHtml(chapterName);
    case "SPONSOR": return sponsorHtml(chapterName);
    case "SLIPS_AUDIT": return slipsHtml(chapterName);
  }
}

function request(type: ReportType, htmlContent: string): NextRequest {
  if (!state) throw new Error("fixture state missing");
  return new NextRequest("http://localhost/api/internal/bni-fetch/submit", {
    method: "POST",
    headers: { "x-api-key": API_KEY, "content-type": "application/json" },
    body: JSON.stringify({
      jobId: state.jobId,
      reportType: type,
      htmlContent,
      reportMonth: "2026-10",
      workerId: WORKER_ID,
      claim: state.claim,
    }),
  });
}

async function installHistoryFailureTrigger(): Promise<void> {
  if (!state) throw new Error("fixture state missing");
  const escapedJobId = state.jobId.replace(/'/g, "''");
  await prisma.$executeRawUnsafe(
    'CREATE FUNCTION "' + state.triggerName + '"() RETURNS trigger AS $$ ' +
    "BEGIN IF NEW." + String.fromCharCode(34) + "jobId" + String.fromCharCode(34) + " = '" + escapedJobId + "' THEN " +
    "RAISE EXCEPTION 'fixture receipt failure after import writes'; END IF; RETURN NEW; END; " +
    "$$ LANGUAGE plpgsql",
  );
  await prisma.$executeRawUnsafe(
    'CREATE TRIGGER "' + state.triggerName + '" BEFORE INSERT ON "BniFetchHistory" ' +
    'FOR EACH ROW EXECUTE FUNCTION "' + state.triggerName + '"()',
  );
}

async function removeHistoryFailureTrigger(): Promise<void> {
  if (!state) return;
  await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS "' + state.triggerName + '" ON "BniFetchHistory"');
  await prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS "' + state.triggerName + '"()');
}

async function writeSponsorBaseline(chapterId: string, memberId: string): Promise<void> {
  await prisma.rawActivityData.create({
    data: {
      memberId,
      chapterId,
      reportMonth: "2026-10",
      reportType: "MONTHLY",
      attendanceRate: 100,
      attendanceCount: 1,
      totalMeetings: 1,
      referralsGiven: 0,
      referralsReceived: 0,
      oneToOnes: 0,
      weeksInPeriod: 4,
      ceus: 0,
      visitorsInvited: 0,
      tyfcbValue: 0,
      sponsorships: 7,
      source: "MANUAL",
      importedBy: "BNI_WORKER",
      rawRowData: { baseline: "must-survive-failure" },
    },
  });
}

pgDescribe("POST submit — claimed report transaction boundary", () => {
  beforeAll(async () => {
    process.env.WORKER_API_KEY = API_KEY;
    ({ POST } = await import("../route"));
  });

  beforeEach(async () => {
    const nonce = randomUUID();
    const existingWorker = await prisma.user.findUnique({ where: { id: "BNI_WORKER" } });
    const chapter = await prisma.chapter.create({
      data: { name: "Fixture " + nonce, slug: "fixture-worker-submit-" + nonce },
    });
    const member = await prisma.member.create({
      data: {
        chapterId: chapter.id,
        firstName: "Nikunj",
        lastName: "Trivedi",
        email: "nikunj-" + nonce + "@example.test",
        company: "Fixture Company",
        category: "Fixture Category",
        joinDate: new Date("2020-01-01T00:00:00.000Z"),
        status: "ACTIVE",
      },
    });
    if (!existingWorker) {
      await prisma.user.create({
        data: {
          id: "BNI_WORKER",
          email: "bni-worker-fixture@example.test",
          passwordHash: "fixture-only",
          role: "SUPER_ADMIN",
          firstName: "BNI",
          lastName: "Worker",
        },
      });
    }
    const lockedAt = new Date();
    const job = await prisma.bniFetchJob.create({
      data: {
        chapterId: chapter.id,
        reportTypes: ["PALMS", "SPONSOR", "SLIPS_AUDIT"],
        reportMonth: "2026-10",
        status: "PROCESSING",
        lockedAt,
        lockedBy: WORKER_ID,
        attempts: 1,
        triggeredBy: "BNI_WORKER",
        triggerType: "MANUAL",
        resultData: { existingNamespace: { preserved: true } },
      },
    });
    state = {
      chapterId: chapter.id,
      chapterName: chapter.name,
      memberId: member.id,
      jobId: job.id,
      claim: Object.freeze({ id: job.id, lockedBy: WORKER_ID, lockedAtMs: lockedAt.getTime(), attempts: 1 }),
      triggerName: "fail_submit_receipt_" + nonce.replace(/-/g, ""),
      createdWorker: !existingWorker,
    };
  });

  afterEach(async () => {
    if (!state) return;
    await removeHistoryFailureTrigger();
    const cleanup = state;
    await prisma.chapter.delete({ where: { id: cleanup.chapterId } });
    if (cleanup.createdWorker) {
      await prisma.user.delete({ where: { id: "BNI_WORKER" } });
    }
    state = null;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it.each(["PALMS", "SPONSOR", "SLIPS_AUDIT"] as const)(
    "rolls back %s parser writes when receipt persistence fails, then retries exactly once",
    async (reportType) => {
      if (!state) throw new Error("fixture state missing");
      const htmlContent = htmlFor(reportType, state.chapterName);
      if (reportType === "SPONSOR") {
        const parsed = parseHtmlSponsorReport(htmlContent);
        expect(parsed.success).toBe(true);
        expect(parsed.data).toBeDefined();
        expect(parsed.data?.aggregatedByMember.length).toBeGreaterThan(0);
      } else {
        const parsed = parseHtmlPalmsReport(htmlContent);
        expect(parsed.success).toBe(true);
        expect(parsed.data).toBeDefined();
        expect(parsed.data?.members.length).toBeGreaterThan(0);
      }

      if (reportType === "SPONSOR") {
        await writeSponsorBaseline(state.chapterId, state.memberId);
      }

      await installHistoryFailureTrigger();
      const failed = await POST(request(reportType, htmlContent));
      expect(failed.status).toBe(500);

      expect(await prisma.bniFetchHistory.count({ where: { jobId: state.jobId } })).toBe(0);
      expect(await prisma.importBatch.count({ where: { chapterId: state.chapterId } })).toBe(0);
      const rowsAfterFailure = await prisma.rawActivityData.findMany({
        where: { chapterId: state.chapterId },
        orderBy: { reportType: "asc" },
      });
      if (reportType === "SPONSOR") {
        expect(rowsAfterFailure).toHaveLength(1);
        expect(rowsAfterFailure[0]).toMatchObject({
          sponsorships: 7,
          rawRowData: { baseline: "must-survive-failure" },
        });
      } else {
        expect(rowsAfterFailure).toHaveLength(0);
      }

      await removeHistoryFailureTrigger();
      const accepted = await POST(request(reportType, htmlContent));
      expect(accepted.status).toBe(200);
      expect(await accepted.json()).toMatchObject({ success: true, replayed: false });
      expect(await prisma.bniFetchHistory.count({ where: { jobId: state.jobId } })).toBe(1);
      expect(await prisma.importBatch.count({ where: { chapterId: state.chapterId } })).toBe(reportType === "SPONSOR" ? 0 : 1);

      const job = await prisma.bniFetchJob.findUniqueOrThrow({ where: { id: state.jobId } });
      expect(job.resultData).toMatchObject({
        existingNamespace: { preserved: true },
        bniWorkerSubmissionReceipts: {
          [reportType]: { v: 1, result: { success: true } },
        },
      });

      const replay = await POST(request(reportType, htmlContent));
      expect(replay.status).toBe(200);
      expect(await replay.json()).toMatchObject({ success: true, replayed: true });
      expect(await prisma.bniFetchHistory.count({ where: { jobId: state.jobId } })).toBe(1);
    },
  );
});
