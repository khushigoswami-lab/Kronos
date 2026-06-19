import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// ---------------------------------------------------------------------------
// Mocks — vi.hoisted ensures these are initialised before vi.mock factories
// run (vi.mock is hoisted to the top of the file by the transformer).
// ---------------------------------------------------------------------------

const { mockPrisma, mockAuth } = vi.hoisted(() => {
  const mockAuth = vi.fn();
  const mockPrisma = {
    seatingLayoutDefaults: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
  };
  return { mockPrisma, mockAuth };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));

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
    },
  });
}

// ---------------------------------------------------------------------------
// Test suite
// ---------------------------------------------------------------------------

describe("GET /api/chapters/:chapterId/seating/layout-defaults", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
    mockSession();
  });

  it("creates defaults on first call (upsert with create path)", async () => {
    const upserted = {
      id: "row-uuid-2",
      chapterId: CHAPTER_ID,
      ltSeats: 3,
      innerPerSide: 26,
      middlePerSide: 0,
      outerPerSide: 27,
      showrunnerMemberId: null,
      showrunnerMember: null,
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

  it("updates existing defaults (same upsert path)", async () => {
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
    const upserted = {
      id: "row-uuid-4",
      chapterId: CHAPTER_ID,
      ltSeats: 3,
      innerPerSide: 26,
      middlePerSide: 0,
      outerPerSide: 27,
      showrunnerMemberId: null,
      showrunnerMember: null,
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
    const upserted = {
      id: "row-uuid-5",
      chapterId: CHAPTER_ID,
      ltSeats: 3,
      innerPerSide: 26,
      middlePerSide: 0,
      outerPerSide: 27,
      showrunnerMemberId: null,
      showrunnerMember: null,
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

  // ── New: memberCount + columnCount fields ──

  it("PUT memberCount+columnCount derives ring sizes via deriveRingLayout", async () => {
    // 106 members, 4 columns → innerPerSide=27, middlePerSide=0, outerPerSide=26
    mockPrisma.seatingLayoutDefaults.findUnique.mockResolvedValue(null); // no existing row
    const upserted = {
      id: "row-uuid-10",
      chapterId: CHAPTER_ID,
      ltSeats: 3,
      memberCount: 106,
      columnCount: 4,
      innerPerSide: 27,
      middlePerSide: 0,
      outerPerSide: 26,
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
      makePutRequest(CHAPTER_ID, { memberCount: 106, columnCount: 4 }),
      makeParams(CHAPTER_ID),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    const call = mockPrisma.seatingLayoutDefaults.upsert.mock.calls[0][0];
    // Route must have derived ring sizes from deriveRingLayout(106, 4, 3)
    expect(call.create.innerPerSide).toBe(27);
    expect(call.create.middlePerSide).toBe(0);
    expect(call.create.outerPerSide).toBe(26);
    expect(body.data.memberCount).toBe(106);
    expect(body.data.columnCount).toBe(4);
  });

  it("PUT with explicit ring values but no memberCount/columnCount keeps explicit values", async () => {
    mockPrisma.seatingLayoutDefaults.findUnique.mockResolvedValue(null);
    const upserted = {
      id: "row-uuid-11",
      chapterId: CHAPTER_ID,
      ltSeats: 3,
      memberCount: 106,
      columnCount: 4,
      innerPerSide: 20,
      middlePerSide: 5,
      outerPerSide: 22,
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
      makePutRequest(CHAPTER_ID, { innerPerSide: 20, middlePerSide: 5, outerPerSide: 22 }),
      makeParams(CHAPTER_ID),
    );

    expect(res.status).toBe(200);
    const call = mockPrisma.seatingLayoutDefaults.upsert.mock.calls[0][0];
    // No memberCount/columnCount in body → no derivation → explicit values used
    expect(call.create.innerPerSide).toBe(20);
    expect(call.create.middlePerSide).toBe(5);
    expect(call.create.outerPerSide).toBe(22);
  });

  it("PUT showrunner2MemberId persists it", async () => {
    const MEMBER_ID2 = "b1234567-1234-4567-89ab-bcdef0123456";
    mockPrisma.seatingLayoutDefaults.findUnique.mockResolvedValue(null);
    const upserted = {
      id: "row-uuid-12",
      chapterId: CHAPTER_ID,
      ltSeats: 3,
      memberCount: 106,
      columnCount: 4,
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

  it("PUT showrunner3MemberId persists it and clears when set to null", async () => {
    const MEMBER_ID3 = "c9876543-9876-4321-abcd-fedcba987654";
    mockPrisma.seatingLayoutDefaults.findUnique.mockResolvedValue(null);
    const upserted = {
      id: "row-uuid-13",
      chapterId: CHAPTER_ID,
      ltSeats: 3,
      memberCount: 106,
      columnCount: 4,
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
      memberCount: 106,
      columnCount: 4,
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
    expect(body.data.memberCount).toBe(106);
    expect(body.data.columnCount).toBe(4);
  });
});
