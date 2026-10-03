import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// ---------------------------------------------------------------------------
// Mocks — vi.hoisted ensures these are initialised before vi.mock factories
// run (vi.mock is hoisted to the top of the file by the transformer).
// ---------------------------------------------------------------------------

const { mockPrisma, mockAuth, mockAuthorize } = vi.hoisted(() => {
  const mockAuth = vi.fn();
  const mockAuthorize = vi.fn();
  const mockPrisma = {
    seatingLayoutDefaults: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
    seatingOrder: { findMany: vi.fn().mockResolvedValue([]), updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
    $queryRaw: vi.fn().mockResolvedValue([{ id: "chapter" }]),
    $transaction: vi.fn(),
  };
  return { mockPrisma, mockAuth, mockAuthorize };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/chapter-api-access", () => ({
  userMayAccessChapterRoute: vi.fn(async (user, chapterId) =>
    user?.role === "SUPER_ADMIN" || user?.chapterId === chapterId),
}));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorize,
}));
vi.mock("@/lib/authorization/member-ownership", () => ({
  ChapterMemberNotFoundError: class ChapterMemberNotFoundError extends Error {},
  requireActiveChapterMembers: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Import the route handlers under test (after mocks are registered)
// ---------------------------------------------------------------------------

import { GET, PUT } from "../route";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Valid v4 UUIDs (version nibble = 4, variant nibble = 8-b)
const CHAPTER_ID = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";
const MEMBER_ID = "f47ac10b-58cc-4372-a567-0e02b2c3d479";

function makeGetRequest(chapterId: string): NextRequest {
  return new NextRequest(
    `http://localhost/api/chapters/${chapterId}/seating/layout-defaults`,
    { method: "GET" },
  );
}

function makePutRequest(chapterId: string, body: unknown): NextRequest {
  return new NextRequest(
    `http://localhost/api/chapters/${chapterId}/seating/layout-defaults`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
}

function makeParams(chapterId: string) {
  return { params: Promise.resolve({ chapterId }) };
}

// Simulate a logged-in session for a chapter admin
function mockSession(chapterId: string = CHAPTER_ID) {
  mockAuth.mockResolvedValue({
    user: {
      id: "cccccccc-cccc-cccc-cccc-cccccccccccc",
      role: "CHAPTER_ADMIN",
      chapterId,
      planKeys: ["ppt"],
    },
  });
}

// ---------------------------------------------------------------------------
// Test suite
// ---------------------------------------------------------------------------

describe("GET /api/chapters/:chapterId/seating/layout-defaults", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthorize.mockImplementation(async (session, chapterId) => {
      if (!session?.user) return { ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) };
      if (session.user.role !== "SUPER_ADMIN" && session.user.chapterId !== chapterId) {
        return { ok: false, response: Response.json({ error: "Forbidden" }, { status: 403 }) };
      }
      return { ok: true, actor: { userId: session.user.id, chapterId } };
    });
    mockSession();
  });

  it("returns hardcoded defaults when no row exists for the chapter", async () => {
    mockPrisma.seatingLayoutDefaults.findUnique.mockResolvedValue(null);

    const res = await GET(makeGetRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toMatchObject({
      ltSeats: 3,
      innerPerSide: 26,
      middlePerSide: 0,
      outerPerSide: 27,
      showrunnerMemberId: null,
    });
  });

  it("returns stored values when a row exists for the chapter", async () => {
    const stored = {
      id: "row-uuid-1",
      chapterId: CHAPTER_ID,
      ltSeats: 2,
      innerPerSide: 20,
      middlePerSide: 5,
      outerPerSide: 22,
      showrunnerMemberId: MEMBER_ID,
      showrunnerMember: {
        id: MEMBER_ID,
        firstName: "Ravi",
        lastName: "Patel",
      },
      updatedAt: new Date("2026-04-01T10:00:00Z"),
    };
    mockPrisma.seatingLayoutDefaults.findUnique.mockResolvedValue(stored);

    const res = await GET(makeGetRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.ltSeats).toBe(2);
    expect(body.data.innerPerSide).toBe(20);
    expect(body.data.middlePerSide).toBe(5);
    expect(body.data.outerPerSide).toBe(22);
    expect(body.data.showrunnerMemberId).toBe(MEMBER_ID);
    expect(body.data.showrunnerMember).toMatchObject({
      id: MEMBER_ID,
      firstName: "Ravi",
      lastName: "Patel",
    });
  });

  it("returns 401 when unauthenticated", async () => {
    mockAuth.mockResolvedValue(null);

    const res = await GET(makeGetRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    expect(res.status).toBe(401);
  });

  it("returns 403 when chapter admin accesses another chapter", async () => {
    mockSession("d9a46c82-7e3a-4b8f-a234-1234567890ab");

    const res = await GET(makeGetRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    expect(res.status).toBe(403);
  });
});

describe("PUT /api/chapters/:chapterId/seating/layout-defaults", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthorize.mockImplementation(async (session, chapterId) => {
      if (!session?.user) return { ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) };
      if (session.user.role !== "SUPER_ADMIN" && session.user.chapterId !== chapterId) {
        return { ok: false, response: Response.json({ error: "Forbidden" }, { status: 403 }) };
      }
      return { ok: true, actor: { userId: session.user.id, chapterId } };
    });
    mockSession();
    mockPrisma.seatingOrder.findMany.mockResolvedValue([]);
    mockPrisma.$transaction.mockImplementation(async (run: (tx: typeof mockPrisma) => unknown) => run(mockPrisma));
  });

  it("rejects a layout that hides an occupied draft or published seat", async () => {
    mockPrisma.seatingLayoutDefaults.findUnique.mockResolvedValue({ ltSeats: 3, innerPerSide: 1, middlePerSide: 0, outerPerSide: 0 });
    mockPrisma.seatingOrder.findMany.mockResolvedValue([{ id: "draft", status: "DRAFT", updatedAt: new Date(), assignments: [{ seatNumber: 5, memberId: MEMBER_ID, assignmentType: "PERSON_LOCKED" }] }]);
    const response = await PUT(makePutRequest(CHAPTER_ID, { ltSeats: 3, innerPerSide: 0, middlePerSide: 0, outerPerSide: 0 }), makeParams(CHAPTER_ID));
    expect(response.status).toBe(400);
    expect(mockPrisma.seatingLayoutDefaults.upsert).not.toHaveBeenCalled();
    expect(mockPrisma.seatingOrder.updateMany).not.toHaveBeenCalled();
  });

  it("creates defaults on first call (upsert with create path)", async () => {
    mockPrisma.seatingLayoutDefaults.findUnique.mockResolvedValue(null);
    const upserted = {
      id: "row-uuid-2",
      chapterId: CHAPTER_ID,
      ltSeats: 3,
      innerPerSide: 26,
      middlePerSide: 0,
      outerPerSide: 27,
      showrunnerMemberId: null,
      showrunnerMember: null,
      showrunner2MemberId: null,
      showrunner2Member: null,
      showrunner3MemberId: null,
      showrunner3Member: null,
      updatedAt: new Date(),
    };
    mockPrisma.seatingLayoutDefaults.upsert.mockResolvedValue(upserted);

    const res = await PUT(
      makePutRequest(CHAPTER_ID, {
        ltSeats: 3,
        innerPerSide: 26,
        middlePerSide: 0,
        outerPerSide: 27,
      }),
      makeParams(CHAPTER_ID),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(mockPrisma.seatingLayoutDefaults.upsert).toHaveBeenCalledOnce();
    const callArg = mockPrisma.seatingLayoutDefaults.upsert.mock.calls[0][0];
    expect(callArg.where).toEqual({ chapterId: CHAPTER_ID });
    expect(body.data.ltSeats).toBe(3);
  });

  it("preserves existing ring values when a partial PUT only updates showrunner", async () => {
    const existingRow = {
      id: "row-uuid-existing",
      chapterId: CHAPTER_ID,
      ltSeats: 2,
      innerPerSide: 20,
      middlePerSide: 5,
      outerPerSide: 22,
      showrunnerMemberId: null,
      showrunner2MemberId: null,
      showrunner3MemberId: null,
    };
    mockPrisma.seatingLayoutDefaults.findUnique.mockResolvedValue(existingRow);
    const upserted = {
      ...existingRow,
      showrunnerMemberId: MEMBER_ID,
      showrunnerMember: { id: MEMBER_ID, firstName: "Ravi", lastName: "Patel" },
      showrunner2Member: null,
      showrunner3Member: null,
      updatedAt: new Date(),
    };
    mockPrisma.seatingLayoutDefaults.upsert.mockResolvedValue(upserted);

    const res = await PUT(
      makePutRequest(CHAPTER_ID, { showrunnerMemberId: MEMBER_ID }),
      makeParams(CHAPTER_ID),
    );

    expect(res.status).toBe(200);
    const call = mockPrisma.seatingLayoutDefaults.upsert.mock.calls[0][0];
    // Ring values must come from existing row, not defaults
    expect(call.create.innerPerSide).toBe(20);
    expect(call.create.middlePerSide).toBe(5);
    expect(call.create.outerPerSide).toBe(22);
    expect(call.create.showrunnerMemberId).toBe(MEMBER_ID);
  });

  it("updates existing defaults (same upsert path)", async () => {
    mockPrisma.seatingLayoutDefaults.findUnique.mockResolvedValue(null);
    const upserted = {
      id: "row-uuid-3",
      chapterId: CHAPTER_ID,
      ltSeats: 4,
      innerPerSide: 24,
      middlePerSide: 2,
      outerPerSide: 25,
      showrunnerMemberId: MEMBER_ID,
      showrunnerMember: {
        id: MEMBER_ID,
        firstName: "Ravi",
        lastName: "Patel",
      },
      showrunner2MemberId: null,
      showrunner2Member: null,
      showrunner3MemberId: null,
      showrunner3Member: null,
      updatedAt: new Date(),
    };
    mockPrisma.seatingLayoutDefaults.upsert.mockResolvedValue(upserted);

    const res = await PUT(
      makePutRequest(CHAPTER_ID, {
        ltSeats: 4,
        innerPerSide: 24,
        middlePerSide: 2,
        outerPerSide: 25,
        showrunnerMemberId: MEMBER_ID,
      }),
      makeParams(CHAPTER_ID),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.ltSeats).toBe(4);
    expect(body.data.showrunnerMemberId).toBe(MEMBER_ID);
  });

  it("returns 400 when a numeric field is negative", async () => {
    const res = await PUT(
      makePutRequest(CHAPTER_ID, { ltSeats: -1, innerPerSide: 26, outerPerSide: 27 }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(400);
    // upsert must NOT have been called
    expect(mockPrisma.seatingLayoutDefaults.upsert).not.toHaveBeenCalled();
  });

  it("returns 400 when a numeric field is a non-integer", async () => {
    const res = await PUT(
      makePutRequest(CHAPTER_ID, { ltSeats: 1.5, innerPerSide: 26, outerPerSide: 27 }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(400);
  });

  it("accepts middlePerSide = 0 (zero is valid)", async () => {
    mockPrisma.seatingLayoutDefaults.findUnique.mockResolvedValue(null);
    const upserted = {
      id: "row-uuid-4",
      chapterId: CHAPTER_ID,
      ltSeats: 3,
      innerPerSide: 26,
      middlePerSide: 0,
      outerPerSide: 27,
      showrunnerMemberId: null,
      showrunnerMember: null,
      showrunner2MemberId: null,
      showrunner2Member: null,
      showrunner3MemberId: null,
      showrunner3Member: null,
      updatedAt: new Date(),
    };
    mockPrisma.seatingLayoutDefaults.upsert.mockResolvedValue(upserted);

    const res = await PUT(
      makePutRequest(CHAPTER_ID, { middlePerSide: 0 }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(200);
  });

  it("clears showrunnerMemberId when set to null", async () => {
    mockPrisma.seatingLayoutDefaults.findUnique.mockResolvedValue(null);
    const upserted = {
      id: "row-uuid-5",
      chapterId: CHAPTER_ID,
      ltSeats: 3,
      innerPerSide: 26,
      middlePerSide: 0,
      outerPerSide: 27,
      showrunnerMemberId: null,
      showrunnerMember: null,
      showrunner2MemberId: null,
      showrunner2Member: null,
      showrunner3MemberId: null,
      showrunner3Member: null,
      updatedAt: new Date(),
    };
    mockPrisma.seatingLayoutDefaults.upsert.mockResolvedValue(upserted);

    const res = await PUT(
      makePutRequest(CHAPTER_ID, { showrunnerMemberId: null }),
      makeParams(CHAPTER_ID),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    const callArg = mockPrisma.seatingLayoutDefaults.upsert.mock.calls[0][0];
    // showrunnerMemberId: null should be passed through to the upsert
    expect(callArg.create.showrunnerMemberId).toBeNull();
    expect(body.data.showrunnerMemberId).toBeNull();
  });

  it("returns 401 when unauthenticated", async () => {
    mockAuth.mockResolvedValue(null);

    const res = await PUT(
      makePutRequest(CHAPTER_ID, { ltSeats: 3 }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(401);
  });

  it("returns 403 when chapter admin accesses another chapter", async () => {
    mockSession("d9a46c82-7e3a-4b8f-a234-1234567890ab");

    const res = await PUT(
      makePutRequest(CHAPTER_ID, { ltSeats: 3 }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(403);
  });

  // ── Multi-showrunner: slot 2 and slot 3 persist and clear correctly ──

  it("PUT showrunner2MemberId persists it", async () => {
    const MEMBER_ID2 = "b1234567-1234-4567-89ab-bcdef0123456";
    mockPrisma.seatingLayoutDefaults.findUnique.mockResolvedValue(null);
    const upserted = {
      id: "row-uuid-12",
      chapterId: CHAPTER_ID,
      ltSeats: 3,
      innerPerSide: 26,
      middlePerSide: 0,
      outerPerSide: 27,
      showrunnerMemberId: null,
      showrunner2MemberId: MEMBER_ID2,
      showrunner3MemberId: null,
      showrunnerMember: null,
      showrunner2Member: { id: MEMBER_ID2, firstName: "Neha", lastName: "Shah" },
      showrunner3Member: null,
      updatedAt: new Date(),
    };
    mockPrisma.seatingLayoutDefaults.upsert.mockResolvedValue(upserted);

    const res = await PUT(
      makePutRequest(CHAPTER_ID, { showrunner2MemberId: MEMBER_ID2 }),
      makeParams(CHAPTER_ID),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    const call = mockPrisma.seatingLayoutDefaults.upsert.mock.calls[0][0];
    expect(call.create.showrunner2MemberId).toBe(MEMBER_ID2);
    expect(body.data.showrunner2MemberId).toBe(MEMBER_ID2);
    expect(body.data.showrunner2Member?.firstName).toBe("Neha");
  });

  it("PUT showrunner3MemberId clears when set to null", async () => {
    mockPrisma.seatingLayoutDefaults.findUnique.mockResolvedValue(null);
    const upserted = {
      id: "row-uuid-13",
      chapterId: CHAPTER_ID,
      ltSeats: 3,
      innerPerSide: 26,
      middlePerSide: 0,
      outerPerSide: 27,
      showrunnerMemberId: null,
      showrunner2MemberId: null,
      showrunner3MemberId: null,
      showrunnerMember: null,
      showrunner2Member: null,
      showrunner3Member: null,
      updatedAt: new Date(),
    };
    mockPrisma.seatingLayoutDefaults.upsert.mockResolvedValue(upserted);

    const res = await PUT(
      makePutRequest(CHAPTER_ID, { showrunner3MemberId: null }),
      makeParams(CHAPTER_ID),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    const call = mockPrisma.seatingLayoutDefaults.upsert.mock.calls[0][0];
    expect(call.create.showrunner3MemberId).toBeNull();
    expect(body.data.showrunner3MemberId).toBeNull();
  });

  it("GET returns showrunner2Member and showrunner3Member in response", async () => {
    const MEMBER_ID2 = "b1234567-1234-4567-89ab-bcdef0123456";
    const stored = {
      id: "row-uuid-14",
      chapterId: CHAPTER_ID,
      ltSeats: 3,
      innerPerSide: 26,
      middlePerSide: 0,
      outerPerSide: 27,
      showrunnerMemberId: null,
      showrunner2MemberId: MEMBER_ID2,
      showrunner3MemberId: null,
      showrunnerMember: null,
      showrunner2Member: { id: MEMBER_ID2, firstName: "Neha", lastName: "Shah" },
      showrunner3Member: null,
      updatedAt: new Date("2026-06-19T10:00:00Z"),
    };
    mockPrisma.seatingLayoutDefaults.findUnique.mockResolvedValue(stored);

    const res = await GET(makeGetRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.showrunner2MemberId).toBe(MEMBER_ID2);
    expect(body.data.showrunner2Member?.firstName).toBe("Neha");
    expect(body.data.showrunner3Member).toBeNull();
  });
});
