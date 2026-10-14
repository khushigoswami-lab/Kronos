// Mirror of supplied S2.2 test; only fixture target/label changed. Original preserved byte-for-byte.
// @vitest-environment node
// LOCAL synthetic fixtures only. This is not a staging-copy/migration receipt.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { syncRosterMember } from "@/lib/import/roster-sync";
import { loadPublishedSeatingMembers, loadMemberCardRosterPreflight, resolveMemberCardRoster } from "@/lib/ppt/seating-members";
import { GET as seatingGET } from "@/app/api/chapters/[chapterId]/seating/route";
import { createDraftAssignments, replaceDraftAssignments } from "@/lib/seating/draft-store";
import { serializeAssignments } from "@/lib/seating/api-contract";

const { authorize } = vi.hoisted(() => ({ authorize: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "local-admin" } }) }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: authorize }));
vi.mock("@/lib/bni-fetch-alerts", () => ({ checkFetchTransitionAndAlert: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/scoring/calculator", async importOriginal => ({
  ...(await importOriginal<typeof import("@/lib/scoring/calculator")>()),
  recalculateAllScores: vi.fn().mockResolvedValue(undefined),
}));
import { PATCH, PUT } from "@/app/api/chapters/[chapterId]/members/[id]/route";

const url = process.env.S5_1_TEST_DATABASE_URL;
const parsed = url ? new URL(url) : null;
if (!parsed || parsed.protocol !== "postgresql:" || !["localhost", "127.0.0.1"].includes(parsed.hostname)
  || parsed.port !== "55422" || parsed.pathname !== "/s5_1_throwaway" || process.env.DATABASE_URL !== url) {
  throw new Error("S5.1 copied regression tests require the dedicated localhost:55422/s5_1_throwaway URL in both DATABASE_URL and S5_1_TEST_DATABASE_URL.");
}

let POST: typeof import("../route").POST;
let chapterId: string;
let chapterName: string;
let memberId: string;
const apiKey = "s2-2-local-fixture-worker-key";
const workerId = "s2-2-local-worker";
const historicalDrop = new Date("2026-09-01T00:00:00Z");
function action(body: unknown, method = "PATCH") {
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/members/${memberId}`, {
    method, headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
}
function params() { return { params: Promise.resolve({ chapterId, id: memberId }) }; }
async function member() { return prisma.member.findUniqueOrThrow({ where: { id: memberId } }); }
async function remove() {
  expect((await PATCH(action({ action: "remove", reason: "Local fixture removal" }), params())).status).toBe(200);
}
async function helperFetch(snapshot = undefined as Awaited<ReturnType<typeof member>> | undefined) {
  return syncRosterMember(prisma, snapshot ?? await member(), { chapterId, isMatched: true, skipDeactivation: false });
}
function report(type: "PALMS" | "SLIPS_AUDIT", names = ["Nikunj Trivedi"]) {
  const headers = type === "PALMS"
    ? "<th>Member Name</th><th>P</th><th>A</th><th>RGI</th><th>RGO</th><th>RRI</th><th>RRO</th><th>V</th><th>1-2-1</th><th>TYFCB</th><th>CEU</th>"
    : "<th>Member Name</th><th>PALMS</th><th>RGI</th><th>RGO</th><th>RRI</th><th>RRO</th><th>V</th><th>1-2-1</th><th>TYFCB</th><th>CEU</th>";
  return `${type === "SLIPS_AUDIT" ? "<!-- SLIPS AUDIT REPORT --><!-- Meeting Date: 2026-10-07 --><!-- Status: Draft -->" : ""}<table><tr><td>Chapter:</td><td>${chapterName}</td></tr><tr>${headers}</tr>${names.map(name =>
    `<tr><td>${name}</td>${type === "PALMS" ? "<td>1</td><td>0</td>" : "<td>P</td>"}<td>2</td><td>0</td><td>1</td><td>0</td><td>1</td><td>1</td><td>100</td><td>1</td></tr>`).join("")}</table>`;
}
async function submit(type: "PALMS" | "SLIPS_AUDIT", names?: string[]) {
  const job = await prisma.bniFetchJob.create({ data: {
    chapterId, reportTypes: [type], reportMonth: "2026-10", status: "PROCESSING",
    lockedAt: new Date(), lockedBy: workerId, triggeredBy: "BNI_WORKER", triggerType: "MANUAL",
  } });
  const response = await POST(new NextRequest("http://localhost/api/internal/bni-fetch/submit", {
    method: "POST", headers: { "x-api-key": apiKey, "content-type": "application/json" },
    body: JSON.stringify({ jobId: job.id, reportType: type, reportMonth: "2026-10", workerId, htmlContent: report(type, names) }),
  }));
  expect(response.status).toBe(200);
  expect((await response.json()).success).toBe(true);
}

describe("S5.1 mirror of supplied S2.2 PostgreSQL regression", () => {
  beforeAll(async () => {
    process.env.WORKER_API_KEY = apiKey;
    ({ POST } = await import("../route"));
    await prisma.user.upsert({ where: { id: "BNI_WORKER" }, update: {}, create: {
      id: "BNI_WORKER", email: "s2-2-local-worker@example.test", passwordHash: "local-fixture-only",
      role: "SUPER_ADMIN", firstName: "Local", lastName: "Worker",
    } });
  });
  beforeEach(async () => {
    const nonce = randomUUID();
    const chapter = await prisma.chapter.create({ data: { name: `Test S2.2 ${nonce}`, slug: `s2-2-test-${nonce}` } });
    chapterId = chapter.id; chapterName = chapter.name;
    const created = await prisma.member.create({ data: {
      chapterId, firstName: "Nikunj", lastName: "Trivedi", email: `s2-2-${nonce}@example.test`,
      company: "Local Fixture", category: "Test", joinDate: new Date("2020-01-01T00:00:00Z"),
      status: "ACTIVE", droppedAt: historicalDrop, waitingForBni: true,
    } });
    memberId = created.id;
    authorize.mockResolvedValue({ ok: true, actor: { role: "CHAPTER_ADMIN", chapterId } });
  });
  afterAll(async () => { await prisma.$disconnect(); });
  afterEach(() => { vi.restoreAllMocks(); });

  it("Phase A: real member API removes, helper respects override, Undo permits next match", async () => {
    expect(await member()).toMatchObject({ removedByAdminAt: null, removedByAdminReason: null });
    await remove();
    expect(await helperFetch()).toBe("skipped-admin");
    expect(await member()).toMatchObject({ status: "INACTIVE", waitingForBni: true, droppedAt: historicalDrop,
      removedByAdminReason: "Local fixture removal" });
    expect((await PATCH(action({ action: "undo" }), params())).status).toBe(200);
    expect(await member()).toMatchObject({ status: "INACTIVE", removedByAdminAt: null, removedByAdminReason: null });
    expect(await helperFetch()).toBe("activated");
    expect(await member()).toMatchObject({ status: "ACTIVE", waitingForBni: false, droppedAt: historicalDrop });
  });
  it("Phase A: database predicate prevents stale roster activation and logs the removal", async () => {
    const snapshot = await member();
    await remove();
    const log = vi.fn();
    expect(await syncRosterMember(prisma, snapshot, { chapterId, isMatched: true, skipDeactivation: false, log })).toBe("skipped-admin");
    expect(await member()).toMatchObject({ status: "INACTIVE", waitingForBni: true });
    expect(log).toHaveBeenCalledWith(expect.stringContaining(memberId));
  });
  it("Phase A: real PUT cannot bypass removal", async () => {
    await remove();
    expect((await PUT(action({ status: "ACTIVE" }, "PUT"), params())).status).toBe(409);
    expect((await member()).status).toBe("INACTIVE");
  });
  it("Phase A: Weekly and R&T resolver excludes a removed seated member", async () => {
    await prisma.seatingOrder.create({ data: { chapterId, status: "PUBLISHED", publishedAt: new Date(), assignments: {
      create: { seatNumber: 1, memberId, assignmentType: "PERSON_LOCKED" },
    } } });
    await remove();
    const seated = await loadPublishedSeatingMembers(chapterId);
    expect(seated).toEqual([]); // Display hides the removal; historical storage is retained.
    expect(await prisma.seatingAssignment.count({ where: { memberId } })).toBe(1);
    const active = await prisma.member.findMany({ where: { chapterId, status: "ACTIVE" },
      include: { profile: { select: { memberPhotoUrl: true } } } });
    expect(resolveMemberCardRoster(active, {}, seated ?? undefined).memberIds).toEqual([]);
  });
  it("SC4: seating API hides removed identity and an unrelated save clears only the removed draft occupant", async () => {
    const historical = await prisma.seatingOrder.create({ data: { chapterId, status: "PUBLISHED", publishedAt: new Date(),
      assignments: { create: { seatNumber: 1, memberId, assignmentType: "PERSON_LOCKED" } },
    }, include: { assignments: true } });
    const draft = await createDraftAssignments({ chapterId, assignments: [{ seatNumber: 1,
      assignmentType: "PERSON_LOCKED", memberId, roleDefinitionId: null, isVisitorAnchor: false }] });
    await remove();
    const response = await seatingGET(new NextRequest(`http://localhost/api/chapters/${chapterId}/seating`),
      { params: Promise.resolve({ chapterId }) });
    expect(response.status).toBe(200);
    const displayed = (await response.json()).draft;
    expect(displayed.assignments[0]).toMatchObject({ seatNumber: 1, member: null });
    expect(await prisma.seatingAssignment.count({ where: { orderId: draft.id, memberId } })).toBe(1);
    const saved = await replaceDraftAssignments({ chapterId, orderId: draft.id,
      expectedUpdatedAt: displayed.updatedAt, assignments: serializeAssignments(displayed.assignments), monthLabel: "Local edit" });
    expect(saved.assignments).toEqual([]);
    expect(await prisma.seatingAssignment.count({ where: { orderId: draft.id, memberId } })).toBe(0);
    expect(await prisma.seatingOrder.findUniqueOrThrow({ where: { id: historical.id }, include: { assignments: true } }))
      .toEqual(historical);
    expect((await member()).status).toBe("INACTIVE");
    expect((await PATCH(action({ action: "undo" }), params())).status).toBe(200);
    const afterUndo = await seatingGET(new NextRequest(`http://localhost/api/chapters/${chapterId}/seating`),
      { params: Promise.resolve({ chapterId }) });
    expect(afterUndo.status).toBe(200);
    expect((await afterUndo.json()).draft.assignments).toEqual([]);
    expect(await prisma.seatingAssignment.count({ where: { orderId: draft.id, memberId } })).toBe(0);
    expect(await member()).toMatchObject({ status: "INACTIVE", removedByAdminAt: null });
    expect(await prisma.seatingOrder.findUniqueOrThrow({ where: { id: historical.id }, include: { assignments: true } }))
      .toEqual(historical);
  });
  it("SC4: removed role holder is cleared from the draft before assigning a new occupant", async () => {
    const role = await prisma.roleDefinition.create({ data: { chapterId, name: "Local Fixture Role", slug: "local-fixture-role" } });
    await prisma.chapterDesignation.create({ data: { chapterId, memberId, roleDefinitionId: role.id } });
    const historical = await prisma.seatingOrder.create({ data: { chapterId, status: "PUBLISHED", publishedAt: new Date(),
      assignments: { create: { seatNumber: 1, memberId, assignmentType: "ROLE_LOCKED", roleDefinitionId: role.id } },
    }, include: { assignments: true } });
    const draft = await createDraftAssignments({ chapterId, assignments: [{ seatNumber: 1,
      assignmentType: "ROLE_LOCKED", memberId, roleDefinitionId: role.id, isVisitorAnchor: false }] });
    await remove();
    const response = await seatingGET(new NextRequest(`http://localhost/api/chapters/${chapterId}/seating`),
      { params: Promise.resolve({ chapterId }) });
    const displayed = (await response.json()).draft;
    expect(displayed.assignments[0]).toMatchObject({ member: null, role: null, assignmentType: "EMPTY" });
    const saved = await replaceDraftAssignments({ chapterId, orderId: draft.id,
      expectedUpdatedAt: displayed.updatedAt, assignments: serializeAssignments(displayed.assignments) });
    expect(await prisma.seatingAssignment.findFirst({ where: { orderId: draft.id, memberId } }))
      .toBeNull();
    expect(saved.assignments).toEqual([]);
    expect(await prisma.seatingOrder.findUniqueOrThrow({ where: { id: historical.id }, include: { assignments: true } }))
      .toEqual(historical);
    expect((await member()).status).toBe("INACTIVE");
    expect((await PATCH(action({ action: "undo" }), params())).status).toBe(200);
    const afterUndo = await seatingGET(new NextRequest(`http://localhost/api/chapters/${chapterId}/seating`),
      { params: Promise.resolve({ chapterId }) });
    expect(afterUndo.status).toBe(200);
    expect((await afterUndo.json()).draft.assignments).toEqual([]);
    expect(await prisma.seatingAssignment.count({ where: { orderId: draft.id, memberId } })).toBe(0);
    expect(await member()).toMatchObject({ status: "INACTIVE", removedByAdminAt: null });
    expect(await prisma.seatingOrder.findUniqueOrThrow({ where: { id: historical.id }, include: { assignments: true } }))
      .toEqual(historical);
    const replacement = await prisma.member.create({ data: { chapterId, firstName: "New", lastName: "Fixture", email: `replacement-${randomUUID()}@example.test`,
      company: "Local Fixture", category: "Test", joinDate: new Date("2020-01-01T00:00:00Z"), status: "ACTIVE" } });
    const replaced = await replaceDraftAssignments({ chapterId, orderId: draft.id, expectedUpdatedAt: saved.updatedAt,
      assignments: [{ seatNumber: 1, assignmentType: "FREE", memberId: replacement.id, roleDefinitionId: null, isVisitorAnchor: false }] });
    expect(replaced.assignments[0].member?.id).toBe(replacement.id);
    expect(await prisma.seatingAssignment.count({ where: { orderId: draft.id, memberId } })).toBe(0);
    expect(await prisma.seatingOrder.findUniqueOrThrow({ where: { id: historical.id }, include: { assignments: true } }))
      .toEqual(historical);
  });
  it.each(["PUBLISHED", "DRAFT"] as const)("SC4: real %s loader keeps the empty roster despite active and legacy fallback candidates", async status => {
    const other = await prisma.member.create({ data: { chapterId, firstName: "Unseated", lastName: "Fixture",
      email: `unseated-${randomUUID()}@example.test`, company: "Local Fixture", category: "Test",
      joinDate: new Date("2020-01-01T00:00:00Z"), status: "ACTIVE" } });
    const order = await prisma.seatingOrder.create({ data: { chapterId, status,
      publishedAt: status === "PUBLISHED" ? new Date() : null,
      assignments: { create: { seatNumber: 1, memberId, assignmentType: "PERSON_LOCKED" } },
    } });
    await prisma.seatingArrangement.create({ data: { chapterId, seat: 1, memberName: "Unseated Fixture", fileName: "local-fixture.xlsx" } });
    await remove();
    expect(await loadPublishedSeatingMembers(chapterId)).toEqual([]);
    expect(await loadMemberCardRosterPreflight(chapterId)).toMatchObject({ source: "SEATING", plannedCount: 0, memberIds: [] });
    expect(await prisma.seatingAssignment.count({ where: { orderId: order.id, memberId } })).toBe(1);
    expect(await prisma.member.findUnique({ where: { id: other.id }, select: { status: true } })).toEqual({ status: "ACTIVE" });
    expect((await PATCH(action({ action: "undo" }), params())).status).toBe(200);
    // Undo clears only the override; preserve the old raw inactive-seat behavior.
    expect((await loadPublishedSeatingMembers(chapterId))?.map(member => member.id)).toEqual([memberId]);
  });
  it.each(["PALMS", "SLIPS_AUDIT"] as const)("actual %s import keeps admin-removed member inactive and logs the skip", async type => {
    const log = vi.spyOn(console, "log");
    await remove();
    await submit(type);
    expect(await member()).toMatchObject({ status: "INACTIVE", removedByAdminReason: "Local fixture removal", waitingForBni: true,
      droppedAt: historicalDrop });
    expect(log).toHaveBeenCalledWith(expect.stringContaining(`Skipped admin-removed member ${memberId}`));
  });
  it.each(["PALMS", "SLIPS_AUDIT"] as const)("actual %s fetch after Undo reactivates", async type => {
    await remove();
    expect((await PATCH(action({ action: "undo" }), params())).status).toBe(200);
    await submit(type);
    expect(await member()).toMatchObject({ status: "ACTIVE", removedByAdminAt: null, removedByAdminReason: null, waitingForBni: false,
      droppedAt: historicalDrop });
  });
  it.each([
    ["PALMS", 10, 4, 10], ["SLIPS_AUDIT", 10, 4, 10],
    ["PALMS", 10, 5, 5], ["SLIPS_AUDIT", 10, 5, 5],
    ["PALMS", 5, 1, 1], ["SLIPS_AUDIT", 5, 1, 1],
  ] as const)("actual %s G50: %i active / %i matched leaves %i active", async (type, activeCount, matchedCount, expectedCount) => {
    await prisma.member.update({ where: { id: memberId }, data: { waitingForBni: false } });
    await prisma.member.createMany({ data: Array.from({ length: activeCount - 1 }, (_, i) => ({
      chapterId, firstName: `Fixture${i}`, lastName: "Member", email: `fixture-${i}@example.test`,
      company: "Local Fixture", category: "Test", joinDate: new Date("2020-01-01T00:00:00Z"), status: "ACTIVE" as const,
    })) });
    await submit(type, ["Nikunj Trivedi", ...Array.from({ length: matchedCount - 1 }, (_, i) => `Fixture${i} Member`)]);
    expect(await prisma.member.count({ where: { chapterId, status: "ACTIVE" } })).toBe(expectedCount);
  });
});
