// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { load } from "cheerio";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
vi.mock("@/lib/bni-fetch-alerts", () => ({ checkFetchTransitionAndAlert: vi.fn() }));
vi.mock("@/lib/scoring/calculator", async (original) => ({
  ...await original<typeof import("@/lib/scoring/calculator")>(), recalculateAllScores: vi.fn().mockResolvedValue(undefined),
}));

const url = process.env.S2_1_SPONSOR_TEST_DB_URL;
if (!url) throw new Error("Set S2_1_SPONSOR_TEST_DB_URL to the task's throwaway localhost database");
const target = new URL(url);
if (target.hostname !== "127.0.0.1" || target.port !== "55421" || target.pathname !== "/s2_1_sponsor" || process.env.DATABASE_URL !== url) {
  throw new Error("Refusing a non-S2.1 local database target");
}
let POST: typeof import("../route").POST;
beforeAll(async () => {
  process.env.WORKER_API_KEY = "synthetic-s2-1-db-key";
  ({ POST } = await import("../route"));
});
afterAll(async () => { await prisma.$disconnect(); });

const reference = readFileSync(resolve("src/lib/import/__tests__/fixtures/s2-1/browser-reference.html"), "utf8");
const $ = load(reference);
// A separate DOM oracle reads the displayed totals; no parser-derived expected values.
const displayed = [...new Map($("tr[id^='__TOC_']").toArray().map((row) => {
  const cells = $(row).children("td");
  const name = cells.eq(0).text().replace(/\u00a0/g, " ").trim();
  return [name, { name, total: Number(cells.eq(1).text().trim()) }] as const;
})).values()];

async function fixture() {
  const nonce = randomUUID();
  const actor = await prisma.user.create({ data: { email: nonce + "@example.test", passwordHash: "synthetic-only", firstName: "Fixture", lastName: "Actor", role: "SUPER_ADMIN" } });
  const chapter = await prisma.chapter.create({ data: { name: "S2.1 Fixture " + nonce, slug: "s2-1-" + nonce } });
  const lockedAt = new Date();
  const job = await prisma.bniFetchJob.create({ data: { chapterId: chapter.id, reportTypes: ["SPONSOR"], reportMonth: "2026-10", status: "PROCESSING", lockedAt, lockedBy: "s2-1-db-worker", attempts: 1, triggeredBy: actor.id, triggerType: "MANUAL" } });
  const claim = Object.freeze({ id: job.id, lockedBy: "s2-1-db-worker", lockedAtMs: lockedAt.getTime(), attempts: 1 });
  return { actor, chapter, job, claim };
}
async function submit(jobId: string, htmlContent: string, claim: Readonly<{ id: string; lockedBy: string; lockedAtMs: number; attempts: number }>) {
  return POST(new NextRequest("http://localhost/api/internal/bni-fetch/submit", {
    method: "POST", headers: { "x-api-key": "synthetic-s2-1-db-key", "content-type": "application/json" },
    body: JSON.stringify({ jobId, reportType: "SPONSOR", workerId: "s2-1-db-worker", claim, reportMonth: "2026-10", htmlContent }),
  }));
}
async function member(chapterId: string, name: string, email: string) {
  const split = name.indexOf(" ");
  return prisma.member.create({ data: { chapterId, firstName: name.slice(0, split), lastName: name.slice(split + 1), email, company: "Fixture", category: "Fixture", joinDate: new Date("2020-01-01"), status: "ACTIVE" } });
}

describe("S2.1 local PostgreSQL sponsor receipt and read-back", () => {
  it("reads back 10 exact active names against displayed reference totals and persists unmatched names in job results", async () => {
    const { actor, chapter, job, claim } = await fixture();
    const sample = displayed.slice(0, 10);
    const members = [];
    for (const [index, sponsor] of sample.entries()) {
      members.push(await member(chapter.id, sponsor.name, `${job.id}-${index}@example.test`));
    }
    const response = await submit(job.id, `<!-- BNI_CONNECT_ACTIVE_CHAPTER=${chapter.name} -->\n` + reference, claim);
    const body = await response.json();
    expect(body).toMatchObject({ success: true, sponsorsProcessed: 148, membersUpdated: 10 });
    expect(body.unmatchedSponsors).toHaveLength(138);
    for (const [index, row] of members.entries()) {
      const stored = await prisma.rawActivityData.findFirstOrThrow({ where: { memberId: row.id, reportMonth: "2026-10", reportType: "MONTHLY" } });
      expect(stored.rawRowData).toMatchObject({ lifetimeSponsorships: sample[index].total });
    }
    const history = await prisma.bniFetchHistory.findFirstOrThrow({ where: { jobId: job.id } });
    expect(history).toMatchObject({ success: true, recordsFound: 148, recordsImported: 10 });
    const persisted = await prisma.bniFetchJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(persisted.resultData).toMatchObject({ bniWorkerSubmissionReceipts: { SPONSOR: { result: { response: { unmatchedSponsors: body.unmatchedSponsors } } } } });
    expect(actor.id).toBeTruthy();
  });

  it("never clears existing raw values when the submitted sponsor HTML cannot be parsed", async () => {
    const { actor, chapter, job, claim } = await fixture();
    const existingMember = await member(chapter.id, "Fake Sponsor", job.id + "@example.test");
    const row = await prisma.rawActivityData.create({ data: {
      chapterId: chapter.id, memberId: existingMember.id, reportMonth: "2026-10", reportType: "MONTHLY",
      sponsorships: 7, attendanceRate: 100, attendanceCount: 4, totalMeetings: 4, referralsGiven: 4, referralsReceived: 2, oneToOnes: 3, weeksInPeriod: 4, ceus: 1, visitorsInvited: 1, tyfcbValue: 100,
      source: "MANUAL", importedBy: actor.id, rawRowData: { lifetimeSponsorships: 12, siblingFact: "preserve" },
    } });
    const before = await prisma.rawActivityData.findUniqueOrThrow({ where: { id: row.id } });
    const html = `<!-- SPONSOR REPORT --><!-- BNI_CONNECT_ACTIVE_CHAPTER=${chapter.name} -->` + " ".repeat(150);
    const response = await submit(job.id, html, claim);
    expect(await response.json()).toMatchObject({ success: false, sponsorsProcessed: 0, membersUpdated: 0 });
    expect(await prisma.rawActivityData.findUniqueOrThrow({ where: { id: row.id } })).toEqual(before);
    const history = await prisma.bniFetchHistory.findFirstOrThrow({ where: { jobId: job.id } });
    expect(history.metadata).toMatchObject({ failedSponsorPayload: { status: "saved" } });
  });
});

it("corrects verified complete lifetime totals with a real PostgreSQL CAS and preserves historical/unmatched rows", async () => {
  const { actor, chapter, job, claim } = await fixture();
  const exact = await member(chapter.id, "Fake Sponsor", job.id + "-exact@example.test");
  const unmatched = await member(chapter.id, "Fake Unmatched", job.id + "-unmatched@example.test");
  const createRow = (memberId: string, month: string) => prisma.rawActivityData.create({ data: {
    chapterId: chapter.id, memberId, reportMonth: month, reportType: "MONTHLY", sponsorships: 7,
    attendanceRate: 100, attendanceCount: 4, totalMeetings: 4, referralsGiven: 4, referralsReceived: 2, oneToOnes: 3, weeksInPeriod: 4, ceus: 1, visitorsInvited: 1, tyfcbValue: 100,
    source: "MANUAL", importedBy: actor.id, rawRowData: { lifetimeSponsorships: 12, siblingFact: { preserve: true } },
  } });
  const current = await createRow(exact.id, "2026-10");
  const historical = await createRow(exact.id, "2025-10");
  const unmatchedRow = await createRow(unmatched.id, "2026-10");
  const now = new Date();
  const end = `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`;
  const html = `<!-- SPONSOR REPORT --><table id="parameter_table"><tr><td>Chapter:</td><td>${chapter.name}</td><td>From:</td><td>01/01/2000</td><td>To:</td><td>${end}</td></tr></table><table id="__bookmark_1"><tr><th>Sponsor Name</th><th>Total Members Sponsored</th></tr><tr id="__TOC_1"><td>Fake Sponsor</td><td>1</td></tr><tr><td></td><td></td><td></td><td>Fake Recipient</td><td>Fake Region</td><td>Fake Chapter</td><td>01/10/2026</td></tr></table>`;
  const body = await (await submit(job.id, html, claim)).json();
  expect(body).toMatchObject({ success: true, membersUpdated: 1, lifetimeConflicts: [] });
  expect((await prisma.rawActivityData.findUniqueOrThrow({ where: { id: current.id } })).rawRowData).toEqual({ lifetimeSponsorships: 1, siblingFact: { preserve: true } });
  expect(await prisma.rawActivityData.findUniqueOrThrow({ where: { id: historical.id } })).toEqual(historical);
  expect(await prisma.rawActivityData.findUniqueOrThrow({ where: { id: unmatchedRow.id } })).toEqual(unmatchedRow);
});
