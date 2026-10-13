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
// Unit tests for SeatingOrder CRUD API endpoints.
//
// These tests use vi.mock to isolate from the real DB and auth system.
// They test the HTTP handler logic: status codes, response shapes, guard clauses.

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import type { Session } from "next-auth";
import type { Chapter, SeatingOrder, SeatingOrderStatus } from "@prisma/client";

// ── Mocks (hoisted before imports that reference them) ───────────────────────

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
      deleteMany: vi.fn(),
    },
    seatingAssignment: {
      createMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    member: { findMany: vi.fn() },
    seatingArrangement: { findMany: vi.fn() },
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
import { GET as listGET, POST } from "../route";
import { GET as singleGET, PUT, DELETE } from "../[orderId]/route";
import { createSeatingFixture } from "../[orderId]/randomize/__tests__/seating-db-fixture";

// ── Helpers ──────────────────────────────────────────────────────────────────

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ORDER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const MEMBER_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

/** Build a mock admin session belonging to this chapter */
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

function makeRequest(
  method: string,
  url: string,
  body?: unknown
): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { "content-type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

// Minimal mock chapter — cast to avoid needing all Prisma fields in tests
const mockChapter = { id: CHAPTER_ID, name: "Kronos Test Chapter" } as unknown as Chapter;

// Typed mock data for SeatingOrder
const mockDraftOrder = {
  id: ORDER_ID,
  chapterId: CHAPTER_ID,
  status: "DRAFT" as SeatingOrderStatus,
  monthLabel: null,
  publishedAt: null,
  publishedBy: null,
  createdAt: new Date("2026-04-25T00:00:00Z"),
  updatedAt: new Date("2026-04-25T00:00:00Z"),
  assignments: [],
} as unknown as SeatingOrder & { assignments: unknown[] };

const mockPublishedOrder = {
  ...mockDraftOrder,
  id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  status: "PUBLISHED" as SeatingOrderStatus,
  publishedAt: new Date("2026-04-20T00:00:00Z"),
  assignments: [
    {
      id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      orderId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      seatNumber: 1,
      assignmentType: "PERSON_LOCKED",
      memberId: MEMBER_ID,
      member: { id: MEMBER_ID, firstName: "Alice", lastName: "Smith" },
      roleDefinitionId: null,
      roleDefinition: null,
      isVisitorAnchor: false,
    },
    {
      id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
      orderId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      seatNumber: 2,
      assignmentType: "FREE",
      memberId: null,
      member: null,
      roleDefinitionId: null,
      roleDefinition: null,
      isVisitorAnchor: false,
    },
  ],
} as unknown as SeatingOrder & { assignments: unknown[] };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(prisma.seatingArrangement.findMany).mockResolvedValue([]);
  vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
  vi.mocked(prisma.seatingLayoutDefaults.findUnique).mockResolvedValue(null);
  vi.mocked(prisma.member.findMany).mockResolvedValue([
    { id: MEMBER_ID, firstName: "Alice", lastName: "Smith", status: "ACTIVE", email: "alice@example.com" },
  ] as never);
  vi.mocked(prisma.$queryRaw).mockResolvedValue([{ id: CHAPTER_ID }]);
  vi.mocked(prisma.$transaction).mockImplementation(async (callback: unknown) =>
    (callback as (tx: typeof prisma) => Promise<unknown>)(prisma) as never);
  vi.mocked(prisma.seatingOrder.findUnique).mockImplementation(({ where }) =>
    Promise.resolve(where.id === mockPublishedOrder.id ? mockPublishedOrder : mockDraftOrder) as never);
  vi.mocked(prisma.seatingOrder.create).mockImplementation((args) => Promise.resolve({
    ...mockDraftOrder,
    monthLabel: args.data.monthLabel ?? null,
    assignments: (args.data.assignments as { create: { memberId: string }[] }).create.map((assignment) => ({
      ...assignment, id: "new-assignment", orderId: ORDER_ID,
      member: { id: assignment.memberId, firstName: "Alice", lastName: "Smith" },
      roleDefinition: null,
    })),
  }) as never);
});

// ── List route tests (GET + POST on /seating) ────────────────────────────────

describe("GET /api/chapters/:chapterId/seating", () => {
  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue(mockChapter as any);
  });

  it("returns { draft, published } structure", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst as any)
      .mockResolvedValueOnce(mockDraftOrder)
      .mockResolvedValueOnce(mockPublishedOrder);

    const req = makeRequest("GET", `http://localhost/api/chapters/${CHAPTER_ID}/seating`);
    const res = await listGET(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toHaveProperty("draft");
    expect(json).toHaveProperty("published");
    expect(json.draft).not.toBeNull();
    expect(json.published).not.toBeNull();
  });

  it("returns null for draft when no draft exists", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst as any)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(mockPublishedOrder);

    const req = makeRequest("GET", `http://localhost/api/chapters/${CHAPTER_ID}/seating`);
    const res = await listGET(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.draft).toBeNull();
    expect(json.published).not.toBeNull();
  });

  it("returns 401 when not authenticated", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(null);

    const req = makeRequest("GET", `http://localhost/api/chapters/${CHAPTER_ID}/seating`);
    const res = await listGET(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });

    expect(res.status).toBe(401);
  });

  it("returns 404 when chapter does not exist", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue(null as any);

    const req = makeRequest("GET", `http://localhost/api/chapters/${CHAPTER_ID}/seating`);
    const res = await listGET(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });

    expect(res.status).toBe(404);
  });
});

describe("POST /api/chapters/:chapterId/seating", () => {
  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue(mockChapter as any);
  });

  it("creates empty DRAFT and returns 201 with status: DRAFT", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.create as any).mockResolvedValue(mockDraftOrder);

    const req = makeRequest("POST", `http://localhost/api/chapters/${CHAPTER_ID}/seating`, {});
    const res = await POST(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.data.status).toBe("DRAFT");
  });

  it("POST with ?from=published clones member positions and drops empty positions", async () => {
    // First findFirst call is the draft-existence guard (returns null = no existing draft)
    // Second findFirst call fetches the published order to seed from
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst as any).mockResolvedValueOnce(null);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst as any).mockResolvedValueOnce(mockPublishedOrder);

    const req = makeRequest(
      "POST",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating?from=published`,
      {}
    );
    const res = await POST(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.data.status).toBe("DRAFT");
    expect(json.data.assignments).toEqual([{
      seatNumber: 1, assignmentType: "PERSON_LOCKED", isVisitorAnchor: false,
      member: { id: MEMBER_ID, firstName: "Alice", lastName: "Smith" }, role: null,
    }]);
    expect(json.data.updatedAt).toBe("2026-04-25T00:00:00.000Z");
    expect(prisma.$queryRaw).toHaveBeenCalledOnce();
    expect(prisma.seatingOrder.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ assignments: { create: [{
        seatNumber: 1, assignmentType: "PERSON_LOCKED", memberId: MEMBER_ID,
        roleDefinitionId: null, isVisitorAnchor: false,
      }] } }),
    }));
  });

  it("returns 401 when not authenticated", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(null);

    const req = makeRequest("POST", `http://localhost/api/chapters/${CHAPTER_ID}/seating`, {});
    const res = await POST(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });

    expect(res.status).toBe(401);
  });
});

// ── Single order route tests (GET, PUT, DELETE on /seating/:orderId) ─────────

describe("GET /api/chapters/:chapterId/seating/:orderId", () => {
  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue(mockChapter as any);
  });

  it("returns order with assignments array including member data", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findUnique as any).mockResolvedValue(mockPublishedOrder);

    const req = makeRequest("GET", `http://localhost/api/chapters/${CHAPTER_ID}/seating/${ORDER_ID}`);
    const res = await singleGET(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID, orderId: ORDER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data).toHaveProperty("assignments");
    expect(Array.isArray(json.data.assignments)).toBe(true);
    expect(json.data.assignments.length).toBeGreaterThan(0);
    const firstAssignment = json.data.assignments[0];
    expect(firstAssignment.member).toHaveProperty("firstName");
    expect(firstAssignment.member).toHaveProperty("lastName");
  });

  it("returns 404 when orderId belongs to wrong chapterId", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findUnique as any).mockResolvedValue(null);

    const req = makeRequest("GET", `http://localhost/api/chapters/${CHAPTER_ID}/seating/${ORDER_ID}`);
    const res = await singleGET(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID, orderId: ORDER_ID }),
    });

    expect(res.status).toBe(404);
  });

  it("returns 404 when chapter does not exist", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue(null as any);

    const req = makeRequest("GET", `http://localhost/api/chapters/${CHAPTER_ID}/seating/${ORDER_ID}`);
    const res = await singleGET(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID, orderId: ORDER_ID }),
    });

    expect(res.status).toBe(404);
  });
});

describe("PUT /api/chapters/:chapterId/seating/:orderId", () => {
  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue(mockChapter as any);
  });

  it("replaces member assignments atomically and omits empty physical positions", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findUnique as any).mockResolvedValue(mockDraftOrder);

    const fixture = createSeatingFixture();
    const otherMemberId = "11111111-1111-4111-8111-111111111111";
    fixture.state.roster.push({ id: MEMBER_ID, chapterId: CHAPTER_ID, status: "ACTIVE",
      firstName: "Alice", lastName: "Smith", email: "alice@example.com" });
    const newAssignments = [
      { seatNumber: 1, assignmentType: "PERSON_LOCKED", memberId: MEMBER_ID, roleDefinitionId: null, isVisitorAnchor: false },
      { seatNumber: 2, assignmentType: "FREE", memberId: otherMemberId, roleDefinitionId: null, isVisitorAnchor: false },
      { seatNumber: 3, assignmentType: "EMPTY", memberId: null, roleDefinitionId: null, isVisitorAnchor: false },
    ];
    vi.mocked(prisma.$transaction).mockImplementation(async (callback: unknown) =>
      fixture.client.$transaction(callback as (tx: unknown) => Promise<unknown>) as never);

    const req = makeRequest(
      "PUT",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/${ORDER_ID}`,
      { expectedUpdatedAt: fixture.state.order!.updatedAt.toISOString(), assignments: newAssignments }
    );
    const res = await PUT(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID, orderId: ORDER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data.assignments).toHaveLength(2);
    expect(json.data.assignments.map((assignment: { member: { id: string } }) => assignment.member.id))
      .toEqual([MEMBER_ID, otherMemberId]);
    expect(fixture.state.assignments).toEqual(newAssignments.slice(0, 2));
    expect(json.data.updatedAt).toEqual(expect.any(String));
  });

  it("returns 403 when trying to PUT a PUBLISHED order", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findUnique as any).mockResolvedValue(mockPublishedOrder);

    const req = makeRequest(
      "PUT",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/${ORDER_ID}`,
      { assignments: [] }
    );
    const res = await PUT(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID, orderId: mockPublishedOrder.id }),
    });

    expect(res.status).toBe(403);
  });

  it("returns 400 on invalid body (missing assignments field)", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findUnique as any).mockResolvedValue(mockDraftOrder);

    const req = makeRequest(
      "PUT",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/${ORDER_ID}`,
      { notAssignments: "bad" }
    );
    const res = await PUT(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID, orderId: ORDER_ID }),
    });

    expect(res.status).toBe(400);
  });
});

describe("DELETE /api/chapters/:chapterId/seating/:orderId", () => {
  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue(mockChapter as any);
  });

  it("deletes DRAFT order successfully", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findUnique as any).mockResolvedValue(mockDraftOrder);
    vi.mocked(prisma.seatingOrder.deleteMany).mockResolvedValue({ count: 1 });

    const req = makeRequest(
      "DELETE",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/${ORDER_ID}`,
      { expectedUpdatedAt: "2026-04-25T00:00:00.000Z" }
    );
    const res = await DELETE(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID, orderId: ORDER_ID }),
    });

    expect(res.status).toBe(200);
    expect(prisma.seatingOrder.deleteMany).toHaveBeenCalledWith({
      where: { id: ORDER_ID, chapterId: CHAPTER_ID, status: "DRAFT",
        updatedAt: new Date("2026-04-25T00:00:00.000Z") },
    });
  });

  it("returns 403 when trying to DELETE a PUBLISHED order", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findUnique as any).mockResolvedValue(mockPublishedOrder);

    const req = makeRequest(
      "DELETE",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/${ORDER_ID}`
    );
    const res = await DELETE(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID, orderId: mockPublishedOrder.id }),
    });
    const json = await res.json();

    expect(res.status).toBe(403);
    expect(json.error).toBe("Cannot delete a published order");
  });

  it("returns 404 when order not found", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findUnique as any).mockResolvedValue(null);

    const req = makeRequest(
      "DELETE",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/${ORDER_ID}`
    );
    const res = await DELETE(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID, orderId: ORDER_ID }),
    });

    expect(res.status).toBe(404);
  });
});
