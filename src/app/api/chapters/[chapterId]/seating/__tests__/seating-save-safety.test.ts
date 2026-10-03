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
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  chapter: { findUnique: vi.fn() },
  seatingOrder: { findUnique: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn(), update: vi.fn(), create: vi.fn(), delete: vi.fn(), deleteMany: vi.fn() },
  seatingAssignment: { deleteMany: vi.fn(), createMany: vi.fn() },
  member: { findMany: vi.fn() }, roleDefinition: { findMany: vi.fn() },
  chapterDesignation: { findMany: vi.fn() }, seatingLayoutDefaults: { findUnique: vi.fn() },
  $queryRaw: vi.fn(), $transaction: vi.fn(),
}));
const mockAuth = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: mocks }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: vi.fn(async () => true) }));
import { PUT, DELETE } from "../[orderId]/route";

const chapterId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const orderId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const memberId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const updatedAt = new Date("2026-10-02T10:49:17.364Z");
const member = { id: memberId, firstName: "Alice", lastName: "Smith", email: "alice@example.com", status: "ACTIVE" };
const assignment = { seatNumber: 4, assignmentType: "PERSON_LOCKED", memberId, roleDefinitionId: null, isVisitorAnchor: false };
const order = { id: orderId, chapterId, status: "DRAFT", monthLabel: null, updatedAt, publishedAt: null, assignments: [] };

async function save(assignments = [assignment], stamp = updatedAt.toISOString()) {
  return PUT(new NextRequest(`http://localhost/api/chapters/${chapterId}/seating/${orderId}`, {
    method: "PUT", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ expectedUpdatedAt: stamp, assignments }),
  }), { params: Promise.resolve({ chapterId, orderId }) });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockAuth.mockResolvedValue({ user: { id: "admin", role: "SUPER_ADMIN" } });
  mocks.chapter.findUnique.mockResolvedValue({ id: chapterId });
  mocks.seatingOrder.findUnique.mockResolvedValue(order);
  mocks.seatingOrder.updateMany.mockResolvedValue({ count: 1 });
  mocks.seatingOrder.delete.mockResolvedValue(order);
  mocks.seatingOrder.deleteMany.mockResolvedValue({ count: 1 });
  mocks.member.findMany.mockResolvedValue([member]);
  mocks.roleDefinition.findMany.mockResolvedValue([]);
  mocks.chapterDesignation.findMany.mockResolvedValue([]);
  mocks.seatingLayoutDefaults.findUnique.mockResolvedValue({ ltSeats: 3, innerPerSide: 1, middlePerSide: 0, outerPerSide: 0 });
  mocks.$queryRaw.mockResolvedValue([{ id: chapterId }]);
  mocks.$transaction.mockImplementation(async (callback: (tx: typeof mocks) => unknown) => callback(mocks));
  mocks.seatingOrder.update.mockImplementation(async ({ data }: { data: { updatedAt?: Date; assignments?: { create: typeof assignment[] } } }) => ({
    ...order, updatedAt: data.updatedAt ?? new Date(Date.now()), assignments: (data.assignments?.create ?? [assignment]).map((a) => ({ ...a, member, roleDefinition: null })),
  }));
});

describe("save validates before assignment replacement", () => {
  it("rejects a foreign or missing member without deleting the draft", async () => {
    mocks.member.findMany.mockResolvedValue([]);
    const response = await save();
    expect(response.status).toBe(400);
    expect(mocks.seatingAssignment.deleteMany).not.toHaveBeenCalled();
  });
  it("rejects a stale draft without deleting any assignments", async () => {
    mocks.seatingOrder.updateMany.mockResolvedValue({ count: 0 });
    const response = await save();
    expect(response.status).toBe(409);
    expect(mocks.seatingAssignment.deleteMany).not.toHaveBeenCalled();
  });
  it("rejects a position outside the configured layout", async () => {
    const response = await save([{ ...assignment, seatNumber: 99 }]);
    expect(response.status).toBe(400);
    expect(mocks.seatingAssignment.deleteMany).not.toHaveBeenCalled();
  });
  it("returns resolved identities and an updated version on a valid save", async () => {
    const response = await save();
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.data.assignments[0]).toMatchObject({ member: { id: memberId }, role: null, assignmentType: "PERSON_LOCKED" });
    expect(payload.data.updatedAt).toEqual(expect.any(String));
    expect(mocks.seatingAssignment.deleteMany).toHaveBeenCalledOnce();
  });
  it("rejects writes from a chapter member with a view-only role", async () => {
    mockAuth.mockResolvedValue({ user: { id: "member-user", role: "LT_MEMBER", chapterId, planKeys: ["ppt"] } });
    const response = await save();
    expect(response.status).toBe(403);
    expect(mocks.seatingAssignment.deleteMany).not.toHaveBeenCalled();
  });
  it("retains the incremented timestamp when the wall clock does not advance", async () => {
    vi.spyOn(Date, "now").mockReturnValue(updatedAt.getTime());
    try {
      const response = await save();
      const payload = await response.json();
      expect(payload.data.updatedAt).toBe(new Date(updatedAt.getTime() + 1).toISOString());
    } finally { vi.restoreAllMocks(); }
  });
  it("a reset cannot delete an order published or edited after it was read", async () => {
    mocks.seatingOrder.deleteMany.mockResolvedValue({ count: 0 });
    const response = await DELETE(new NextRequest(`http://localhost/api/chapters/${chapterId}/seating/${orderId}`, {
      method: "DELETE", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expectedUpdatedAt: updatedAt.toISOString() }),
    }), { params: Promise.resolve({ chapterId, orderId }) });
    expect(response.status).toBe(409);
    expect(mocks.seatingOrder.delete).not.toHaveBeenCalled();
  });
});
