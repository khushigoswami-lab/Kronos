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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createSeatingFixture, assignment, CHAPTER, ORDER, M1, M2, ROLE, VERSION } from "../../randomize/__tests__/seating-db-fixture";

const mocks = vi.hoisted(() => ({ prisma: {}, auth: vi.fn(), access: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: mocks.access }));
import { POST } from "../route";
import { POST as shuffle } from "../../randomize/route";

let fixture: ReturnType<typeof createSeatingFixture>;
const params = { params: Promise.resolve({ chapterId: CHAPTER, orderId: ORDER }) };
function request(body: unknown = { expectedUpdatedAt: VERSION }) {
  return new NextRequest(`http://localhost/api/chapters/${CHAPTER}/seating/${ORDER}/publish`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
}

beforeEach(() => {
  fixture = createSeatingFixture();
  Object.assign(mocks.prisma, fixture.client);
  mocks.auth.mockResolvedValue({ user: { id: "admin", role: "CHAPTER_ADMIN", planKeys: ["ppt"] } });
  mocks.access.mockResolvedValue(true);
});

afterEach(() => vi.restoreAllMocks());

describe("publish route validates the claimed draft", () => {
  it("publishes a valid draft and returns resolved members, roles and its new version", async () => {
    fixture.state.assignments = [assignment(1, M1), assignment(3, M2, { assignmentType: "ROLE_LOCKED", roleDefinitionId: ROLE })];
    const response = await POST(request(), params);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(fixture.state.order!.status).toBe("PUBLISHED");
    expect(body.data.status).toBe("PUBLISHED");
    expect(body.data.publishedAt).toBeTruthy();
    expect(body.data.updatedAt).not.toBe(VERSION);
    expect(body.data.assignments[0].member.id).toBe(M1);
    expect(body.data.assignments[1].role.id).toBe(ROLE);
  });

  it("records the publishing operator for audit", async () => {
    const response = await POST(request(), params);
    expect(response.status).toBe(200);
    expect(fixture.state.order!.publishedBy).toBe("admin");
  });

  it("retains the monotonic claimed timestamp when the clock has not advanced", async () => {
    vi.spyOn(Date, "now").mockReturnValue(new Date(VERSION).getTime());
    fixture.state.order!.updatedAt = new Date("2026-10-02T10:00:00.001Z");
    const response = await POST(request({ expectedUpdatedAt: "2026-10-02T10:00:00.001Z" }), params);
    expect(response.status).toBe(200);
    expect((await response.json()).data.updatedAt).toBe("2026-10-02T10:00:00.002Z");
    expect(fixture.state.order!.updatedAt.toISOString()).toBe("2026-10-02T10:00:00.002Z");
  });

  it("preserves member locks and distinct versions across shuffle and publish under a frozen clock", async () => {
    vi.spyOn(Date, "now").mockReturnValue(new Date(VERSION).getTime());
    const lockedPerson = assignment(1, M1, { assignmentType: "PERSON_LOCKED" });
    const lockedRole = assignment(3, M2, { assignmentType: "ROLE_LOCKED", roleDefinitionId: ROLE });
    fixture.state.assignments = [lockedPerson, lockedRole];
    const shuffled = await shuffle(new NextRequest(`http://localhost/api/chapters/${CHAPTER}/seating/${ORDER}/randomize`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ expectedUpdatedAt: VERSION }),
    }), params);
    expect(shuffled.status).toBe(200);
    const shuffledVersion = (await shuffled.json()).data.updatedAt;
    expect(shuffledVersion).toBe("2026-10-02T10:00:00.001Z");
    const response = await POST(request({ expectedUpdatedAt: shuffledVersion }), params);
    expect(response.status).toBe(200);
    expect((await response.json()).data.updatedAt).toBe("2026-10-02T10:00:00.002Z");
    expect(fixture.state.assignments.find(a => a.memberId === M1)).toEqual(lockedPerson);
    expect(fixture.state.assignments.find(a => a.memberId === M2)).toEqual(lockedRole);
  });

  it.each([{ assignments: [] }, { assignments: [assignment(1, null, { assignmentType: "EMPTY" })] }])("rejects a draft with no actual members", async ({ assignments }) => {
    fixture.state.assignments = assignments;
    const before = structuredClone(fixture.state);
    const response = await POST(request(), params);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/member/i);
    expect(fixture.state).toEqual(before);
  });

  it.each([
    ["repeated member", [assignment(1, M1), assignment(2, M1)]],
    ["repeated seat", [assignment(1, M1), assignment(1, M2)]],
    ["outside layout", [assignment(6, M1)]],
    ["foreign member", [assignment(1, "99999999-9999-4999-8999-999999999999")]],
    ["empty person lock", [assignment(1, null, { assignmentType: "PERSON_LOCKED" })]],
    ["empty role lock", [assignment(1, null, { assignmentType: "ROLE_LOCKED", roleDefinitionId: ROLE })]],
    ["role mismatch", [assignment(1, M1, { assignmentType: "ROLE_LOCKED", roleDefinitionId: ROLE })]],
  ] as const)("rejects a corrupted %s draft without publishing or replacing it", async (_name, assignments) => {
    fixture.state.assignments = [...assignments];
    const before = structuredClone(fixture.state);
    const response = await POST(request(), params);
    expect(response.status).toBe(400);
    expect(fixture.state).toEqual(before);
  });

  it("omits unused positions from the published member assignments", async () => {
    fixture.state.assignments.push(assignment(2, null, { assignmentType: "EMPTY" }));
    const response = await POST(request(), params);
    expect(response.status).toBe(200);
    expect(fixture.state.assignments).toEqual([assignment(1, M1)]);
  });

  it("validates assignments reread inside the claimed transaction", async () => {
    fixture.beforeTransaction(() => { fixture.state.assignments = [assignment(1, M1), assignment(2, M1)]; });
    const response = await POST(request(), params);
    expect(response.status).toBe(400);
    expect(fixture.state.order!.status).toBe("DRAFT");
    expect(fixture.state.order!.updatedAt.toISOString()).toBe(VERSION);
    expect(fixture.state.assignments).toEqual([assignment(1, M1), assignment(2, M1)]);
  });

  it("returns 409 if another operation published the draft before the claim", async () => {
    fixture.beforeTransaction(() => { fixture.state.order!.status = "PUBLISHED"; });
    const response = await POST(request(), params);
    expect(response.status).toBe(409);
    expect(fixture.state.order!.updatedAt.toISOString()).toBe(VERSION);
  });

  it("returns 409 when the expected draft version is stale", async () => {
    fixture.state.order!.updatedAt = new Date("2026-10-02T10:01:00.000Z");
    const before = structuredClone(fixture.state);
    const response = await POST(request(), params);
    expect(response.status).toBe(409);
    expect(fixture.state).toEqual(before);
  });

  it.each([undefined, "not-a-date"])("requires a valid expectedUpdatedAt token (%s)", async token => {
    const before = structuredClone(fixture.state);
    const response = await POST(request({ expectedUpdatedAt: token }), params);
    expect(response.status).toBe(400);
    expect(fixture.state).toEqual(before);
  });

  it("rejects already published orders before processing an absent token", async () => {
    fixture.state.order!.status = "PUBLISHED";
    const before = structuredClone(fixture.state);
    const response = await POST(request({}), params);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/DRAFT/);
    expect(fixture.state).toEqual(before);
  });

  it("returns 404 for an unknown order", async () => {
    fixture.state.order = null;
    const response = await POST(request(), params);
    expect(response.status).toBe(404);
  });

  it("enforces authentication and chapter access", async () => {
    const before = structuredClone(fixture.state);
    mocks.auth.mockResolvedValueOnce(null);
    expect((await POST(request(), params)).status).toBe(401);
    mocks.access.mockResolvedValueOnce(false);
    expect((await POST(request(), params)).status).toBe(403);
    expect(fixture.state).toEqual(before);
  });

  it("rejects a view-only LT member without publishing or altering the draft", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "reader", role: "LT_MEMBER", memberId: M1, planKeys: ["ppt"] } });
    const before = structuredClone(fixture.state);
    const response = await POST(request(), params);
    expect(response.status).toBe(403);
    expect(fixture.state).toEqual(before);
  });

  it("allows the current chapter showrunner to publish", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "showrunner", role: "LT_MEMBER", memberId: M1, planKeys: ["ppt"] } });
    fixture.state.roles[0].slug = "showrunner";
    fixture.state.designations[0].memberId = M1;
    const response = await POST(request(), params);
    expect(response.status).toBe(200);
    expect(fixture.state.order!.status).toBe("PUBLISHED");
    expect(fixture.state.order!.publishedBy).toBe("showrunner");
  });
});
