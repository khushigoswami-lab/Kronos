// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";

const fixtureUrl = process.env.BNI_WORKER_PROFILE_BOUNDARY_TEST_DATABASE_URL;
const databaseUrl = process.env.DATABASE_URL;
const fixtureEnabled = process.env.BNI_WORKER_PROFILE_BOUNDARY_PG === "1";

function isLoopbackFixture(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "postgresql:" && ["127.0.0.1", "localhost", "::1"].includes(parsed.hostname) && parsed.port === "55438";
  } catch {
    return false;
  }
}

if (fixtureEnabled && (!isLoopbackFixture(fixtureUrl) || fixtureUrl !== databaseUrl)) {
  throw new Error("BNI worker profile PostgreSQL tests require the dedicated loopback fixture URL.");
}

const pgDescribe = fixtureEnabled ? describe : describe.skip;
const WORKER_ID = "fixture-worker-profile-boundary";
const API_KEY = "fixture-worker-api-key";
const ROSTER_HTML = `<table><tr valign="top" align="left"><td colspan="2"><a href="#">Nikunj Trivedi</a></td><td>IT Consultant</td><td>Fixture Company</td><td>9876543210</td></tr></table>`;
const TRAINING_HTML = `<table><tr valign="top" align="left"><td colspan="2">Nikunj Trivedi</td><td>x</td><td>x</td><td>x</td><td>01/06/20</td><td>9876543210</td><td><a href="mailto:nikunj.fixture@example.test">Email</a></td></tr></table>`;

let POST: typeof import("../route").POST;
let chapterId = "";
let memberId = "";
let jobId = "";
let claim: Readonly<{ id: string; lockedBy: string; lockedAtMs: number; attempts: number }>;
let draftId = "";
let submissionId = "";

function request(overrides: Record<string, unknown> = {}) {
  return new NextRequest("http://localhost/api/internal/bni-fetch/submit-profile", {
    method: "POST",
    headers: { "x-api-key": API_KEY, "content-type": "application/json" },
    body: JSON.stringify({
      jobId,
      chapterId,
      workerId: WORKER_ID,
      claim,
      rosterHtml: ROSTER_HTML,
      trainingHtml: TRAINING_HTML,
      ...overrides,
    }),
  });
}

pgDescribe("POST submit-profile — isolated PostgreSQL claim and receipt boundary", () => {
  beforeAll(async () => {
    process.env.WORKER_API_KEY = API_KEY;
    ({ POST } = await import("../route"));
  });

  beforeEach(async () => {
    const nonce = randomUUID();
    const chapter = await prisma.chapter.create({
      data: { name: `Fixture ${nonce}`, slug: `fixture-worker-boundary-${nonce}` },
    });
    chapterId = chapter.id;
    const member = await prisma.member.create({
      data: {
        chapterId,
        firstName: "Nikunj",
        lastName: "Trivedi",
        email: "nikunj.fixture@example.test",
        company: "Trusted Company",
        category: "Trusted Category",
        joinDate: new Date("2020-01-01T00:00:00.000Z"),
        status: "ACTIVE",
      },
    });
    memberId = member.id;
    const profile = await prisma.memberProfile.create({
      data: {
        memberId,
        displayFirstName: "Nikunj",
        displayLastName: "Trivedi",
        companyName: "Trusted Company",
        productsServices: "must remain intact",
        email: "nikunj.fixture@example.test",
      },
    });
    const draft = await prisma.profileDraft.create({
      data: { memberId, draftData: { localOnly: true }, revision: 7, state: "EDITING" },
    });
    draftId = draft.id;
    const submission = await prisma.profileSubmission.create({
      data: {
        memberId,
        memberProfileId: profile.id,
        submittedData: { pendingReview: true },
        status: "PENDING",
        revision: 3,
      },
    });
    submissionId = submission.id;
    const lockedAt = new Date();
    const job = await prisma.bniFetchJob.create({
      data: {
        chapterId,
        reportTypes: ["CHAPTER_ROSTER", "MEMBER_TRAINING"],
        reportMonth: "2026-10",
        status: "PROCESSING",
        lockedAt,
        lockedBy: WORKER_ID,
        attempts: 1,
        triggeredBy: "BNI_WORKER",
        triggerType: "MANUAL",
        resultData: { bniAutomationCommandReceipts: { enable: { v: 1 } } },
      },
    });
    jobId = job.id;
    claim = Object.freeze({ id: job.id, lockedBy: WORKER_ID, lockedAtMs: lockedAt.getTime(), attempts: 1 });
  });

  afterEach(async () => {
    if (!chapterId) return;
    await prisma.profileSnapshot.deleteMany({ where: { chapterId } });
    await prisma.chapter.delete({ where: { id: chapterId } });
    chapterId = "";
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("commits one approved-profile refresh under concurrent calls, preserves pending state, and replays after completion", async () => {
    const [first, second] = await Promise.all([POST(request()), POST(request())]);
    const firstBody = await first.json();
    const secondBody = await second.json();

    expect([first.status, second.status]).toEqual([200, 200]);
    expect([firstBody.replayed, secondBody.replayed].filter(Boolean)).toHaveLength(1);
    expect([firstBody.replayed, secondBody.replayed].filter((value: boolean) => !value)).toHaveLength(1);

    const profile = await prisma.memberProfile.findUniqueOrThrow({ where: { memberId } });
    expect(profile.companyName).toBe("Fixture Company");
    expect(profile.productsServices).toBe("must remain intact");
    const draft = await prisma.profileDraft.findUniqueOrThrow({ where: { id: draftId } });
    const submission = await prisma.profileSubmission.findUniqueOrThrow({ where: { id: submissionId } });
    expect(draft).toMatchObject({ state: "EDITING", revision: 7, draftData: { localOnly: true } });
    expect(submission).toMatchObject({ status: "PENDING", revision: 3, submittedData: { pendingReview: true } });
    expect(await prisma.profileSnapshot.count({ where: { chapterId, memberId } })).toBe(2);
    expect(await prisma.bniFetchHistory.count({ where: { jobId, reportType: "CHAPTER_ROSTER" } })).toBe(1);
    expect(await prisma.bniFetchHistory.count({ where: { jobId, reportType: "MEMBER_TRAINING" } })).toBe(1);
    expect(await prisma.bniFetchHistory.count({ where: { jobId } })).toBe(2);

    const completed = await prisma.bniFetchJob.update({
      where: { id: jobId },
      data: { status: "COMPLETED", lockedAt: null, lockedBy: null },
    });
    expect(completed.resultData).toMatchObject({
      bniAutomationCommandReceipts: { enable: { v: 1 } },
      bniWorkerSubmissionReceipts: { PROFILE_SYNC: { v: 1, result: { refreshed: 1 } } },
    });

    const replay = await POST(request());
    expect(replay.status).toBe(200);
    expect(await replay.json()).toMatchObject({ success: true, replayed: true, refreshed: 1 });
    expect(await prisma.bniFetchHistory.count({ where: { jobId, reportType: "CHAPTER_ROSTER" } })).toBe(1);
    expect(await prisma.bniFetchHistory.count({ where: { jobId, reportType: "MEMBER_TRAINING" } })).toBe(1);
    expect(await prisma.bniFetchHistory.count({ where: { jobId } })).toBe(2);
    expect(await prisma.profileSnapshot.count({ where: { chapterId, memberId } })).toBe(2);

    const changed = await POST(request({ rosterHtml: `${ROSTER_HTML}<!-- changed -->` }));
    expect(changed.status).toBe(409);
  });

  it("rejects a foreign claim without changing the current profile or writing history", async () => {
    const response = await POST(request({ workerId: "foreign-fixture-worker" }));

    expect(response.status).toBe(409);
    const profile = await prisma.memberProfile.findUniqueOrThrow({ where: { memberId } });
    expect(profile.companyName).toBe("Trusted Company");
    expect(await prisma.profileSnapshot.count({ where: { chapterId, memberId } })).toBe(0);
    expect(await prisma.bniFetchHistory.count({ where: { jobId } })).toBe(0);
  });
});
