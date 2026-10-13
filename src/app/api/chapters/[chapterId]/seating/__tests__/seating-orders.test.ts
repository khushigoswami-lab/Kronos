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
// Unit tests for:
//   GET  /api/chapters/:chapterId/seating/orders  (list PUBLISHED orders, paginated)
//   POST /api/chapters/:chapterId/seating?from=<orderId>  (clone specific published order)
//
// Mocking pattern follows route.test.ts in the same directory.

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import type { Session } from "next-auth";
import type { Chapter, SeatingOrder, SeatingOrderStatus } from "@prisma/client";

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: {
      findUnique: vi.fn(),
    },
    seatingOrder: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
      count: vi.fn(),
    },
    seatingAssignment: {
      createMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    member: { findMany: vi.fn() },
    seatingLayoutDefaults: { findUnique: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/chapter-api-access", () => ({
  userMayAccessChapterRoute: vi.fn(async (user, chapterId) =>
    user?.role === "SUPER_ADMIN" || user?.chapterId === chapterId),
}));

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { GET as ordersGET } from "../orders/route";
import { POST } from "../route";
import { createSeatingFixture } from "../[orderId]/randomize/__tests__/seating-db-fixture";

// ── Helpers ───────────────────────────────────────────────────────────────────

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ORDER_ID_1 = "11111111-1111-4111-8111-111111111111";
const ORDER_ID_2 = "22222222-2222-4222-8222-222222222222";
const MEMBER_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

function adminSession(chapterId = CHAPTER_ID): Session {
  return {
    user: {
      id: "user-1",
      role: "CHAPTER_ADMIN",
      chapterId,
      email: "test@test.com",
      firstName: "Test",
      lastName: "User",
      planKeys: ["ppt"],
    },
    expires: "2099-01-01",
  } as unknown as Session;
}

function makeRequest(method: string, url: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { "content-type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

const mockChapter = { id: CHAPTER_ID, name: "Kronos Test Chapter" } as unknown as Chapter;

const mockPublishedOrder1 = {
  id: ORDER_ID_1,
  chapterId: CHAPTER_ID,
  status: "PUBLISHED" as SeatingOrderStatus,
  monthLabel: "June 2026",
  publishedAt: new Date("2026-06-01T10:00:00Z"),
  publishedBy: null,
  createdAt: new Date("2026-06-01T09:00:00Z"),
  updatedAt: new Date("2026-06-01T10:00:00Z"),
  _count: { assignments: 45 },
} as unknown as SeatingOrder & { _count: { assignments: number } };

const mockPublishedOrder2 = {
  id: ORDER_ID_2,
  chapterId: CHAPTER_ID,
  status: "PUBLISHED" as SeatingOrderStatus,
  monthLabel: "May 2026",
  publishedAt: new Date("2026-05-01T10:00:00Z"),
  publishedBy: null,
  createdAt: new Date("2026-05-01T09:00:00Z"),
  updatedAt: new Date("2026-05-01T10:00:00Z"),
  _count: { assignments: 43 },
} as unknown as SeatingOrder & { _count: { assignments: number } };

// A published order WITH assignments (for clone tests)
const mockPublishedWithAssignments = {
  ...mockPublishedOrder1,
  _count: undefined,
  assignments: [
    {
      id: "assign-1",
      orderId: ORDER_ID_1,
      seatNumber: 1,
      assignmentType: "PERSON_LOCKED",
      memberId: MEMBER_ID,
      roleDefinitionId: null,
      isVisitorAnchor: false,
    },
    {
      id: "assign-2",
      orderId: ORDER_ID_1,
      seatNumber: 2,
      assignmentType: "FREE",
      memberId: null,
      roleDefinitionId: null,
      isVisitorAnchor: false,
    },
  ],
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
  vi.mocked(prisma.seatingLayoutDefaults.findUnique).mockResolvedValue(null);
  vi.mocked(prisma.member.findMany).mockResolvedValue([
    { id: MEMBER_ID, status: "ACTIVE", firstName: "Alice", lastName: "Smith", email: "alice@example.com" },
  ] as never);
  vi.mocked(prisma.$queryRaw).mockResolvedValue([{ id: CHAPTER_ID }]);
  vi.mocked(prisma.$transaction).mockImplementation(async (callback: unknown) =>
    (callback as (tx: typeof prisma) => Promise<unknown>)(prisma) as never);
  vi.mocked(prisma.seatingOrder.create).mockImplementation((args) => Promise.resolve({
    ...mockPublishedOrder1, id: "new-draft-id", status: "DRAFT", publishedAt: null,
    monthLabel: args.data.monthLabel ?? null,
    assignments: (args.data.assignments as { create: { memberId: string }[] }).create.map((assignment) => ({
      ...assignment, id: "new-assignment", orderId: "new-draft-id",
      member: { id: assignment.memberId, firstName: "Alice", lastName: "Smith" },
      roleDefinition: null,
    })),
  }) as never);
});

// ── GET /seating/orders ───────────────────────────────────────────────────────

describe("GET /api/chapters/:chapterId/seating/orders", () => {
  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue(mockChapter as any);
  });

  it("returns only PUBLISHED orders, newest first", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findMany as any).mockResolvedValue([
      mockPublishedOrder1,
      mockPublishedOrder2,
    ]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.count as any).mockResolvedValue(2);

    const req = makeRequest(
      "GET",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/orders`
    );
    const res = await ordersGET(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data).toHaveLength(2);
    // Newest first (ORDER_ID_1 has publishedAt 2026-06-01, ORDER_ID_2 has 2026-05-01)
    expect(json.data[0].id).toBe(ORDER_ID_1);
    expect(json.data[1].id).toBe(ORDER_ID_2);
    // All should be PUBLISHED
    expect(json.data.every((o: { status: string }) => o.status === "PUBLISHED")).toBe(true);
    expect(prisma.seatingOrder.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { chapterId: CHAPTER_ID, status: "PUBLISHED" },
      orderBy: { publishedAt: "desc" },
    }));
  });

  it("paginates correctly and returns pagination meta", async () => {
    // Simulate page=2, limit=1 → only one order returned, total=2
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findMany as any).mockResolvedValue([
      mockPublishedOrder2,
    ]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.count as any).mockResolvedValue(2);

    const req = makeRequest(
      "GET",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/orders?page=2&limit=1`
    );
    const res = await ordersGET(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data).toHaveLength(1);
    expect(json.pagination).toMatchObject({
      page: 2,
      limit: 1,
      total: 2,
      totalPages: 2,
    });
    expect(prisma.seatingOrder.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 1, take: 1 }));
  });

  it("returns 401 if unauthenticated", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(null);

    const req = makeRequest(
      "GET",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/orders`
    );
    const res = await ordersGET(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });

    expect(res.status).toBe(401);
  });
});

// ── POST /seating?from=<orderId> ──────────────────────────────────────────────

describe("POST /api/chapters/:chapterId/seating?from=<orderId>", () => {
  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue(mockChapter as any);
  });

  it("clones the specified published order into a new DRAFT", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findUnique as any).mockResolvedValue(
      mockPublishedWithAssignments
    );

    const req = makeRequest(
      "POST",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating?from=${ORDER_ID_1}`,
      {}
    );
    const res = await POST(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.data.status).toBe("DRAFT");
    expect(json.data.assignments).toEqual([{
      seatNumber: 1, assignmentType: "PERSON_LOCKED", isVisitorAnchor: false,
      member: { id: MEMBER_ID, firstName: "Alice", lastName: "Smith" }, role: null,
    }]);
    expect(prisma.seatingOrder.findUnique).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: ORDER_ID_1, chapterId: CHAPTER_ID, status: "PUBLISHED" },
    }));
    expect(prisma.$queryRaw).toHaveBeenCalledOnce();
  });

  it("returns 404 if orderId not found or not PUBLISHED", async () => {
    // findUnique returns null (order doesn't exist or not PUBLISHED for this chapter)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findUnique as any).mockResolvedValue(null);

    const req = makeRequest(
      "POST",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating?from=nonexistent-id`,
      {}
    );
    const res = await POST(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(404);
    expect(json.error).toBeTruthy();
  });

  it("preserves monthLabel from source order", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findUnique as any).mockResolvedValue(
      mockPublishedWithAssignments
    );

    const req = makeRequest(
      "POST",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating?from=${ORDER_ID_1}`,
      {}
    );
    const res = await POST(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.data.monthLabel).toBe("June 2026");
  });

  it("requires the current draft version when replacing an existing draft by clone", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst as any).mockResolvedValue({
      id: "existing-draft",
    });
    vi.mocked(prisma.seatingOrder.findUnique).mockResolvedValue(mockPublishedWithAssignments as never);

    const req = makeRequest(
      "POST",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating?from=${ORDER_ID_1}`,
      {}
    );
    const res = await POST(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.error).toMatch(/version.*missing|version.*invalid/i);
    expect(prisma.seatingAssignment.deleteMany).not.toHaveBeenCalled();
    expect(prisma.seatingOrder.create).not.toHaveBeenCalled();
  });

  it("replaces an existing draft from published history using its matching version", async () => {
    const fixture = createSeatingFixture();
    fixture.state.roster.push({ id: MEMBER_ID, chapterId: CHAPTER_ID, status: "ACTIVE",
      firstName: "Alice", lastName: "Smith", email: "alice@example.com" });
    fixture.state.publishedOrders.push({ ...fixture.state.order!, id: ORDER_ID_1, chapterId: CHAPTER_ID, status: "PUBLISHED", monthLabel: "June 2026", assignments: [{ seatNumber: 1, assignmentType: "PERSON_LOCKED", memberId: MEMBER_ID, roleDefinitionId: null, isVisitorAnchor: false }] });
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue({ id: fixture.state.order!.id } as never);
    vi.mocked(prisma.seatingOrder.findUnique).mockResolvedValue(mockPublishedWithAssignments as never);
    vi.mocked(prisma.$transaction).mockImplementation(async (callback: unknown) =>
      fixture.client.$transaction(callback as (tx: unknown) => Promise<unknown>) as never);

    const res = await POST(makeRequest("POST", `http://localhost/api/chapters/${CHAPTER_ID}/seating?from=${ORDER_ID_1}`,
      { expectedUpdatedAt: fixture.state.order!.updatedAt.toISOString() }), { params: Promise.resolve({ chapterId: CHAPTER_ID }) });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data.monthLabel).toBe("June 2026");
    expect(fixture.state.assignments).toEqual([{
      seatNumber: 1, assignmentType: "PERSON_LOCKED", memberId: MEMBER_ID,
      roleDefinitionId: null, isVisitorAnchor: false,
    }]);
    expect(prisma.seatingOrder.create).not.toHaveBeenCalled();
    expect(mockPublishedWithAssignments.assignments).toHaveLength(2);
  });

  it("rejects a stale clone without changing the existing draft", async () => {
    const fixture = createSeatingFixture();
    const before = structuredClone(fixture.state);
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue({ id: fixture.state.order!.id } as never);
    vi.mocked(prisma.seatingOrder.findUnique).mockResolvedValue(mockPublishedWithAssignments as never);
    vi.mocked(prisma.$transaction).mockImplementation(async (callback: unknown) =>
      fixture.client.$transaction(callback as (tx: unknown) => Promise<unknown>) as never);

    const res = await POST(makeRequest("POST", `http://localhost/api/chapters/${CHAPTER_ID}/seating?from=${ORDER_ID_1}`,
      { expectedUpdatedAt: "2026-10-01T10:00:00.000Z" }), { params: Promise.resolve({ chapterId: CHAPTER_ID }) });

    expect(res.status).toBe(409);
    expect(fixture.state).toEqual(before);
    expect(prisma.seatingOrder.create).not.toHaveBeenCalled();
  });
});
