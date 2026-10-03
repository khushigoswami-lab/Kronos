// Domain fixtures stub the policy boundary; live policy is exercised by the owned PG suite.
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: vi.fn(async (session: { user?: { id: string; role: string; memberId?: string | null } } | null, chapterId: string, action: string) => {
    if (!session?.user) return { ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) };
    const { userMayAccessChapterRoute } = await import("@/lib/chapter-api-access");
    const { userMayEditSeating } = await import("@/lib/seating/seating-access");
    const allowed = action === "seating.edit"
      ? await userMayEditSeating(session.user, chapterId)
      : await userMayAccessChapterRoute(session.user, chapterId);
    if (!allowed) return { ok: false, response: Response.json({ error: "Forbidden" }, { status: 403 }) };
    return { ok: true, actor: { userId: session.user.id, chapterId } };
  }),
}));
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createSeatingFixture, assignment, CHAPTER, ORDER, M1, M2, M3, ROLE, VERSION } from "./seating-db-fixture";

const mocks = vi.hoisted(() => ({ prisma: {}, auth: vi.fn(), access: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: mocks.access }));
import { POST } from "../route";

let fixture: ReturnType<typeof createSeatingFixture>;
const params = { params: Promise.resolve({ chapterId: CHAPTER, orderId: ORDER }) };
function request(body: unknown = { expectedUpdatedAt: VERSION }) {
  return new NextRequest(`http://localhost/api/chapters/${CHAPTER}/seating/${ORDER}/randomize`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
}

beforeEach(() => {
  fixture = createSeatingFixture();
  Object.assign(mocks.prisma, fixture.client);
  mocks.auth.mockResolvedValue({ user: { id: "admin", role: "CHAPTER_ADMIN", planKeys: ["ppt"] } });
  mocks.access.mockResolvedValue(true);
});

describe("shuffle route guarded members-only persistence", () => {
  it("persists every genuine active member from a sparse draft and returns resolved identities", async () => {
    const response = await POST(request(), params);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(fixture.state.assignments.map(a => a.memberId).sort()).toEqual([M1, M2, M3]);
    expect(body.data.assignments.map((a: { member: { id: string } }) => a.member.id).sort()).toEqual([M1, M2, M3]);
    expect(body.data.updatedAt).not.toBe(VERSION);
    expect(body.data.assignments.every((a: { isVisitorAnchor: boolean }) => !a.isVisitorAnchor)).toBe(true);
  });

  it("excludes legacy placeholder roster rows without modifying or deleting the member records", async () => {
    fixture.state.roster.push({ ...fixture.state.roster[0], id: "55555555-5555-4555-8555-555555555555", email: "old.seating.placeholder" });
    const rosterBefore = structuredClone(fixture.state.roster);
    const response = await POST(request(), params);
    expect(response.status).toBe(200);
    expect(fixture.state.assignments.map(a => a.memberId).sort()).toEqual([M1, M2, M3]);
    expect(fixture.state.roster).toEqual(rosterBefore);
  });

  it("recovers unassigned legacy free and visitor rows using the complete layout", async () => {
    fixture.state.assignments = [assignment(1, null), assignment(2, null, { isVisitorAnchor: true })];
    const response = await POST(request(), params);
    expect(response.status).toBe(200);
    expect(fixture.state.assignments.map(a => a.memberId).sort()).toEqual([M1, M2, M3]);
    expect(fixture.state.assignments.every(a => !a.isVisitorAnchor && a.memberId !== null)).toBe(true);
  });

  it("resolves and preserves a valid explicit role lock", async () => {
    fixture.state.assignments = [assignment(3, M2, { assignmentType: "ROLE_LOCKED", roleDefinitionId: ROLE })];
    const response = await POST(request(), params);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(fixture.state.assignments.find(a => a.seatNumber === 3)).toEqual(assignment(3, M2, { assignmentType: "ROLE_LOCKED", roleDefinitionId: ROLE }));
    expect(body.data.assignments.find((a: { seatNumber: number }) => a.seatNumber === 3).role.id).toBe(ROLE);
  });

  it.each([undefined, "not-a-date"])("rejects a missing or invalid expectedUpdatedAt token (%s)", async token => {
    const before = structuredClone(fixture.state);
    const response = await POST(request({ expectedUpdatedAt: token }), params);
    expect(response.status).toBe(400);
    expect(fixture.state).toEqual(before);
  });

  it("rejects preserveLocked false with the draft intact", async () => {
    fixture.state.assignments = [assignment(1, M1, { assignmentType: "PERSON_LOCKED" })];
    const before = structuredClone(fixture.state);
    const response = await POST(request({ expectedUpdatedAt: VERSION, preserveLocked: false }), params);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/lock/i);
    expect(fixture.state).toEqual(before);
  });

  it("rejects insufficient capacity without replacing the draft", async () => {
    fixture.state.layout = { ltSeats: 2, innerPerSide: 0, middlePerSide: 0, outerPerSide: 0 };
    const before = structuredClone(fixture.state);
    const response = await POST(request(), params);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/3.*members.*2.*seats/i);
    expect(fixture.state).toEqual(before);
  });

  it("rejects duplicate active roster IDs without replacing the draft", async () => {
    fixture.state.roster.push({ ...fixture.state.roster[0] });
    const before = structuredClone(fixture.state);
    const response = await POST(request(), params);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/duplicate/i);
    expect(fixture.state).toEqual(before);
  });

  it("rejects a legacy empty person lock with a recovery message and the draft intact", async () => {
    fixture.state.assignments = [assignment(1, null, { assignmentType: "PERSON_LOCKED" })];
    const before = structuredClone(fixture.state);
    const response = await POST(request(), params);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/seat 1.*(unlock|clear|member)/i);
    expect(fixture.state).toEqual(before);
  });

  it("rejects fixed adjacent avoidance locks without replacing the draft", async () => {
    fixture.state.assignments = [assignment(1, M1, { assignmentType: "PERSON_LOCKED" }), assignment(2, M2, { assignmentType: "PERSON_LOCKED" })];
    fixture.state.avoidancePairs = [{ memberAId: M1, memberBId: M2 }];
    const before = structuredClone(fixture.state);
    const response = await POST(request(), params);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/locked.*adjacent/i);
    expect(fixture.state).toEqual(before);
  });

  it("returns 409 for a stale draft and preserves the latest assignments", async () => {
    fixture.state.order!.updatedAt = new Date("2026-10-02T10:01:00.000Z");
    fixture.state.assignments = [assignment(2, M2)];
    const before = structuredClone(fixture.state);
    const response = await POST(request(), params);
    expect(response.status).toBe(409);
    expect(fixture.state).toEqual(before);
  });

  it("preserves another edit committed after shuffle validation but before replacement", async () => {
    fixture.beforeTransaction(count => {
      if (count === 2) {
        fixture.state.order!.updatedAt = new Date("2026-10-02T10:01:00.000Z");
        fixture.state.assignments = [assignment(2, M2)];
      }
    });
    const response = await POST(request(), params);
    expect(response.status).toBe(409);
    expect(fixture.state.assignments).toEqual([assignment(2, M2)]);
    expect(fixture.state.order!.updatedAt.toISOString()).toBe("2026-10-02T10:01:00.000Z");
  });

  it("returns 409 when a member becomes active after the roster snapshot without replacing the draft", async () => {
    const joiningId = "77777777-7777-4777-8777-777777777777";
    fixture.state.roster.push({ ...fixture.state.roster[0], id: joiningId, email: "joining@example.com", status: "INACTIVE" });
    const originalAssignments = structuredClone(fixture.state.assignments);
    fixture.beforeTransaction(count => {
      if (count === 2) fixture.state.roster.find(member => member.id === joiningId)!.status = "ACTIVE";
    });
    const response = await POST(request(), params);
    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatch(/(roster|members).*chang/i);
    expect(fixture.state.assignments).toEqual(originalAssignments);
    expect(fixture.state.order!.updatedAt.toISOString()).toBe(VERSION);
    expect(fixture.state.roster.find(member => member.id === joiningId)!.status).toBe("ACTIVE");
  });

  it("accepts an unchanged roster snapshot in a different read order and saves every member", async () => {
    fixture.beforeTransaction(count => { if (count === 2) fixture.state.roster.reverse(); });
    const response = await POST(request(), params);
    expect(response.status).toBe(200);
    expect(fixture.state.assignments.map(a => a.memberId).sort()).toEqual([M1, M2, M3]);
  });

  it("revalidates a role that loses its holder before persistence and keeps the draft intact", async () => {
    fixture.state.assignments = [assignment(3, M2, { assignmentType: "ROLE_LOCKED", roleDefinitionId: ROLE })];
    fixture.beforeTransaction(count => { if (count === 2) fixture.state.designations = []; });
    const response = await POST(request(), params);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/no active member/i);
    expect(fixture.state.assignments).toEqual([assignment(3, M2, { assignmentType: "ROLE_LOCKED", roleDefinitionId: ROLE })]);
    expect(fixture.state.order!.updatedAt.toISOString()).toBe(VERSION);
  });

  it("rejects a published order before processing an absent token", async () => {
    fixture.state.order!.status = "PUBLISHED";
    const before = structuredClone(fixture.state);
    const response = await POST(request({}), params);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/DRAFT/);
    expect(fixture.state).toEqual(before);
  });

  it("enforces authentication and chapter access before touching the draft", async () => {
    const before = structuredClone(fixture.state);
    mocks.auth.mockResolvedValueOnce(null);
    expect((await POST(request(), params)).status).toBe(401);
    mocks.access.mockResolvedValueOnce(false);
    expect((await POST(request(), params)).status).toBe(403);
    expect(fixture.state).toEqual(before);
  });

  it("rejects a view-only LT member without altering the draft", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "reader", role: "LT_MEMBER", memberId: M1, planKeys: ["ppt"] } });
    const before = structuredClone(fixture.state);
    const response = await POST(request(), params);
    expect(response.status).toBe(403);
    expect(fixture.state).toEqual(before);
  });

  it("allows the current chapter showrunner to shuffle", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "showrunner", role: "LT_MEMBER", memberId: M1, planKeys: ["ppt"] } });
    fixture.state.roles[0].slug = "showrunner";
    fixture.state.designations[0].memberId = M1;
    const response = await POST(request(), params);
    expect(response.status).toBe(200);
    expect(fixture.state.assignments.map(a => a.memberId).sort()).toEqual([M1, M2, M3]);
  });
});
