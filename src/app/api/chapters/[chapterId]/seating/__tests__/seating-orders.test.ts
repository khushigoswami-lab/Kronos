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
      delete: vi.fn(),
      count: vi.fn(),
    },
    seatingAssignment: {
      createMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { GET as ordersGET } from "../orders/route";
import { POST } from "../route";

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

// ── GET /seating/orders ───────────────────────────────────────────────────────

describe.skip("GET /api/chapters/:chapterId/seating/orders", () => {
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

describe.skip("POST /api/chapters/:chapterId/seating?from=<orderId>", () => {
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
    const newDraft = {
      id: "new-draft-id",
      chapterId: CHAPTER_ID,
      status: "DRAFT" as SeatingOrderStatus,
      monthLabel: "June 2026",
      publishedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      assignments: mockPublishedWithAssignments.assignments,
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.create as any).mockResolvedValue(newDraft);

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
    expect(json.data.assignments).toHaveLength(
      mockPublishedWithAssignments.assignments.length
    );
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
    const newDraft = {
      id: "new-draft-id",
      chapterId: CHAPTER_ID,
      status: "DRAFT" as SeatingOrderStatus,
      monthLabel: mockPublishedWithAssignments.monthLabel,
      publishedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      assignments: [],
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.create as any).mockResolvedValue(newDraft);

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

  it("returns 409 if a draft already exists when cloning", async () => {
    // findFirst returns an existing draft (the guard fires before findUnique)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst as any).mockResolvedValue({
      id: "existing-draft",
    });

    const req = makeRequest(
      "POST",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating?from=${ORDER_ID_1}`,
      {}
    );
    const res = await POST(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(409);
    expect(json.error).toMatch(/draft already exists/i);
  });
});
