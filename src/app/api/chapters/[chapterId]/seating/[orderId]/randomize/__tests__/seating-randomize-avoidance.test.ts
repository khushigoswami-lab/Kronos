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
import { arePhysicallyAdjacent } from "@/lib/seating/seat-layout";
import { createSeatingFixture, assignment, CHAPTER, ORDER, M1, M2, VERSION } from "./seating-db-fixture";

const mocks = vi.hoisted(() => ({ prisma: {}, auth: vi.fn(), access: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: mocks.access }));
import { POST } from "../route";

let fixture: ReturnType<typeof createSeatingFixture>;
const params = { params: Promise.resolve({ chapterId: CHAPTER, orderId: ORDER }) };
function request() {
  return new NextRequest(`http://localhost/api/chapters/${CHAPTER}/seating/${ORDER}/randomize`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ expectedUpdatedAt: VERSION, preserveLocked: true }),
  });
}

beforeEach(() => {
  fixture = createSeatingFixture();
  Object.assign(mocks.prisma, fixture.client);
  mocks.auth.mockResolvedValue({ user: { id: "admin", role: "CHAPTER_ADMIN", planKeys: ["ppt"] } });
  mocks.access.mockResolvedValue(true);
});

describe("shuffle route enforces the chapter avoidance rules", () => {
  it("persists an avoidance pair in physically separate positions", async () => {
    fixture.state.avoidancePairs = [{ memberAId: M1, memberBId: M2 }];
    const response = await POST(request(), params);
    expect(response.status).toBe(200);
    const seatA = fixture.state.assignments.find(a => a.memberId === M1)!.seatNumber;
    const seatB = fixture.state.assignments.find(a => a.memberId === M2)!.seatNumber;
    expect(arePhysicallyAdjacent(seatA, seatB, fixture.state.layout)).toBe(false);
  });

  it("moves the unlocked partner while preserving a locked member", async () => {
    fixture.state.assignments = [assignment(1, M1, { assignmentType: "PERSON_LOCKED" })];
    fixture.state.avoidancePairs = [{ memberAId: M1, memberBId: M2 }];
    const response = await POST(request(), params);
    expect(response.status).toBe(200);
    expect(fixture.state.assignments.find(a => a.memberId === M1)!.seatNumber).toBe(1);
    const seatB = fixture.state.assignments.find(a => a.memberId === M2)!.seatNumber;
    expect([4, 5]).toContain(seatB);
  });

  it("leaves the draft unchanged when every possible placement violates avoidance", async () => {
    fixture.state.layout = { ltSeats: 2, innerPerSide: 0, middlePerSide: 0, outerPerSide: 0 };
    fixture.state.roster = fixture.state.roster.slice(0, 2);
    fixture.state.avoidancePairs = [{ memberAId: M1, memberBId: M2 }];
    const before = structuredClone(fixture.state);
    const response = await POST(request(), params);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/cannot satisfy seating constraints/i);
    expect(fixture.state).toEqual(before);
  });
});
