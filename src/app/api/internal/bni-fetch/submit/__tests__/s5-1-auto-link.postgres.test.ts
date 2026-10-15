// @vitest-environment node
// Synthetic local fixtures only; no staging, manual deck, or migration acceptance.
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { loadMemberCardRosterPreflight } from "@/lib/ppt/seating-members";
import { GET as seatingGET } from "@/app/api/chapters/[chapterId]/seating/route";
import { createDraftAssignments } from "@/lib/seating/draft-store";
import { loadVisitorInviterMatcher } from "@/lib/import/visitor-inviter";

const { auth } = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth }));
vi.mock("@/lib/bni-fetch-alerts", () => ({ checkFetchTransitionAndAlert: vi.fn() }));
vi.mock("@/lib/scoring/calculator", async original => ({
  ...(await original<typeof import("@/lib/scoring/calculator")>()),
  recalculateAllScores: vi.fn().mockResolvedValue(undefined),
}));
import { POST as addMember, GET as getMembers } from "@/app/api/chapters/[chapterId]/members/route";
import { GET as getMember, PATCH as removeMember } from "@/app/api/chapters/[chapterId]/members/[id]/route";
import { checkFetchTransitionAndAlert } from "@/lib/bni-fetch-alerts";

const url = process.env.S5_1_TEST_DATABASE_URL;
const target = url ? new URL(url) : null;
if (!target || target.protocol !== "postgresql:" || target.hostname !== "127.0.0.1"
  || target.port !== "55422" || target.pathname !== "/s5_1_throwaway" || process.env.DATABASE_URL !== url) {
  throw new Error("S5.1 tests require DATABASE_URL=S5_1_TEST_DATABASE_URL targeting 127.0.0.1:55422/s5_1_throwaway.");
}

let submitPOST: typeof import("../route").POST;
let chapterId: string;
let chapterName: string;
let adminId: string;
const ownedChapterIds: string[] = [];
const apiKey = "s5-1-local-fixture-key";
const workerId = "s5-1-local-worker";
type Report = "PALMS" | "SLIPS_AUDIT";
const input = (overrides = {}) => ({ firstName: "Alexandra", lastName: "Montgomery",
  email: "alexandra@example.test", company: "Local Company", category: "Local Category",
  joinDate: "2026-10-01", ...overrides });
function request(path: string, body: unknown, method = "POST") {
  return new NextRequest(`http://localhost${path}`, { method,
    headers: { "content-type": "application/json", "x-api-key": apiKey }, body: JSON.stringify(body) });
}
function add(overrides = {}) {
  return addMember(request(`/api/chapters/${chapterId}/members`, input(overrides)),
    { params: Promise.resolve({ chapterId }) });
}
async function reviewNames() {
  const response = await getMembers(new NextRequest(`http://localhost/api/chapters/${chapterId}/members?bniReview=1`),
    { params: Promise.resolve({ chapterId }) });
  expect(response.status).toBe(200);
  return response.json();
}
async function allTableContents() {
  const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename`;
  const contents: Record<string, unknown> = {};
  for (const { tablename } of tables) {
    contents[tablename] = await prisma.$queryRawUnsafe(`SELECT row_to_json(t) AS data FROM "${tablename.replaceAll('"', '""')}" t ORDER BY row_to_json(t)::text`);
  }
  return contents;
}
async function seed(firstName: string, lastName = "Member", extra = {}) {
  return prisma.member.create({ data: { chapterId, ...input({ firstName, lastName,
    email: `${randomUUID()}@example.test`, joinDate: new Date("2020-01-01"), ...extra }) } });
}
function html(type: Report, names: string[]) {
  const headings = type === "PALMS" ? "<th>P</th><th>A</th>" : "<th>PALMS</th>";
  return `${type === "SLIPS_AUDIT" ? "<!-- SLIPS AUDIT REPORT --><!-- Meeting Date: 2026-10-07 --><!-- Status: Draft -->" : ""}
    <table><tr><td>Chapter:</td><td>${chapterName}</td></tr><tr><th>Member Name</th>${headings}
    <th>RGI</th><th>RGO</th><th>RRI</th><th>RRO</th><th>V</th><th>1-2-1</th><th>TYFCB</th><th>CEU</th></tr>
    ${names.map(name => `<tr><td>${name}</td>${type === "PALMS" ? "<td>1</td><td>0</td>" : "<td>P</td>"}
      <td>2</td><td>0</td><td>1</td><td>0</td><td>1</td><td>1</td><td>100</td><td>1</td></tr>`).join("")}</table>`;
}
async function submit(type: Report, names: string[]) {
  const job = await prisma.bniFetchJob.create({ data: { chapterId, reportTypes: [type],
    reportMonth: "2026-10", status: "PROCESSING", lockedAt: new Date(), lockedBy: workerId,
    triggeredBy: "BNI_WORKER", triggerType: "MANUAL" } });
  const response = await submitPOST(request("/api/internal/bni-fetch/submit", {
    jobId: job.id, workerId, reportType: type, reportMonth: "2026-10", htmlContent: html(type, names),
  }));
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(200);
  expect(body.success, JSON.stringify(body)).toBe(true);
  return body;
}

describe.sequential("S5.1 local member-create and claimed report import", () => {
  beforeAll(async () => {
    process.env.WORKER_API_KEY = apiKey;
    ({ POST: submitPOST } = await import("../route"));
    await prisma.user.upsert({ where: { id: "BNI_WORKER" }, update: {}, create: {
      id: "BNI_WORKER", email: "s5-1-worker@example.test", passwordHash: "local-only",
      role: "SUPER_ADMIN", firstName: "Fixture", lastName: "Worker",
    } });
  });
  beforeEach(async () => {
    vi.clearAllMocks();
    const nonce = randomUUID();
    const chapter = await prisma.chapter.create({ data: { name: `S5.1 ${nonce}`, slug: `s5-1-${nonce}` } });
    chapterId = chapter.id; chapterName = chapter.name;
    ownedChapterIds.push(chapter.id);
    const ppt = await prisma.module.upsert({ where: { key: "ppt" }, update: {},
      create: { key: "ppt", name: "Local PPT fixture" } });
    await prisma.chapterModuleSubscription.create({ data: { chapterId, moduleId: ppt.id,
      currentPeriodStart: new Date("2026-01-01"), currentPeriodEnd: new Date("2099-01-01") } });
    const admin = await prisma.user.create({ data: { email: `${nonce}@example.test`, passwordHash: "local-only",
      firstName: "Local", lastName: "Admin", chapterId, role: "CHAPTER_ADMIN" } });
    adminId = admin.id;
    auth.mockResolvedValue({ user: { id: adminId, role: "CHAPTER_ADMIN", chapterId } });
  });
  afterAll(async () => {
    try {
      const before = await prisma.member.findMany({ where: { chapterId: { in: ownedChapterIds } } });
      await prisma.user.deleteMany({ where: { chapterId: { in: ownedChapterIds } } });
      await prisma.chapter.deleteMany({ where: { id: { in: ownedChapterIds } } });
      const remaining = await prisma.chapter.count({ where: { id: { in: ownedChapterIds } } });
      writeFileSync(join(process.env.S457_PRIVATE_RECEIPT_DIR ?? tmpdir(), `s457-own-fixtures-${process.env.S457_RECEIPT_SLUG ?? randomUUID()}.json`),
        JSON.stringify({ ownedChapterIds, membersBeforeCleanup: before, remainingOwnedChapters: remaining }, null, 2), { flag: "wx" });
      expect(remaining).toBe(0);
      expect(await prisma.member.count({ where: { id: { in: before.map(m => m.id) } } })).toBe(0);
    } finally { await prisma.$disconnect(); }
  });

  it("creates a waiting active member selectable in seating and present in the deck roster", async () => {
    const response = await add();
    expect(response.status).toBe(201);
    const { data: member } = await response.json();
    expect(member).toMatchObject({ waitingForBni: true, status: "ACTIVE" });
    await createDraftAssignments({ chapterId, assignments: [{ memberId: member.id, seatNumber: 1,
      assignmentType: "PERSON_LOCKED", roleDefinitionId: null, isVisitorAnchor: false }] });
    const seating = await seatingGET(new NextRequest(`http://localhost/api/chapters/${chapterId}/seating`),
      { params: Promise.resolve({ chapterId }) });
    expect(seating.status).toBe(200);
    expect((await seating.json()).draft.assignments[0].member.id).toBe(member.id);
    expect((await loadMemberCardRosterPreflight(chapterId)).memberIds).toEqual([member.id]);
  });

  it.each(["PALMS", "SLIPS_AUDIT"] as const)("%s links the exact manual name without replacing personal data", async type => {
    const { data: member } = await (await add()).json();
    await prisma.memberProfile.create({ data: { memberId: member.id, companyName: "Retained Profile" } });
    const droppedAt = new Date("2026-09-01");
    await prisma.member.update({ where: { id: member.id }, data: { droppedAt } });
    const result = await submit(type, ["Alexandra Montgomery"]);
    expect(result.membersCreated).toBe(0);
    expect(await prisma.member.count({ where: { chapterId } })).toBe(1);
    expect(await prisma.member.findUniqueOrThrow({ where: { id: member.id }, include: { profile: true } }))
      .toMatchObject({ waitingForBni: false, status: "ACTIVE", email: "alexandra@example.test",
        company: "Local Company", droppedAt, profile: { companyName: "Retained Profile" } });
    expect(await prisma.rawActivityData.count({ where: { memberId: member.id, reportType: "MONTHLY" } })).toBe(1);
  });

  it.each(["PALMS", "SLIPS_AUDIT"] as const)("%s creates a truly new report member and reuses that identity next time", async type => {
    expect((await submit(type, ["Nikunj Trivedi"])).membersCreated).toBe(1);
    expect((await submit(type, ["Nikunj Trivedi"])).membersCreated).toBe(0);
    expect(await prisma.member.count({ where: { chapterId } })).toBe(1);
  });

  it.each(["Alexandra Montgomeri", "Montgomery Alexandra", "Alexandra M. Montgomery"])(
    "creates different report spelling %s without linking the waiting member", async name => {
      const { data: member } = await (await add()).json();
      const before = await prisma.member.findUniqueOrThrow({ where: { id: member.id } });
      const result = await submit("PALMS", [name]);
      expect(await prisma.member.findUniqueOrThrow({ where: { id: member.id } })).toEqual(before);
      expect(await prisma.member.count({ where: { chapterId } })).toBe(2);
      expect(result.membersCreated).toBe(1);
      const batch = await prisma.importBatch.findFirstOrThrow({ where: { chapterId } });
      expect(batch.rowsFailed).toBe(0);
      expect(await prisma.rawActivityData.count({ where: { memberId: member.id } })).toBe(0);
    });

  it.each(["PALMS", "SLIPS_AUDIT"] as const)("%s waiting-email collision protects all deactivation and never adopts a differently named waiting member", async type => {
    const member = await seed("Completely", "Different", { waitingForBni: true,
      email: "nikunj.trivedi@kronos.bni" });
    const before = await prisma.member.findUniqueOrThrow({ where: { id: member.id } });
    const absent = await seed("Absent", "Fixture");
    const present = await Promise.all(Array.from({ length: 7 }, (_, i) => seed(`Present${i}`, "Fixture")));
    const result = await submit(type, ["Nikunj Trivedi", ...present.map(m => `${m.firstName} ${m.lastName}`)]);
    expect(result.errors).toEqual(expect.arrayContaining([expect.stringContaining("Nikunj Trivedi")]));
    expect(result.membersCreated).toBe(0);
    expect(result.alerts).toContainEqual(expect.objectContaining({ code: "BNI_ROSTER_REVIEW_REQUIRED", deactivationSkipped: true }));
    expect(await prisma.member.findUniqueOrThrow({ where: { id: member.id } })).toEqual(before);
    expect(await prisma.member.findUniqueOrThrow({ where: { id: absent.id } })).toMatchObject({ status: "ACTIVE" });
    expect(await prisma.rawActivityData.count({ where: { memberId: member.id } })).toBe(0);
  });

  it("lists ambiguous exact names without selecting an arbitrary identity", async () => {
    await seed("Alexandra", "Montgomery", { waitingForBni: true });
    await seed("Alexandra", "Montgomery", { waitingForBni: true });
    const result = await submit("PALMS", ["Alexandra Montgomery"]);
    expect(result.errors).toEqual(expect.arrayContaining([expect.stringContaining("Alexandra Montgomery")]));
    expect(await prisma.member.count({ where: { chapterId, waitingForBni: true } })).toBe(2);
    expect(await prisma.rawActivityData.count({ where: { chapterId } })).toBe(0);
  });

  it("exposes the latest unmatched report spelling to chapter admins and clears it on a later exact report", async () => {
    await add({ email: "alexandra.montgomeri@kronos.bni" });
    await submit("PALMS", ["Alexandra Montgomeri"]);
    const review = () => getMembers(new NextRequest(`http://localhost/api/chapters/${chapterId}/members?bniReview=1`),
      { params: Promise.resolve({ chapterId }) });
    const response = await review();
    expect(response.status).toBe(200);
    expect((await response.json()).review).toEqual([{ name: "Alexandra Montgomeri", candidates: ["Alexandra Montgomery"] }]);
    await submit("PALMS", ["Alexandra Montgomery"]);
    expect((await (await review()).json()).review).toEqual([]);
    await prisma.user.update({ where: { id: adminId }, data: { role: "LT_MEMBER" } });
    expect((await review()).status).toBe(403);
  });

  it.each(["PALMS", "SLIPS_AUDIT"] as const)("%s preserves the admin-removal override during an exact-name import", async type => {
    const { data: member } = await (await add()).json();
    const response = await removeMember(request(`/api/chapters/${chapterId}/members/${member.id}`,
      { action: "remove", reason: "Local removed member" }, "PATCH"),
    { params: Promise.resolve({ chapterId, id: member.id }) });
    expect(response.status).toBe(200);
    await submit(type, ["Alexandra Montgomery"]);
    expect(await prisma.member.findUniqueOrThrow({ where: { id: member.id } })).toMatchObject({
      status: "INACTIVE", waitingForBni: true, removedByAdminReason: "Local removed member",
    });
  });

  it.each([
    ["PALMS", 10, 5, 20, 0, 5], ["SLIPS_AUDIT", 10, 5, 20, 0, 5],
    ["PALMS", 10, 4, 20, 0, 10], ["SLIPS_AUDIT", 10, 4, 20, 0, 10],
    ["PALMS", 5, 1, 20, 0, 1], ["SLIPS_AUDIT", 5, 1, 20, 0, 1],
    ["PALMS", 10, 4, 20, 20, 10], ["SLIPS_AUDIT", 10, 4, 20, 20, 10],
  ] as const)("%s G50: %i established, %i matched, %i waiting, %i waiting matched => %i established active",
    async (type, established, matched, waiting, waitingMatched, expectedActive) => {
      for (let i = 0; i < established; i++) await seed(`Established${i}`);
      for (let i = 0; i < waiting; i++) await seed(`Waiting${i}`, "Fixture", { waitingForBni: true });
      await submit(type, [...Array.from({ length: matched }, (_, i) => `Established${i} Member`),
        ...Array.from({ length: waitingMatched }, (_, i) => `Waiting${i} Fixture`)]);
      expect(await prisma.member.count({ where: { chapterId, firstName: { startsWith: "Established" }, status: "ACTIVE" } }))
        .toBe(expectedActive);
      expect(await prisma.member.count({ where: { chapterId, firstName: { startsWith: "Waiting" }, status: "ACTIVE" } })).toBe(waiting);
    });

  it("serializes concurrent new-name PALMS and SLIPS imports without duplicate members or lost rows", async () => {
    await Promise.all([submit("PALMS", ["Nikunj Trivedi"]), submit("SLIPS_AUDIT", ["Nikunj Trivedi"])]);
    expect(await prisma.member.count({ where: { chapterId } })).toBe(1);
    expect(await prisma.rawActivityData.count({ where: { chapterId, reportType: "MONTHLY" } })).toBe(1);
    expect(await prisma.rawActivityData.count({ where: { chapterId, reportType: "SLIPS_AUDIT" } })).toBe(1);
  });

  it.each(["Other Chapter", ""])("rejects Slips chapter metadata %j before any table changes despite overlapping names", async reportChapter => {
    const active = await Promise.all(Array.from({ length: 10 }, (_, i) => seed(`Established${i}`, "Fixture")));
    const job = await prisma.bniFetchJob.create({ data: { chapterId, reportTypes: ["SLIPS_AUDIT"],
      reportMonth: "2026-10", status: "PROCESSING", lockedAt: new Date(), lockedBy: workerId,
      triggeredBy: "BNI_WORKER", triggerType: "MANUAL" } });
    const content = html("SLIPS_AUDIT", [...active.slice(0, 5).map(m => `${m.firstName} ${m.lastName}`), "Foreign Joiner"])
      .replace(`<tr><td>Chapter:</td><td>${chapterName}</td></tr>`, reportChapter ? `<tr><td>Chapter:</td><td>${reportChapter}</td></tr>` : "");
    const before = await allTableContents();
    const response = await submitPOST(request("/api/internal/bni-fetch/submit", {
      jobId: job.id, workerId, reportType: "SLIPS_AUDIT", reportMonth: "2026-10", htmlContent: content,
    }));
    const body = await response.json();
    // Assert preservation first, so the RED receipt shows the actual write defect.
    expect(await allTableContents()).toEqual(before);
    expect(response.status).toBe(409);
    expect(body.success).not.toBe(true);
    expect(body.error).toMatch(/chapter/i);
    expect(checkFetchTransitionAndAlert).not.toHaveBeenCalled();
  });

  it("validates Slips against the configured BNI chapter name rather than the display name", async () => {
    await prisma.bniCredential.create({ data: { chapterId, encryptedUsername: "local-fixture", encryptedPassword: "local-fixture", iv: "local-fixture", createdBy: adminId,
      bniConnectChapterName: "Configured Chapter" } });
    chapterName = "BNI Configured Chapter";
    expect((await submit("SLIPS_AUDIT", ["Legitimate Joiner"])).membersCreated).toBe(1);
  });

  it.each([
    ["Kronos", "BNI Kronos East"], ["Kronos", "BNI East Kronos"],
    ["Kronos East", "BNI Kronos"], ["East Kronos", "BNI Kronos"],
  ])("strict Slips boundary preserves every table for configured %j and report %j", async (configured, reportChapter) => {
    await prisma.bniCredential.create({ data: { chapterId, encryptedUsername: "local-fixture", encryptedPassword: "local-fixture", iv: "local-fixture", createdBy: adminId,
      bniConnectChapterName: configured } });
    const active = await Promise.all(Array.from({ length: 10 }, (_, i) => seed(`Established${i}`, "Fixture")));
    const job = await prisma.bniFetchJob.create({ data: { chapterId, reportTypes: ["SLIPS_AUDIT"],
      reportMonth: "2026-10", status: "PROCESSING", lockedAt: new Date(), lockedBy: workerId,
      triggeredBy: "BNI_WORKER", triggerType: "MANUAL" } });
    const content = html("SLIPS_AUDIT", [...active.slice(0, 5).map(m => `${m.firstName} ${m.lastName}`), "Foreign Joiner"])
      .replace(`<td>${chapterName}</td>`, `<td>${reportChapter}</td>`);
    const before = await allTableContents();
    const response = await submitPOST(request("/api/internal/bni-fetch/submit", {
      jobId: job.id, workerId, reportType: "SLIPS_AUDIT", reportMonth: "2026-10", htmlContent: content,
    }));
    const after = await allTableContents();
    const unchangedTables = Object.keys(before).filter(table => JSON.stringify(before[table]) === JSON.stringify(after[table]));
    writeFileSync(join(process.env.S457_PRIVATE_RECEIPT_DIR || tmpdir(),
      `strict-slips-${process.env.S457_RECEIPT_SLUG}-${job.id}.json`), JSON.stringify({
      configured, reportChapter, status: response.status, tables: Object.keys(before).length,
      unchangedTables, changedTables: Object.keys(before).filter(table => !unchangedTables.includes(table)),
      chapterId, jobId: job.id,
    }, null, 2), { flag: "wx" });
    expect(after).toEqual(before);
    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatch(/chapter/i);
    expect(checkFetchTransitionAndAlert).not.toHaveBeenCalled();
  }, 60_000);

  it.each(["  bNi   KRONOS  ", "kronos"])("strict Slips boundary accepts supported label %j for configured Kronos", async reportChapter => {
    await prisma.bniCredential.create({ data: { chapterId, encryptedUsername: "local-fixture", encryptedPassword: "local-fixture", iv: "local-fixture", createdBy: adminId,
      bniConnectChapterName: "Kronos" } });
    chapterName = reportChapter;
    expect((await submit("SLIPS_AUDIT", ["Nikunj Trivedi"])).membersCreated).toBe(1);
  });

  it.each(["PALMS", "SLIPS_AUDIT"] as const)("%s exposes informational spelling hints over two fetches without affecting G50 or the waiting identity", async type => {
    const waiting = await seed("John", "Patel", { waitingForBni: true });
    const established = await Promise.all(Array.from({ length: 10 }, (_, i) => seed(`Established${i}`, "Fixture")));
    const names = ["John Patell", ...established.slice(0, 5).map(m => `${m.firstName} ${m.lastName}`)];
    let createdId: string | undefined;
    for (let run = 0; run < 2; run++) {
      const result = await submit(type, names);
      expect(result.membersCreated).toBe(run === 0 ? 1 : 0);
      expect(result.membersMatched).toBe(6);
      expect(result.alerts ?? []).toEqual([]);
      expect(result.errors ?? []).toEqual([]);
      expect(checkFetchTransitionAndAlert).toHaveBeenLastCalledWith(expect.objectContaining({ currentSuccess: true }));
      expect(await prisma.member.findUniqueOrThrow({ where: { id: waiting.id } })).toEqual(waiting);
      expect(await prisma.rawActivityData.count({ where: { memberId: waiting.id } })).toBe(0);
      const created = await prisma.member.findFirstOrThrow({ where: { chapterId, firstName: "John", lastName: "Patell" } });
      if (createdId) expect(created.id).toBe(createdId);
      createdId = created.id;
      expect(await prisma.member.count({ where: { chapterId } })).toBe(12);
      expect(await prisma.rawActivityData.count({ where: { memberId: created.id, reportType: "MONTHLY" } })).toBe(1);
      expect(await prisma.member.count({ where: { id: { in: established.slice(5).map(m => m.id) }, status: "INACTIVE" } })).toBe(5);
      const batch = await prisma.importBatch.findFirstOrThrow({ where: { chapterId }, orderBy: [{ importedAt: "desc" }, { id: "desc" }] });
      expect(batch).toMatchObject({ rowsSuccessful: 6, rowsFailed: 0 });
      expect(batch.errors).toEqual([expect.objectContaining({ kind: "BNI_NAME_SPELLING_HINT", name: "John Patell", memberId: created.id })]);
      expect(await reviewNames()).toEqual({ review: [], spellingHints: [{ name: "John Patell", memberId: created.id, candidates: ["John Patel"] }] });
    }
    await prisma.user.update({ where: { id: adminId }, data: { role: "LT_MEMBER" } });
    expect((await getMembers(new NextRequest(`http://localhost/api/chapters/${chapterId}/members?bniReview=1`),
      { params: Promise.resolve({ chapterId }) })).status).toBe(403);
  });

  it.each(["PALMS", "SLIPS_AUDIT"] as const)("%s normalizes titles and punctuation over two fetches", async type => {
    const members = await Promise.all([
      seed("Dr. Kavish", "Vora"), seed("CA. Devik", "Mehta"), seed("Adv. Ronav", "Shah"),
    ]);
    for (let run = 0; run < 2; run++) {
      const result = await submit(type, ["DR.KAVISH VORA", "CA DEVIK MEHTA", "ADV.RONAV SHAH"]);
      expect(result.membersCreated).toBe(0);
      expect(result.membersMatched).toBe(3);
      expect(await prisma.member.count({ where: { chapterId } })).toBe(3);
      for (const member of members) {
        expect(await prisma.member.findUniqueOrThrow({ where: { id: member.id } })).toMatchObject({ status: "ACTIVE" });
        expect(await prisma.rawActivityData.count({ where: { memberId: member.id, reportType: "MONTHLY" } })).toBe(1);
      }
    }
  });

  it.each(["PALMS", "SLIPS_AUDIT"] as const)("%s creates a new shared-surname joiner despite suggestions", async type => {
    await seed("Ronav", "Trivedi");
    await seed("Kavish", "Trivedi", { waitingForBni: true });
    expect((await submit(type, ["Devik Trivedi"])).membersCreated).toBe(1);
    expect((await submit(type, ["Devik Trivedi"])).membersCreated).toBe(0);
    expect(await prisma.member.count({ where: { chapterId } })).toBe(3);
  });

  it.each((["PALMS", "SLIPS_AUDIT"] as const).flatMap(type =>
    ["John Shah", "Patel John", "John Patell", "John M. Patel"].map(name => [type, name] as const)))(
    "%s creates %s despite waiting-member suggestions and preserves the original", async (type, name) => {
      const waiting = await seed("John", "Patel", { waitingForBni: true, company: "Retained personal company" });
      const result = await submit(type, [name]);
      expect(result.membersCreated).toBe(1);
      expect(result.membersMatched).toBe(1);
      expect(result.alerts ?? []).toEqual([]);
      expect(await prisma.member.findUniqueOrThrow({ where: { id: waiting.id } })).toEqual(waiting);
      const created = await prisma.member.findFirstOrThrow({ where: { chapterId, id: { not: waiting.id } } });
      expect(created).toMatchObject({ waitingForBni: false, status: "ACTIVE", joinDate: new Date("2026-10-01") });
      expect(await prisma.rawActivityData.count({ where: { memberId: waiting.id } })).toBe(0);
      expect(await prisma.rawActivityData.count({ where: { memberId: created.id, reportType: "MONTHLY" } })).toBe(1);
      expect((await submit(type, [name])).membersCreated).toBe(0);
      expect(await prisma.member.count({ where: { chapterId } })).toBe(2);
      expect(await prisma.member.findUniqueOrThrow({ where: { id: waiting.id } })).toEqual(waiting);
    });

  it.each(["PALMS", "SLIPS_AUDIT"] as const)("%s retains established generated-email adoption without rewriting identity", async type => {
    const existing = await seed("Historic", "Identity", { email: "devik.trivedi@kronos.bni", company: "Retained" });
    const result = await submit(type, ["Devik Trivedi"]);
    expect(result.membersCreated).toBe(0);
    expect(result.membersMatched).toBe(1);
    expect(await prisma.member.findUniqueOrThrow({ where: { id: existing.id } })).toMatchObject({
      firstName: "Historic", lastName: "Identity", company: "Retained", status: "ACTIVE",
    });
    expect(await prisma.rawActivityData.count({ where: { memberId: existing.id, reportType: "MONTHLY" } })).toBe(1);
  });

  it.each(["PALMS", "SLIPS_AUDIT"] as const)("%s ambiguity protects the entire roster above G50 and alerts even on success", async type => {
    const active = await seed("Kavish", "Vora");
    await seed("Kavish", "Vora", { status: "INACTIVE" });
    const absent = await seed("Absent", "Fixture");
    const present = await Promise.all(Array.from({ length: 7 }, (_, i) => seed(`Present${i}`, "Fixture")));
    const result = await submit(type, ["Kavish Vora", ...present.map(m => `${m.firstName} ${m.lastName}`)]);
    expect(result.membersCreated).toBe(0);
    expect(result.alerts).toContainEqual(expect.objectContaining({ code: "BNI_ROSTER_REVIEW_REQUIRED", deactivationSkipped: true }));
    expect(await prisma.member.findUniqueOrThrow({ where: { id: active.id } })).toMatchObject({ status: "ACTIVE" });
    expect(await prisma.member.findUniqueOrThrow({ where: { id: absent.id } })).toMatchObject({ status: "ACTIVE" });
    expect(await prisma.rawActivityData.count({ where: { memberId: active.id } })).toBe(0);
    expect((await prisma.importBatch.findFirstOrThrow({ where: { chapterId } })).rowsFailed).toBe(1);
    expect(checkFetchTransitionAndAlert).toHaveBeenLastCalledWith(expect.objectContaining({ currentSuccess: false }));
    expect(await reviewNames()).toEqual({ review: [{ name: "Kavish Vora", candidates: ["Kavish Vora"] }], spellingHints: [] });
  });

  it("waits beyond Prisma's default 5s behind an actual chapter writer and preserves its committed change", async () => {
    const member = await seed("Kavish", "Vora");
    let release!: () => void;
    let locked!: () => void;
    const held = new Promise<void>(resolve => { locked = resolve; });
    const gate = new Promise<void>(resolve => { release = resolve; });
    const writer = prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT 1 FROM "Chapter" WHERE "id" = ${chapterId} FOR UPDATE`;
      await tx.member.update({ where: { id: member.id }, data: { company: "Newer writer" } });
      locked(); await gate;
    }, { timeout: 20000, maxWait: 10000 });
    await held;
    const pending = submit("PALMS", ["Kavish Vora"]).then(value => ({ value }), error => ({ error }));
    try {
      const deadline = Date.now() + 3000;
      let blocked = false;
      while (Date.now() < deadline && !blocked) {
        const rows = await prisma.$queryRaw<Array<{ n: bigint }>>`SELECT count(*) AS n FROM pg_stat_activity WHERE datname = current_database() AND cardinality(pg_blocking_pids(pid)) > 0`;
        blocked = Number(rows[0].n) > 0;
        if (!blocked) await new Promise(resolve => setTimeout(resolve, 30));
      }
      expect(blocked, "actual PG blocked importer").toBe(true);
      await new Promise(resolve => setTimeout(resolve, 5500));
    } finally { release(); await writer; }
    const outcome = await pending;
    if ("error" in outcome) throw outcome.error;
    expect(outcome.value.membersMatched).toBe(1);
    expect(await prisma.member.findUniqueOrThrow({ where: { id: member.id } })).toMatchObject({ company: "Newer writer" });
  }, 25000);

  it("live SA can Remove idempotently; LT cannot Remove or see the reason in list/detail", async () => {
    const member = await seed("Devik", "Vora");
    await prisma.user.update({ where: { id: adminId }, data: { role: "SUPER_ADMIN" } });
    const params = { params: Promise.resolve({ chapterId, id: member.id }) };
    const patch = (reason: string) => removeMember(request("/api/member", { action: "remove", reason }, "PATCH"), params);
    const audit = vi.spyOn(console, "info");
    expect((await patch("Private original")).status).toBe(200);
    const removed = await prisma.member.findUniqueOrThrow({ where: { id: member.id } });
    expect((await patch("Retry must not replace")).status).toBe(200);
    expect(await prisma.member.findUniqueOrThrow({ where: { id: member.id } })).toEqual(removed);
    expect(audit).toHaveBeenCalledWith("[MEMBER_ADMIN_REMOVAL]", expect.objectContaining({ actorUserId: adminId, memberId: member.id, action: "remove" }));
    const detail = () => getMember(new NextRequest("http://localhost/api/member"), params);
    expect((await (await detail()).json()).data.removedByAdminReason).toBe("Private original");
    await prisma.user.update({ where: { id: adminId }, data: { role: "LT_MEMBER" } });
    expect((await patch("Denied")).status).toBe(403);
    expect((await (await detail()).json()).data).not.toHaveProperty("removedByAdminReason");
    const list = await getMembers(new NextRequest(`http://localhost/api/chapters/${chapterId}/members`), { params: Promise.resolve({ chapterId }) });
    expect(list.status).toBe(200);
    expect((await list.json()).data[0]).not.toHaveProperty("removedByAdminReason");
    audit.mockRestore();
  });

  it("visitor inviter lookup excludes removed identities and refuses fuzzy/ambiguous links", async () => {
    const removed = await seed("Dr. Kavish", "Vora", { removedByAdminAt: new Date(), status: "ACTIVE" });
    const present = await seed("Devik", "Trivedi");
    await seed("Ronav", "Mehta"); await seed("Ronav", "Mehta");
    const matcher = await loadVisitorInviterMatcher(prisma, chapterId);
    expect(matcher.matchName("DR.KAVISH VORA").memberId).toBeNull();
    expect(matcher.matchName("Devik Trivedi").memberId).toBe(present.id);
    expect(matcher.matchName("Devikk Trivedi").memberId).toBeNull();
    expect(matcher.matchName("Ronav Mehta").memberId).toBeNull();
    expect(await prisma.member.findUniqueOrThrow({ where: { id: removed.id } })).toMatchObject({ status: "ACTIVE", removedByAdminAt: expect.any(Date) });
  });

  it("returns a conflict for simultaneous manual creates with the same email", async () => {
    const results = await Promise.all([add(), add()]);
    expect(results.map(result => result.status).sort()).toEqual([201, 409]);
    expect(await prisma.member.count({ where: { chapterId } })).toBe(1);
  });

  it("refuses to hand-add an exact existing name with a second email", async () => {
    await seed("Alexandra", "Montgomery");
    const response = await add();
    expect(response.status).toBe(409);
    expect(await prisma.member.count({ where: { chapterId } })).toBe(1);
  });

  it("serializes a manual add after an import has already read an empty roster", async () => {
    let snapshotRead!: () => void;
    let release!: () => void;
    const snapshot = new Promise<void>(resolve => { snapshotRead = resolve; });
    const resume = new Promise<void>(resolve => { release = resolve; });
    let paused = false;
    const transaction = prisma.$transaction.bind(prisma);
    const create = prisma.member.create.bind(prisma.member);
    // Pause the real importer after its database snapshot. The manual add then
    // either attempts its chapter lock (fixed) or creates from stale knowledge.
    const transactionSpy = vi.spyOn(prisma, "$transaction").mockImplementation((async (
      callback: (tx: Prisma.TransactionClient) => Promise<unknown>,
    ) => transaction(async tx => {
      const wrapped = new Proxy(tx, { get(target, property) {
        if (property === "$executeRaw") return (...args: Parameters<typeof tx.$executeRaw>) => {
          if (paused) release();
          return tx.$executeRaw(...args);
        };
        if (property === "member") return new Proxy(tx.member, { get(delegate, operation) {
          if (operation === "findMany") return async (args: Prisma.MemberFindManyArgs) => {
            const rows = await delegate.findMany(args);
            if (!paused && args.select?.waitingForBni) {
              paused = true; snapshotRead(); await resume;
            }
            return rows;
          };
          return Reflect.get(delegate, operation);
        } });
        return Reflect.get(target, property);
      } });
      return callback(wrapped);
    })) as typeof prisma.$transaction);
    const createSpy = vi.spyOn(prisma.member, "create").mockImplementation(((args: Prisma.MemberCreateArgs) => {
      release(); return create(args);
    }) as unknown as typeof prisma.member.create);
    try {
      const imported = submit("PALMS", ["Alexandra Montgomery"]);
      await snapshot;
      const manual = add();
      await imported;
      expect((await manual).status).toBe(409);
      expect(await prisma.member.count({ where: { chapterId } })).toBe(1);
      expect(await prisma.member.findFirstOrThrow({ where: { chapterId } }))
        .toMatchObject({ waitingForBni: false });
    } finally {
      release(); transactionSpy.mockRestore(); createSpy.mockRestore();
    }
  });

  it("preserves current database role and chapter authorization", async () => {
    await prisma.user.update({ where: { id: adminId }, data: { role: "LT_MEMBER" } });
    expect((await add()).status).toBe(403);
    await prisma.user.update({ where: { id: adminId }, data: { role: "CHAPTER_ADMIN", status: "INACTIVE" } });
    expect((await add()).status).toBe(403);
    expect(await prisma.member.count({ where: { chapterId } })).toBe(0);
  });
});
